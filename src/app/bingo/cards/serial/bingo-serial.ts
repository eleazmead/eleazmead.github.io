import { BingoColumn } from '../../models/bingo.models';

/**
 * Card serials. Layout: EM + BATCH(4) + FREE(1) + SEQ(4) + MAC(8), 19 characters, Crockford
 * base32 (no I, L, O, U). Shown as EM-BBBB-FSSSS-MMMM-MMMM.
 *
 * - The card's numbers come from BATCH + FREE + SEQ only (see `gridFromSerial`), so anyone can
 *   redraw a card from its serial, and a printed card can be checked against the real one.
 * - MAC is an HMAC the Apps Script backend computes with a secret that never leaves it. The
 *   browser cannot create a serial that verifies, only the backend can, and it checks it.
 */
export const SERIAL_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const SERIAL_PREFIX = 'EM';
export const SERIAL_LENGTH = 19;
export const MAX_CARDS_PER_BATCH = 300;
export const GRID_SIZE = 5;
export const GRID_CELLS = GRID_SIZE * GRID_SIZE;

export interface SerialParts {
  readonly batch: string;
  /** Free slot, 0 to 24, row by row. */
  readonly free: number;
  /** Card number inside the batch, 1 to 9999. */
  readonly seq: number;
  readonly mac: string;
}

export interface BingoCardGrid {
  /** 25 cells row by row: the number, or null for the free slot. */
  readonly cells: readonly (number | null)[];
  readonly free: number;
}

/** Uppercases and drops separators, reading the look-alikes O, I and L as 0, 1 and 1. */
export function normalizeSerial(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
}

export function payloadOf(parts: Pick<SerialParts, 'batch' | 'free' | 'seq'>): string {
  return `${parts.batch}${SERIAL_ALPHABET[parts.free]}${String(parts.seq).padStart(4, '0')}`;
}

export function composeSerial(parts: SerialParts): string {
  return `${SERIAL_PREFIX}${payloadOf(parts)}${parts.mac}`;
}

/** A QR link carries the serial without its prefix: puts it back. */
export function expandSerial(input: string): string {
  const s = normalizeSerial(input);
  return s.length === SERIAL_LENGTH - SERIAL_PREFIX.length ? `${SERIAL_PREFIX}${s}` : input;
}

/** EM-BBBB-FSSSS-MMMM-MMMM for printing and reading aloud. */
export function formatSerial(serial: string): string {
  const s = normalizeSerial(serial);
  return [s.slice(0, 2), s.slice(2, 6), s.slice(6, 11), s.slice(11, 15), s.slice(15, 19)].join('-');
}

/** Reads a serial in any spacing and case. Null when it cannot be one of ours. */
export function parseSerial(input: string): SerialParts | null {
  const s = normalizeSerial(input);
  if (s.length !== SERIAL_LENGTH || !s.startsWith(SERIAL_PREFIX)) return null;
  const body = s.slice(SERIAL_PREFIX.length);
  if ([...body].some((c) => !SERIAL_ALPHABET.includes(c))) return null;
  const free = SERIAL_ALPHABET.indexOf(body[4]);
  const seqText = body.slice(5, 9);
  if (free >= GRID_CELLS || !/^[0-9]{4}$/.test(seqText)) return null;
  const seq = Number(seqText);
  if (seq < 1) return null;
  return { batch: body.slice(0, 4), free, seq, mac: body.slice(9) };
}

// Small public-domain generators: a string hash (xmur3) feeding a 32-bit PRNG (sfc32).
function xmur3(text: string): () => number {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

function sfc32(a: number, b: number, c: number, d: number): () => number {
  return () => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

function seededRandom(seed: string): () => number {
  const next = xmur3(seed);
  const rng = sfc32(next(), next(), next(), next());
  // Warm up so similar seeds (consecutive card numbers) diverge immediately.
  for (let i = 0; i < 12; i++) rng();
  return rng;
}

/** True when every column has enough numbers to fill a card column. */
export function columnsCanMakeCards(columns: readonly BingoColumn[]): boolean {
  return columns.length === GRID_SIZE && columns.every((c) => c.max - c.min + 1 >= GRID_SIZE);
}

/**
 * The card for a serial: each column takes five different numbers from its own range, in a
 * random order, and the free slot is left empty. Pure and deterministic.
 */
export function gridFromSerial(
  parts: Pick<SerialParts, 'batch' | 'free' | 'seq'>,
  columns: readonly BingoColumn[],
): BingoCardGrid {
  const random = seededRandom(payloadOf(parts));
  const cells: (number | null)[] = new Array(GRID_CELLS).fill(null);
  columns.forEach((column, col) => {
    const pool: number[] = [];
    for (let n = column.min; n <= column.max; n++) pool.push(n);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    let taken = 0;
    for (let row = 0; row < GRID_SIZE; row++) {
      const index = row * GRID_SIZE + col;
      if (index === parts.free) continue;
      cells[index] = pool[taken++];
    }
  });
  return { cells, free: parts.free };
}

/** The same numbers in the same places make the same card, whichever serial they came from. */
export function gridSignature(grid: BingoCardGrid): string {
  return grid.cells.map((c) => c ?? '*').join(',');
}
