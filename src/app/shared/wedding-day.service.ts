import { Injectable, OnDestroy, computed, signal } from '@angular/core';
import { APP_CONFIG } from '../config/app.config';

export type WeddingPhase = 'before' | 'day' | 'after';
export type EventState = 'past' | 'live' | 'upcoming';

const SGT_OFFSET_MS = 8 * 60 * 60 * 1000;
const TICK_MS = 30_000;

/** Current Singapore wall-clock time as a Date whose UTC fields hold the SGT values. */
function sgtNow(): Date {
  return new Date(Date.now() + SGT_OFFSET_MS);
}

/** Parses the ?now= preview value into SGT-as-UTC milliseconds, or null if invalid. */
function parsePreview(raw: string | null): number | null {
  if (!raw) return null;
  const value = raw.trim();
  const full = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})$/.exec(value);
  const timeOnly = /^(\d{2}:\d{2})$/.exec(value);
  const iso = full
    ? `${full[1]}T${full[2]}:00Z`
    : timeOnly
      ? `${APP_CONFIG.weddingDay.date}T${timeOnly[1]}:00Z`
      : null;
  const ms = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(ms) ? null : ms;
}

@Injectable({ providedIn: 'root' })
export class WeddingDayService implements OnDestroy {
  private readonly previewMs = parsePreview(
    typeof window === 'undefined'
      ? null
      : new URLSearchParams(window.location.search).get(APP_CONFIG.weddingDay.previewParam),
  );
  private readonly startedAt = Date.now();
  private readonly nowMs = signal(this.readNow());
  private readonly timer = window.setInterval(() => this.nowMs.set(this.readNow()), TICK_MS);

  /** True when the clock is overridden through the query string. */
  readonly isPreview = this.previewMs !== null;

  readonly phase = computed<WeddingPhase>(() => {
    const today = new Date(this.nowMs()).toISOString().slice(0, 10);
    const day = APP_CONFIG.weddingDay.date;
    return today < day ? 'before' : today > day ? 'after' : 'day';
  });
  readonly isWeddingDay = computed(() => this.phase() === 'day');
  readonly isAfterWedding = computed(() => this.phase() === 'after');

  /** Index of the latest event that has started, or -1 before the first one. */
  readonly currentIndex = computed(() => {
    if (!this.isWeddingDay()) return -1;
    const minutes = this.minutesOfDay();
    let index = -1;
    APP_CONFIG.weddingDay.events.forEach((event, i) => {
      if (this.toMinutes(event.start) <= minutes) index = i;
    });
    return index;
  });

  /** The event that is next (the first one while nothing has started yet). */
  readonly nextIndex = computed(() => {
    if (!this.isWeddingDay()) return -1;
    const next = this.currentIndex() + 1;
    return next < APP_CONFIG.weddingDay.events.length ? next : -1;
  });

  /** Live strobing only starts once the first event begins. */
  readonly liveIndex = computed(() => this.currentIndex());

  stateOf(index: number): EventState | null {
    if (!this.isWeddingDay()) return null;
    const live = this.currentIndex();
    return index < live ? 'past' : index === live ? 'live' : 'upcoming';
  }

  /** Formats "HH:mm" as "h:mm AM/PM". */
  formatTime(start: string): string {
    const [h, m] = start.split(':').map(Number);
    const suffix = h >= 12 ? 'PM' : 'AM';
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${suffix}`;
  }

  ngOnDestroy(): void {
    window.clearInterval(this.timer);
  }

  private minutesOfDay(): number {
    const d = new Date(this.nowMs());
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  }

  private toMinutes(hhmm: string): number {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  private readNow(): number {
    if (this.previewMs === null) return sgtNow().getTime();
    return this.previewMs + (Date.now() - this.startedAt);
  }
}
