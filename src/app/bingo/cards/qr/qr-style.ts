import { CardColors } from '../design/card-design';
import { contrastRatio, isDark, mixHex } from '../design/color.utils';
import { QR_SIZE, QrMatrix, encodeQr } from './qr-encode';

export const QR_STYLES = ['classic', 'pearls', 'flow', 'ribbon', 'diamond', 'hearts'] as const;
export type QrStyle = (typeof QR_STYLES)[number];

export const QR_COLOR_KEYS = ['code', 'eyes', 'back'] as const;
export type QrColorKey = (typeof QR_COLOR_KEYS)[number];
export type QrColors = Readonly<Record<QrColorKey, string>>;
/** The admin's own picks. A null colour follows the card. */
export type QrColorChoice = Readonly<Record<QrColorKey, string | null>>;

export const AUTO_QR_COLORS: QrColorChoice = { code: null, eyes: null, back: null };

/** Quiet modules kept around the code, on its own background. */
const QUIET = 2;
const MODULE_PX = 16;

/**
 * Colours that match the card and still scan: the code is always the dark one (many phones
 * cannot read light on dark), and the eyes use the accent, deepened until it stands out.
 */
export function qrColors(card: CardColors, choice: QrColorChoice): QrColors {
  const darkCard = isDark(card.paper);
  const back = choice.back ?? (darkCard ? card.ink : card.paper);
  const code = choice.code ?? (darkCard ? card.paper : card.ink);
  let eyes = choice.eyes;
  if (!eyes) {
    eyes = card.accent;
    for (let step = 1; step <= 10 && contrastRatio(eyes, back) < 4.5; step++) {
      eyes = mixHex(card.accent, code, step / 10);
    }
  }
  return { code, eyes, back };
}

/** False when a phone may struggle: too little contrast, or a code lighter than its background. */
export function qrColorsScan({ code, eyes, back }: QrColors): boolean {
  const darkOnLight = (colour: string) => contrastRatio(colour, '#000000');
  return (
    darkOnLight(code) < darkOnLight(back) &&
    contrastRatio(code, back) >= 4 &&
    contrastRatio(eyes, back) >= 3
  );
}

/** The short link printed in the code. Uppercase so it packs into the smallest QR. */
export function qrLink(siteUrl: string, serial: string): string {
  const body = serial.replace(/[^0-9A-Z]/gi, '').slice(2);
  return `${siteUrl.replace(/\/+$/, '')}/V/${body}`.toUpperCase();
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, s: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + s, y, x + s, y + s, r);
  g.arcTo(x + s, y + s, x, y + s, r);
  g.arcTo(x, y + s, x, y, r);
  g.arcTo(x, y, x + s, y, r);
  g.closePath();
  g.fill();
}

function diamond(g: CanvasRenderingContext2D, cx: number, cy: number, half: number): void {
  g.beginPath();
  g.moveTo(cx, cy - half);
  g.lineTo(cx + half, cy);
  g.lineTo(cx, cy + half);
  g.lineTo(cx - half, cy);
  g.closePath();
  g.fill();
}

function heart(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  const at = (px: number, py: number): [number, number] => [x + s * px, y + s * py];
  g.beginPath();
  g.moveTo(...at(0.5, 1));
  g.bezierCurveTo(...at(0.15, 0.75), ...at(0, 0.55), ...at(0, 0.3));
  g.bezierCurveTo(...at(0, -0.07), ...at(0.4, -0.05), ...at(0.5, 0.2));
  g.bezierCurveTo(...at(0.6, -0.05), ...at(1, -0.07), ...at(1, 0.3));
  g.bezierCurveTo(...at(1, 0.55), ...at(0.85, 0.75), ...at(0.5, 1));
  g.fill();
}

const inEye = (x: number, y: number) =>
  (x < 7 && y < 7) || (x >= QR_SIZE - 7 && y < 7) || (x < 7 && y >= QR_SIZE - 7);

export function drawQr(
  g: CanvasRenderingContext2D,
  matrix: QrMatrix,
  style: QrStyle,
  colors: QrColors,
  clear = false,
): void {
  const s = MODULE_PX;
  const at = (i: number) => (i + QUIET) * s;
  const on = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < QR_SIZE && y < QR_SIZE && matrix[y][x] && !inEye(x, y);

  // Left clear on a card of the same colour, so the quiet edge never cuts a frame line.
  if (!clear) {
    g.fillStyle = colors.back;
    g.fillRect(0, 0, (QR_SIZE + 2 * QUIET) * s, (QR_SIZE + 2 * QUIET) * s);
  }

  g.fillStyle = colors.code;
  for (let y = 0; y < QR_SIZE; y++) {
    for (let x = 0; x < QR_SIZE; x++) {
      if (!on(x, y)) continue;
      const left = at(x);
      const top = at(y);
      switch (style) {
        case 'pearls':
          roundRect(g, left + s * 0.09, top + s * 0.09, s * 0.82, s * 0.41);
          break;
        case 'flow':
          roundRect(g, left, top, s, s / 2);
          if (on(x + 1, y)) g.fillRect(left + s / 2, top, s, s);
          if (on(x, y + 1)) g.fillRect(left, top + s / 2, s, s);
          break;
        case 'ribbon': {
          // One pill per vertical run, started at its top module.
          if (on(x, y - 1)) break;
          let run = 1;
          while (on(x, y + run)) run++;
          const width = s * 0.78;
          const inset = (s - width) / 2;
          const height = (run - 1) * s + width;
          g.beginPath();
          g.arc(left + s / 2, top + inset + width / 2, width / 2, Math.PI, 0);
          g.arc(left + s / 2, top + inset + height - width / 2, width / 2, 0, Math.PI);
          g.closePath();
          g.fill();
          break;
        }
        case 'diamond':
          diamond(g, left + s / 2, top + s / 2, s * 0.68);
          break;
        case 'hearts':
          heart(g, left - s * 0.05, top - s * 0.05, s * 1.1);
          break;
        default:
          g.fillRect(left, top, s, s);
      }
    }
  }

  const square = style === 'classic' || style === 'diamond';
  const radius = s * (square ? 0.3 : 2.2);
  for (const [x, y] of [
    [0, 0],
    [QR_SIZE - 7, 0],
    [0, QR_SIZE - 7],
  ]) {
    g.fillStyle = colors.code;
    roundRect(g, at(x), at(y), 7 * s, radius);
    g.fillStyle = colors.back;
    roundRect(g, at(x + 1), at(y + 1), 5 * s, radius * 0.68);
    g.fillStyle = colors.eyes;
    if (style === 'hearts') heart(g, at(x + 2) - s * 0.2, at(y + 2) - s * 0.1, 3.4 * s);
    else roundRect(g, at(x + 2), at(y + 2), 3 * s, s * (square ? 0.2 : 1.4));
  }
}

const cache = new Map<string, string>();
const CACHE_LIMIT = 1500;

/**
 * The code as a PNG data URL, so the PDF drawing and browser print show the same picture.
 * Empty when it cannot be drawn.
 */
export function qrImage(text: string, style: QrStyle, colors: QrColors, clear = false): string {
  const key = [text, style, colors.code, colors.eyes, colors.back, clear].join('|');
  const known = cache.get(key);
  if (known !== undefined) return known;
  const matrix = encodeQr(text);
  if (!matrix) return '';
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = (QR_SIZE + 2 * QUIET) * MODULE_PX;
  const g = canvas.getContext('2d');
  if (!g) return '';
  drawQr(g, matrix, style, colors, clear);
  const url = canvas.toDataURL('image/png');
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(key, url);
  return url;
}
