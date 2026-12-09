/**
 * A small QR encoder for one fixed shape: version 2 (25 x 25), error correction L, alphanumeric
 * mode. That holds up to 47 characters of 0-9 A-Z space $ % * + - . / : which fits a card's
 * short verify link, and being fixed keeps the printed code as small as it can be.
 */
export const QR_SIZE = 25;
export const QR_MAX_CHARS = 47;

const ALPHANUMERIC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
const DATA_CODEWORDS = 34;
const ECC_CODEWORDS = 10;

/** Rows of modules, true is dark. */
export type QrMatrix = readonly (readonly boolean[])[];

function gfMultiply(a: number, b: number): number {
  let result = 0;
  for (let i = 7; i >= 0; i--) {
    result = (result << 1) ^ ((result >>> 7) * 0x11d);
    result ^= ((b >>> i) & 1) * a;
  }
  return result;
}

/** Reed-Solomon error correction codewords for the data. */
export function reedSolomon(data: readonly number[], length: number): number[] {
  const divisor = new Array<number>(length).fill(0);
  divisor[length - 1] = 1;
  let root = 1;
  for (let i = 0; i < length; i++) {
    for (let j = 0; j < length; j++) {
      divisor[j] = gfMultiply(divisor[j], root);
      if (j + 1 < length) divisor[j] ^= divisor[j + 1];
    }
    root = gfMultiply(root, 2);
  }
  const remainder = new Array<number>(length).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder.shift()!;
    remainder.push(0);
    divisor.forEach((d, i) => (remainder[i] ^= gfMultiply(d, factor)));
  }
  return remainder;
}

function codewords(text: string): number[] {
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0010, 4);
  push(text.length, 9);
  for (let i = 0; i < text.length; i += 2) {
    const first = ALPHANUMERIC.indexOf(text[i]);
    if (i + 1 < text.length) push(first * 45 + ALPHANUMERIC.indexOf(text[i + 1]), 11);
    else push(first, 6);
  }
  push(0, Math.min(4, DATA_CODEWORDS * 8 - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < DATA_CODEWORDS; pad ^= 0xec ^ 0x11) data.push(pad);
  return [...data, ...reedSolomon(data, ECC_CODEWORDS)];
}

const MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function build(data: readonly number[], mask: number): boolean[][] {
  const n = QR_SIZE;
  const modules = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const reserved = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const set = (x: number, y: number, dark: boolean) => {
    modules[y][x] = dark;
    reserved[y][x] = true;
  };

  for (let i = 0; i < n; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  // Finder patterns with their light separators.
  for (const [cx, cy] of [
    [3, 3],
    [n - 4, 3],
    [3, n - 4],
  ]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, ring !== 2 && ring !== 4);
      }
    }
  }
  // The one alignment pattern of version 2.
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      set(18 + dx, 18 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  // Format information: level L (01) and the mask, protected by a BCH code, written twice.
  const format = (0b01 << 3) | mask;
  let remainder = format;
  for (let i = 0; i < 10; i++) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
  const formatBits = ((format << 10) | remainder) ^ 0x5412;
  const bit = (i: number) => ((formatBits >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6));
  set(8, 8, bit(7));
  set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
  set(8, n - 8, true);

  // Data runs up and down in two-module columns from the right, skipping the timing column.
  let index = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? n - 1 - step : step;
        if (reserved[y][x]) continue;
        const dark =
          index < data.length * 8 && ((data[index >>> 3] >>> (7 - (index & 7))) & 1) === 1;
        modules[y][x] = dark !== MASKS[mask](x, y);
        index++;
      }
    }
  }
  return modules;
}

/** The standard's four penalty rules: the mask with the lowest score scans most easily. */
function penalty(modules: boolean[][]): number {
  const n = modules.length;
  const lines = [...modules, ...modules[0].map((_, x) => modules.map((row) => row[x]))];
  let score = 0;
  for (const line of lines) {
    const text = line.map((d) => (d ? '1' : '0')).join('');
    for (const run of text.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2;
    const padded = `0000${text}0000`;
    for (let i = 0; i + 11 <= padded.length; i++) {
      const window = padded.slice(i, i + 11);
      if (window === '00001011101' || window === '10111010000') score += 40;
    }
  }
  for (let y = 0; y < n - 1; y++) {
    for (let x = 0; x < n - 1; x++) {
      const d = modules[y][x];
      if (modules[y][x + 1] === d && modules[y + 1][x] === d && modules[y + 1][x + 1] === d) {
        score += 3;
      }
    }
  }
  const dark = modules.flat().filter(Boolean).length;
  score += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
  return score;
}

/** Null when the text is too long or uses a character this mode cannot hold. */
export function encodeQr(text: string): QrMatrix | null {
  if (!text || text.length > QR_MAX_CHARS || [...text].some((c) => !ALPHANUMERIC.includes(c))) {
    return null;
  }
  const data = codewords(text);
  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < MASKS.length; mask++) {
    const candidate = build(data, mask);
    const score = penalty(candidate);
    if (score < bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}
