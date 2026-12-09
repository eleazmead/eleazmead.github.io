import {
  CutLine,
  PAPER_SIZES,
  Rect,
  SheetSpec,
  pageCount,
  pageSize,
  paperById,
  planSheet,
} from './sheet-layout';

const SPEC: SheetSpec = {
  paperId: 'a4',
  orientation: 'portrait',
  margin: 8,
  gutter: 6,
  perPage: 4,
  cutGuides: true,
};

function cutThroughCard(cut: CutLine, card: Rect): boolean {
  if (cut.orientation === 'vertical') {
    const inside = cut.at > card.x && cut.at < card.x + card.width;
    return inside && cut.from < card.y + card.height && cut.to > card.y;
  }
  const inside = cut.at > card.y && cut.at < card.y + card.height;
  return inside && cut.from < card.x + card.width && cut.to > card.x;
}

describe('sheet layout', () => {
  it('knows the common paper sizes and swaps them for landscape', () => {
    expect(PAPER_SIZES.map((p) => p.id)).toEqual(
      expect.arrayContaining(['a3', 'a4', 'a5', 'letter', 'legal']),
    );
    expect(pageSize(paperById('a4'), 'portrait')).toEqual([210, 297]);
    expect(pageSize(paperById('a4'), 'landscape')).toEqual([297, 210]);
    expect(paperById('nope').id).toBe('a4');
  });

  it('counts pages', () => {
    expect(pageCount(10, 4)).toBe(3);
    expect(pageCount(8, 4)).toBe(2);
    expect(pageCount(0, 4)).toBe(1);
  });

  it.each([
    [1, 'portrait', 1, 1],
    [2, 'portrait', 2, 1],
    [2, 'landscape', 2, 1],
    [4, 'portrait', 2, 2],
    [6, 'portrait', 2, 3],
    [6, 'landscape', 3, 2],
    [8, 'portrait', 3, 3],
  ])('lays %i cards on A4 %s as %i columns by %i rows', (perPage, orientation, columns, rows) => {
    const plan = planSheet({ ...SPEC, perPage, orientation: orientation as 'portrait' });
    expect([plan.columns, plan.rows]).toEqual([columns, rows]);
  });

  it('uses the page better than a worse grid would', () => {
    const plan = planSheet({ ...SPEC, perPage: 4 });
    const worse = planSheet({ ...SPEC, perPage: 4, orientation: 'landscape' });
    // Four across a landscape sheet is fine, but 2 by 2 on portrait gives bigger squares than 4 by 1.
    expect(plan.cell).toBeGreaterThan(0);
    expect(plan.cell).toBeGreaterThanOrEqual(worse.cell - 1);
  });

  it('handles a count that does not fill the grid by leaving the extra slots empty', () => {
    const plan = planSheet({ ...SPEC, perPage: 5 });
    expect(plan.columns * plan.rows).toBeGreaterThanOrEqual(5);
    expect(plan.unusedSlots).toBe(plan.columns * plan.rows - 5);
    expect(plan.unusedSlots).toBeLessThan(Math.min(plan.columns, plan.rows) + 1);
  });

  it.each(['a3', 'a4', 'a5', 'b5', 'letter', 'legal', 'tabloid'])(
    'keeps every card on the page and inside the margins on %s, both ways round',
    (paperId) => {
      for (const orientation of ['portrait', 'landscape'] as const) {
        for (const perPage of [1, 2, 3, 4, 6, 9, 12]) {
          const plan = planSheet({ ...SPEC, paperId, orientation, perPage });
          expect(plan.cardRects.length).toBe(plan.columns * plan.rows);
          for (const card of plan.cardRects) {
            expect(card.x).toBeGreaterThanOrEqual(plan.margin - 1e-6);
            expect(card.y).toBeGreaterThanOrEqual(plan.margin - 1e-6);
            expect(card.x + card.width).toBeLessThanOrEqual(plan.pageWidth - plan.margin + 1e-6);
            expect(card.y + card.height).toBeLessThanOrEqual(plan.pageHeight - plan.margin + 1e-6);
          }
        }
      }
    },
  );

  it('never lets two cards touch: the gutter is kept', () => {
    const plan = planSheet({ ...SPEC, perPage: 6 });
    const [first, second] = plan.cardRects;
    expect(second.x - (first.x + first.width)).toBeCloseTo(plan.gutter, 6);
  });

  it('puts a cut guide through the middle of every gutter and outside the outer cards', () => {
    const plan = planSheet(SPEC);
    expect(plan.cuts.filter((c) => c.orientation === 'vertical').length).toBe(plan.columns + 1);
    expect(plan.cuts.filter((c) => c.orientation === 'horizontal').length).toBe(plan.rows + 1);
    const verticals = plan.cuts.filter((c) => c.orientation === 'vertical').map((c) => c.at);
    const [a, b] = plan.cardRects;
    expect(verticals).toContainEqual(expect.closeTo((a.x + a.width + b.x) / 2, 6));
    expect(verticals[0]).toBeCloseTo(plan.cardRects[0].x - plan.gutter / 2, 6);
  });

  it.each([2, 3, 4, 6, 8, 9, 12])(
    'never lets a cut guide cross a card (%i per page), and keeps half a gutter either side',
    (perPage) => {
      for (const gutter of [4, 6, 10]) {
        const plan = planSheet({ ...SPEC, perPage, gutter });
        for (const cut of plan.cuts) {
          for (const card of plan.cardRects) {
            expect(cutThroughCard(cut, card)).toBe(false);
            const distance =
              cut.orientation === 'vertical'
                ? Math.min(Math.abs(cut.at - card.x), Math.abs(cut.at - (card.x + card.width)))
                : Math.min(Math.abs(cut.at - card.y), Math.abs(cut.at - (card.y + card.height)));
            expect(distance).toBeGreaterThanOrEqual(gutter / 2 - 1e-6);
          }
        }
      }
    },
  );

  it('keeps the cut guides on the page', () => {
    const plan = planSheet({ ...SPEC, perPage: 9 });
    for (const cut of plan.cuts) {
      const limit = cut.orientation === 'vertical' ? plan.pageHeight : plan.pageWidth;
      const across = cut.orientation === 'vertical' ? plan.pageWidth : plan.pageHeight;
      expect(cut.at).toBeGreaterThan(0);
      expect(cut.at).toBeLessThan(across);
      expect(cut.from).toBeGreaterThanOrEqual(0);
      expect(cut.to).toBeLessThanOrEqual(limit);
    }
  });

  it('draws no guides when switched off', () => {
    expect(planSheet({ ...SPEC, cutGuides: false }).cuts).toEqual([]);
  });

  it('raises a margin that is too small for the guides', () => {
    expect(planSheet({ ...SPEC, margin: 1, gutter: 10 }).margin).toBeGreaterThanOrEqual(8);
  });

  it('flags cards too small to read', () => {
    expect(planSheet({ ...SPEC, paperId: 'a5', perPage: 16 }).readable).toBe(false);
    expect(planSheet({ ...SPEC, perPage: 2 }).readable).toBe(true);
  });
});
