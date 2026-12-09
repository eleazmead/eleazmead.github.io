import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { GRID_SIZE } from '../serial/bingo-serial';
import { APP_CONFIG } from '../../../config/app.config';
import { TOP_MONOGRAM_SHARE, cardMetrics, monogramInset, qrBox } from '../design/card-metrics';
import { qrColors, qrImage, qrLink } from '../qr/qr-style';
import { CardDesign } from '../design/card-design';
import { isDark, mixHex, readableOn, rgba } from '../design/color.utils';
import { titleSize, titleStyle } from '../design/header-font';
import { STAMP_COLORS, STAMP_ICONS, StampMark } from '../play/stamp-data';

interface CellView {
  readonly key: number;
  readonly number: number | null;
  readonly word: string;
  readonly free: boolean;
}

/** One blow of a stamp: how hard it landed and which way the paper jerked. */
export interface Thud {
  /** Counts blows, so the paper's jolt restarts for each stamp. */
  readonly id: number;
  /** 0.4 (mild) to 2.2 (hard); 1 is a normal stamp. */
  readonly force: number;
  /** Sideways jerk in mm and twist in degrees, before the force is applied. */
  readonly dx: number;
  readonly rot: number;
}

/** A stamp on a square. `fresh` plays the stamping animation once. */
export interface CardMark {
  readonly index: number;
  readonly mark: StampMark;
  readonly fresh: boolean;
}

const css = (url: string | null) => (url ? `url("${url}")` : 'none');

/**
 * One bingo card, drawn in millimetres so it prints at exactly the size the sheet planner gave
 * it. The card itself is plain CSS (no SVG files, clip-path, object-fit or color functions)
 * because the PDF is made by html2canvas. Only the play-screen marks layer uses SVG.
 */
let nextCardId = 0;

@Component({
  selector: 'app-bingo-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bingo-card.component.html',
  styleUrl: './bingo-card.component.scss',
  host: {
    '[attr.data-template]': 'design().template',
    '[style.width.mm]': 'width()',
    '[style.height.mm]': 'height()',
    '[style.--ink]': 'palette().ink',
    '[style.--paper]': 'palette().paper',
    '[style.--accent]': 'palette().accent',
    '[style.--ink-soft]': 'palette().inkSoft',
    '[style.--line]': 'palette().line',
    '[style.--accent-soft]': 'palette().accentSoft',
    '[style.--cell-bg]': 'palette().cellBg',
    '[style.--on-accent]': 'palette().onAccent',
    '[class.thud-a]': 'thud()?.id !== undefined && thud()!.id % 2 === 1',
    '[class.thud-b]': 'thud()?.id !== undefined && thud()!.id % 2 === 0',
    '[style.--thud-force]': 'thud()?.force ?? 1',
    '[style.--thud-dx]': 'thud()?.dx ?? 0',
    '[style.--thud-rot]': 'thud()?.rot ?? 0',
    '[style.--letter-d]': 'letterDiameter()',
    '[style.--letter-gap]': 'letterGap()',
  },
})
export class BingoCardComponent {
  /** Keeps each card's ink filters apart when two cards are on the page at once. */
  protected readonly uid = `stamp-ink-${nextCardId++}-`;

  readonly design = input.required<CardDesign>();
  readonly width = input.required<number>();
  readonly height = input.required<number>();
  /** 25 cells row by row, null for the free slot. */
  readonly cells = input.required<readonly (number | null)[]>();
  /** The printed serial, already grouped. */
  readonly serial = input.required<string>();
  readonly letters = input.required<readonly string[]>();
  readonly wordOf = input.required<(number: number) => string>();

  /** Stamps to draw over the squares (the play screen). */
  readonly marks = input<readonly CardMark[]>([]);
  /** Squares become buttons that report a tap. */
  readonly interactive = input(false);
  /** The latest blow: the paper jolts as the stamp lands, harder or softer each time. */
  readonly thud = input<Thud | null>(null);
  readonly cellTap = output<number>();

  protected readonly markedCells = computed(() => new Set(this.marks().map((m) => m.index)));
  protected readonly markViews = computed(() => {
    const { cell, gridX, gridY, letterRow } = this.metrics();
    return this.marks().map(({ index, mark, fresh }) => {
      const x = gridX + (index % GRID_SIZE) * cell + cell / 2;
      const y = gridY + letterRow + Math.floor(index / GRID_SIZE) * cell + cell / 2;
      return {
        index,
        fresh,
        icon: STAMP_ICONS[mark.icon] as { d: string; stroke?: boolean },
        color: STAMP_COLORS[mark.color],
        ink: mark.ink,
        seed: mark.seed,
        x,
        y,
        // Landed a little off centre, tilted and squashed: no two marks sit the same.
        pressX: x + mark.dx * cell,
        pressY: y + mark.dy * cell,
        transform: `translate(-50%, -50%) rotate(${mark.rot}deg) scale(${mark.sx}, ${mark.sy})`,
      };
    });
  });

