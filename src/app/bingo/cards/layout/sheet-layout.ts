import { cardMetrics } from '../design/card-metrics';

export type Orientation = 'portrait' | 'landscape';

export interface PaperSize {
  readonly id: string;
  readonly label: string;
  /** Portrait width and height in millimetres. */
  readonly width: number;
  readonly height: number;
}

export const PAPER_SIZES: readonly PaperSize[] = [
  { id: 'a3', label: 'A3', width: 297, height: 420 },
  { id: 'a4', label: 'A4', width: 210, height: 297 },
  { id: 'a5', label: 'A5', width: 148, height: 210 },
  { id: 'b5', label: 'B5', width: 176, height: 250 },
  { id: 'letter', label: 'Letter', width: 215.9, height: 279.4 },
  { id: 'legal', label: 'Legal', width: 215.9, height: 355.6 },
  { id: 'tabloid', label: 'Tabloid', width: 279.4, height: 431.8 },
];

export const MAX_CARDS_PER_PAGE = 16;
/** A card is never stretched wider or taller than this, so it always looks like a bingo card. */
export const MIN_CARD_ASPECT = 0.62;
export const MAX_CARD_ASPECT = 1.2;
/** Squares smaller than this are hard to read once printed. */
export const MIN_READABLE_CELL_MM = 11;
/** How far a cut guide runs past the outer cards, into the margin. */
export const CUT_TICK_MM = 3;
/** The outer cut guide sits half a gutter outside the cards, and the margin keeps clear of it. */
const MARGIN_CLEARANCE_MM = 3;
/** A layout this close to the largest squares counts as equally good. */
const NEAR_BEST = 0.93;

