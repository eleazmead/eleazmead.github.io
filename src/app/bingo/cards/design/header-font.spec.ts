import { defaultDesign } from './card-design';
import { titleSize, titleStyle } from './header-font';

const design = defaultDesign('Eleaz and Mead', 'January 2027');
const size = (change: Partial<typeof design>) => titleSize({ ...design, ...change }, 94, 138, 0);

describe('header font', () => {
  it('keeps the template look until something is chosen', () => {
    expect(titleStyle(design)).toMatchObject({ font: 'cormorant', weight: 600, italic: true });
    expect(titleStyle({ ...design, template: 'editorial' })).toMatchObject({
      font: 'jost',
      weight: 500,
      uppercase: true,
    });
  });

  it('uses the closest weight the chosen font has', () => {
    const choice = { ...design, headerFont: 'greatvibes' as const, headerWeight: 700 };
    expect(titleStyle(choice).weight).toBe(400);
    expect(titleStyle({ ...design, headerFont: 'playfair', headerWeight: 300 }).weight).toBe(400);
  });

  it('never tracks or capitalises a script font', () => {
    expect(titleStyle({ ...design, template: 'noir', headerFont: 'dancing' })).toMatchObject({
      spacing: 0,
      uppercase: false,
      italic: false,
    });
  });

  it('scales the title and stops where it no longer fits', () => {
    const normal = size({}).mm;
    expect(size({ headerScale: 60 }).mm).toBeCloseTo(normal * 0.6, 5);
    expect(size({ headerScale: 130 }).mm).toBeGreaterThan(normal);
    const long = size({ headerText: 'x'.repeat(40), headerScale: 160 });
    expect(long.limited).toBe(true);
    expect(long.mm).toBeCloseTo(size({ headerText: 'x'.repeat(40) }).mm, 5);
  });
});
