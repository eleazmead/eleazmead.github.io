import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import {
  AUTO_REVEAL_FALLBACK_SEC,
  DrawMode,
  DrawRecord,
  REVEAL_MANUAL,
} from '../models/bingo.models';
import { BingoSoundService } from './bingo-sound.service';
import { BingoStateService } from './bingo-state.service';
import { newSessionId } from './bingo-state.validation';
import { BingoStorageService } from './bingo-storage.service';

const TICK_MS = 200;
const HEARTBEAT_MS = 2000;
export const HEARTBEAT_STALE_MS = 5000;
/** Safety net: a reveal that never reports back is closed this long after its hold time (or its release). */
const REVEAL_TIMEOUT_MS = 3000;
const FLASH_MS = 1600;

/** Runtime flow around a draw: reveal, auto draw countdown and the one-controlling-tab rule. */
@Injectable()
export class BingoGameService {
  private readonly state = inject(BingoStateService);
  private readonly storage = inject(BingoStorageService);
  private readonly sound = inject(BingoSoundService);
  private readonly tabId = newSessionId();

  private readonly _reveal = signal<DrawRecord | null>(null);
  private readonly _autoRunning = signal(false);
  private readonly _remainingMs = signal<number | null>(null);
  private readonly _lockedByOther = signal(false);
  private readonly _pulse = signal<number | null>(null);
  private readonly _dialogOpen = signal(false);
  private readonly _holdMs = signal<number | null>(null);
  private readonly _waiting = signal(false);
  private readonly _replaying = signal(false);

  readonly reveal = this._reveal.asReadonly();
  /** How long the card stays up before it dismisses itself. Null while it waits for Space. */
  readonly holdMs = this._holdMs.asReadonly();
  /** The enlarged card is up and stays until the operator releases it. */
  readonly waiting = this._waiting.asReadonly();
  /** The reveal is a look back at a number that was drawn earlier. */
  readonly replaying = this._replaying.asReadonly();
  readonly busy = computed(() => this._reveal() !== null);
  readonly autoRunning = this._autoRunning.asReadonly();
  /** Time left to the next auto draw, or null when no countdown is active. */
  readonly remainingMs = this._remainingMs.asReadonly();
  readonly lockedByOther = this._lockedByOther.asReadonly();
  readonly pulse = this._pulse.asReadonly();
  readonly dialogOpen = this._dialogOpen.asReadonly();
  readonly canDraw = computed(
    () => !this.busy() && !this.state.complete() && !this.lockedByOther(),
  );

  /** Draws that have arrived on the board (the one still in flight is held back). */
  readonly landedDraws = computed(() => {
    // A replay shows a number that is already on the board, so nothing is held back.
    const flying = this._replaying() ? null : this._reveal();
    const draws = this.state.draws();
    return flying ? draws.filter((d) => d.number !== flying.number) : draws;
  });

  private lastTick = 0;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private revealTimer: ReturnType<typeof setTimeout> | null = null;
  private pulseTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    const stopHeartbeat = this.storage.onHeartbeatChange(() => this.onForeignHeartbeat());
    const watch = setInterval(() => this.refreshLock(), 1000);
    const onVisibility = () => this.onVisibilityChange();
    const onPageHide = () => this.releaseHeartbeat();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    const external = this.state.externalChange$.subscribe(() => {
      this.pauseAuto();
      this.cancelReveal();
    });
    this.refreshLock();

