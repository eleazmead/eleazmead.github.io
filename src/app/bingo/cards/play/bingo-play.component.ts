import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '../../../shared/translate.pipe';
import { BingoCardComponent, CardMark, Thud } from '../components/bingo-card.component';
import { BingoScaledComponent } from '../components/bingo-scaled.component';
import { CardDesign } from '../design/card-design';
import { cardMetrics } from '../design/card-metrics';
import { GRID_SIZE } from '../serial/bingo-serial';
import { EMPTY_PLAY, PlayState, loadPlay, loadPrefs, savePlay, savePrefs } from './play-storage';
import {
  STAMP_COLORS,
  STAMP_COLOR_IDS,
  STAMP_ICONS,
  STAMP_ICON_IDS,
  StampColorId,
  StampIconId,
  makeMark,
} from './stamp-data';

const PX_PER_MM = 96 / 25.4;

/**
 * A stamp never lands the same twice: roughly a third are mild, under half are normal and the
 * rest hit hard, and each one jerks the paper a different way.
 */
function randomBlow(id: number): Thud {
  const roll = Math.random();
  const force =
    roll < 0.3
      ? 0.4 + Math.random() * 0.3
      : roll < 0.75
        ? 0.9 + Math.random() * 0.3
        : 1.5 + Math.random() * 0.7;
  return { id, force, dx: (Math.random() - 0.5) * 0.7, rot: (Math.random() - 0.5) * 0.7 };
}
const MAX_CARD_SCALE = 2;
/** How long the stamping animation plays before the square settles. */
const STAMP_ANIMATION_MS = 1500;
/** When the stamp touches the paper, matching the animation in the card's styles. */
const CONTACT_MS = 420;
/** The modal's exit animation, matching the styles. */
const MODAL_LEAVE_MS = 220;
/** The card's flight between the page and the game, and the fade when there is no flight. */
const FLIGHT_MS = 560;
const FADE_MS = 260;
/** Phones: how long the stamp menus stay after a choice before folding away. */
const FOLD_AFTER_PICK_MS = 900;
/** After a full slide: how long the tick shows before the card is cleared. */
const FINISH_HOLD_MS = 520;
/** The whole shredding sequence: comb, falling strips, new paper (matches the styles). */
const SHRED_MS = 3850;
const STRIP_COUNT = 22;

/** One vertical strip of the old card, with its own fall. */
interface ShredPiece {
  readonly i: number;
  readonly clip: string;
  readonly origin: string;
  /** Only the stamps that reach this strip, so each copy stays light. */
  readonly marks: readonly CardMark[];
  readonly stagger: number;
  readonly fall: number;
  readonly drift: number;
  readonly spin: number;
}

function buildShred(marks: readonly CardMark[]): ShredPiece[] {
  const { gridX, cell } = cardMetrics(100, 130);
  return Array.from({ length: STRIP_COUNT }, (_, i) => {
    const from = i / STRIP_COUNT;
    const to = (i + 1) / STRIP_COUNT;
    const mine = marks.filter(({ index, mark }) => {
      const x = (gridX + (index % GRID_SIZE) * cell + cell / 2 + mark.dx * cell) / 100;
      const reach = (cell * 0.6) / 100;
      return x + reach > from && x - reach < to;
    });
    // Strips overlap by a hair so no seam shows before the cut.
    const left = Math.max(0, from * 100 - 0.15);
    const right = Math.max(0, 100 - to * 100 - 0.15);
    return {
      i,
      clip: `inset(0 ${right}% 0 ${left}%)`,
      origin: `${(from + to) * 50}% 50%`,
      marks: mine,
      stagger: Math.random() * 0.25,
      fall: 0.7 + Math.random() * 0.3,
      drift: (Math.random() - 0.5) * 28,
      spin: (Math.random() - 0.5) * 28,
    };
  });
}

