import { AUTO_QR_COLORS, QrColorChoice, QrStyle } from '../qr/qr-style';
import { GRID_CELLS } from '../serial/bingo-serial';
import { HEADER_SCALE, HeaderFont, TEMPLATE_WEIGHT } from './header-font';

export interface CardColors {
  /** Text and lines. */
  readonly ink: string;
  /** The card's background. */
  readonly paper: string;
  /** Headings, the free slot and decoration. */
  readonly accent: string;
}

export const TEMPLATE_IDS = ['lace', 'editorial', 'blush', 'frame', 'noir'] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];
/** What a card can be drawn as: the five templates, or the plain wireframe the verify page uses. */
export type CardTemplate = TemplateId | 'wire';

export const CELL_CONTENTS = ['both', 'number', 'word'] as const;
export type CellContent = (typeof CELL_CONTENTS)[number];

export const MONOGRAM_CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
export type MonogramCorner = (typeof MONOGRAM_CORNERS)[number];

/** Ready-made palettes. The first is the website's own. */
export const COLOR_PRESETS: Readonly<Record<string, CardColors>> = {
  site: { ink: '#1a1715', paper: '#fbf7f2', accent: '#b8957e' },
  blush: { ink: '#3a2f2a', paper: '#fdf2f0', accent: '#d9a0a8' },
  mono: { ink: '#121212', paper: '#ffffff', accent: '#8b776b' },
  noir: { ink: '#f4ede4', paper: '#121212', accent: '#e9d5a8' },
};
export const COLOR_PRESET_IDS = Object.keys(COLOR_PRESETS);

/** The palette each template looks best in. */
export const TEMPLATE_DEFAULT_COLORS: Readonly<Record<TemplateId, CardColors>> = {
  lace: COLOR_PRESETS['site'],
  editorial: COLOR_PRESETS['mono'],
  blush: COLOR_PRESETS['blush'],
  frame: COLOR_PRESETS['site'],
  noir: COLOR_PRESETS['noir'],
};

export interface CardDesign {
  readonly template: CardTemplate;
  readonly colors: CardColors;
  readonly headerText: string;
  readonly headerFont: HeaderFont;
  readonly headerWeight: number;
  /** Percent of the template's title size. */
  readonly headerScale: number;
  readonly footerText: string;
  readonly freeText: string;
  readonly cellContent: CellContent;
  readonly monogramCorner: MonogramCorner;
  /** Uploaded as a JPEG, PNG or WebP and kept as a data URL. Never an SVG. */
  readonly monogramImage: string | null;
  readonly watermarkImage: string | null;
  /** 0.05 to 0.4. */
  readonly watermarkOpacity: number;
  readonly qrEnabled: boolean;
  readonly qrStyle: QrStyle;
  readonly qrColors: QrColorChoice;
}

export const DEFAULT_FREE_SLOT = 12;
export const CENTER_CELL = DEFAULT_FREE_SLOT;

export function isCell(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < GRID_CELLS;
}

export function defaultDesign(headerText: string, footerText: string): CardDesign {
  return {
    template: 'lace',
    colors: TEMPLATE_DEFAULT_COLORS.lace,
    headerText,
    headerFont: 'template',
    headerWeight: TEMPLATE_WEIGHT,
    headerScale: HEADER_SCALE.default,
    footerText,
    freeText: 'FREE',
    cellContent: 'both',
    monogramCorner: 'top-left',
    monogramImage: null,
    watermarkImage: null,
    watermarkOpacity: 0.12,
    qrEnabled: true,
    qrStyle: 'ribbon',
    qrColors: AUTO_QR_COLORS,
  };
}

/** The verify page's card: plain lines on white, with no styling to match. */
export function wireframeDesign(headerText: string, footerText: string): CardDesign {
  return {
    ...defaultDesign(headerText, footerText),
    template: 'wire',
    colors: { ink: '#1f1f1f', paper: '#ffffff', accent: '#8c8c8c' },
    qrEnabled: false,
  };
}

export function sameColors(a: CardColors, b: CardColors): boolean {
  return a.ink === b.ink && a.paper === b.paper && a.accent === b.accent;
}

/** A card ready to draw: its printed serial and its 25 cells. */
export interface RenderedCard {
  readonly serial: string;
  readonly cells: readonly (number | null)[];
}
