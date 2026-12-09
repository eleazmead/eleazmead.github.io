import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { BINGO_CONFIG } from '../config/bingo-config';
import { TranslatePipe } from '../../shared/translate.pipe';
import { BingoShellComponent } from './bingo-shell.component';

/** Validates the bundled config first: an invalid file never starts a game. */
@Component({
  selector: 'app-bingo-page',
  imports: [BingoShellComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (result.ok) {
      <app-bingo-shell />
    } @else {
      <div class="error" role="main">
        <h1>{{ 'bingo.error.title' | translate }}</h1>
        <p>{{ 'bingo.error.intro' | translate }}</p>
        <table>
          <thead>
            <tr>
              <th scope="col">{{ 'bingo.error.number' | translate }}</th>
              <th scope="col">{{ 'bingo.error.field' | translate }}</th>
              <th scope="col">{{ 'bingo.error.problem' | translate }}</th>
            </tr>
          </thead>
          <tbody>
            @for (problem of result.errors; track $index) {
              <tr>
                <td>{{ problem.number ?? '-' }}</td>
                <td>{{ problem.field }}</td>
                <td>{{ problem.message }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
  `,
  styles: `
    .error {
      position: fixed;
      inset: 0;
      z-index: 1;
      overflow: auto;
      padding: 2rem 1rem;
      background: var(--bingo-bg);
      color: var(--bingo-text);
    }
    h1 {
      font-family: var(--font-display);
      margin-bottom: 0.5rem;
    }
    table {
      width: 100%;
      margin-top: 1rem;
      border-collapse: collapse;
    }
    th,
    td {
      padding: 0.4rem 0.6rem;
      border: 1px solid var(--bingo-border);
      text-align: left;
    }
  `,
})
export class BingoPageComponent {
  protected readonly result = inject(BINGO_CONFIG);
}