export interface SheetSpec {
  readonly paperId: string;
  readonly orientation: Orientation;
  readonly margin: number;
  readonly gutter: number;
  readonly perPage: number;
  readonly cutGuides: boolean;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface CutLine {
  readonly orientation: 'vertical' | 'horizontal';
  /** Position across the page, in mm. */
  readonly at: number;
  readonly from: number;
  readonly to: number;
}

export interface SheetPlan {
  readonly pageWidth: number;
  readonly pageHeight: number;
  readonly columns: number;
  readonly rows: number;
  readonly perPage: number;
  readonly cardWidth: number;
  readonly cardHeight: number;
  readonly gutter: number;
  /** The margin actually used: never less than the cut guides need. */
  readonly margin: number;
  readonly cell: number;
  readonly cardRects: readonly Rect[];
  readonly cuts: readonly CutLine[];
  readonly unusedSlots: number;
  readonly readable: boolean;
}

export function paperById(id: string): PaperSize {
  return PAPER_SIZES.find((p) => p.id === id) ?? PAPER_SIZES[1];
}

export function pageSize(paper: PaperSize, orientation: Orientation): [number, number] {
  return orientation === 'landscape' ? [paper.height, paper.width] : [paper.width, paper.height];
}

export function pageCount(totalCards: number, perPage: number): number {
  return Math.max(1, Math.ceil(totalCards / Math.max(1, perPage)));
}

function fitCard(slotWidth: number, slotHeight: number): [number, number] {
  let width = slotWidth;
  let height = slotHeight;
  if (width / height > MAX_CARD_ASPECT) width = height * MAX_CARD_ASPECT;
  else if (width / height < MIN_CARD_ASPECT) height = width / MIN_CARD_ASPECT;
  return [width, height];
}

/**
 * Works out how to lay `perPage` cards on a sheet. It tries every grid that holds them, sizes
 * each card to its slot (never beyond a sensible shape), and keeps the grid whose number
 * squares come out biggest. Cut guides run through the middle of every gutter and half a
 * gutter outside the outer cards, so a cut along them never touches a card's border.
 */
export function planSheet(spec: SheetSpec): SheetPlan {
  const [pageWidth, pageHeight] = pageSize(paperById(spec.paperId), spec.orientation);
  const perPage = Math.max(1, Math.min(MAX_CARDS_PER_PAGE, Math.floor(spec.perPage)));
  const gutter = Math.max(0, spec.gutter);
  const margin = Math.max(spec.margin, gutter / 2 + MARGIN_CLEARANCE_MM);
  const usableWidth = pageWidth - 2 * margin;
  const usableHeight = pageHeight - 2 * margin;

  interface Candidate {
    columns: number;
    rows: number;
    width: number;
    height: number;
    cell: number;
    empties: number;
  }
  const candidates: Candidate[] = [];
  for (let columns = 1; columns <= perPage; columns++) {
    const rows = Math.ceil(perPage / columns);
    const slotWidth = (usableWidth - (columns - 1) * gutter) / columns;
    const slotHeight = (usableHeight - (rows - 1) * gutter) / rows;
    if (slotWidth <= 0 || slotHeight <= 0) continue;
    const [width, height] = fitCard(slotWidth, slotHeight);
    candidates.push({
      columns,
      rows,
      width,
      height,
      cell: cardMetrics(width, height).cell,
      empties: columns * rows - perPage,
    });
  }
  // The biggest squares win, but a grid that fills every slot is preferred when it costs
  // almost nothing: nobody wants a sheet with slots left blank for a 1% gain.
  const biggest = Math.max(0, ...candidates.map((c) => c.cell));
  const close = candidates.filter((c) => c.cell >= biggest * NEAR_BEST);
  close.sort((a, b) => a.empties - b.empties || b.cell - a.cell);
  const chosen: Candidate = close[0] ?? {
    columns: 1,
    rows: 1,
    width: usableWidth,
    height: usableHeight,
    cell: 0,
    empties: 0,
  };

  const blockWidth = chosen.columns * chosen.width + (chosen.columns - 1) * gutter;
  const blockHeight = chosen.rows * chosen.height + (chosen.rows - 1) * gutter;
  const originX = (pageWidth - blockWidth) / 2;
  const originY = (pageHeight - blockHeight) / 2;

  const cardRects: Rect[] = [];
  for (let row = 0; row < chosen.rows; row++) {
    for (let col = 0; col < chosen.columns; col++) {
      cardRects.push({
        x: originX + col * (chosen.width + gutter),
        y: originY + row * (chosen.height + gutter),
        width: chosen.width,
        height: chosen.height,
      });
    }
  }

  const cuts: CutLine[] = [];
  if (spec.cutGuides) {
    const half = gutter / 2;
    const spanFrom = (start: number) => Math.max(0.5, start - half - CUT_TICK_MM);
    const spanTo = (end: number, limit: number) => Math.min(limit - 0.5, end + half + CUT_TICK_MM);
    for (let k = 0; k <= chosen.columns; k++) {
      const at = k === 0 ? originX - half : originX + k * chosen.width + (k - 1) * gutter + half;
      cuts.push({
        orientation: 'vertical',
        at: k === chosen.columns ? originX + blockWidth + half : at,
        from: spanFrom(originY),
        to: spanTo(originY + blockHeight, pageHeight),
      });
    }
    for (let k = 0; k <= chosen.rows; k++) {
      const at = k === 0 ? originY - half : originY + k * chosen.height + (k - 1) * gutter + half;
      cuts.push({
        orientation: 'horizontal',
        at: k === chosen.rows ? originY + blockHeight + half : at,
        from: spanFrom(originX),
        to: spanTo(originX + blockWidth, pageWidth),
      });
    }
  }

  return {
    pageWidth,
    pageHeight,
    columns: chosen.columns,
    rows: chosen.rows,
    perPage,
    cardWidth: chosen.width,
    cardHeight: chosen.height,
    gutter,
    margin,
    cell: chosen.cell,
    cardRects,
    cuts,
    unusedSlots: chosen.empties,
    readable: chosen.cell >= MIN_READABLE_CELL_MM,
  };
}
