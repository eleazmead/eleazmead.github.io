import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { DrawRecord } from '../../models/bingo.models';
import { BingoConfigService } from '../../services/bingo-config.service';
import { BingoGameService } from '../../services/bingo-game.service';
import { TranslatePipe } from '../../../shared/translate.pipe';
import { FLIGHT_MS, REDUCED_FADE_MS, findTarget, genieKeyframes } from './reveal-animator';

export const SCRIM_MS = 250;

/**
 * Dim, show the draw large, hold, then fly into the tile. It never takes pointer events, so the
 * controls (undo included) keep working underneath.
 */
@Component({
  selector: 'app-bingo-reveal-overlay',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    @if (view(); as item) {
      <div class="scrim" [class.leaving]="leaving()"></div>
      <div class="stage">
        <div #card class="card">
          @if (timerMs(); as duration) {
            <!-- Drains over the time left before the card dismisses itself. -->
            <span class="timer" [class.leaving]="leaving()">
              <span class="timer-fill" [style.animation-duration.ms]="duration"></span>
            </span>
          } @else if (!leaving()) {
            <p class="hint">
              {{
                (game.replaying() ? 'bingo.reveal.replayHint' : 'bingo.reveal.continueHint')
                  | translate
              }}
            </p>
          }
          <span class="ball">
            <span class="letter">{{ item.letter }}</span>
            <span class="number">{{ item.number }}</span>
          </span>
          <span #word class="word">{{ item.word }}</span>
          <!-- The MC clue is optional: nothing shows unless the config has text for it. -->
          @if (item.clue; as clue) {
            <span class="clue">{{ clue }}</span>
          }
        </div>
      </div>
    }
  `,
  styleUrl: './bingo-reveal-overlay.component.scss',
})
export class BingoRevealOverlayComponent {
  protected readonly game = inject(BingoGameService);
  private readonly config = inject(BingoConfigService);
  private readonly injector = inject(Injector);
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  private readonly word = viewChild<ElementRef<HTMLElement>>('word');

  protected readonly leaving = signal(false);
  /** How long the countdown bar drains for, or null when the card waits for Space. */
  protected readonly timerMs = signal<number | null>(null);
  protected readonly view = computed(() => {
    const record = this.game.reveal();
    return record ? this.config.word(record.number) : null;
  });

  private timer: ReturnType<typeof setTimeout> | null = null;
  private animation: Animation | null = null;
  /** The card is up and waiting for Space, so no timer is running. */
  private holding = false;

  constructor() {
    effect(() => {
      const record = this.game.reveal();
      untracked(() => this.play(record));
    });
    // Space (or Continue) releases a card that was waiting: send it to its tile.
    effect(() => {
      const waiting = this.game.waiting();
      const record = this.game.reveal();
      untracked(() => {
        if (!waiting && record && this.holding) {
          this.holding = false;
          this.fly(record);
        }
      });
    });
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  private play(record: DrawRecord | null): void {
    this.cancel();
    this.leaving.set(false);
    this.timerMs.set(null);
    this.holding = false;
    if (!record) return;
    const hold = this.game.holdMs();
    if (hold === null) {
      this.holding = true;
    } else {
      this.timerMs.set(SCRIM_MS + hold);
      this.timer = setTimeout(() => this.fly(record), SCRIM_MS + hold);
    }
    afterNextRender(() => this.fitWord(), { injector: this.injector });
  }

  private fly(record: DrawRecord): void {
    const card = this.card()?.nativeElement;
    if (!card || typeof card.animate !== 'function') {
      this.game.finishReveal(record);
      return;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const target = reduced ? null : findTarget(document, record.number);
    this.leaving.set(true);
    // The entry animation must not fight the flight.
    card.style.animation = 'none';
    this.animation = target
      ? card.animate(genieKeyframes(card.getBoundingClientRect(), target), {
          duration: FLIGHT_MS,
          easing: 'ease-in-out',
          fill: 'forwards',
        })
      : card.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: REDUCED_FADE_MS,
          fill: 'forwards',
        });
    this.animation.finished.then(
      () => this.game.finishReveal(record),
      () => undefined,
    );
  }

  /** Shrinks the word until the whole card fits its box: short words stay huge, long ones wrap. */
  private fitWord(): void {
    const word = this.word()?.nativeElement;
    const card = this.card()?.nativeElement;
    if (!word || !card) return;
    let size = Math.min(window.innerHeight * 0.3, window.innerWidth * 0.22);
    word.style.fontSize = `${size}px`;
    const overflows = () =>
      word.scrollWidth > word.clientWidth || card.scrollHeight > card.clientHeight + 1;
    while (size > 20 && overflows()) {
      size *= 0.94;
      word.style.fontSize = `${size}px`;
    }
  }

  private cancel(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.animation?.cancel();
    this.animation = null;
  }
}
