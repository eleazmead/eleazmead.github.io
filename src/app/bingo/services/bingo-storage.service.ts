import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { BingoDefaults, BingoStateV1 } from '../models/bingo.models';
import { createState, parseState } from './bingo-state.validation';
import { isRecord } from './guards';

const PREFIX = 'eleazmead.bingo.v1.';
export const STORAGE_KEYS = {
  state: `${PREFIX}state`,
  backup: `${PREFIX}state.bak`,
  tab: `${PREFIX}tab`,
  config: `${PREFIX}config`,
  corruptPrefix: `${PREFIX}corrupt.`,
} as const;

export const BINGO_LOCAL_STORAGE = new InjectionToken<Storage | null>('BINGO_LOCAL_STORAGE', {
  providedIn: 'root',
  factory: () => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  },
});

export type LoadStatus = 'fresh' | 'ok' | 'recovered' | 'corrupt-reset' | 'future' | 'unavailable';

export interface LoadResult {
  readonly state: BingoStateV1;
  readonly status: LoadStatus;
  /** The unreadable saved text, offered to the operator as a download. */
  readonly corruptRaw?: string;
}

export type SaveError = 'quota' | 'blocked' | 'unknown';
export interface SaveResult {
  readonly ok: boolean;
  readonly error?: SaveError;
}

export type ImportResult =
  | { readonly ok: true; readonly state: BingoStateV1; readonly configOverride: unknown }
  | { readonly ok: false; readonly errors: readonly string[] };

export interface Heartbeat {
  readonly id: string;
  readonly at: number;
  readonly takeover: boolean;
}

export type SaveStatus = 'saving' | 'saved' | 'unavailable';

const BACKUP_TYPE = 'eleazmead-bingo-backup';

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** The only code allowed to touch localStorage for the bingo page. */
@Injectable()
export class BingoStorageService {
  private readonly storage = inject(BINGO_LOCAL_STORAGE);
  /** Set when saved data must not be overwritten (written by a newer app version). */
  private readOnly = false;

  readonly status = signal<SaveStatus>('saved');

  isAvailable(): boolean {
    try {
      if (!this.storage) return false;
      this.storage.getItem(STORAGE_KEYS.state);
      return true;
    } catch {
      return false;
    }
  }

  load(defaults: BingoDefaults): LoadResult {
    this.readOnly = false;
    let primary: string | null;
    let backup: string | null;
    try {
      if (!this.storage) throw new Error('no storage');
      primary = this.storage.getItem(STORAGE_KEYS.state);
      backup = this.storage.getItem(STORAGE_KEYS.backup);
    } catch {
      this.status.set('unavailable');
      return { state: createState(defaults), status: 'unavailable' };
    }

    if (primary === null && backup === null) {
      return { state: createState(defaults), status: 'fresh' };
    }
    const first = primary === null ? null : parseState(parseJson(primary), defaults);
    if (first?.kind === 'ok') return { state: first.state, status: 'ok' };
    if (first?.kind === 'future') return this.future(defaults, primary!);

    const second = backup === null ? null : parseState(parseJson(backup), defaults);
    if (second?.kind === 'future') return this.future(defaults, backup!);

    const corruptRaw = primary ?? backup!;
    if (primary !== null && !this.preserveCorrupt(primary)) {
      // The raw copy could not be kept, so do not overwrite the only copy of it.
      this.readOnly = true;
      this.status.set('unavailable');
    }
    if (second?.kind === 'ok') {
      return {
        state: second.state,
        status: 'recovered',
        corruptRaw: primary === null ? undefined : corruptRaw,
      };
    }
    if (primary === null) this.preserveCorrupt(corruptRaw);
    return { state: createState(defaults), status: 'corrupt-reset', corruptRaw };
  }

  save(state: BingoStateV1): SaveResult {
    if (this.readOnly || !this.storage) {
      this.status.set('unavailable');
      return { ok: false, error: 'blocked' };
    }
    try {
      this.backUpCurrent(state);
      this.storage.setItem(STORAGE_KEYS.state, JSON.stringify(state));
      this.status.set('saved');
      return { ok: true };
    } catch (error) {
      this.status.set('unavailable');
      return { ok: false, error: this.classify(error) };
    }
  }

  exportJson(state: BingoStateV1): string {
    return JSON.stringify(
      { type: BACKUP_TYPE, state, configOverride: this.readOverride() },
      null,
      2,
    );
  }