/** The comb's outline: one tooth over each strip. */
const COMB_CLIP = (() => {
  const pts = ['0 34%'];
  for (let k = 0; k < STRIP_COUNT; k++) {
    const a = (k / STRIP_COUNT) * 100;
    const w = 100 / STRIP_COUNT;
    pts.push(`${a + w * 0.16}% 0`, `${a + w * 0.84}% 0`, `${a + w}% 34%`);
  }
  pts.push('100% 100%', '0 100%');
  return `polygon(${pts.join(',')})`;
})();
/** The slider must reach this share of its length to count as confirmed. */
const CONFIRM_AT = 97;

/**
 * The virtual game: the card in the middle, stamps to choose from at the side, and a tap on a
 * square presses one there. Only the latest stamp can be taken back. Stamps are saved on this
 * device per card, and resetting needs a slide to confirm.
 */
@Component({
  selector: 'app-bingo-play',
  imports: [TranslatePipe, BingoCardComponent, BingoScaledComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bingo-play.component.html',
  styleUrl: './bingo-play.component.scss',
  host: { '(document:keydown.escape)': 'escape()' },
})
export class BingoPlayComponent implements OnInit {
  readonly design = input.required<CardDesign>();
  readonly cells = input.required<readonly (number | null)[]>();
  readonly serial = input.required<string>();
  readonly letters = input.required<readonly string[]>();
  readonly wordOf = input.required<(number: number) => string>();
  /** Where the card sits on the page behind, so it can fly out of there and back. */
  readonly originRect = input<() => DOMRect | null>(() => null);
  /** The card has left its place on the page: that copy can be hidden. */
  readonly lifted = output<void>();
  readonly closed = output<void>();
  protected readonly phase = signal<'opening' | 'flying' | 'open' | 'closing'>('opening');

  protected readonly iconIds = STAMP_ICON_IDS;
  protected readonly colorIds = STAMP_COLOR_IDS;
  protected readonly icons = STAMP_ICONS as Record<StampIconId, { d: string; stroke?: boolean }>;
  protected readonly colors = STAMP_COLORS;

  protected readonly icon = signal<StampIconId>('heart');
  protected readonly color = signal<StampColorId>('red');
  protected readonly state = signal<PlayState>(EMPTY_PLAY);
  /** The square whose stamping animation is playing. */
  private readonly fresh = signal<number | null>(null);
  protected readonly thud = signal<Thud | null>(null);
  private blows = 0;
  private freshTimer: ReturnType<typeof setTimeout> | undefined;

  /** Phones: whether the stamp menus are showing. They fold away so the card has the room. */
  protected readonly stampsOpen = signal(false);
  private foldTimer: ReturnType<typeof setTimeout> | undefined;
  protected readonly confirming = signal(false);
  protected readonly slide = signal(0);
  protected readonly dragging = signal(false);
  protected readonly slideRounded = computed(() => Math.round(this.slide()));
  /** The slide was completed: the reset is playing out. */
  protected readonly done = signal(false);
  protected readonly leaving = signal(false);
  /** The marked card is being shredded on top, while a clean card waits to drop in. */
  protected readonly shredding = signal(false);
  protected readonly shredPieces = signal<readonly ShredPiece[]>([]);
  protected readonly strips = STRIP_COUNT;
  protected readonly combClip = COMB_CLIP;
  private drag: { startX: number; startSlide: number; travel: number } | null = null;
  private readonly timers: ReturnType<typeof setTimeout>[] = [];

  protected readonly stampCount = computed(() => this.state().order.length);
  protected readonly canUndo = computed(() => this.state().undoable !== null);
  protected readonly cardMarks = computed((): CardMark[] => {
    const { marks, order } = this.state();
    return order.map((index) => ({ index, mark: marks[index], fresh: this.fresh() === index }));
  });

  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');
  private readonly cardBox = viewChild('cardBox', { read: ElementRef });
  private readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('closeButton');
  private readonly stageSize = signal({ width: window.innerWidth, height: window.innerHeight });
  protected readonly cardPx = computed(() => ({
    w: 100 * PX_PER_MM * this.cardScale(),
    h: 130 * PX_PER_MM * this.cardScale(),
  }));
  protected readonly cardScale = computed(() => {
    const { width, height } = this.stageSize();
    return Math.max(
      0.3,
      Math.min(MAX_CARD_SCALE, width / (100 * PX_PER_MM), height / (130 * PX_PER_MM)),
    );
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.closeButton()?.nativeElement.focus();
      const box = this.stage()?.nativeElement;
      if (!box || typeof ResizeObserver === 'undefined') {
        this.phase.set('open');
        this.lifted.emit();
        return;
      }
      const measure = () => {
        const { paddingLeft, paddingRight, paddingTop, paddingBottom } = getComputedStyle(box);
        this.stageSize.set({
          width: box.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight),
          height: box.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom),
        });
      };
      const observer = new ResizeObserver(measure);
      observer.observe(box);
      measure();
      destroyRef.onDestroy(() => observer.disconnect());
      void this.flyIn();
    });
    // The page behind must not scroll while the game is open.
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    destroyRef.onDestroy(() => {
      document.body.style.overflow = previous;
      clearTimeout(this.freshTimer);
      clearTimeout(this.foldTimer);
      this.timers.forEach(clearTimeout);
    });
  }

  ngOnInit(): void {
    const prefs = loadPrefs();
    this.icon.set(prefs.icon);
    this.color.set(prefs.color);
    this.state.set(loadPlay(this.serial()));
  }

  protected escape(): void {
    if (this.confirming()) this.cancelReset();
    else this.requestClose();
  }

  /** The card flies back to its place on the page, and the stamps panel slides away. */
  protected async requestClose(): Promise<void> {
    if (this.phase() !== 'open') return;
    this.phase.set('closing');
    const flown = await this.fly(false);
    if (!flown) await new Promise((resolve) => setTimeout(resolve, FADE_MS));
    this.closed.emit();
  }

  /** Waits for the card to take its final place, then flies it in from where it was. */
  private async flyIn(): Promise<void> {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    const flown = this.fly(true);
    this.lifted.emit();
    this.phase.set('flying');
    await flown;
    this.phase.set('open');
  }

  /** FLIP flight between the card's place on the page and in the game. False if it did not fly. */
  private async fly(opening: boolean): Promise<boolean> {
    const target = this.cardBox()?.nativeElement as HTMLElement | undefined;
    const from = this.originRect()();
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!target || !from || reduced || !from.width) return false;
    const to = target.getBoundingClientRect();
    const away = `translate(${from.left + from.width / 2 - (to.left + to.width / 2)}px, ${
      from.top + from.height / 2 - (to.top + to.height / 2)
    }px) scale(${from.width / to.width})`;
    const frames = opening
      ? [{ transform: away }, { transform: 'none' }]
      : [{ transform: 'none' }, { transform: away }];
    const flight = target.animate(frames, {
      duration: FLIGHT_MS,
      easing: opening ? 'cubic-bezier(0.2, 0.85, 0.25, 1)' : 'cubic-bezier(0.5, 0, 0.2, 1)',
      fill: 'both',
    });
    await flight.finished.catch(() => undefined);
    // A finished opening flight is released; a closing one is left in place until the page swaps.
    if (opening) flight.cancel();
    return true;
  }

  protected pick(icon: StampIconId, color: StampColorId): void {
    this.icon.set(icon);
    this.color.set(color);
    savePrefs({ icon, color });
    // Fold away after a short look at the choice.
    clearTimeout(this.foldTimer);
    this.foldTimer = setTimeout(() => this.stampsOpen.set(false), FOLD_AFTER_PICK_MS);
  }

  protected toggleStamps(): void {
    clearTimeout(this.foldTimer);
    this.stampsOpen.update((open) => !open);
  }

  protected tap(index: number): void {
    if (this.confirming() || this.shredding() || this.phase() !== 'open') return;
    clearTimeout(this.foldTimer);
    this.stampsOpen.set(false);
    const { marks, order, undoable } = this.state();
    if (marks[index]) {
      // Only the latest stamp can be lifted; earlier ones are final.
      if (index === undoable) this.undo();
      return;
    }
    this.commit({
      marks: { ...marks, [index]: makeMark(this.icon(), this.color()) },
      order: [...order, index],
      undoable: index,
    });
    this.fresh.set(index);
    clearTimeout(this.freshTimer);
    this.freshTimer = setTimeout(() => this.fresh.set(null), STAMP_ANIMATION_MS);
    const blow = randomBlow(++this.blows);
    this.thud.set(blow);
    // The buzz lands with the stamp, not with the tap, and is firmer for a harder blow.
    this.later(CONTACT_MS, () => navigator.vibrate?.(Math.round(9 + blow.force * 9)));
  }

  /** Takes back the latest stamp, once. Nothing earlier can be undone. */
  protected undo(): void {
    const { marks, order, undoable } = this.state();
    if (undoable === null) return;
    const { [undoable]: _lifted, ...rest } = marks;
    this.commit({ marks: rest, order: order.filter((i) => i !== undoable), undoable: null });
  }

  private commit(state: PlayState): void {
    this.state.set(state);
    savePlay(this.serial(), state);
  }

  // ---- reset: a slide to confirm, so a stray tap never wipes the card ----
  protected askReset(): void {
    this.slide.set(0);
    this.done.set(false);
    this.leaving.set(false);
    this.confirming.set(true);
  }

  /** Closes the modal with its exit animation. Ignored once the reset is under way. */
  protected cancelReset(): void {
    if (this.done() || this.leaving()) return;
    this.leaving.set(true);
    this.later(MODAL_LEAVE_MS, () => {
      this.confirming.set(false);
      this.leaving.set(false);
      this.slide.set(0);
    });
  }

  protected slideStart(event: PointerEvent, track: HTMLElement): void {
    if (this.done() || event.button > 0) return;
    const thumb = event.currentTarget as HTMLElement;
    thumb.setPointerCapture(event.pointerId);
    this.drag = {
      startX: event.clientX,
      startSlide: this.slide(),
      travel: Math.max(1, track.clientWidth - thumb.offsetWidth),
    };
    this.dragging.set(true);
  }

  protected slideMove(event: PointerEvent): void {
    if (!this.drag) return;
    const { startX, startSlide, travel } = this.drag;
    const value = startSlide + ((event.clientX - startX) / travel) * 100;
    this.slide.set(Math.min(100, Math.max(0, value)));
  }

  /** Released: a full slide confirms; anything less glides back to the start. */
  protected slideEnd(): void {
    if (!this.drag) return;
    this.drag = null;
    this.dragging.set(false);
    if (this.slide() >= CONFIRM_AT) this.finishReset();
    else this.slide.set(0);
  }

  protected slideKey(event: KeyboardEvent): void {
    if (this.done()) return;
    const step = { ArrowRight: 20, ArrowUp: 20, ArrowLeft: -20, ArrowDown: -20 }[event.key];
    if (step === undefined && event.key !== 'End' && event.key !== 'Home') return;
    event.preventDefault();
    const next =
      event.key === 'End'
        ? 100
        : event.key === 'Home'
          ? 0
          : Math.min(100, Math.max(0, this.slide() + (step ?? 0)));
    this.slide.set(next);
    if (next >= CONFIRM_AT) this.finishReset();
  }

  /** The old card is shredded on top while the real one is cleared and dropped in anew. */
  private finishReset(): void {
    this.done.set(true);
    this.slide.set(100);
    navigator.vibrate?.([18, 40, 26]);
    this.later(FINISH_HOLD_MS, () => {
      this.shredPieces.set(buildShred(this.cardMarks().map((mark) => ({ ...mark, fresh: false }))));
      this.shredding.set(true);
      this.commit(EMPTY_PLAY);
      this.fresh.set(null);
      this.leaving.set(true);
      navigator.vibrate?.([60, 30, 60, 30, 60, 30, 60, 30, 60, 30, 60]);
    });
    this.later(FINISH_HOLD_MS + MODAL_LEAVE_MS, () => {
      this.confirming.set(false);
      this.leaving.set(false);
      this.done.set(false);
      this.slide.set(0);
    });
    this.later(FINISH_HOLD_MS + SHRED_MS, () => {
      this.shredding.set(false);
      this.shredPieces.set([]);
    });
  }

  private later(ms: number, work: () => void): void {
    this.timers.push(setTimeout(work, ms));
  }
}
