import { GRID_SIZE } from '../serial/bingo-serial';

/** The letters row is a little shorter than a cell. */
export const LETTER_ROW_RATIO = 0.8;
const GRID_HEIGHT_CELLS = GRID_SIZE + LETTER_ROW_RATIO;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export interface CardMetrics {
  /** All sizes in millimetres, relative to the card's top left corner. */
  readonly pad: number;
  readonly header: number;
  readonly footer: number;
  readonly cell: number;
  readonly letterRow: number;
  readonly gridX: number;
  readonly gridY: number;
  readonly gridWidth: number;
  readonly gridHeight: number;
}

/**
 * Where everything goes on a card of this size. The sheet planner uses it to pick the layout
 * with the biggest squares, and the card draws itself from it, so the two always agree.
 */
export function cardMetrics(width: number, height: number): CardMetrics {
  const pad = clamp(width * 0.04, 2.5, 9);
  const header = clamp(height * 0.13, 8, 26);
  const footer = clamp(height * 0.055, 4.5, 11);
  const roomX = width - 2 * pad;
  const roomY = height - 2 * pad - header - footer;
  const cell = Math.max(0, Math.min(roomX / GRID_SIZE, roomY / GRID_HEIGHT_CELLS));
  const gridWidth = cell * GRID_SIZE;
  const gridHeight = cell * GRID_HEIGHT_CELLS;
  return {
    pad,
    header,
    footer,
    cell,
    letterRow: cell * LETTER_ROW_RATIO,
    gridX: (width - gridWidth) / 2,
    gridY: pad + header + (roomY - gridHeight) / 2,
    gridWidth,
    gridHeight,
  };
}

/** Below this side length a phone may struggle to read the printed code. */
export const MIN_QR_MM = 9;
const MAX_QR_MM = 12;

export interface QrBox {
  readonly size: number;
  /** Distance from the card's bottom edge. */
  readonly bottom: number;
  /** Distance of the footer's two sides from the card's edges. */
  readonly side: number;
}

/** The QR code takes the space already under the grid, so the squares keep their size. */
export function qrBox(width: number, height: number): QrBox {
  const m = cardMetrics(width, height);
  const bottom = m.pad * 0.66;
  const room = height - m.gridY - m.gridHeight - bottom - 0.2;
  return { size: Math.max(0, Math.min(MAX_QR_MM, room)), bottom, side: m.pad * 1.15 };
}

/** A monogram in a top corner is nearly as tall as the header. */
export const TOP_MONOGRAM_SHARE = 0.92;

/** Room the title leaves free beside a top-corner monogram. */
export function monogramInset(width: number, height: number): number {
  const { header, pad } = cardMetrics(width, height);
  return header * TOP_MONOGRAM_SHARE + pad * 0.6;
}
