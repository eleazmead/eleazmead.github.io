// Test data only. Nothing here is imported by the app.

export interface FixtureConfig {
  configVersion: number;
  event: { title: string; dateLabel: string };
  columns: { letter: string; min: number; max: number; theme: string }[];
  words: { number: number; word: string; clue?: string }[];
  defaults: Record<string, unknown>;
}

export function fixtureConfig(): FixtureConfig {
  return {
    configVersion: 1,
    event: { title: 'Fixture Night', dateLabel: 'Some day' },
    columns: ['V', 'W', 'X', 'Y', 'Z'].map((letter, i) => ({
      letter,
      min: i * 15 + 1,
      max: i * 15 + 15,
      theme: `Chapter ${letter}`,
    })),
    words: Array.from({ length: 75 }, (_, i) => ({ number: i + 1, word: `Word ${i + 1}` })),
    defaults: {
      layout: 'rows',
      pattern: 'x',
      autoDelaySec: 7,
      revealSec: 1,
      recentCount: 5,
      soundOn: false,
    },
  };
}

export class MemoryStorage implements Storage {
  readonly data = new Map<string, string>();
  /** Set to make every access, or only writes, throw like a real browser would. */
  failReads: Error | null = null;
  failWrites: Error | null = null;

  get length(): number {
    return this.data.size;
  }

  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }

  getItem(key: string): string | null {
    if (this.failReads) throw this.failReads;
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw this.failWrites;
    this.data.set(key, value);
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  clear(): void {
    this.data.clear();
  }
}

export function namedError(name: string): Error {
  const error = new Error(name);
  error.name = name;
  return error;
}
