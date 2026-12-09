import { signal } from '@angular/core';
import type { CardTemplate } from './card-design';
import { cardMetrics } from './card-metrics';

interface HeaderFontSpec {
  /** The font's own name, shown as is in the picker. */
  readonly name: string;
  readonly fallback: 'serif' | 'sans-serif' | 'cursive';
  readonly weights: readonly number[];
  readonly italic: boolean;
  /** Joined handwriting: letter spacing and capitals would break it. */
  readonly script?: boolean;
}

export const HEADER_FONTS = {
  cormorant: {
    name: 'Cormorant Garamond',
    fallback: 'serif',
    weights: [300, 400, 500, 600, 700],
    italic: true,
  },
  playfair: {
    name: 'Playfair Display',
    fallback: 'serif',
    weights: [400, 500, 600, 700, 800],
    italic: true,
  },
  cinzel: { name: 'Cinzel', fallback: 'serif', weights: [400, 500, 600, 700, 800], italic: false },
  jost: { name: 'Jost', fallback: 'sans-serif', weights: [300, 400, 500, 600, 700], italic: true },
  montserrat: {
    name: 'Montserrat',
    fallback: 'sans-serif',
    weights: [300, 400, 500, 600, 700],
    italic: true,
  },
  dancing: {
    name: 'Dancing Script',
    fallback: 'cursive',
    weights: [400, 500, 600, 700],
    italic: false,
    script: true,
  },
  greatvibes: {
    name: 'Great Vibes',
    fallback: 'cursive',
    weights: [400],
    italic: false,
    script: true,
  },
} as const satisfies Record<string, HeaderFontSpec>;

export type HeaderFontId = keyof typeof HEADER_FONTS;
/** 'template' keeps the font the chosen template was designed with. */
export type HeaderFont = HeaderFontId | 'template';
export const HEADER_FONT_IDS = Object.keys(HEADER_FONTS) as HeaderFontId[];

/** 0 keeps the template's weight. */
export const TEMPLATE_WEIGHT = 0;
/** Percent of the template's own title size. */
export const HEADER_SCALE = { min: 60, max: 160, step: 5, default: 100 } as const;

export interface HeaderChoice {
  readonly template: CardTemplate;
  readonly headerText: string;
  readonly headerFont: HeaderFont;
  readonly headerWeight: number;
  readonly headerScale: number;
}

interface TemplateTitle {
  readonly font: HeaderFontId;
  readonly weight: number;
  readonly italic: boolean;
  /** In em. */
  readonly spacing: number;
  readonly uppercase: boolean;
}

const TEMPLATE_TITLES: Readonly<Record<CardTemplate, TemplateTitle>> = {
  wire: { font: 'jost', weight: 500, italic: false, spacing: 0, uppercase: false },
  lace: { font: 'cormorant', weight: 600, italic: true, spacing: 0, uppercase: false },
  editorial: { font: 'jost', weight: 500, italic: false, spacing: 0.22, uppercase: true },
  blush: { font: 'cormorant', weight: 600, italic: true, spacing: 0, uppercase: false },
  frame: { font: 'cormorant', weight: 600, italic: false, spacing: 0.08, uppercase: true },
  noir: { font: 'cormorant', weight: 600, italic: false, spacing: 0.14, uppercase: true },
};

export interface TitleStyle {
  readonly font: HeaderFontId;
  readonly family: string;
  readonly weight: number;
  readonly italic: boolean;
  readonly spacing: number;
  readonly uppercase: boolean;
}

/** The title's look: the template's, with the admin's font and weight on top. */
export function titleStyle(choice: HeaderChoice): TitleStyle {
  const base = TEMPLATE_TITLES[choice.template];
  const font = choice.headerFont === 'template' ? base.font : choice.headerFont;
  const spec: HeaderFontSpec = HEADER_FONTS[font];
  const wanted = choice.headerWeight || base.weight;
  // A font without the wanted weight takes its closest one, so nothing is faked.
  const weight = spec.weights.reduce((best, w) =>
    Math.abs(w - wanted) < Math.abs(best - wanted) ? w : best,
  );
  return {
    font,
    family: `'${spec.name}', ${spec.fallback}`,
    weight,
    italic: base.italic && spec.italic,
    spacing: spec.script ? 0 : base.spacing,
    uppercase: !spec.script && base.uppercase,
  };
}

/** Bumped when a web font arrives, so titles measured with a stand-in are measured again. */
const fontsLoaded = signal(0);
let watchingFonts = false;
let context: CanvasRenderingContext2D | null | undefined;

/** The title's width in em. */
function titleWidth(text: string, style: TitleStyle): number {
  if (!watchingFonts) {
    watchingFonts = true;
    globalThis.document?.fonts?.addEventListener?.('loadingdone', () =>
      // Deferred: this can fire while a template is being drawn.
      setTimeout(() => fontsLoaded.update((n) => n + 1)),
    );
  }
  fontsLoaded();
  context ??= globalThis.document?.createElement('canvas').getContext('2d') ?? null;
  const shown = style.uppercase ? text.toUpperCase() : text;
  const spacing = shown.length * style.spacing;
  if (!context) return shown.length * (style.uppercase ? 0.65 : 0.5) + spacing;
  context.font = `${style.italic ? 'italic ' : ''}${style.weight} 100px ${style.family}`;
  return context.measureText(shown).width / 100 + spacing;
}

const MIN_TITLE_MM = 2.4;

/**
 * The title's font size in mm on a card of this size: the template's size times the admin's
 * scale, held to what fits on one line in the header. `limited` says the scale was cut short.
 */
export function titleSize(
  choice: HeaderChoice,
  width: number,
  height: number,
  inset: number,
): { readonly mm: number; readonly limited: boolean } {
  const { pad, header } = cardMetrics(width, height);
  const em = titleWidth(choice.headerText, titleStyle(choice));
  const room = width - 2 * pad - inset;
  const fit = em > 0 ? (room * 0.97) / em : header;
  const wanted = Math.min(header * 0.46, fit) * (choice.headerScale / 100);
  const mm = Math.max(MIN_TITLE_MM, Math.min(wanted, header * 0.8, fit));
  return { mm, limited: wanted - mm > 0.05 };
}

const LINK_ID = 'bingo-header-fonts';

/** Adds the header fonts to the page. Only the card wizard calls this. */
export function loadHeaderFonts(): void {
  if (document.getElementById(LINK_ID)) return;
  const families = HEADER_FONT_IDS.map((id) => {
    const { name, weights, italic }: HeaderFontSpec = HEADER_FONTS[id];
    const axis = italic
      ? `ital,wght@${[0, 1].flatMap((i) => weights.map((w) => `${i},${w}`)).join(';')}`
      : `wght@${weights.join(';')}`;
    return `family=${name.replace(/ /g, '+')}:${axis}`;
  });
  const link = document.createElement('link');
  link.id = LINK_ID;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap`;
  document.head.appendChild(link);
}
