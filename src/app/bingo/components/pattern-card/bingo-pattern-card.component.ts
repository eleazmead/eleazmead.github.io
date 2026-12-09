import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { BINGO_NUMBER_COUNT } from '../../models/bingo.models';
import { BingoGameService } from '../../services/bingo-game.service';
import { BingoStateService } from '../../services/bingo-state.service';
import { TranslatePipe } from '../../../shared/translate.pipe';
import { BingoFillPipe } from '../bingo-fill';
import { BingoPatternGridComponent } from './bingo-pattern-grid.component';

const FRAME_MS = 1200;

/** Target pattern and the drawn counter. */
@Component({
  selector: 'app-bingo-pattern-card',
  imports: [TranslatePipe, BingoFillPipe, BingoPatternGridComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card">
      <app-bingo-pattern-grid [pattern]="state.settings().pattern" [frame]="frame()" />
      <div class="text">
        <h2>{{ 'bingo.patterns.' + state.settings().pattern | translate }}</h2>
        <p>{{ 'bingo.patternCaption' | translate }}</p>
        <p class="counter">
          {{ 'bingo.counter' | translate | bingoFill: game.landedDraws().length : total }}
        </p>
        @if (state.complete() && !game.busy()) {
          <p class="complete">{{ 'bingo.complete' | translate | bingoFill: total }}</p>
        }
      </div>
    </div>
  `,
  styles: `
    .card {
      display: flex;
      align-items: center;
      gap: 0.9rem;
      padding: 0.8rem;
      border: 1px solid var(--bingo-border);
      border-radius: 12px;
      background: var(--bingo-surface);
    }
    app-bingo-pattern-grid {
      flex: none;
      width: clamp(5.5rem, 16vh, 9.5rem);
      animation: target 3s ease-in-out infinite;
    }
    h2 {
      margin: 0 0 0.2rem;
      font-family: var(--font-display);
      font-weight: 600;
      font-size: 1.5rem;
      line-height: 1.1;
    }
    p {
      margin: 0;
      color: var(--bingo-text-muted);
      font-size: 0.85rem;
      line-height: 1.3;
    }
    .counter,
    .complete {
      margin-top: 0.4rem;
      color: var(--bingo-accent-gold);
      font-size: 1.05rem;
      font-weight: 500;
    }
    @keyframes target {
      50% {
        transform: scale(1.04);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      app-bingo-pattern-grid {
        animation: none;
      }
    }
  `,
})
export class BingoPatternCardComponent {
  protected readonly state = inject(BingoStateService);
  protected readonly game = inject(BingoGameService);
  protected readonly total = BINGO_NUMBER_COUNT;
  protected readonly frame = signal(0);

  constructor() {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;
    const timer = setInterval(() => this.frame.update((f) => f + 1), FRAME_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
