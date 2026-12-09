import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { BINGO_CONFIG, ConfigResult, validateBingoConfig } from '../config/bingo-config';
import { BingoConfig, BingoWord } from '../models/bingo.models';
import { BingoStorageService } from './bingo-storage.service';

/** Active config: a valid stored override if there is one, otherwise the bundled file. */
@Injectable()
export class BingoConfigService {
  private readonly bundledResult = inject(BINGO_CONFIG);
  private readonly storage = inject(BingoStorageService);
  private readonly override = signal<BingoConfig | null>(null);

  readonly bundled: BingoConfig;
  readonly config = computed(() => this.override() ?? this.bundled);
  readonly hasOverride = computed(() => this.override() !== null);
  private readonly byNumber = computed(
    () => new Map(this.config().words.map((w) => [w.number, w])),
  );

  constructor() {
    // The page only creates this service after checking that the bundled config is valid.
    if (!this.bundledResult.ok) throw new Error('Invalid bundled bingo config');
    this.bundled = this.bundledResult.config;
    this.reload();
    const stop = this.storage.onOverrideChange(() => this.reload());
    inject(DestroyRef).onDestroy(stop);
  }

  word(number: number): BingoWord {
    return this.byNumber().get(number)!;
  }

  /** Validates without saving, so the operator can preview first. */
  check(raw: unknown): ConfigResult {
    return validateBingoConfig(raw);
  }

  /** Returns false when the override is applied but could not be saved. */
  applyOverride(raw: unknown): boolean {
    const result = this.check(raw);
    if (!result.ok) return false;
    this.override.set(result.config);
    return this.storage.writeOverride(raw);
  }

  clearOverride(): void {
    this.storage.removeOverride();
    this.override.set(null);
  }

  private reload(): void {
    const stored = this.storage.readOverride();
    const result = stored === null ? null : this.check(stored);
    this.override.set(result?.ok ? result.config : null);
  }
}
