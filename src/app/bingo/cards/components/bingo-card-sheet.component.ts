import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CardDesign, RenderedCard } from '../design/card-design';
import { SheetPlan } from '../layout/sheet-layout';
import { BingoCardComponent } from './bingo-card.component';

/** One sheet of paper: its cards in their slots and the cut guides between them. */
@Component({
  selector: 'app-bingo-card-sheet',
  imports: [BingoCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bingo-card-sheet.component.html',
  styleUrl: './bingo-card-sheet.component.scss',
  host: {
    '[style.width.mm]': 'plan().pageWidth',
    '[style.height.mm]': 'plan().pageHeight',
  },
})
export class BingoCardSheetComponent {
  readonly plan = input.required<SheetPlan>();
  readonly design = input.required<CardDesign>();
  /** The cards on this sheet, at most one per slot. */
  readonly cards = input.required<readonly RenderedCard[]>();
  readonly letters = input.required<readonly string[]>();
  readonly wordOf = input.required<(number: number) => string>();

  protected readonly placed = computed(() =>
    this.cards().map((card, index) => ({ card, rect: this.plan().cardRects[index] })),
  );
}
