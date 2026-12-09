import { STAMP_COLORS, STAMP_ICONS, isStampMark, makeMark } from './stamp-data';

describe('stamp marks', () => {
  it('never come out the same twice', () => {
    const marks = Array.from({ length: 40 }, () => makeMark('heart', 'red'));
    for (const key of ['rot', 'dx', 'dy', 'sx', 'sy', 'ink', 'seed'] as const)
      expect(new Set(marks.map((m) => m[key])).size).toBeGreaterThan(30);
  });

  it('always tilt a little, never sit dead straight', () => {
    for (let i = 0; i < 200; i++)
      expect(Math.abs(makeMark('star', 'gold').rot)).toBeGreaterThanOrEqual(4);
  });

  it('stay inside the square and keep enough ink to see', () => {
    for (let i = 0; i < 200; i++) {
      const m = makeMark('dot', 'ink');
      expect(Math.abs(m.dx)).toBeLessThanOrEqual(0.1);
      expect(Math.abs(m.dy)).toBeLessThanOrEqual(0.1);
      expect(m.ink).toBeGreaterThanOrEqual(0.68);
      expect(m.ink).toBeLessThanOrEqual(0.88);
    }
  });

  it('are recognised when stored, and rejected when they are not ours', () => {
    expect(isStampMark(makeMark('flower', 'blush'))).toBe(true);
    expect(isStampMark({ ...makeMark('heart', 'red'), icon: 'skull' })).toBe(false);
    expect(isStampMark({ ...makeMark('heart', 'red'), rot: 'x' })).toBe(false);
    expect(isStampMark(null)).toBe(false);
  });

  it('offers the default of a red heart', () => {
    expect(STAMP_ICONS.heart).toBeTruthy();
    expect(STAMP_COLORS.red).toBe('#b23a48');
  });
});