    inject(DestroyRef).onDestroy(() => {
      this.pauseAuto();
      this.cancelReveal();
      if (this.pulseTimer) clearTimeout(this.pulseTimer);
      clearInterval(watch);
      stopHeartbeat();
      external.unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    });
  }

  /** Ignored while a reveal is running, so a double click can never draw twice. */
  draw(mode: DrawMode = 'manual'): DrawRecord | null {
    this.refreshLock();
    if (!this.canDraw() || this._dialogOpen()) return null;
    if (mode === 'manual') this.pauseAuto();
    const record = this.state.draw(mode);
    if (!record) return null;
    this._remainingMs.set(null);
    this._replaying.set(false);
    this._reveal.set(record);
    if (this.state.settings().soundOn) this.sound.chime();
    const { revealSec } = this.state.settings();
    if (revealSec === REVEAL_MANUAL && mode === 'manual') {
      // No timer: the card waits for the operator, and releaseHold() arms the safety net.
      this._holdMs.set(null);
      this._waiting.set(true);
    } else {
      const seconds = revealSec === REVEAL_MANUAL ? AUTO_REVEAL_FALLBACK_SEC : revealSec;
      this._holdMs.set(seconds * 1000);
      this._waiting.set(false);
      this.armSafetyTimer(record, seconds * 1000);
    }
    return record;
  }

  /**
   * Shows a number that is already drawn again, until it is released. Nothing is drawn or
   * saved. Returns false when it cannot be shown right now.
   */
  replay(number: number): boolean {
    if (this.busy() || this._dialogOpen()) return false;
    const record = this.state.draws().find((d) => d.number === number);
    if (!record) return false;
    // A card that waits for a key press and an auto draw timer must never run together.
    this.pauseAuto();
    this._remainingMs.set(null);
    this._replaying.set(true);
    this._holdMs.set(null);
    this._waiting.set(true);
    this._reveal.set(record);
    return true;
  }

  /** Lets a waiting card go: it flies to its tile and the board is free to draw again. */
  releaseHold(): void {
    const record = this._reveal();
    if (!record || !this._waiting()) return;
    this._waiting.set(false);
    this.armSafetyTimer(record, 0);
  }

  /** Called by the overlay once the card has landed on its tile. */
  finishReveal(record: DrawRecord): void {
    if (this._reveal() !== record) return;
    this.cancelReveal();
    this.pulseTile(record.number);
    if (this.state.complete()) this.pauseAuto();
    else if (this._autoRunning()) this.startCountdown();
  }

  /** Stops auto draw and any reveal, before the state is replaced. */
  interrupt(): void {
    this.pauseAuto();
    this.cancelReveal();
  }

  undo(): DrawRecord | null {
    this.interrupt();
    return this.state.undo();
  }

  redo(): boolean {
    this.cancelReveal();
    return this.state.redo();
  }

  reset(resetSettings: boolean): void {
    this.interrupt();
    this.state.reset(resetSettings);
  }

  setDialogOpen(open: boolean): void {
    if (open) this.pauseAuto();
    this._dialogOpen.set(open);
  }

  toggleAuto(): void {
    if (this._autoRunning()) this.pauseAuto();
    else this.startAuto();
  }

  /** Starting or resuming always waits the full delay first. */
  startAuto(): void {
    this.refreshLock();
    if (this.state.complete() || this.lockedByOther() || this._dialogOpen()) return;
    this._autoRunning.set(true);
    this.beat();
    this.heartbeat ??= setInterval(() => this.beat(), HEARTBEAT_MS);
    if (!this.busy()) this.startCountdown();
  }

  pauseAuto(): void {
    if (!this._autoRunning()) return;
    this._autoRunning.set(false);
    this._remainingMs.set(null);
    this.stopTicker();
    this.releaseHeartbeat();
  }

  setDelay(seconds: number): void {
    this.state.updateSettings({ autoDelaySec: seconds }, { debounce: true });
    if (this._autoRunning() && !this.busy()) this.startCountdown();
  }

  takeControl(): void {
    this.storage.writeHeartbeat({ id: this.tabId, at: Date.now(), takeover: true });
    this._lockedByOther.set(false);
  }

  pulseTile(number: number): void {
    if (this.pulseTimer) clearTimeout(this.pulseTimer);
    this._pulse.set(number);
    this.pulseTimer = setTimeout(() => this._pulse.set(null), FLASH_MS);
  }

  private armSafetyTimer(record: DrawRecord, holdMs: number): void {
    if (this.revealTimer) clearTimeout(this.revealTimer);
    this.revealTimer = setTimeout(() => this.finishReveal(record), holdMs + REVEAL_TIMEOUT_MS);
  }

  private cancelReveal(): void {
    if (this.revealTimer) clearTimeout(this.revealTimer);
    this.revealTimer = null;
    this._waiting.set(false);
    this._replaying.set(false);
    this._holdMs.set(null);
    this._reveal.set(null);
  }

  private startCountdown(): void {
    this.stopTicker();
    this._remainingMs.set(this.state.settings().autoDelaySec * 1000);
    this.resumeTicker();
  }

  private resumeTicker(): void {
    if (document.visibilityState === 'hidden') return;
    this.lastTick = Date.now();
    this.ticker = setInterval(() => this.tick(), TICK_MS);
  }

  private tick(): void {
    const now = Date.now();
    const left = (this._remainingMs() ?? 0) - (now - this.lastTick);
    this.lastTick = now;
    if (left > 0) {
      this._remainingMs.set(left);
      return;
    }
    this.stopTicker();
    this._remainingMs.set(null);
    this.draw('auto');
    // A refused draw (locked or finished) must not leave auto running with no countdown.
    if (!this.busy()) this.pauseAuto();
  }

  private stopTicker(): void {
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
  }

  private onVisibilityChange(): void {
    if (!this._autoRunning() || this.busy()) return;
    if (document.visibilityState === 'hidden') {
      this.stopTicker();
    } else if (this._remainingMs() !== null && !this.ticker) {
      this.resumeTicker();
    }
  }

  private beat(): void {
    this.storage.writeHeartbeat({ id: this.tabId, at: Date.now(), takeover: false });
  }

  private releaseHeartbeat(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    if (this.storage.readHeartbeat()?.id === this.tabId) this.storage.removeHeartbeat();
  }

  private onForeignHeartbeat(): void {
    const beat = this.storage.readHeartbeat();
    if (beat && beat.id !== this.tabId) this.pauseAuto();
    this.refreshLock();
  }

  private refreshLock(): void {
    const beat = this.storage.readHeartbeat();
    this._lockedByOther.set(
      !!beat && beat.id !== this.tabId && Date.now() - beat.at < HEARTBEAT_STALE_MS,
    );
  }
}
