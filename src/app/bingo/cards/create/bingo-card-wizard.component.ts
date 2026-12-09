import { APP_CONFIG } from '../../../config/app.config';
import { MIN_QR_MM, monogramInset, qrBox } from '../design/card-metrics';
import {
  AUTO_QR_COLORS,
  QR_COLOR_KEYS,
  QR_STYLES,
  QrColorKey,
  QrStyle,
  qrColors,
  qrColorsScan,
  qrImage,
  qrLink,
} from '../qr/qr-style';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminAuthService } from '../../../shared/admin-auth.service';
import { TranslatePipe } from '../../../shared/translate.pipe';
import { TranslationService } from '../../../shared/translation.service';
import { BingoConfigService } from '../../services/bingo-config.service';
import { BingoStorageService } from '../../services/bingo-storage.service';
import { BingoFillPipe, fill } from '../../components/bingo-fill';
import { BingoCardComponent } from '../components/bingo-card.component';
import { BingoCardSheetComponent } from '../components/bingo-card-sheet.component';
import { BingoScaledComponent } from '../components/bingo-scaled.component';
import {
  CELL_CONTENTS,
  COLOR_PRESETS,
  COLOR_PRESET_IDS,
  CardColors,
  CardDesign,
  CellContent,
  DEFAULT_FREE_SLOT,
  MONOGRAM_CORNERS,
  MonogramCorner,
  RenderedCard,
  TEMPLATE_DEFAULT_COLORS,
  TEMPLATE_IDS,
  TemplateId,
  defaultDesign,
} from '../design/card-design';
import { normalizeHex } from '../design/color.utils';
import {
  HEADER_FONTS,
  HEADER_FONT_IDS,
  HEADER_SCALE,
  HeaderFont,
  loadHeaderFonts,
  titleSize,
  titleStyle,
} from '../design/header-font';
import {
  MAX_CARDS_PER_PAGE,
  Orientation,
  PAPER_SIZES,
  SheetSpec,
  pageCount,
  planSheet,
} from '../layout/sheet-layout';
import {
  GRID_CELLS,
  GRID_SIZE,
  MAX_CARDS_PER_BATCH,
  columnsCanMakeCards,
  composeSerial,
  formatSerial,
  gridFromSerial,
  gridSignature,
  parseSerial,
} from '../serial/bingo-serial';
import {
  BingoSerialApiService,
  IssueFailure,
  SerialIssueError,
} from '../services/bingo-serial-api.service';
import {
  CardSheetExportService,
  EXPORT_DPI,
  ExportDpi,
} from '../services/card-sheet-export.service';
import { ImageUploadError, prepareCardImage } from '../services/card-image.utils';

export const WIZARD_STEPS = ['cards', 'design', 'paper', 'print'] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

/** A card on the preview is this big while it is being designed. */
const SAMPLE_CARD_MM = { width: 100, height: 130 };
const PX_PER_MM = 96 / 25.4;
/** The on-screen preview stops here; the print and PDF always have every page. */
const PREVIEW_PAGE_LIMIT = 6;
const SAMPLE_BATCH = 'SAMP';
const SAMPLE_MAC = '00000000';
const PRINT_STYLE_ID = 'bingo-cards-print-page';

type ImageSlot = 'monogramImage' | 'watermarkImage';
type ColorKey = keyof CardColors;

interface GeneratedBatch {
  readonly batch: string;
  readonly cards: readonly RenderedCard[];
  readonly count: number;
  readonly free: number;
}

/**
 * The card printing wizard: choose the cards, design them, lay them out on paper, then print
 * or save a PDF with cut guides. Needs the admin sign in, and serial numbers are signed by the
 * backend, so a card cannot be forged from the browser.
 */

