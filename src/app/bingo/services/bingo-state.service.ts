import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Subject } from 'rxjs';
import {
  BINGO_NUMBER_COUNT,
  BingoSettings,
  BingoStateV1,
  DrawMode,
  DrawRecord,
} from '../models/bingo.models';
import { BingoConfigService } from './bingo-config.service';
import { createState, defaultSettings, sanitizeSettings } from './bingo-state.validation';
import { BingoStorageService, LoadStatus } from './bingo-storage.service';
import { DrawOrderProvider, RandomProvider, ScriptedProvider } from './draw-engine';

const SETTINGS_DEBOUNCE_MS = 150;

/** Single source of truth. Components read signals and change state only through these methods. */
@Injectable()
export class BingoStateService {
  private readonly storage = inject(BingoStorageService);
  private readonly config = inject(BingoConfigService);
  private readonly random: DrawOrderProvider = new RandomProvider();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private redoRecord: DrawRecord | null = null;

  private readonly _state: ReturnType<typeof signal<BingoStateV1>>;
  private readonly _loadStatus = signal<LoadStatus>('fresh');
  private readonly _corruptRaw = signal<string | null>(null);
  private readonly _saveFailed = signal(false);

  /** Fires when another tab replaced the state. */
  readonly externalChange$ = new Subject<void>();

  readonly loadStatus = this._loadStatus.asReadonly();
  readonly corruptRaw = this._corruptRaw.asReadonly();
  readonly saveFailed = this._saveFailed.asReadonly();
  readonly state;
  readonly draws;
  readonly settings;
  readonly drawnSet;
  readonly lastDraw;
  readonly remaining;
  readonly complete;

  constructor() {
    const loaded = this.storage.load(this.config.config().defaults);
    this._state = signal(loaded.state);
    this._loadStatus.set(loaded.status);
    this._corruptRaw.set(loaded.corruptRaw ?? null);
    this._saveFailed.set(loaded.status === 'unavailable' || loaded.status === 'future');

    this.state = this._state.asReadonly();
    this.draws = computed(() => this._state().draws);
    this.settings = computed(() => this._state().settings);
    this.drawnSet = computed<ReadonlySet<number>>(() => new Set(this.draws().map((d) => d.number)));
    this.lastDraw = computed(() => this.draws().at(-1) ?? null);
    this.remaining = computed(() => BINGO_NUMBER_COUNT - this.draws().length);
    this.complete = computed(() => this.remaining() === 0);

    if (loaded.status === 'fresh' || loaded.status === 'corrupt-reset') this.persist();
    if (loaded.status === 'recovered') this.persist();

    const stop = this.storage.onExternalChange(
      () => this.config.config().defaults,
      (next) => {
        this.cancelPendingSave();
        this.redoRecord = null;
        this._state.set(next ?? createState(this.config.config().defaults));
        this.externalChange$.next();
      },
    );
    const flush = () => this.flush();
    const onVisibility = () => document.visibilityState === 'hidden' && this.flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);

    inject(DestroyRef).onDestroy(() => {
      this.flush();
      stop();
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    });
  }

  /** Commits and saves the next number immediately, before any animation. */
  draw(mode: DrawMode): DrawRecord | null {
    const { drawOrder, scriptedSequence } = this.settings();
    const provider =
      drawOrder === 'scripted' && scriptedSequence
        ? new ScriptedProvider(scriptedSequence, this.random)
        : this.random;
    const number = provider.next(this.drawnSet());
    if (number === null) return null;
    const record: DrawRecord = {
      seq: this.draws().length + 1,
      number,
      drawnAt: new Date().toISOString(),
      mode,
    };
    this.redoRecord = null;
    this.commit({ draws: [...this.draws(), record] });
    return record;
  }

  undo(): DrawRecord | null {
    const last = this.lastDraw();
    if (!last) return null;
    this.redoRecord = last;
    this.commit({ draws: this.draws().slice(0, -1) });
    return last;
  }

  /** Restores the last undone draw, if nothing has been drawn since. */
  redo(): boolean {
    const record = this.redoRecord;
    if (!record || this.drawnSet().has(record.number)) return false;
    this.redoRecord = null;
    this.commit({ draws: [...this.draws(), { ...record, seq: this.draws().length + 1 }] });
    return true;
  }

  reset(resetSettings = false): void {
    const defaults = this.config.config().defaults;
    this.redoRecord = null;
    this.replace(
      createState(defaults, resetSettings ? defaultSettings(defaults) : this.settings()),
    );
  }

  updateSettings(patch: Partial<BingoSettings>, options: { debounce?: boolean } = {}): void {
    const settings = sanitizeSettings(
      { ...this.settings(), ...patch },
      this.config.config().defaults,
    );
    this.commit({ settings }, options.debounce);
  }

  importState(state: BingoStateV1): void {
    this.redoRecord = null;
    this.replace(state);
  }

  clearAll(): void {
    this.cancelPendingSave();
    this.redoRecord = null;
    this.storage.clear();
    this.config.clearOverride();
    this._corruptRaw.set(null);
    this._loadStatus.set('fresh');
    this.replace(createState(this.config.config().defaults));
  }

  exportJson(): string {
    return this.storage.exportJson(this.state());
  }

  dismissLoadWarning(): void {
    this._loadStatus.set('ok');
  }

  flush(): void {
    if (this.saveTimer === null) return;
    this.cancelPendingSave();
    this.persist();
  }

  private commit(patch: Partial<BingoStateV1>, debounce = false): void {
    this.replace({ ...this.state(), ...patch, updatedAt: new Date().toISOString() }, debounce);
  }

  private replace(state: BingoStateV1, debounce = false): void {
    this._state.set(state);
    this.cancelPendingSave();
    if (!debounce) {
      this.persist();
      return;
    }
    this.storage.status.set('saving');
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.persist();
    }, SETTINGS_DEBOUNCE_MS);
  }

  private cancelPendingSave(): void {
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = null;
  }

  private persist(): void {
    this._saveFailed.set(!this.storage.save(this.state()).ok);
  }
}
