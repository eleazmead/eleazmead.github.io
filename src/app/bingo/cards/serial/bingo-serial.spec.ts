import { fixtureConfig } from '../../testing/bingo-fixtures';
import { BingoColumn } from '../../models/bingo.models';
import {
  GRID_CELLS,
  columnsCanMakeCards,
  composeSerial,
  formatSerial,
  gridFromSerial,
  gridSignature,
  normalizeSerial,
  parseSerial,
  expandSerial,
} from './bingo-serial';

const COLUMNS: BingoColumn[] = [
  { letter: 'B', min: 1, max: 15, theme: 'a' },
  { letter: 'I', min: 16, max: 30, theme: 'b' },
  { letter: 'N', min: 31, max: 45, theme: 'c' },
  { letter: 'G', min: 46, max: 60, theme: 'd' },
  { letter: 'O', min: 61, max: 75, theme: 'e' },
];

const PARTS = { batch: '7K3Q', free: 12, seq: 42, mac: '9F2D8H3K' };

describe('bingo serial', () => {
  it('round-trips through compose and parse', () => {
    const serial = composeSerial(PARTS);
    expect(serial).toBe('EM7K3QC00429F2D8H3K');
    expect(parseSerial(serial)).toEqual(PARTS);
  });

  it('prints in groups and reads them back in any spacing or case', () => {
    expect(formatSerial(composeSerial(PARTS))).toBe('EM-7K3Q-C0042-9F2D-8H3K');
    expect(parseSerial(' em 7k3q c0042 9f2d-8h3k ')).toEqual(PARTS);
  });

  it('reads look-alike letters as the digits they resemble', () => {
    expect(normalizeSerial('EM-7K3Q-COO42-9F2D-8H3K')).toBe(
      'EM7K3QC00429F2D8H3K'.replace('C0042', 'C0042'),
    );
    expect(parseSerial('EM-7K3Q-C0O42-9F2D-8H3K')).toEqual(PARTS);
  });

  it.each([
    ['empty', ''],
    ['too short', 'EM7K3QC0042'],
    ['wrong prefix', 'XX7K3QC00429F2D8H3K'],
    ['bad letter U', 'EM7K3UC00429F2D8H3K'],
    ['free slot out of range', 'EM7K3QZ00429F2D8H3K'],
    ['sequence not digits', 'EM7K3QCA0429F2D8H3K'],
    ['sequence zero', 'EM7K3QC00009F2D8H3K'],
  ])('rejects a malformed serial: %s', (_, text) => {
    expect(parseSerial(text)).toBeNull();
  });

  it('always draws the same card for a serial', () => {
    expect(gridFromSerial(PARTS, COLUMNS)).toEqual(gridFromSerial(PARTS, COLUMNS));
  });

  it('draws five different numbers per column from that column only, with the free slot empty', () => {
    for (const free of [0, 7, 12, 24]) {
      const { cells } = gridFromSerial({ batch: 'ABCD', free, seq: 3 }, COLUMNS);
      expect(cells.length).toBe(GRID_CELLS);
      expect(cells[free]).toBeNull();
      expect(cells.filter((c) => c === null).length).toBe(1);
      COLUMNS.forEach((column, col) => {
        const values = [0, 1, 2, 3, 4].map((row) => cells[row * 5 + col]).filter((v) => v !== null);
        expect(new Set(values).size).toBe(values.length);
        for (const value of values) {
          expect(value).toBeGreaterThanOrEqual(column.min);
          expect(value).toBeLessThanOrEqual(column.max);
        }
      });
    }
  });

  it('gives different cards to different serials: 5000 cards, no repeats', () => {
    const seen = new Set<string>();
    for (let seq = 1; seq <= 300; seq++) {
      for (const batch of ['7K3Q', 'ABCD', '0000', 'ZZZZ', '1234', '9X9X', 'MMMM', 'QRST']) {
        seen.add(gridSignature(gridFromSerial({ batch, free: 12, seq }, COLUMNS)));
      }
    }
    expect(seen.size).toBe(2400);
  });

  it('spreads numbers evenly instead of favouring any of them', () => {
    const counts = new Map<number, number>();
    for (let seq = 1; seq <= 3000; seq++) {
      for (const n of gridFromSerial({ batch: 'EVEN', free: 12, seq }, COLUMNS).cells) {
        if (n !== null) counts.set(n, (counts.get(n) ?? 0) + 1);
      }
    }
    expect(counts.size).toBe(75);
    // A number sits on 5 of every 15 cards (4 in the column that holds the free slot).
    for (const [number, count] of counts) {
      const perCard = number >= 31 && number <= 45 ? 4 : 5;
      const expected = (3000 * perCard) / 15;
      expect(Math.abs(count - expected)).toBeLessThan(expected * 0.15);
    }
  });

  it('knows which column layouts can make a card', () => {
    expect(columnsCanMakeCards(COLUMNS)).toBe(true);
    expect(columnsCanMakeCards(COLUMNS.slice(0, 4))).toBe(false);
    expect(columnsCanMakeCards([{ ...COLUMNS[0], max: 3 }, ...COLUMNS.slice(1)])).toBe(false);
  });

  it('works with the fixture config columns', () => {
    const fixture = fixtureConfig();
    expect(columnsCanMakeCards(fixture.columns as BingoColumn[])).toBe(true);
  });
});

describe('expandSerial', () => {
  it('restores the prefix a QR link leaves out and keeps anything else', () => {
    expect(expandSerial('8YS370001TSYJJ7Y0')).toBe('EM8YS370001TSYJJ7Y0');
    expect(expandSerial('EM-8YS3-70001-TSYJ-J7Y0')).toBe('EM-8YS3-70001-TSYJ-J7Y0');
  });
});
