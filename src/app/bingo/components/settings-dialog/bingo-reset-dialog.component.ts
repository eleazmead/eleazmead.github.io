import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { BingoGameService } from '../../services/bingo-game.service';
import { TranslatePipe } from '../../../shared/translate.pipe';
import { TranslationService } from '../../../shared/translation.service';
import { BingoFillPipe } from '../bingo-fill';
import { BingoModalDirective } from './bingo-dialog.directive';

/** Reset needs a typed confirmation, so it cannot happen by accident. */
@Component({
  selector: 'app-bingo-reset-dialog',
  imports: [TranslatePipe, BingoFillPipe, BingoModalDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './bingo-dialog.scss',
  template: `
    <dialog appBingoModal aria-labelledby="bingo-reset-title" (close)="closed.emit()">
      <form (submit)="$event.preventDefault(); confirm()">
        <h2 id="bingo-reset-title">{{ 'bingo.reset' | translate }}</h2>
        <p>{{ 'bingo.resetDialog.body' | translate }}</p>
        <label>
          {{
            'bingo.resetDialog.typeToConfirm'
              | translate
              | bingoFill: ('bingo.resetDialog.confirmWord' | translate)
          }}
          <input
            #box
            type="text"
            autocomplete="off"
            autocapitalize="characters"
            (input)="typed.set(box.value)"
          />
        </label>
        <label class="check">
          <input #settings type="checkbox" (change)="alsoSettings.set(settings.checked)" />
          {{ 'bingo.resetDialog.alsoSettings' | translate }}
        </label>
        <div class="row">
          <button type="button" (click)="closed.emit()">
            {{ 'bingo.resetDialog.cancel' | translate }}
          </button>
          <button type="submit" class="primary" [disabled]="!matches()">
            {{ 'bingo.reset' | translate }}
          </button>
        </div>
      </form>
    </dialog>
  `,
})
export class BingoResetDialogComponent {
  private readonly game = inject(BingoGameService);
  private readonly translations = inject(TranslationService);

  readonly closed = output<void>();
  protected readonly typed = signal('');
  protected readonly alsoSettings = signal(false);

  protected matches(): boolean {
    const word = this.translations.t('bingo.resetDialog.confirmWord');
    return !!word && this.typed().trim().toUpperCase() === word.toUpperCase();
  }

  protected confirm(): void {
    if (!this.matches()) return;
    this.game.reset(this.alsoSettings());
    this.closed.emit();
  }
}
