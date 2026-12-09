import { BingoPatternId } from '../models/bingo.models';

/** [row, column], zero based, on the 5x5 card. */
export type Cell = readonly [number, number];

export interface BingoPattern {
  readonly id: BingoPatternId;
  /** Where the free square is drawn. The heart places it in its top dip, others in the center. */
  readonly free: Cell;
  /** One or more equivalent ways to win. The pattern card cycles through them. */
  readonly frames: readonly (readonly Cell[])[];
}

const CENTER: Cell = [2, 2];
const INDEXES = [0, 1, 2, 3, 4] as const;
const ALL: Cell[] = INDEXES.flatMap((r) => INDEXES.map((c): Cell => [r, c]));
const where = (test: (r: number, c: number) => boolean): Cell[] =>
  ALL.filter(([r, c]) => test(r, c));
const stamp = (top: number, left: number): Cell[] =>
  where((r, c) => r >= top && r <= top + 1 && c >= left && c <= left + 1);

export const BINGO_PATTERNS: readonly BingoPattern[] = [
  {
    id: 'heart',
    free: [1, 2],
    frames: [
      [
        [0, 1],
        [0, 3],
        [1, 0],
        [1, 2],
        [1, 4],
        [2, 0],
        [2, 4],
        [3, 1],
        [3, 3],
        [4, 2],
      ],
    ],
  },
  {
    id: 'line',
    free: CENTER,
    frames: [
      ...INDEXES.map((row) => where((r) => r === row)),
      ...INDEXES.map((col) => where((_, c) => c === col)),
      where((r, c) => r === c),
      where((r, c) => r + c === 4),
    ],
  },
  {
    id: 'corners',
    free: CENTER,
    frames: [where((r, c) => (r === 0 || r === 4) && (c === 0 || c === 4))],
  },
  { id: 'x', free: CENTER, frames: [where((r, c) => r === c || r + c === 4)] },
  { id: 'plus', free: CENTER, frames: [where((r, c) => r === 2 || c === 2)] },
  {
    id: 'frame',
    free: CENTER,
    frames: [where((r, c) => r === 0 || r === 4 || c === 0 || c === 4)],
  },
  { id: 'stamp', free: CENTER, frames: [stamp(0, 0), stamp(0, 3), stamp(3, 3), stamp(3, 0)] },
  {
    id: 'diamond',
    free: CENTER,
    frames: [where((r, c) => Math.abs(r - 2) + Math.abs(c - 2) === 1)],
  },
  { id: 't', free: CENTER, frames: [where((r, c) => r === 0 || c === 2)] },
  { id: 'blackout', free: CENTER, frames: [ALL] },
];

export function patternById(id: BingoPatternId): BingoPattern {
  return BINGO_PATTERNS.find((p) => p.id === id) ?? BINGO_PATTERNS[0];
}