  importJson(raw: string, defaults: BingoDefaults): ImportResult {
    const doc = parseJson(raw);
    if (!isRecord(doc)) return { ok: false, errors: ['not a JSON object'] };
    const wrapped = doc['type'] === BACKUP_TYPE;
    const result = parseState(wrapped ? doc['state'] : doc, defaults);
    if (result.kind === 'future') {
      return { ok: false, errors: ['made by a newer version of this page'] };
    }
    if (result.kind === 'invalid') return { ok: false, errors: result.errors };
    return {
      ok: true,
      state: result.state,
      configOverride: wrapped ? (doc['configOverride'] ?? null) : null,
    };
  }

  /** Removes only this page's keys. */
  clear(): void {
    this.readOnly = false;
    for (const key of this.ownKeys()) this.remove(key);
  }

  onExternalChange(
    defaults: () => BingoDefaults,
    callback: (state: BingoStateV1 | null) => void,
  ): () => void {
    return this.listen(STORAGE_KEYS.state, (value) => {
      if (value === null) {
        callback(null);
        return;
      }
      const result = parseState(parseJson(value), defaults());
      if (result.kind === 'ok') callback(result.state);
    });
  }

  readOverride(): unknown {
    const raw = this.read(STORAGE_KEYS.config);
    return raw === null ? null : (parseJson(raw) ?? null);
  }

  writeOverride(config: unknown): boolean {
    return this.write(STORAGE_KEYS.config, JSON.stringify(config));
  }

  removeOverride(): void {
    this.remove(STORAGE_KEYS.config);
  }

  onOverrideChange(callback: () => void): () => void {
    return this.listen(STORAGE_KEYS.config, () => callback());
  }

  readHeartbeat(): Heartbeat | null {
    const raw = this.read(STORAGE_KEYS.tab);
    const doc = raw === null ? null : parseJson(raw);
    if (!isRecord(doc) || typeof doc['id'] !== 'string' || typeof doc['at'] !== 'number') {
      return null;
    }
    return { id: doc['id'], at: doc['at'], takeover: doc['takeover'] === true };
  }

  writeHeartbeat(heartbeat: Heartbeat): void {
    this.write(STORAGE_KEYS.tab, JSON.stringify(heartbeat));
  }

  removeHeartbeat(): void {
    this.remove(STORAGE_KEYS.tab);
  }

  onHeartbeatChange(callback: () => void): () => void {
    return this.listen(STORAGE_KEYS.tab, () => callback());
  }

  private listen(key: string, handler: (value: string | null) => void): () => void {
    const listener = (event: StorageEvent) => {
      // A null key means another tab cleared all storage.
      if (event.key === key || event.key === null) handler(this.read(key));
    };
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  }

  /** Keeps the previous good value before the primary is replaced. */
  private backUpCurrent(next: BingoStateV1): void {
    try {
      const current = this.storage!.getItem(STORAGE_KEYS.state);
      if (current !== null && parseState(parseJson(current), next.settings).kind === 'ok') {
        this.storage!.setItem(STORAGE_KEYS.backup, current);
      }
    } catch {
      // A failed backup must never block the primary write.
    }
  }

  private future(defaults: BingoDefaults, raw: string): LoadResult {
    this.readOnly = true;
    this.status.set('unavailable');
    return { state: createState(defaults), status: 'future', corruptRaw: raw };
  }

  private preserveCorrupt(raw: string): boolean {
    for (const key of this.ownKeys()) {
      if (key.startsWith(STORAGE_KEYS.corruptPrefix)) this.remove(key);
    }
    return this.write(`${STORAGE_KEYS.corruptPrefix}${Date.now()}`, raw);
  }

  private ownKeys(): string[] {
    const fixed: string[] = [
      STORAGE_KEYS.state,
      STORAGE_KEYS.backup,
      STORAGE_KEYS.tab,
      STORAGE_KEYS.config,
    ];
    try {
      const all = Array.from({ length: this.storage?.length ?? 0 }, (_, i) => this.storage!.key(i));
      return [
        ...fixed,
        ...all.filter((k): k is string => !!k && k.startsWith(STORAGE_KEYS.corruptPrefix)),
      ];
    } catch {
      return fixed;
    }
  }

  private read(key: string): string | null {
    try {
      return this.storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  private write(key: string, value: string): boolean {
    try {
      if (!this.storage) return false;
      this.storage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  private remove(key: string): void {
    try {
      this.storage?.removeItem(key);
    } catch {
      // Blocked storage: nothing to remove.
    }
  }

  private classify(error: unknown): SaveError {
    const name = (error as { name?: string } | null)?.name;
    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') return 'quota';
    return name === 'SecurityError' ? 'blocked' : 'unknown';
  }
}
