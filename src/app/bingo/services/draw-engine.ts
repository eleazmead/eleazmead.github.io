import { BINGO_NUMBER_COUNT } from '../models/bingo.models';
import { isIntegerIn } from './guards';

export interface DrawOrderProvider {
  /** Next number to draw, or null when every number is out. */
  next(drawn: ReadonlySet<number>): number | null;
}

export type RandomSource = (buffer: Uint32Array<ArrayBuffer>) => void;

const cryptoSource: RandomSource = (buffer) => void crypto.getRandomValues(buffer);

/** Unbiased integer in [0, max) using rejection sampling. */
export function randomInt(max: number, source: RandomSource = cryptoSource): number {
  const range = 0x1_0000_0000;
  const limit = range - (range % max);
  const buffer = new Uint32Array(1);
  do {
    source(buffer);
  } while (buffer[0] >= limit);
  return buffer[0] % max;
}

function remaining(drawn: ReadonlySet<number>): number[] {
  return Array.from({ length: BINGO_NUMBER_COUNT }, (_, i) => i + 1).filter((n) => !drawn.has(n));
}

export class RandomProvider implements DrawOrderProvider {
  constructor(private readonly source: RandomSource = cryptoSource) {}

  next(drawn: ReadonlySet<number>): number | null {
    const pool = remaining(drawn);
    return pool.length ? pool[randomInt(pool.length, this.source)] : null;
  }
}

/** Follows the sequence. Once it is used up, the rest of the deck is drawn at random. */
export class ScriptedProvider implements DrawOrderProvider {
  constructor(
    private readonly sequence: readonly number[],
    private readonly fallback: DrawOrderProvider = new RandomProvider(),
  ) {}

  next(drawn: ReadonlySet<number>): number | null {
    return this.sequence.find((n) => !drawn.has(n)) ?? this.fallback.next(drawn);
  }
}

export function isValidSequence(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length >= 1 &&
    value.length <= BINGO_NUMBER_COUNT &&
    value.every((n) => isIntegerIn(n, 1, BINGO_NUMBER_COUNT)) &&
    new Set(value).size === value.length
  );
}

/** Parses a pasted or loaded sequence: numbers separated by spaces, commas or new lines. */
export function parseSequence(text: string): number[] | null {
  const parts = text
    .replace(/[[\]]/g, ' ')
    .split(/[\s,;]+/)
    .filter(Boolean);
  if (!parts.every((p) => /^\d+$/.test(p))) return null;
  const numbers = parts.map(Number);
  return isValidSequence(numbers) ? numbers : null;
}
