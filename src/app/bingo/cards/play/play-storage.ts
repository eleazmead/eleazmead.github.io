import { GRID_CELLS } from '../serial/bingo-serial';
import {
  DEFAULT_STAMP,
  STAMP_COLORS,
  STAMP_ICONS,
  StampColorId,
  StampIconId,
  StampMark,
  isStampMark,
} from './stamp-data';

const PREFIX = 'eleazmead.bingo.play.v1.';
const PREFS_KEY = `${PREFIX}prefs`;

export interface PlayState {
  readonly marks: Readonly<Record<number, StampMark>>;
  /** Squares in the order they were stamped. */
  readonly order: readonly number[];
  /** The one stamp that can still be taken back: the latest, until it is lifted or another lands. */
  readonly undoable: number | null;
}

export const EMPTY_PLAY: PlayState = { marks: {}, order: [], undoable: null };

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function read(key: string): unknown {
  try {
    const raw = store()?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    store()?.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or a full disk: the game still works, it just is not remembered.
  }
}

/** The stamps a player left on one card, keeping only what this version can draw. */
export function loadPlay(serial: string): PlayState {
  const data = read(PREFIX + serial) as {
    marks?: unknown;
    order?: unknown;
    undoable?: unknown;
  } | null;
  if (!data || typeof data.marks !== 'object' || !data.marks || !Array.isArray(data.order))
    return EMPTY_PLAY;
  const source = data.marks as Record<string, unknown>;
  const order = (data.order as unknown[]).filter(
    (i): i is number =>
      Number.isInteger(i) &&
      (i as number) >= 0 &&
      (i as number) < GRID_CELLS &&
      isStampMark(source[i as number]),
  );
  const unique = order.filter((i, at) => order.indexOf(i) === at);
  return {
    order: unique,
    marks: Object.fromEntries(unique.map((i) => [i, source[i] as StampMark])),
    // Only the latest stamp can be taken back, so anything else saved is ignored.
    undoable: unique.length && data.undoable === unique[unique.length - 1] ? data.undoable : null,
  };
}

export function savePlay(serial: string, state: PlayState): void {
  write(PREFIX + serial, state);
}

export function loadPrefs(): { icon: StampIconId; color: StampColorId } {
  const data = read(PREFS_KEY) as { icon?: string; color?: string } | null;
  return {
    icon: data?.icon && data.icon in STAMP_ICONS ? (data.icon as StampIconId) : DEFAULT_STAMP.icon,
    color:
      data?.color && data.color in STAMP_COLORS
        ? (data.color as StampColorId)
        : DEFAULT_STAMP.color,
  };
}

export function savePrefs(prefs: { icon: StampIconId; color: StampColorId }): void {
  write(PREFS_KEY, prefs);
}
