export const BINGO_NUMBER_COUNT = 75;

export const LAYOUT_IDS = ['tote', 'rows', 'mystery', 'story', 'balls'] as const;
export type BingoLayoutId = (typeof LAYOUT_IDS)[number];

export const PATTERN_IDS = [
  'heart',
  'line',
  'corners',
  'x',
  'plus',
  'frame',
  'stamp',
  'diamond',
  't',
  'blackout',
] as const;
export type BingoPatternId = (typeof PATTERN_IDS)[number];

/** Timed holds, in seconds. The config file may only choose from these. */
export const REVEAL_SECONDS = [1, 1.5, 2, 3, 4, 5, 8] as const;
/** The card stays up until Space is pressed. Only a hand-drawn number can wait like this. */
export const REVEAL_MANUAL = 0;
/** What the operator can pick: every timed hold, then manual. */
export const REVEAL_CHOICES = [...REVEAL_SECONDS, REVEAL_MANUAL] as const;
/** Auto draw cannot wait for a key press, so it uses this hold when manual is selected. */
export const AUTO_REVEAL_FALLBACK_SEC = 2;
export const RECENT_COUNTS = [5, 10, 20, 75] as const;
export type RecentCount = (typeof RECENT_COUNTS)[number];
export const AUTO_DELAY_MIN = 3;
export const AUTO_DELAY_MAX = 60;

export type DrawMode = 'manual' | 'auto';
export type DrawOrder = 'random' | 'scripted';

/** Column letters come from the config file, so this is not a fixed union. */
export type BingoLetter = string;

export interface BingoColumn {
  readonly letter: BingoLetter;
  readonly min: number;
  readonly max: number;
  readonly theme: string;
}

export interface BingoWord {
  readonly number: number;
  readonly letter: BingoLetter;
  readonly word: string;
  /** Optional MC clue. Reserved: not shown on the guest-facing screen. */
  readonly clue?: string;
}

export interface BingoDefaults {
  readonly layout: BingoLayoutId;
  readonly pattern: BingoPatternId;
  readonly autoDelaySec: number;
  readonly revealSec: number;
  readonly recentCount: RecentCount;
  readonly soundOn: boolean;
}

export interface BingoConfig {
  readonly configVersion: 1;
  readonly event: { readonly title: string; readonly dateLabel: string };
  readonly columns: readonly BingoColumn[];
  readonly words: readonly BingoWord[];
  readonly defaults: BingoDefaults;
}

export interface DrawRecord {
  readonly seq: number;
  readonly number: number;
  readonly drawnAt: string;
  readonly mode: DrawMode;
}

export interface BingoSettings extends BingoDefaults {
  readonly drawOrder: DrawOrder;
  readonly scriptedSequence: readonly number[] | null;
}

export interface BingoStateV1 {
  readonly schemaVersion: 1;
  readonly sessionId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly draws: readonly DrawRecord[];
  readonly settings: BingoSettings;
}

export type TileState = 'undrawn' | 'drawn' | 'latest';

export interface TileView {
  readonly number: number;
  readonly letter: BingoLetter;
  readonly word: string;
  readonly state: TileState;
  readonly seq: number | null;
  /** True while the tile is highlighted after arrival or from the recent list. */
  readonly pulsing: boolean;
}

export interface ColumnView {
  readonly letter: BingoLetter;
  readonly theme: string;
  readonly tiles: readonly TileView[];
}
