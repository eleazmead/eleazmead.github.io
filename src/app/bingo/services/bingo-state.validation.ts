import {
  AUTO_DELAY_MAX,
  AUTO_DELAY_MIN,
  BINGO_NUMBER_COUNT,
  BingoDefaults,
  BingoSettings,
  BingoStateV1,
  DrawMode,
  DrawRecord,
  LAYOUT_IDS,
  PATTERN_IDS,
  RECENT_COUNTS,
  REVEAL_CHOICES,
} from '../models/bingo.models';
import { isValidSequence } from './draw-engine';
import { isIntegerIn, isRecord } from './guards';

export const SCHEMA_VERSION = 1;

export interface Migration {
  readonly from: number;
  readonly to: number;
  readonly up: (doc: Record<string, unknown>) => Record<string, unknown>;
}

/** Ordered migration table. Version 1 is the first release, so it is empty. */
export const MIGRATIONS: readonly Migration[] = [];

export function runMigrations(
  doc: Record<string, unknown>,
  migrations: readonly Migration[] = MIGRATIONS,
  target: number = SCHEMA_VERSION,
): Record<string, unknown> | null {
  let current = doc;
  let version = current['schemaVersion'];
  while (typeof version === 'number' && version < target) {
    const step = migrations.find((m) => m.from === version);
    if (!step || step.to <= step.from) return null;
    current = { ...step.up(current), schemaVersion: step.to };
    version = step.to;
  }
  return version === target ? current : null;
}

export function newSessionId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function defaultSettings(defaults: BingoDefaults): BingoSettings {
  return { ...defaults, drawOrder: 'random', scriptedSequence: null };
}

export function createState(defaults: BingoDefaults, settings?: BingoSettings): BingoStateV1 {
  const now = new Date().toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    sessionId: newSessionId(),
    createdAt: now,
    updatedAt: now,
    draws: [],
    settings: settings ?? defaultSettings(defaults),
  };
}

function oneOf<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly unknown[]).includes(value) ? (value as T) : fallback;
}

/** Settings problems are fixable: anything unknown or out of range falls back to the default. */
export function sanitizeSettings(raw: unknown, defaults: BingoDefaults): BingoSettings {
  const s = isRecord(raw) ? raw : {};
  const delay = s['autoDelaySec'];
  const sound = s['soundOn'];
  const sequence = s['scriptedSequence'];
  const scriptedSequence = isValidSequence(sequence) ? [...sequence] : null;
  return {
    layout: oneOf(s['layout'], LAYOUT_IDS, defaults.layout),
    pattern: oneOf(s['pattern'], PATTERN_IDS, defaults.pattern),
    autoDelaySec: isIntegerIn(delay, AUTO_DELAY_MIN, AUTO_DELAY_MAX)
      ? delay
      : defaults.autoDelaySec,
    revealSec: oneOf<number>(s['revealSec'], REVEAL_CHOICES, defaults.revealSec),
    recentCount: oneOf(s['recentCount'], RECENT_COUNTS, defaults.recentCount),
    soundOn: typeof sound === 'boolean' ? sound : defaults.soundOn,
    drawOrder: s['drawOrder'] === 'scripted' && scriptedSequence ? 'scripted' : 'random',
    scriptedSequence,
  };
}

function isDate(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function parseDraws(raw: unknown, errors: string[]): DrawRecord[] {
  if (!Array.isArray(raw)) {
    errors.push('draws is not a list');
    return [];
  }
  const seen = new Set<number>();
  const draws: DrawRecord[] = [];
  raw.forEach((item: unknown, index) => {
    if (!isRecord(item)) {
      errors.push(`draw ${index + 1} is not an object`);
      return;
    }
    const { seq, number, drawnAt, mode } = item;
    if (seq !== index + 1) errors.push(`draw ${index + 1} has a bad sequence number`);
    if (!isIntegerIn(number, 1, BINGO_NUMBER_COUNT)) {
      errors.push(`draw ${index + 1} has a number out of range`);
      return;
    }
    if (seen.has(number)) errors.push(`number ${number} was drawn twice`);
    seen.add(number);
    if (!isDate(drawnAt)) errors.push(`draw ${index + 1} has a bad timestamp`);
    if (mode !== 'manual' && mode !== 'auto') errors.push(`draw ${index + 1} has a bad mode`);
    draws.push({ seq: index + 1, number, drawnAt: drawnAt as string, mode: mode as DrawMode });
  });
  return draws;
}

export type ParseResult =
  | { readonly kind: 'ok'; readonly state: BingoStateV1 }
  | { readonly kind: 'future' }
  | { readonly kind: 'invalid'; readonly errors: readonly string[] };

/** Strict runtime validation of an already JSON-parsed (untrusted) state document. */
export function parseState(
  raw: unknown,
  defaults: BingoDefaults,
  migrations: readonly Migration[] = MIGRATIONS,
  target: number = SCHEMA_VERSION,
): ParseResult {
  if (!isRecord(raw) || typeof raw['schemaVersion'] !== 'number') {
    return { kind: 'invalid', errors: ['not a bingo state document'] };
  }
  if (raw['schemaVersion'] > target) return { kind: 'future' };
  const doc = runMigrations(raw, migrations, target);
  if (!doc) return { kind: 'invalid', errors: ['unsupported schema version'] };

  const errors: string[] = [];
  const { sessionId, createdAt, updatedAt } = doc;
  if (typeof sessionId !== 'string' || !sessionId) errors.push('missing session id');
  if (!isDate(createdAt)) errors.push('bad createdAt');
  if (!isDate(updatedAt)) errors.push('bad updatedAt');
  if (!isRecord(doc['settings'])) errors.push('missing settings');
  const draws = parseDraws(doc['draws'], errors);
  if (errors.length) return { kind: 'invalid', errors };

  return {
    kind: 'ok',
    state: {
      schemaVersion: SCHEMA_VERSION,
      sessionId: sessionId as string,
      createdAt: createdAt as string,
      updatedAt: updatedAt as string,
      draws,
      settings: sanitizeSettings(doc['settings'], defaults),
    },
  };
}