@Component({
  selector: 'app-bingo-card-wizard',
  imports: [
    TranslatePipe,
    BingoFillPipe,
    RouterLink,
    BingoCardComponent,
    BingoCardSheetComponent,
    BingoScaledComponent,
  ],
  providers: [BingoStorageService, BingoConfigService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bingo-card-wizard.component.html',
  styleUrl: './bingo-card-wizard.component.scss',
})
export class BingoCardWizardComponent {
  protected readonly auth = inject(AdminAuthService);
  private readonly ts = inject(TranslationService);
  private readonly api = inject(BingoSerialApiService);
  private readonly exporter = inject(CardSheetExportService);
  protected readonly config = inject(BingoConfigService);

  protected readonly steps = WIZARD_STEPS;
  protected readonly templates = TEMPLATE_IDS;
  protected readonly cellContents = CELL_CONTENTS;
  protected readonly corners = MONOGRAM_CORNERS;
  protected readonly presetIds = COLOR_PRESET_IDS;
  protected readonly presets = COLOR_PRESETS;
  protected readonly papers = PAPER_SIZES;
  protected readonly dpis = EXPORT_DPI;
  protected readonly colorKeys: readonly ColorKey[] = ['ink', 'paper', 'accent'];
  protected readonly qrColorKeys = QR_COLOR_KEYS;
  protected readonly minQrMm = MIN_QR_MM;
  protected readonly headerFontIds = HEADER_FONT_IDS;
  protected readonly headerFonts = HEADER_FONTS;
  protected readonly headerScale = HEADER_SCALE;
  protected readonly maxCards = MAX_CARDS_PER_BATCH;
  protected readonly maxPerPage = MAX_CARDS_PER_PAGE;
  protected readonly gridIndexes = Array.from({ length: GRID_CELLS }, (_, i) => i);
  protected readonly sampleSize = SAMPLE_CARD_MM;
  protected readonly previewLimit = PREVIEW_PAGE_LIMIT;

  // Step 1: which cards
  protected readonly step = signal<WizardStep>('cards');
  protected readonly count = signal(40);
  protected readonly freeSlot = signal(DEFAULT_FREE_SLOT);
  protected readonly dragging = signal(false);

  // Step 2: how they look
  protected readonly design = signal<CardDesign>(
    defaultDesign(this.config.config().event.title, this.config.config().event.dateLabel),
  );
  protected readonly invalidColors = signal<ReadonlySet<ColorKey>>(new Set());
  protected readonly imageError = signal<string>('');
  protected readonly invalidQrColors = signal<ReadonlySet<QrColorKey>>(new Set());
  /** The colours the code is drawn in: the admin's picks, or ones matching the card. */
  protected readonly qrPalette = computed(() =>
    qrColors(this.design().colors, this.design().qrColors),
  );
  protected readonly qrMatchesCard = computed(() =>
    Object.values(this.design().qrColors).every((colour) => colour === null),
  );
  protected readonly qrScans = computed(() => qrColorsScan(this.qrPalette()));
  /** A sample code in each style, for the picker. */
  protected readonly qrSamples = computed(() => {
    const link = qrLink(APP_CONFIG.seo.siteUrl, this.sampleCards()[0].serial);
    return QR_STYLES.map((id) => ({ id, image: qrImage(link, id, this.qrPalette()) }));
  });
  private colorsTouched = false;

  /** The font actually in use, which decides the weights on offer. */
  protected readonly headerStyle = computed(() => titleStyle(this.design()));
  protected readonly headerWeights = computed(
    (): readonly number[] => HEADER_FONTS[this.headerStyle().font].weights,
  );

  // Step 3: the paper
  protected readonly paperId = signal('a4');
  protected readonly orientation = signal<Orientation>('portrait');
  protected readonly margin = signal(8);
  protected readonly gutter = signal(6);
  protected readonly perPage = signal(4);
  protected readonly cutGuides = signal(true);

  // Step 4: print
  protected readonly dpi = signal<ExportDpi>(250);
  protected readonly generated = signal<GeneratedBatch | null>(null);
  protected readonly working = signal<'idle' | 'generating' | 'exporting'>('idle');
  protected readonly progress = signal('');
  protected readonly message = signal<{ kind: 'error' | 'ok'; text: string } | null>(null);

  protected readonly letters = computed(() => this.config.config().columns.map((c) => c.letter));
  protected readonly columnsOk = computed(() => columnsCanMakeCards(this.config.config().columns));
  protected readonly wordOf = computed(() => {
    const config = this.config;
    return (number: number) => config.word(number)?.word ?? '';
  });

  protected readonly spec = computed<SheetSpec>(() => ({
    paperId: this.paperId(),
    orientation: this.orientation(),
    margin: this.margin(),
    gutter: this.gutter(),
    perPage: this.perPage(),
    cutGuides: this.cutGuides(),
  }));
  protected readonly plan = computed(() => planSheet(this.spec()));
  protected readonly qrSize = computed(
    () => qrBox(this.plan().cardWidth, this.plan().cardHeight).size,
  );

  /** The title as it will print on the chosen paper. */
  protected readonly headerPrint = computed(() => {
    const { cardWidth, cardHeight } = this.plan();
    const { monogramImage, monogramCorner } = this.design();
    const inset =
      monogramImage && monogramCorner.startsWith('top') ? monogramInset(cardWidth, cardHeight) : 0;
    const { mm, limited } = titleSize(this.design(), cardWidth, cardHeight, inset);
    return { points: Math.round((mm * 72) / 25.4), limited };
  });

  /** Cards with placeholder serials, so the design can be judged before anything is issued. */
  protected readonly sampleCards = computed((): RenderedCard[] => {
    const columns = this.config.config().columns;
    return Array.from({ length: this.plan().perPage }, (_, index) => {
      const parts = { batch: SAMPLE_BATCH, free: this.freeSlot(), seq: index + 1 };
      return {
        serial: formatSerial(composeSerial({ ...parts, mac: SAMPLE_MAC })),
        cells: gridFromSerial(parts, columns).cells,
      };
    });
  });

  /** Each template drawn with the current colours and text, for the picker thumbnails. */
  protected readonly templateDesigns = computed(
    () =>
      Object.fromEntries(
        TEMPLATE_IDS.map((id) => [id, { ...this.design(), template: id }]),
      ) as Record<TemplateId, CardDesign>,
  );

  protected readonly stale = computed(() => {
    const batch = this.generated();
    return !!batch && (batch.count !== this.count() || batch.free !== this.freeSlot());
  });
  protected readonly ready = computed(() => !!this.generated() && !this.stale());

  /** The pages that will be printed: real cards once issued, otherwise one sample sheet. */
  protected readonly pages = computed((): RenderedCard[][] => {
    const batch = this.generated();
    const size = this.plan().perPage;
    if (!batch || this.stale()) return [this.sampleCards()];
    const pages: RenderedCard[][] = [];
    for (let i = 0; i < batch.cards.length; i += size)
      pages.push(batch.cards.slice(i, i + size) as RenderedCard[]);
    return pages;
  });
  protected readonly totalPages = computed(() => pageCount(this.count(), this.plan().perPage));
  protected readonly previewPages = computed(() => this.pages().slice(0, PREVIEW_PAGE_LIMIT));
  protected readonly firstSerial = computed(() => this.generated()?.cards[0]?.serial ?? '');

  // Preview sizing follows the width of the preview column.
  private readonly previewBox = viewChild<ElementRef<HTMLElement>>('previewBox');
  private readonly previewWidth = signal(480);
  protected readonly cardScale = computed(() =>
    Math.min(1.4, Math.max(0.5, this.previewWidth() / (SAMPLE_CARD_MM.width * PX_PER_MM))),
  );
  protected readonly pageScale = computed(() =>
    Math.min(1.2, this.previewWidth() / (this.plan().pageWidth * PX_PER_MM)),
  );
  protected readonly thumbScale = 0.34;

  /** The full-size sheets: what the browser prints and what the PDF is drawn from. */
  private readonly printHost = viewChild<ElementRef<HTMLElement>>('printHost');

  constructor() {
    // Taken here: inject() is not available inside the render callback below.
    const destroyRef = inject(DestroyRef);
    loadHeaderFonts();
    afterNextRender(() => {
      const box = this.previewBox()?.nativeElement;
      if (!box || typeof ResizeObserver === 'undefined') return;
      // The room inside the panel's padding, so a preview never spills past its edge.
      const measure = () => {
        const { paddingLeft, paddingRight } = getComputedStyle(box);
        const inner = box.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
        this.previewWidth.set(Math.max(240, inner));
      };
      const observer = new ResizeObserver(measure);
      observer.observe(box);
      measure();
      destroyRef.onDestroy(() => observer.disconnect());
    });
    destroyRef.onDestroy(() => document.getElementById(PRINT_STYLE_ID)?.remove());
  }

  // ---- navigation ----
  protected go(step: WizardStep): void {
    this.step.set(step);
    this.message.set(null);
  }

  protected move(offset: number): void {
    const next = WIZARD_STEPS[WIZARD_STEPS.indexOf(this.step()) + offset];
    if (next) this.go(next);
  }

  protected stepIndex(): number {
    return WIZARD_STEPS.indexOf(this.step());
  }

  protected logout(): void {
    this.auth.logout();
  }

  // ---- step 1 ----
  protected setCount(raw: string): void {
    const value = Math.round(Number(raw));
    if (Number.isFinite(value)) this.count.set(Math.min(MAX_CARDS_PER_BATCH, Math.max(1, value)));
  }

  protected setFree(index: number): void {
    this.freeSlot.set(index);
  }

  protected onDragStart(event: DragEvent): void {
    this.dragging.set(true);
    event.dataTransfer?.setData('text/plain', 'free');
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  protected onDragOver(event: DragEvent): void {
    if (this.dragging()) event.preventDefault();
  }

  protected onDrop(event: DragEvent, index: number): void {
    event.preventDefault();
    this.dragging.set(false);
    this.setFree(index);
  }

  protected onDragEnd(): void {
    this.dragging.set(false);
  }

  protected cellLabel(index: number): string {
    return fill(
      this.ts.t('bingoCards.free.cell'),
      Math.floor(index / GRID_SIZE) + 1,
      (index % GRID_SIZE) + 1,
    );
  }

  // ---- step 2 ----
  private patch(change: Partial<CardDesign>): void {
    this.design.update((d) => ({ ...d, ...change }));
  }

  protected setTemplate(template: TemplateId): void {
    const current = this.design();
    // A palette the admin has not touched follows the template; their own colours stay.
    const colors = this.colorsTouched ? current.colors : TEMPLATE_DEFAULT_COLORS[template];
    this.patch({ template, colors });
  }

  protected setPreset(id: string): void {
    this.colorsTouched = true;
    this.invalidColors.set(new Set());
    this.patch({ colors: COLOR_PRESETS[id] });
  }

  protected setColor(key: ColorKey, raw: string): void {
    const hex = normalizeHex(raw);
    const invalid = new Set(this.invalidColors());
    if (!hex) {
      invalid.add(key);
      this.invalidColors.set(invalid);
      return;
    }
    invalid.delete(key);
    this.invalidColors.set(invalid);
    this.colorsTouched = true;
    this.patch({ colors: { ...this.design().colors, [key]: hex } });
  }

  protected setText(key: 'headerText' | 'footerText' | 'freeText', value: string): void {
    this.patch({ [key]: value });
  }

  protected setHeaderFont(value: string): void {
    this.patch({ headerFont: value as HeaderFont });
  }

  protected setHeaderWeight(value: string): void {
    this.patch({ headerWeight: Number(value) });
  }

  protected setHeaderScale(raw: string): void {
    const value = Number(raw);
    if (Number.isFinite(value))
      this.patch({ headerScale: Math.min(HEADER_SCALE.max, Math.max(HEADER_SCALE.min, value)) });
  }

  protected setQrEnabled(qrEnabled: boolean): void {
    this.patch({ qrEnabled });
  }

  protected setQrStyle(qrStyle: QrStyle): void {
    this.patch({ qrStyle });
  }

  protected setQrColor(key: QrColorKey, raw: string): void {
    const hex = normalizeHex(raw);
    const invalid = new Set(this.invalidQrColors());
    if (hex) {
      invalid.delete(key);
      this.patch({ qrColors: { ...this.design().qrColors, [key]: hex } });
    } else {
      invalid.add(key);
    }
    this.invalidQrColors.set(invalid);
  }

  protected matchCardQrColors(): void {
    this.invalidQrColors.set(new Set());
    this.patch({ qrColors: AUTO_QR_COLORS });
  }

  protected setCellContent(value: string): void {
    this.patch({ cellContent: value as CellContent });
  }

  protected setCorner(value: string): void {
    this.patch({ monogramCorner: value as MonogramCorner });
  }

  protected setOpacity(raw: string): void {
    const value = Number(raw);
    if (Number.isFinite(value))
      this.patch({ watermarkOpacity: Math.min(0.4, Math.max(0.05, value)) });
  }

  protected async upload(slot: ImageSlot, input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.imageError.set('');
    try {
      this.patch({ [slot]: await prepareCardImage(file) });
    } catch (error) {
      const problem = error instanceof ImageUploadError ? error.problem : 'unreadable';
      this.imageError.set(this.ts.t(`bingoCards.imageErrors.${problem}`));
    }
  }

  protected clearImage(slot: ImageSlot): void {
    this.patch({ [slot]: null });
    this.imageError.set('');
  }

  // ---- step 3 ----
  protected setPaper(id: string): void {
    this.paperId.set(id);
  }

  protected setOrientation(value: Orientation): void {
    this.orientation.set(value);
  }

  protected setNumber(
    target: 'margin' | 'gutter' | 'perPage',
    raw: string,
    min: number,
    max: number,
  ): void {
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    const clamped = Math.min(max, Math.max(min, value));
    this[target].set(target === 'perPage' ? Math.round(clamped) : clamped);
  }

  // ---- step 4 ----
  protected setDpi(raw: string): void {
    const value = Number(raw) as ExportDpi;
    if ((EXPORT_DPI as readonly number[]).includes(value)) this.dpi.set(value);
  }

  protected async generate(): Promise<void> {
    if (this.working() !== 'idle' || !this.columnsOk()) return;
    this.working.set('generating');
    this.message.set(null);
    try {
      const count = this.count();
      const free = this.freeSlot();
      const issued = await this.api.issue(count, free);
      const columns = this.config.config().columns;
      const cards: RenderedCard[] = issued.serials.map((serial) => {
        const parts = parseSerial(serial)!;
        return { serial: formatSerial(serial), cells: gridFromSerial(parts, columns).cells };
      });
      if (
        new Set(cards.map((c) => gridSignature({ cells: c.cells, free }))).size !== cards.length
      ) {
        throw new SerialIssueError('invalid-response');
      }
      this.generated.set({ batch: issued.batch, cards, count, free });
      this.message.set({
        kind: 'ok',
        text: fill(
          this.ts.t('bingoCards.print.generated'),
          count,
          pageCount(count, this.plan().perPage),
          issued.batch,
        ),
      });
    } catch (error) {
      const reason: IssueFailure = error instanceof SerialIssueError ? error.reason : 'unavailable';
      this.message.set({ kind: 'error', text: this.ts.t(`bingoCards.errors.${reason}`) });
      if (reason === 'unauthorized') this.auth.logout();
    } finally {
      this.working.set('idle');
    }
  }

  protected print(): void {
    if (!this.ready()) return;
    const plan = this.plan();
    let style = document.getElementById(PRINT_STYLE_ID) as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement('style');
      style.id = PRINT_STYLE_ID;
      document.head.appendChild(style);
    }
    // Exact paper size and no browser margin, so the cut guides land where they were planned.
    style.textContent = `@page { size: ${plan.pageWidth}mm ${plan.pageHeight}mm; margin: 0; }`;
    window.print();
  }

  protected async exportPdf(): Promise<void> {
    const batch = this.generated();
    if (!batch || !this.ready() || this.working() !== 'idle') return;
    this.working.set('exporting');
    this.message.set(null);
    const plan = this.plan();
    const total = this.pages().length;
    this.progress.set(fill(this.ts.t('bingoCards.print.exporting'), 0, total));
    try {
      const date = new Date().toISOString().slice(0, 10).replaceAll('-', '');
      await this.exporter.exportPdf({
        pages: Array.from(
          this.printHost()?.nativeElement.querySelectorAll<HTMLElement>('app-bingo-card-sheet') ??
            [],
        ),
        pageWidthMm: plan.pageWidth,
        pageHeightMm: plan.pageHeight,
        dpi: this.dpi(),
        filename: `EleazMead_BingoCards_${date}_${batch.batch}.pdf`,
        onProgress: (done, all) =>
          this.progress.set(fill(this.ts.t('bingoCards.print.exporting'), done, all)),
      });
    } catch (error) {
      console.error('Bingo card PDF export failed', error);
      this.message.set({ kind: 'error', text: this.ts.t('bingoCards.errors.export') });
    } finally {
      this.progress.set('');
      this.working.set('idle');
    }
  }

  protected verifyUrl(serial: string): string {
    return `${window.location.origin}/bingo/verify/${serial.replaceAll('-', '')}`;
  }

  /** Hex is shown without the hash in the text box, so pasting either form works. */
  protected hexOf(key: ColorKey): string {
    return this.design().colors[key];
  }
}
