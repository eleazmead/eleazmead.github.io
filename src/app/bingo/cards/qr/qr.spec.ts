import { defaultDesign } from '../design/card-design';
import { COLOR_PRESETS } from '../design/card-design';
import { QR_SIZE, encodeQr, reedSolomon } from './qr-encode';
import { AUTO_QR_COLORS, qrColors, qrColorsScan, qrLink } from './qr-style';

describe('encodeQr', () => {
  const link = qrLink('https://eleazmead.com', 'EM-8YS3-70001-TSYJ-J7Y0');

  it('builds a 25 module code with finder patterns and the dark module', () => {
    const matrix = encodeQr(link)!;
    expect(matrix).toHaveLength(QR_SIZE);
    expect(matrix.every((row) => row.length === QR_SIZE)).toBe(true);
    for (const [x, y] of [
      [0, 0],
      [18, 0],
      [0, 18],
    ]) {
      expect(matrix[y][x]).toBe(true);
      expect(matrix[y + 1][x + 1]).toBe(false);
      expect(matrix[y + 3][x + 3]).toBe(true);
    }
    expect(matrix[QR_SIZE - 8][8]).toBe(true);
  });

  it('matches the published Reed-Solomon example (HELLO WORLD, 1-M)', () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(reedSolomon(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it('refuses text it cannot hold', () => {
    expect(encodeQr('lowercase')).toBeNull();
    expect(encodeQr('A'.repeat(48))).toBeNull();
    expect(encodeQr('A'.repeat(47))).not.toBeNull();
  });
});

describe('qrLink', () => {
  it('drops the prefix and separators and stays within the small code', () => {
    const link = qrLink('https://eleazmead.com/', 'EM-8YS3-70001-TSYJ-J7Y0');
    expect(link).toBe('HTTPS://ELEAZMEAD.COM/V/8YS370001TSYJJ7Y0');
    expect(encodeQr(link)).not.toBeNull();
  });
});

describe('qrColors', () => {
  it('matches every preset and stays scannable, dark paper included', () => {
    for (const palette of Object.values(COLOR_PRESETS)) {
      expect(qrColorsScan(qrColors(palette, AUTO_QR_COLORS))).toBe(true);
    }
  });

  it('keeps the admin picks and flags a code that would not scan', () => {
    const card = defaultDesign('', '').colors;
    const inverted = qrColors(card, { code: '#ffffff', eyes: null, back: '#000000' });
    expect(inverted.code).toBe('#ffffff');
    expect(qrColorsScan(inverted)).toBe(false);
  });
});
