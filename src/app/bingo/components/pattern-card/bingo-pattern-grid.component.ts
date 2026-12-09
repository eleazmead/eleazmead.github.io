import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { patternById } from '../../data/bingo-patterns';
import { BingoPatternId } from '../../models/bingo.models';
import { TranslationService } from '../../../shared/translation.service';

/** Decorative 5x5 diagram. The surrounding control carries the pattern name. */
@Component({
  selector: 'app-bingo-pattern-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    @for (cell of cells(); track $index) {
      <span class="cell" [class.on]="cell.on" [class.free]="cell.free">{{
        cell.free ? freeLabel() : ''
      }}</span>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      grid-template-rows: repeat(5, minmax(0, 1fr));
      gap: 6%;
      width: 100%;
      aspect-ratio: 1;
      container-type: inline-size;
    }
    .cell {
      display: flex;
      min-height: 0;
      overflow: hidden;
      align-items: center;
      justify-content: center;
      line-height: 1;
      border: 1px solid var(--bingo-border);
      border-radius: 18%;
      background: var(--bingo-surface-2);
      color: var(--bingo-text);
      font-size: 10cqw;
      font-weight: 500;
    }
    .on {
      border-color: var(--bingo-accent-pink);
      background: var(--bingo-accent-pink);
      color: var(--bingo-on-accent);
    }
    .free:not(.on) {
      border-style: dashed;
    }
  `,
})
export class BingoPatternGridComponent {
  private readonly translations = inject(TranslationService);
  readonly pattern = input.required<BingoPatternId>();
  readonly frame = input(0);

  protected freeLabel(): string {
    return this.translations.t('bingo.free');
  }

  protected readonly cells = computed(() => {
    const { frames, free } = patternById(this.pattern());
    const on = new Set(frames[this.frame() % frames.length].map(([r, c]) => r * 5 + c));
    return Array.from({ length: 25 }, (_, i) => ({
      on: on.has(i),
      free: i === free[0] * 5 + free[1],
    }));
  });
}