  protected tap(index: number, event?: Event): void {
    if (!this.interactive()) return;
    event?.preventDefault();
    this.cellTap.emit(index);
  }

  protected cellLabel(cell: CellView): string {
    return cell.free ? this.design().freeText : `${cell.number} ${cell.word}`.trim();
  }

  protected readonly metrics = computed(() => cardMetrics(this.width(), this.height()));

  protected readonly qr = computed(() => qrBox(this.width(), this.height()));
  /** With a code the footer is sized to it; without one it is a single centred line. */
  protected readonly footerBox = computed(() => {
    if (this.design().qrEnabled) return this.qr();
    const { pad, footer } = this.metrics();
    return { side: pad, bottom: pad * 0.7, size: footer };
  });

  protected readonly qrBackground = computed(() => {
    const { colors, qrColors: choice, qrStyle, qrEnabled } = this.design();
    if (!qrEnabled) return 'none';
    const link = qrLink(APP_CONFIG.seo.siteUrl, this.serial());
    const code = qrColors(colors, choice);
    return css(qrImage(link, qrStyle, code, code.back === colors.paper) || null);
  });

  protected readonly palette = computed(() => {
    const { ink, paper, accent } = this.design().colors;
    return {
      ink,
      paper,
      accent,
      inkSoft: rgba(ink, 0.62),
      line: rgba(ink, 0.3),
      accentSoft: rgba(accent, 0.2),
      // Light paper gets whiter squares; dark paper barely lifts, so squares never look grey.
      cellBg: mixHex(paper, '#ffffff', isDark(paper) ? 0.04 : 0.55),
      onAccent: readableOn(accent),
    };
  });

  protected readonly cellViews = computed((): CellView[] => {
    const wordOf = this.wordOf();
    return this.cells().map((number, key) => ({
      key,
      number,
      word: number === null ? '' : wordOf(number),
      free: number === null,
    }));
  });

  protected readonly monogramAtTop = computed(() => this.design().monogramCorner.startsWith('top'));
  protected readonly monogramOnRight = computed(() =>
    this.design().monogramCorner.endsWith('right'),
  );
  protected readonly hasMonogram = computed(() => !!this.design().monogramImage);

  /** Square monogram box: the header's height, or the footer's for a bottom corner. */
  protected readonly monogramSize = computed(() => {
    const m = this.metrics();
    // A bottom corner may rise a little above the footer line, into the card's lower margin.
    return this.monogramAtTop() ? m.header * TOP_MONOGRAM_SHARE : m.footer * 1.5;
  });

  /** Room kept clear on the monogram's side, so the title centres in the space beside it. */
  protected readonly titleInset = computed(() =>
    this.hasMonogram() && this.monogramAtTop() ? monogramInset(this.width(), this.height()) : 0,
  );

  protected readonly insetLeft = computed(() => (this.monogramOnRight() ? 0 : this.titleInset()));
  protected readonly insetRight = computed(() => (this.monogramOnRight() ? this.titleInset() : 0));

  protected readonly titleStyle = computed(() => titleStyle(this.design()));
  protected readonly titleFont = computed(
    () => titleSize(this.design(), this.width(), this.height(), this.titleInset()).mm,
  );

  /** Round letter badges (Blush Wash): the circle's size and the room either side of it. */
  protected readonly letterDiameter = computed(
    () => `${(this.metrics().letterRow * 0.92).toFixed(3)}mm`,
  );
  protected readonly letterGap = computed(
    () =>
      `${Math.max(0, (this.metrics().cell - this.metrics().letterRow * 0.92) / 2).toFixed(3)}mm`,
  );

  protected readonly letterFont = computed(() => this.metrics().letterRow * 0.62);
  protected readonly numberFont = computed(() => {
    const cell = this.metrics().cell;
    return this.design().cellContent === 'number' ? cell * 0.44 : cell * 0.2;
  });
  protected readonly freeFont = computed(() => {
    const length = Math.max(4, this.design().freeText.length);
    return Math.min(this.metrics().cell * 0.24, (this.metrics().cell * 0.9) / (length * 0.6));
  });
  protected readonly footerFont = computed(() =>
    Math.max(1.9, Math.min(this.metrics().footer * 0.5, 3.2)),
  );

  /** Sized for the whole phrase, then shrunk until its longest single word fits across the square. */
  protected wordFont(word: string): number {
    const cell = this.metrics().cell;
    const length = word.length;
    const byPhrase = length <= 8 ? 0.2 : length <= 12 ? 0.17 : length <= 18 ? 0.145 : 0.125;
    const longest = Math.max(1, ...word.split(/\s+/).map((part) => part.length));
    const byWord = 0.8 / (longest * 0.54);
    return cell * Math.min(byPhrase, byWord);
  }

  protected readonly rowIndexes = Array.from({ length: GRID_SIZE }, (_, i) => i);
  protected readonly monogramBackground = computed(() => css(this.design().monogramImage));
  protected readonly watermarkBackground = computed(() => css(this.design().watermarkImage));
}
