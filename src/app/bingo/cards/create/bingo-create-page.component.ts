import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AdminAuthService } from '../../../shared/admin-auth.service';
import { AdminLoginComponent } from '../../../shared/admin-login/admin-login.component';
import { TranslatePipe } from '../../../shared/translate.pipe';
import { BINGO_CONFIG } from '../../config/bingo-config';
import { BingoCardWizardComponent } from './bingo-card-wizard.component';

/**
 * The /bingo/create route: the shared admin password gate in front of the card wizard. An older
 * session without a signed token (from before this tool existed) is asked to sign in again,
 * because the token is what lets the backend issue serials.
 */
@Component({
  selector: 'app-bingo-create-page',
  imports: [AdminLoginComponent, BingoCardWizardComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!auth.authenticated()) {
      <div class="gate">
        <app-admin-login titleKey="bingoCards.loginTitle" />
      </div>
    } @else if (!auth.sessionToken()) {
      <div class="gate" role="alert">
        <p>{{ 'bingoCards.errors.no-token' | translate }}</p>
        <button type="button" class="gate__btn" (click)="auth.logout()">
          {{ 'bingoCards.errors.signOut' | translate }}
        </button>
      </div>
    } @else if (!configOk) {
      <div class="gate" role="alert">
        <p>{{ 'bingoCards.errors.config' | translate }}</p>
      </div>
    } @else {
      <app-bingo-card-wizard />
    }
  `,
  styles: `
    :host {
      display: block;
      min-height: 100vh;
      background: #0f0f0f;
      color: #e8e8e8;
      font-family: 'Jost', sans-serif;
    }

    .gate {
      padding: 2rem 1.5rem;
    }

    .gate__btn {
      margin-top: 1rem;
      padding: 0.6rem 1.2rem;
      border: 1px solid #555;
      border-radius: 4px;
      background: transparent;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }

    @media print {
      :host {
        min-height: 0;
        background: #ffffff;
      }
    }
  `,
})
export class BingoCreatePageComponent {
  protected readonly auth = inject(AdminAuthService);
  protected readonly configOk = inject(BINGO_CONFIG).ok;
}
