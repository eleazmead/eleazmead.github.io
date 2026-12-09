import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Type, computed, inject } from '@angular/core';
import { BingoLayoutId, ColumnView } from '../../models/bingo.models';
import { BingoConfigService } from '../../services/bingo-config.service';
import { BingoGameService } from '../../services/bingo-game.service';
import { BingoStateService } from '../../services/bingo-state.service';
import { TranslatePipe } from '../../../shared/translate.pipe';
import {
  BingoBallsLayoutComponent,
  BingoMysteryLayoutComponent,
  BingoRowsLayoutComponent,
  BingoStoryLayoutComponent,
  BingoToteLayoutComponent,
} from '../layouts/bingo-layouts';

/** Add a layout here (and its id in the models) to offer another one. */
export const LAYOUT_COMPONENTS: Record<BingoLayoutId, Type<unknown>> = {
  tote: BingoToteLayoutComponent,
  rows: BingoRowsLayoutComponent,
  mystery: BingoMysteryLayoutComponent,
  story: BingoStoryLayoutComponent,
  balls: BingoBallsLayoutComponent,
};

@Component({
  selector: 'app-bingo-board',
  imports: [NgComponentOutlet, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="board" [attr.aria-label]="'bingo.boardLabel' | translate">
      <ng-container *ngComponentOutlet="layout(); inputs: { columns: columns() }" />
    </section>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
      min-height: 0;
      overflow: auto;
    }
    .board {
      height: 100%;
      padding: 4px;
    }
    @media (max-width: 899px) {
      :host {
        overflow-y: visible;
      }
      .board {
        height: auto;
      }
    }
  `,
})
export class BingoBoardComponent {
  private readonly config = inject(BingoConfigService);
  private readonly state = inject(BingoStateService);
  private readonly game = inject(BingoGameService);

  protected readonly layout = computed(() => LAYOUT_COMPONENTS[this.state.settings().layout]);

  protected readonly columns = computed<ColumnView[]>(() => {
    const { columns, words } = this.config.config();
    const landed = this.game.landedDraws();
    const seqs = new Map(landed.map((d) => [d.number, d.seq]));
    const latest = landed.at(-1)?.number;
    const pulse = this.game.pulse();
    return columns.map((column) => ({
      letter: column.letter,
      theme: column.theme,
      tiles: words
        .filter((w) => w.letter === column.letter)
        .map((w) => ({
          number: w.number,
          letter: w.letter,
          word: w.word,
          state: w.number === latest ? 'latest' : seqs.has(w.number) ? 'drawn' : 'undrawn',
          seq: seqs.get(w.number) ?? null,
          pulsing: pulse === w.number,
        })),
    }));
  });
}
