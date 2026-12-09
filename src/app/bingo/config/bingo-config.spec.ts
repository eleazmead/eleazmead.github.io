import { fixtureConfig, FixtureConfig } from '../testing/bingo-fixtures';
import { validateBingoConfig } from './bingo-config-validator';
import bundled from './bingo.config.json';

function problems(change: (config: FixtureConfig) => void): string[] {
  const config = fixtureConfig();
  change(config);
  const result = validateBingoConfig(config);
  return result.ok ? [] : result.errors.map((e) => `${e.field}: ${e.message}`);
}

describe('bingo config', () => {
  it('accepts the committed bingo.config.json', () => {
    const result = validateBingoConfig(bundled);
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it('derives each letter from the column ranges', () => {
    const result = validateBingoConfig(fixtureConfig());
    expect(result.ok && [result.config.words[0].letter, result.config.words[74].letter]).toEqual([
      'V',
      'Z',
    ]);
  });

  it('reports a missing number', () => {
    expect(problems((c) => c.words.splice(10, 1)).join()).toContain('Missing number 11.');
  });

  it('reports a duplicate number', () => {
    expect(problems((c) => (c.words[1].number = 1)).join()).toContain('Duplicate number 1.');
  });

  it('reports an empty word', () => {
    expect(problems((c) => (c.words[4].word = '   ')).join()).toContain(
      'Number 5 has an empty word.',
    );
  });

  it('reports a word over 40 characters', () => {
    expect(problems((c) => (c.words[0].word = 'a'.repeat(41))).join()).toContain(
      'Number 1 is longer than 40 characters.',
    );
  });

  it('reports overlapping columns', () => {
    expect(problems((c) => (c.columns[1].min = 15)).join()).toContain(
      'Overlap: number 15 is covered by 2 columns.',
    );
  });

  it('reports a gap between columns', () => {
    expect(problems((c) => (c.columns[1].min = 17)).join()).toContain(
      'Gap: number 16 is not covered',
    );
  });

  it.each([
    ['layout', 'grid'],
    ['pattern', 'star'],
    ['autoDelaySec', 2],
    ['revealSec', 6],
    // Manual is a live choice only: a config default must be a timed hold.
    ['revealSec', 0],
    ['recentCount', 7],
    ['soundOn', 'yes'],
  ])('reports an out of range default for %s', (key, value) => {
    expect(problems((c) => (c.defaults[key] = value)).join()).toContain(`defaults.${key}`);
  });

  it('accepts the longest timed reveal as a default', () => {
    expect(problems((c) => (c.defaults['revealSec'] = 8))).toEqual([]);
  });

  it('trims a clue and treats blank text as no clue', () => {
    const config = fixtureConfig();
    config.words[0].clue = '  A hint  ';
    config.words[1].clue = '   ';
    const result = validateBingoConfig(config);
    expect(result.ok && result.config.words.slice(0, 2).map((w) => w.clue)).toEqual(['A hint', '']);
  });

  it('rejects a clue that is not text', () => {
    expect(problems((c) => ((c.words[0] as { clue?: unknown }).clue = 5)).join()).toContain('clue');
  });

  it('only warns about repeated word text', () => {
    const config = fixtureConfig();
    config.words[1].word = config.words[0].word;
    const result = validateBingoConfig(config);
    expect(result.ok && result.warnings.length).toBe(1);
  });
});
