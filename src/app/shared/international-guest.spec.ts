import {
  isInternationalGuest,
  timelineDescriptionKey,
  visibleQaItems,
} from './international-guest';
import { GuestRow } from './models/guest.model';

describe('international guests', () => {
  const row = (international: string) => ({ international }) as GuestRow;

  it('treats only "1" as international', () => {
    expect(isInternationalGuest(row('1'))).toBe(true);
    expect(isInternationalGuest(row(' 1 '))).toBe(true);
    expect(isInternationalGuest(row('0'))).toBe(false);
    expect(isInternationalGuest(row(''))).toBe(false);
    expect(isInternationalGuest(null)).toBe(false);
  });

  it('rewords only the break description for local guests', () => {
    expect(timelineDescriptionKey('break', false)).toMatch(/descriptionLocal$/);
    expect(timelineDescriptionKey('break', true)).toMatch(/\.description$/);
    expect(timelineDescriptionKey('sde', false)).toMatch(/\.description$/);
  });

  it('hides the flights question from local guests only', () => {
    const ids = ['kids', 'flightAccom', 'giftBlessing'];

    expect(visibleQaItems(ids, false)).toEqual(['kids', 'giftBlessing']);
    expect(visibleQaItems(ids, true)).toEqual(ids);
  });
});
