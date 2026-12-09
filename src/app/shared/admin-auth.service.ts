import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SheetsService } from './sheets.service';

const SESSION_KEY = 'eleazmead_admin';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export type LoginResult = 'ok' | 'denied' | 'network';

/** A login the backend can recognise again: sent with privileged calls instead of the password. */
export interface AdminSessionToken {
  readonly token: string;
  readonly expiresAt: number;
}

interface StoredSession {
  expiresAt: number;
  token?: string;
  tokenExpiresAt?: number;
}

/**
 * The one admin login, shared by /admin and /bingo/create. The password is checked on the
 * backend (SHA-256 sent, never the password); the browser keeps only an expiry and a signed
 * session token in sessionStorage, so closing the tab signs out.
 */
@Injectable({ providedIn: 'root' })
export class AdminAuthService {
  private readonly sheets = inject(SheetsService);

  readonly authenticated = signal(false);
  private tokenValue: AdminSessionToken | null = null;
  /** Kept in memory only: needed by the cache-clearing action after a fresh sign in. */
  private passwordHashValue = '';

  constructor() {
    this.restore();
  }

  get passwordHash(): string {
    return this.passwordHashValue;
  }

  /** The signed token, while it is still valid. Sessions saved before tokens existed have none. */
  sessionToken(): AdminSessionToken | null {
    const token = this.tokenValue;
    return token && token.expiresAt > Date.now() ? token : null;
  }

  async login(password: string): Promise<LoginResult> {
    const hash = await this.sha256(password);
    try {
      const response = await firstValueFrom(this.sheets.verifyAdminPassword(hash));
      if (!response.authorized) return 'denied';
      this.passwordHashValue = hash;
      this.tokenValue =
        response.token && response.expiresAt
          ? { token: response.token, expiresAt: response.expiresAt }
          : null;
      this.save();
      this.authenticated.set(true);
      return 'ok';
    } catch {
      return 'network';
    }
  }

  logout(): void {
    this.remove();
    this.tokenValue = null;
    this.passwordHashValue = '';
    this.authenticated.set(false);
  }

  private restore(): void {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return;
      const session = JSON.parse(raw) as StoredSession;
      if (session.expiresAt > Date.now()) {
        if (session.token && session.tokenExpiresAt) {
          this.tokenValue = { token: session.token, expiresAt: session.tokenExpiresAt };
        }
        this.authenticated.set(true);
        return;
      }
      this.remove();
    } catch {
      this.remove();
    }
  }

  private save(): void {
    const session: StoredSession = { expiresAt: Date.now() + SESSION_TTL_MS };
    if (this.tokenValue) {
      session.token = this.tokenValue.token;
      session.tokenExpiresAt = this.tokenValue.expiresAt;
    }
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      // Blocked storage only means a refresh signs out again.
    }
  }

  private remove(): void {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Nothing stored, nothing to remove.
    }
  }

  private async sha256(message: string): Promise<string> {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(message));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
}
