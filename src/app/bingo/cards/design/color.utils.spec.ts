import { isDark, isHexColor, mixHex, normalizeHex, readableOn, rgba } from './color.utils';

describe('colour utils', () => {
  it('reads hex in any common spelling', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc');
    expect(normalizeHex('b8957e')).toBe('#b8957e');
    expect(normalizeHex(' #B8957E ')).toBe('#b8957e');
    for (const bad of ['', '#12', '#12345', '#GGGGGG', 'red', 'rgb(1,2,3)']) {
      expect(normalizeHex(bad)).toBeNull();
      expect(isHexColor(bad)).toBe(false);
    }
  });

  it('writes plain rgba, never a CSS Color 4 function', () => {
    expect(rgba('#b8957e', 0.5)).toBe('rgba(184, 149, 126, 0.5)');
    expect(mixHex('#000000', '#ffffff', 0.5)).toMatch(/^#[0-9a-f]{6}$/);
    expect(mixHex('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixHex('#000000', '#ffffff', 1)).toBe('#ffffff');
  });

  it('picks readable text and spots dark paper', () => {
    expect(readableOn('#ffffff')).toBe('#161210');
    expect(readableOn('#121212')).toBe('#ffffff');
    expect(readableOn('#d9a0a8')).toBe('#161210');
    expect(isDark('#121212')).toBe(true);
    expect(isDark('#fbf7f2')).toBe(false);
  });
});
