import { Component, inject, input, output, signal } from '@angular/core';
import { AdminAuthService } from '../admin-auth.service';
import { TranslatePipe } from '../translate.pipe';
import { TranslationService } from '../translation.service';

/** The password gate for the admin tools. Signing in updates AdminAuthService for every page. */
@Component({
  selector: 'app-admin-login',
  imports: [TranslatePipe],
  templateUrl: './admin-login.component.html',
  styleUrl: './admin-login.component.scss',
})
export class AdminLoginComponent {
  private readonly auth = inject(AdminAuthService);
  private readonly ts = inject(TranslationService);

  /** i18n key of the heading, so each tool can name itself. */
  readonly titleKey = input('admin.loginTitle');
  readonly signedIn = output<void>();

  protected readonly password = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected onInput(value: string): void {
    this.password.set(value);
    this.error.set('');
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    const result = await this.auth.login(this.password());
    this.busy.set(false);
    if (result === 'ok') {
      this.password.set('');
      this.signedIn.emit();
    } else {
      this.error.set(
        this.ts.t(result === 'denied' ? 'admin.loginError' : 'admin.loginNetworkError'),
      );
    }
  }
}
