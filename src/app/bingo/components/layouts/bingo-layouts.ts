import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ColumnView } from '../../models/bingo.models';
import { BingoTileComponent } from './bingo-tile.component';

// Every layout is a presentation component fed with the same column views.

@Component({
  selector: 'app-bingo-tote',
  imports: [BingoTileComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './bingo-layouts.scss',
  host: { class: 'tote' },
  template: `
    @for (column of columns(); track column.letter) {
      <section class="column" [style.--count]="column.tiles.length">
        <h2 class="letter">{{ column.letter }}</h2>
        <div class="list" role="list" [attr.aria-label]="column.letter">
          @for (tile of column.tiles; track tile.number) {
            <app-bingo-tile variant="card" [tile]="tile" />
          }
        </div>
      </section>
    }
  `,
})
export class BingoToteLayoutComponent {
  readonly columns = input.required<readonly ColumnView[]>();
}

@Component({
  selector: 'app-bingo-rows',
  imports: [BingoTileComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './bingo-layouts.scss',
  host: { class: 'rows' },
  template: `
    @for (column of columns(); track column.letter) {
      <section class="band" [style.--count]="column.tiles.length">
        <h2 class="letter">{{ column.letter }}</h2>
        <div class="list" role="list" [attr.aria-label]="column.letter">
          @for (tile of column.tiles; track tile.number) {
            <app-bingo-tile variant="stack" [tile]="tile" />
          }
        </div>
      </section>
    }
  `,
})
export class BingoRowsLayoutComponent {
  readonly columns = input.required<readonly ColumnView[]>();
}

@Component({
  selector: 'app-bingo-mystery',
  imports: [BingoTileComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './bingo-layouts.scss',
  host: { class: 'mystery' },
  template: `
    <div class="wall" role="list">
      @for (tile of tiles(); track tile.number) {
        <app-bingo-tile variant="flip" [tile]="tile" />
      }
    </div>
  `,
})
export class BingoMysteryLayoutComponent {
  readonly columns = input.required<readonly ColumnView[]>();
  protected readonly tiles = computed(() =>
    this.columns()
      .flatMap((c) => c.tiles)
      .sort((a, b) => a.number - b.number),
  );
}

/** Node tiles fill 74% of the track height and their disc is 36% of that. */
const NODE_RADIUS_PERCENT = (74 * 0.36) / 2;
const WAVE_PERCENT = 24;

@Component({
  selector: 'app-bingo-story',
  imports: [BingoTileComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './bingo-layouts.scss',
  host: { class: 'story' },
  template: `
    @for (chapter of chapters(); track chapter.letter) {
      <section class="chapter">
        <h2 class="chapter-title">
          <span class="letter">{{ chapter.letter }}</span> {{ chapter.theme }}
        </h2>
        <div class="track">
          <svg
            [attr.viewBox]="'0 0 ' + chapter.nodes.length + ' 100'"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path [attr.d]="chapter.path" vector-effect="non-scaling-stroke" />
          </svg>
          <div class="nodes" role="list" [attr.aria-label]="chapter.theme">
            @for (node of chapter.nodes; track node.tile.number) {
              <app-bingo-tile
                variant="node"
                [tile]="node.tile"
                [style.left.%]="node.left"
                [style.top.%]="node.top"
                [style.width.%]="100 / chapter.nodes.length"
              />
            }
          </div>
        </div>
      </section>
    }
  `,
})
export class BingoStoryLayoutComponent {
  readonly columns = input.required<readonly ColumnView[]>();

  protected readonly chapters = computed(() =>
    this.columns().map((column, chapterIndex) => {
      const count = column.tiles.length;
      // Odd chapters run right to left, so the path winds down the board.
      const reversed = chapterIndex % 2 === 1;
      const nodes = column.tiles.map((tile, i) => {
        const slot = reversed ? count - 1 - i : i;
        const phase = (i / Math.max(count - 1, 1)) * Math.PI * 3;
        const top = ((1 - Math.cos(phase)) / 2) * WAVE_PERCENT;
        return { tile, slot, top, left: (slot / count) * 100 };
      });
      const points = nodes
        .map((n) => ({ x: n.slot + 0.5, y: n.top + NODE_RADIUS_PERCENT }))
        .sort((a, b) => a.x - b.x);
      const path = points.reduce((d, p, i) => {
        if (i === 0) return `M0 ${p.y} L${p.x} ${p.y}`;
        const prev = points[i - 1];
        const mid = (prev.x + p.x) / 2;
        return `${d} C${mid} ${prev.y} ${mid} ${p.y} ${p.x} ${p.y}`;
      }, '');
      return {
        letter: column.letter,
        theme: column.theme,
        nodes,
        path: `${path} L${count} ${points.at(-1)!.y}`,
      };
    }),
  );
}

@Component({
  selector: 'app-bingo-balls',
  imports: [BingoTileComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './bingo-layouts.scss',
  host: { class: 'balls' },
  template: `
    @for (column of columns(); track column.letter) {
      <section class="band" [style.--count]="column.tiles.length">
        <h2 class="letter">{{ column.letter }}</h2>
        <div class="list" role="list" [attr.aria-label]="column.letter">
          @for (tile of column.tiles; track tile.number) {
            <app-bingo-tile variant="ball" [tile]="tile" />
          }
        </div>
      </section>
    }
  `,
})
export class BingoBallsLayoutComponent {
  readonly columns = input.required<readonly ColumnView[]>();
}
