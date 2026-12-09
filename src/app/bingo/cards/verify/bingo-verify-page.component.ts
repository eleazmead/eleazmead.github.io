import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { TranslatePipe } from '../../../shared/translate.pipe';
import { BINGO_CONFIG } from '../../config/bingo-config';
import { BingoConfigService } from '../../services/bingo-config.service';
import { BingoStorageService } from '../../services/bingo-storage.service';
import { BingoCardComponent, CardMark } from '../components/bingo-card.component';
import { BingoScaledComponent } from '../components/bingo-scaled.component';
import { BingoPlayComponent } from '../play/bingo-play.component';
import { loadPlay } from '../play/play-storage';
import { wireframeDesign } from '../design/card-design';
import {
  SerialParts,
  expandSerial,
  formatSerial,
  gridFromSerial,
  normalizeSerial,
  parseSerial,
} from '../serial/bingo-serial';
import { BingoSerialApiService } from '../services/bingo-serial-api.service';

type CheckState =
  | 'idle'
  | 'checking'
  | 'valid'
  | 'sample'
  | 'invalid'
  | 'unavailable'
  | 'malformed';

/**
 * /bingo/verify/test: a made-up card for trying the page and the game without issuing anything.
 * It never asks the backend, and it is labelled as a sample, never as a valid card.
 */
const SAMPLE_PARTS: SerialParts = { batch: 'SAMP', free: 12, seq: 1, mac: '00000000' };
const SAMPLE_WORD = 'TEST';

const CARD_MM = { width: 100, height: 130 };
const PX_PER_MM = 96 / 25.4;
const MAX_CARD_SCALE = 0.85;
/** The page's side padding (1.25rem each side) and its widest column (34rem), in px. */
const SIDE_PAD_PX = 40;
const COLUMN_PX = 544;

/**
 * /bingo/verify/{serial}: says whether a card serial was issued by this system, and shows the
 * card it belongs to so the printed numbers can be compared. Open to everyone: a serial alone
 * reveals nothing but its own card.
 */
@Component({
  selector: 'app-bingo-verify-page',
  imports: [TranslatePipe, BingoCardComponent, BingoScaledComponent, BingoPlayComponent],
  providers: [BingoStorageService, BingoConfigService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:resize)': 'measure()' },
  templateUrl: './bingo-verify-page.component.html',
  styleUrl: './bingo-verify-page.component.scss',
})
export class BingoVerifyPageComponent {
  private readonly api = inject(BingoSerialApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly configOk = inject(BINGO_CONFIG).ok;
  // Created only for a valid config: the service throws on an invalid one.
  private readonly words = this.configOk ? inject(BingoConfigService) : null;

  protected readonly cardSize = CARD_MM;
  private readonly viewportWidth = signal(window.innerWidth);
  /** Full size on a roomy screen, smaller when a phone leaves less width than the card needs. */
  protected readonly cardScale = computed(() =>
    Math.min(
      MAX_CARD_SCALE,
      (Math.min(this.viewportWidth(), COLUMN_PX) - SIDE_PAD_PX) / (CARD_MM.width * PX_PER_MM),
    ),
  );
  protected readonly playing = signal(false);
  /** The page's own card is hidden while its copy is flying about in the game. */
  protected readonly lifted = signal(false);
  private readonly previewCard = viewChild('previewCard', { read: ElementRef });
  protected readonly cardRect = () =>
    (this.previewCard()?.nativeElement as HTMLElement | undefined)?.getBoundingClientRect() ?? null;
  /** Bumped when the game closes, so the preview picks up the stamps just saved. */
  private readonly saved = signal(0);
  /** The stamps already on this card, shown on the preview. */
  protected readonly playedMarks = computed((): CardMark[] => {
    this.saved();
    if (!this.parts()) return [];
    const { marks, order } = loadPlay(this.serialText());
    return order.map((index) => ({ index, mark: marks[index], fresh: false }));
  });
  protected readonly input = signal('');
  protected readonly state = signal<CheckState>('idle');
  protected readonly parts = signal<SerialParts | null>(null);

  private readonly param = toSignal(
    this.route.paramMap.pipe(map((params) => expandSerial(params.get('serial') ?? ''))),
    { initialValue: '' },
  );

  protected readonly serialText = computed(() => {
    const parts = this.parts();
    return parts
      ? formatSerial(
          `EM${parts.batch}${this.freeChar(parts)}${String(parts.seq).padStart(4, '0')}${parts.mac}`,
        )
      : '';
  });

  protected readonly letters = computed(
    () => this.words?.config().columns.map((c) => c.letter) ?? [],
  );
  protected readonly wordOf = computed(() => {
    const words = this.words;
    return (number: number) => words?.word(number)?.word ?? '';
  });

  protected readonly design = computed(() => {
    const event = this.words?.config().event;
    return wireframeDesign(event?.title ?? '', event?.dateLabel ?? '');
  });

  protected readonly cells = computed(() => {
    const parts = this.parts();
    const columns = this.words?.config().columns;
    return parts && columns ? gridFromSerial(parts, columns).cells : [];
  });

  constructor() {
    effect(() => {
      const serial = this.param();
      untracked(() => {
        this.input.set(serial ? formatSerial(serial) : '');
        if (serial) void this.check(serial);
        else {
          this.state.set('idle');
          this.parts.set(null);
        }
      });
    });
  }

  protected closePlay(): void {
    this.playing.set(false);
    this.lifted.set(false);
    this.saved.update((n) => n + 1);
  }

  protected measure(): void {
    this.viewportWidth.set(window.innerWidth);
  }

  protected submit(): void {
    const normalized = normalizeSerial(this.input());
    if (!normalized) return;
    // The address is the card's own link, so it can be shared or scanned later.
    if (normalized === normalizeSerial(this.param())) void this.check(normalized);
    else void this.router.navigate(['/bingo/verify', normalized]);
  }

  private freeChar(parts: SerialParts): string {
    return '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[parts.free];
  }

  private async check(raw: string): Promise<void> {
    this.parts.set(null);
    if (normalizeSerial(raw) === SAMPLE_WORD) {
      this.input.set(SAMPLE_WORD);
      this.parts.set(SAMPLE_PARTS);
      this.state.set('sample');
      return;
    }
    const parts = parseSerial(raw);
    if (!parts) {
      this.state.set('malformed');
      return;
    }
    this.state.set('checking');
    const result = await this.api.verify(normalizeSerial(raw));
    // A newer check may have started while this one was waiting.
    if (normalizeSerial(this.input()) !== normalizeSerial(raw)) return;
    if (result === 'valid') this.parts.set(parts);
    this.state.set(result);
  }

  protected onInput(value: string): void {
    this.input.set(value);
  }
}
