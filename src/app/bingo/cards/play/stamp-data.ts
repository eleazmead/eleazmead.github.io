/** One stamp shape, drawn in a 24 x 24 box. A stroke shape is a line, not a filled area. */
export interface StampIcon {
  readonly d: string;
  readonly stroke?: boolean;
}

/** Five petals, each a circle: the union of same-direction circles fills as one flower. */
const petal = (cx: number, cy: number) =>
  `M${cx - 4.2} ${cy}a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0-8.4 0z`;

export const STAMP_ICONS = {
  heart: {
    d: 'M12 21.2C5.2 15.6 2.5 12.2 2.5 8.4 2.5 5.4 4.8 3.2 7.6 3.2c1.8 0 3.4.9 4.4 2.4 1-1.5 2.6-2.4 4.4-2.4 2.8 0 5.1 2.2 5.1 5.2 0 3.8-2.7 7.2-9.5 12.8z',
  },
  flower: {
    d: [
      petal(12, 6.2),
      petal(17.52, 10.21),
      petal(15.41, 16.69),
      petal(8.59, 16.69),
      petal(6.48, 10.21),
    ].join(''),
  },
  star: { d: 'M12 2.6l2.8 6 6.5.8-4.8 4.5 1.3 6.5L12 17.1l-5.8 3.3 1.3-6.5L2.7 9.4l6.5-.8z' },
  sparkle: {
    d: 'M12 2c.9 5.2 3.8 8.1 10 10-6.2 1.9-9.1 4.8-10 10-.9-5.2-3.8-8.1-10-10 6.2-1.9 9.1-4.8 10-10z',
  },
  dot: { d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z' },
  diamond: { d: 'M12 2.5l7.5 9.5-7.5 9.5L4.5 12z' },
  check: { d: 'M4.5 12.5l5.2 5.3L19.8 6.2', stroke: true },
  cross: { d: 'M5.5 5.5l13 13M18.5 5.5l-13 13', stroke: true },
} as const satisfies Record<string, StampIcon>;

export type StampIconId = keyof typeof STAMP_ICONS;
export const STAMP_ICON_IDS = Object.keys(STAMP_ICONS) as StampIconId[];

/** The site's own palette, deepened a little so an ink mark reads on white paper. */
export const STAMP_COLORS = {
  red: '#b23a48',
  blush: '#d28a98',
  gold: '#c9a24d',
  taupe: '#a98468',
  ink: '#3a2f2a',
} as const;

export type StampColorId = keyof typeof STAMP_COLORS;
export const STAMP_COLOR_IDS = Object.keys(STAMP_COLORS) as StampColorId[];

export const DEFAULT_STAMP: { readonly icon: StampIconId; readonly color: StampColorId } = {
  icon: 'heart',
  color: 'red',
};

/**
 * One stamp on one square. Everything that makes a mark look hand pressed is stored with it, so
 * the same mark is drawn again after a reload: its tilt, how far it landed off centre, how
 * squashed it came out, how much ink it took, and the seed of its ragged edge and ink specks.
 */
export interface StampMark {
  readonly icon: StampIconId;
  readonly color: StampColorId;
  /** Degrees. */
  readonly rot: number;
  /** Offset from the square's centre, as a share of the square. */
  readonly dx: number;
  readonly dy: number;
  readonly sx: number;
  readonly sy: number;
  /** 0 to 1: how heavy the ink is. */
  readonly ink: number;
  readonly seed: number;
}

/** A new mark. No two come out alike: tilt, position, squash, ink and edge are all drawn fresh. */
export function makeMark(
  icon: StampIconId,
  color: StampColorId,
  random: () => number = Math.random,
): StampMark {
  const sx = 0.86 + random() * 0.2;
  return {
    icon,
    color,
    rot: (random() < 0.5 ? -1 : 1) * (4 + random() * 14),
    dx: (random() - 0.5) * 0.2,
    dy: (random() - 0.5) * 0.2,
    sx,
    sy: sx * (0.92 + random() * 0.16),
    ink: 0.68 + random() * 0.2,
    seed: Math.floor(random() * 1000),
  };
}

const num = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** Whether stored data is a mark this version can draw. */
export function isStampMark(value: unknown): value is StampMark {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['icon'] === 'string' &&
    v['icon'] in STAMP_ICONS &&
    typeof v['color'] === 'string' &&
    v['color'] in STAMP_COLORS &&
    [v['rot'], v['dx'], v['dy'], v['sx'], v['sy'], v['ink'], v['seed']].every(num)
  );
}
