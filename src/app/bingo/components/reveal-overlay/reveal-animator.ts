export const FLIGHT_MS = 700;
export const REDUCED_FADE_MS = 250;
const FULL = 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)';

interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Narrows the edge of the card that points at the target, giving the funnel feel. */
function funnel(dx: number, dy: number): string {
  if (Math.abs(dy) >= Math.abs(dx)) {
    return dy > 0
      ? 'polygon(0% 0%, 100% 0%, 68% 100%, 32% 100%)'
      : 'polygon(32% 0%, 68% 0%, 100% 100%, 0% 100%)';
  }
  return dx > 0
    ? 'polygon(0% 0%, 100% 32%, 100% 68%, 0% 100%)'
    : 'polygon(0% 32%, 100% 0%, 100% 100%, 0% 68%)';
}

/** Keyframes that carry the card from where it is (first) to its tile (last). */
export function genieKeyframes(card: Box, target: Box): Keyframe[] {
  const dx = target.left + target.width / 2 - (card.left + card.width / 2);
  const dy = target.top + target.height / 2 - (card.top + card.height / 2);
  const sx = target.width / card.width;
  const sy = target.height / card.height;
  const skew = dx > 0 ? -9 : 9;
  return [
    { transform: 'translate(0px, 0px) scale(1, 1) skewX(0deg)', clipPath: FULL, opacity: 1 },
    {
      transform: `translate(${dx * 0.3}px, ${dy * 0.45}px) scale(${0.45 + sx / 2}, ${0.4 + sy / 2}) skewX(${skew}deg)`,
      clipPath: funnel(dx, dy),
      opacity: 0.95,
      offset: 0.45,
    },
    {
      transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy}) skewX(0deg)`,
      clipPath: FULL,
      opacity: 0.3,
    },
  ];
}

/** The tile to land on, scrolled into view if needed. Null when it cannot be shown. */
export function findTarget(root: ParentNode, number: number): DOMRect | null {
  const tile = root.querySelector<HTMLElement>(`[data-bingo-tile="${number}"]`);
  if (!tile) return null;
  let box = tile.getBoundingClientRect();
  const offScreen = () =>
    box.bottom < 0 || box.right < 0 || box.top > window.innerHeight || box.left > window.innerWidth;
  if (offScreen()) {
    tile.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    box = tile.getBoundingClientRect();
  }
  return box.width > 0 && box.height > 0 && !offScreen() ? box : null;
}
