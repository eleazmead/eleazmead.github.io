import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TileView } from '../../models/bingo.models';
import { BingoGameService } from '../../services/bingo-game.service';
import { TranslatePipe } from '../../../shared/translate.pipe';
import { BingoIconComponent } from '../bingo-icon.component';

/** card: wide row. stack: tall strip. flip: hidden word. ball and node: word under a disc. */
export type TileVariant = 'card' | 'stack' | 'flip' | 'ball' | 'node';

@Component({
  selector: 'app-bingo-tile',
  imports: [TranslatePipe, BingoIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'listitem',
    '[attr.data-bingo-tile]': 'tile().number',
    '[attr.data-state]': 'tile().state',
    '[attr.data-variant]': 'variant()',
    '[class.pulsing]': 'tile().pulsing',
    // A drawn tile can be clicked (or reached by keyboard) to show its card again.
    '[class.replayable]': 'drawn()',
    '[attr.tabindex]': 'drawn() ? 0 : null',
    '(click)': 'replay()',
    '(keydown.enter)': 'replayFromKey($event)',
    '[attr.title]': 'showWord() ? tile().word : null',
  },
  template: `
    @if (variant() === 'flip') {
      <span class="flip">
        <span class="face front" [attr.aria-hidden]="drawn()">
          <span class="number">{{ tile().number }}</span>
        </span>
        <span class="face back" [attr.aria-hidden]="!drawn()">
          @if (drawn()) {
            <span class="number">{{ tile().number }}</span>
            <span class="word">{{ tile().word }}</span>
            <app-bingo-icon class="check" name="check" />
          }
        </span>
      </span>
    } @else {
      <span class="disc">
        <span class="number">{{ tile().number }}</span>
        @if (drawn()) {
          <app-bingo-icon class="check" name="check" />
        }
      </span>
      @if (showWord()) {
        <span class="word">{{ tile().word }}</span>
      }
      @if (drawn() && variant() === 'card') {
        <span class="seq" aria-hidden="true">#{{ tile().seq }}</span>
      }
    }
    <span class="sr-only">{{ 'bingo.state.' + tile().state | translate }}</span>
  `,
  styleUrl: './bingo-tile.component.scss',
})
export class BingoTileComponent {
  readonly tile = input.required<TileView>();
  readonly variant = input.required<TileVariant>();
  private readonly game = inject(BingoGameService);

  protected readonly drawn = computed(() => this.tile().state !== 'undrawn');
  protected readonly showWord = computed(
    () => this.variant() === 'card' || this.variant() === 'stack' || this.drawn(),
  );

  protected replay(): void {
    if (this.drawn()) this.game.replay(this.tile().number);
  }

  protected replayFromKey(event: Event): void {
    // While a card is up, Enter belongs to the page, which releases it.
    if (!this.drawn() || this.game.waiting()) return;
    event.stopPropagation();
    this.replay();
  }
}
