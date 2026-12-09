import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SHEETS_CONFIG } from '../../../config/sheets.config';
import { AdminAuthService } from '../../../shared/admin-auth.service';
import { MAX_CARDS_PER_BATCH, parseSerial } from '../serial/bingo-serial';

export type IssueFailure = 'unauthorized' | 'bad-request' | 'unavailable' | 'invalid-response';
export type VerifyResult = 'valid' | 'invalid' | 'unavailable';

export class SerialIssueError extends Error {
  constructor(readonly reason: IssueFailure) {
    super(reason);
  }
}

export interface IssuedBatch {
  readonly batch: string;
  readonly serials: readonly string[];
}

export interface IssueResponse {
  status?: string;
  batch?: string;
  serials?: unknown;
}

/** Trusts nothing: every serial must parse, share one batch and free slot, and run 1..count. */
export function checkIssuedBatch(
  response: IssueResponse,
  count: number,
  free: number,
): IssuedBatch {
  const serials = response.serials;
  if (
    response.status !== 'ok' ||
    !response.batch ||
    !Array.isArray(serials) ||
    serials.length !== count ||
    count > MAX_CARDS_PER_BATCH
  ) {
    throw new SerialIssueError('invalid-response');
  }
  const list = serials.map(String);
  list.forEach((serial, index) => {
    const parts = parseSerial(serial);
    if (
      !parts ||
      parts.batch !== response.batch ||
      parts.free !== free ||
      parts.seq !== index + 1
    ) {
      throw new SerialIssueError('invalid-response');
    }
  });
  return { batch: response.batch, serials: list };
}

/**
 * Talks to the Apps Script backend, the only place that holds the serial secret. Issuing needs
 * an admin session token; verifying is open to anyone who has a serial.
 */
@Injectable({ providedIn: 'root' })
export class BingoSerialApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AdminAuthService);

  private post<T>(body: unknown): Promise<T> {
    return firstValueFrom(
      this.http.post<T>(SHEETS_CONFIG.gasWebAppUrl, JSON.stringify(body), {
        headers: { 'Content-Type': 'text/plain' },
      }),
    );
  }

  private get configured(): boolean {
    return SHEETS_CONFIG.gasWebAppUrl.startsWith('https://');
  }

  /** Asks the backend for `count` signed serials that all carry this free slot. */
  async issue(count: number, free: number): Promise<IssuedBatch> {
    if (!this.configured) throw new SerialIssueError('unavailable');
    const session = this.auth.sessionToken();
    if (!session) throw new SerialIssueError('unauthorized');
    let response: IssueResponse;
    try {
      response = await this.post<IssueResponse>({
        action: 'issueBingoSerials',
        token: session.token,
        expiresAt: session.expiresAt,
        count,
        free,
      });
    } catch {
      throw new SerialIssueError('unavailable');
    }
    if (response.status === 'unauthorized') throw new SerialIssueError('unauthorized');
    if (response.status === 'bad_request') throw new SerialIssueError('bad-request');
    return checkIssuedBatch(response, count, free);
  }

  /** True when the backend issued this exact serial. `unavailable` means it could not be asked. */
  async verify(serial: string): Promise<VerifyResult> {
    if (!this.configured) return 'unavailable';
    try {
      const response = await this.post<{ valid?: boolean }>({
        action: 'verifyBingoSerial',
        serial,
      });
      return response.valid === true ? 'valid' : 'invalid';
    } catch {
      return 'unavailable';
    }
  }
}
