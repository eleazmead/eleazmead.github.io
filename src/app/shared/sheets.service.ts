import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, from, map, switchMap, throwError, catchError, of, tap } from 'rxjs';
import { SHEETS_CONFIG } from '../config/sheets.config';
import { GuestRow, RsvpRawPayload, RsvpSubmission } from './models/guest.model';
import { buildEventString } from './utils/rsvp.utils';
import { nowSGT } from './utils/date.utils';

/** `token` and `expiresAt` let the admin tools prove a login to the backend without the password. */
export interface AdminVerifyResponse {
  authorized: boolean;
  token?: string;
  expiresAt?: number;
}

@Injectable({ providedIn: 'root' })
export class SheetsService {
  private http = inject(HttpClient);

  fetchGuestList(): Observable<GuestRow[]> {
    const body = JSON.stringify({ action: 'getGuestList' });
    return this.http
      .post<{ values: string[][] }>(SHEETS_CONFIG.gasWebAppUrl, body, {
        headers: { 'Content-Type': 'text/plain' },
      })
      .pipe(
        map((res) => {
          const rows = res.values ?? [];
          return rows.slice(1).map((row, i) => this.parseRow(row, i + 2));
        }),
      );
  }

  fetchGuestByHash(hash: string): Observable<GuestRow | null> {
    const prefetch = (
      window as Window & {
        __guestPrefetch__?: Promise<{ found: boolean; row?: string[]; rowIndex?: number } | null>;
      }
    ).__guestPrefetch__;
    if (prefetch) {
      delete (window as any).__guestPrefetch__;
      return from(prefetch).pipe(
        map((res) => (res?.found && res.row ? this.parseRow(res.row, res.rowIndex ?? 0) : null)),
        catchError(() => this.fetchGuestByHash(hash)),
        tap((guest) => {
          if (guest) this.trackAccess(guest);
        }),
      );
    }
    const body = JSON.stringify({ action: 'getGuestByHash', hash });
    return this.http
      .post<{
        found: boolean;
        row?: string[];
        rowIndex?: number;
      }>(SHEETS_CONFIG.gasWebAppUrl, body, { headers: { 'Content-Type': 'text/plain' } })
      .pipe(
        map((res) => {
          if (!res.found || !res.row) return null;
          return this.parseRow(res.row, res.rowIndex ?? 0);
        }),
        tap((guest) => {
          if (guest) this.trackAccess(guest);
        }),
      );
  }

  private trackAccess(guest: GuestRow): void {
    const lastAccessedAt = nowSGT();
    const userAgent = navigator.userAgent;
    this.http
      .get<{ ip: string }>('https://api64.ipify.org?format=json')
      .pipe(
        map((r) => r.ip),
        catchError(() => of('unknown')),
        switchMap((ip) => {
          const body = JSON.stringify({
            action: 'trackAccess',
            rowIndex: guest.rowIndex,
            name: guest.fullName,
            ipAddress: ip,
            lastAccessedAt,
            userAgent,
          });
          return this.http.post(SHEETS_CONFIG.gasWebAppUrl, body, {
            headers: { 'Content-Type': 'text/plain' },
          });
        }),
      )
      .subscribe();
  }

  submitRsvp(submission: RsvpSubmission): Observable<{ status: string }> {
    const payload = {
      action: 'updateRsvp',
      rowIndex: submission.rowIndex,
      rsvpRaw: JSON.stringify(
        submission.mergedRsvpRaw ?? { [submission.initiatorFullName]: submission.entries },
      ),
      rsvpBeefCount: submission.rsvpBeefCount,
      rsvpFishCount: submission.rsvpFishCount,
      rsvpTotal: submission.rsvpTotal,
      rsvpSubmittedAt: submission.rsvpSubmittedAt,
      rsvpSubmittedBy: submission.initiatorFullName,
      log: {
        id: crypto.randomUUID(),
        name: submission.initiatorFullName,
        fullName: submission.initiatorFullName,
        event: buildEventString(submission),
        count: submission.entries.filter((e) => e.RSVP).length,
        createdAt: submission.rsvpSubmittedAt,
      },
    };

    return this.http
      .post<{ status: string }>(SHEETS_CONFIG.gasWebAppUrl, JSON.stringify(payload), {
        headers: { 'Content-Type': 'text/plain' },
      })
      .pipe(
        switchMap((res) =>
          res.status === 'ok' ? [res] : throwError(() => new Error(res.status ?? 'unknown_error')),
        ),
      );
  }

  fetchRsvpDeadline(): Observable<{ deadline: string | null }> {
    const body = JSON.stringify({ action: 'getRsvpDeadline' });
    return this.http.post<{ deadline: string | null }>(SHEETS_CONFIG.gasWebAppUrl, body, {
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  verifyAdminPassword(passwordHash: string): Observable<AdminVerifyResponse> {
    const body = JSON.stringify({ action: 'verifyAdmin', passwordHash });
    return this.http.post<AdminVerifyResponse>(SHEETS_CONFIG.gasWebAppUrl, body, {
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  clearGasCache(passwordHash: string): Observable<{ status: string }> {
    const body = JSON.stringify({ action: 'clearCache', passwordHash });
    return this.http.post<{ status: string }>(SHEETS_CONFIG.gasWebAppUrl, body, {
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  private parseRow(row: unknown[], rowIndex: number): GuestRow {
    const cols = SHEETS_CONFIG.guestListColumns;
    const str = (v: unknown): string => (v == null ? '' : String(v));
    const rsvpRawStr = str(row[cols.rsvpRaw]);
    let rsvpRaw: RsvpRawPayload | null = null;
    if (rsvpRawStr.trim()) {
      try {
        rsvpRaw = JSON.parse(rsvpRawStr) as RsvpRawPayload;
      } catch {
        rsvpRaw = null;
      }
    }
    return {
      rowIndex,
      fullName: str(row[cols.fullName]),
      guest1Name: str(row[cols.guest1Name]),
      guest2Name: str(row[cols.guest2Name]),
      rsvpRaw,
      rsvpTotal: row[cols.rsvpTotal] ? Number(row[cols.rsvpTotal]) : null,
      rsvpBeefCount: row[cols.rsvpBeefCount] ? Number(row[cols.rsvpBeefCount]) : null,
      rsvpFishCount: row[cols.rsvpFishCount] ? Number(row[cols.rsvpFishCount]) : null,
      rsvpSubmittedAt: row[cols.rsvpSubmittedAt] != null ? str(row[cols.rsvpSubmittedAt]) : null,
      rsvpSubmittedBy: row[cols.rsvpSubmittedBy] != null ? str(row[cols.rsvpSubmittedBy]) : null,
      fullNameHashMd5: str(row[cols.fullNameHashMd5]),
      guest1FullNameHashMd5: str(row[cols.guest1FullNameHashMd5]),
      guest2FullNameHashMd5: str(row[cols.guest2FullNameHashMd5]),
      letterAddress: str(row[cols.letterAddress]),
      letterMessage: str(row[cols.letterMessage]),
      letterShowForAll: str(row[cols.letterShowForAll]),
      letterSignedBy: str(row[cols.letterSignedBy]),
      ipAddress: str(row[cols.ipAddress]),
      lastAccessedAt: str(row[cols.lastAccessedAt]),
      userAgent: str(row[cols.userAgent]),
      imageUrl: str(row[cols.imageUrl]).trim(),
      imageCaption: str(row[cols.imageCaption]).trim(),
      international: str(row[cols.international]).trim(),
    };
  }
}
