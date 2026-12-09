import {
  AUTO_DELAY_MAX,
  AUTO_DELAY_MIN,
  BINGO_NUMBER_COUNT,
  BingoColumn,
  BingoConfig,
  BingoDefaults,
  LAYOUT_IDS,
  PATTERN_IDS,
  RECENT_COUNTS,
  REVEAL_SECONDS,
} from '../models/bingo.models';
import { isIntegerIn, isRecord } from '../services/guards';

export const MAX_WORD_LENGTH = 40;
const COLUMN_COUNT = 5;

export interface ConfigProblem {
  readonly number: number | null;
  readonly field: string;
  readonly message: string;
}

export type ConfigResult =
  | { readonly ok: true; readonly config: BingoConfig; readonly warnings: readonly ConfigProblem[] }
  | { readonly ok: false; readonly errors: readonly ConfigProblem[] };

type Report = (field: string, message: string, number?: number | null) => void;

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function validateColumns(raw: unknown, report: Report): BingoColumn[] {
  if (!Array.isArray(raw) || raw.length !== COLUMN_COUNT) {
    report('columns', `Expected exactly ${COLUMN_COUNT} columns.`);
    return [];
  }
  const columns: BingoColumn[] = [];
  raw.forEach((item: unknown, index) => {
    const field = `columns[${index}]`;
    if (!isRecord(item)) {
      report(field, 'Column must be an object.');
      return;
    }
    const { letter, min, max, theme } = item;
    if (!isText(letter)) report(`${field}.letter`, 'Letter must be a non-empty string.');
    if (!isText(theme)) report(`${field}.theme`, 'Theme must be a non-empty string.');
    if (
      !isIntegerIn(min, 1, BINGO_NUMBER_COUNT) ||
      !isIntegerIn(max, 1, BINGO_NUMBER_COUNT) ||
      min > max
    ) {
      report(field, `Range must be whole numbers, 1 <= min <= max <= ${BINGO_NUMBER_COUNT}.`);
      return;
    }
    if (isText(letter) && isText(theme)) {
      columns.push({ letter: letter.trim(), min, max, theme: theme.trim() });
    }
  });

  if (columns.length === COLUMN_COUNT) {
    if (new Set(columns.map((c) => c.letter)).size !== COLUMN_COUNT) {
      report('columns', 'Column letters must be unique.');
    }
    for (let n = 1; n <= BINGO_NUMBER_COUNT; n++) {
      const hits = columns.filter((c) => n >= c.min && n <= c.max).length;
      if (hits === 0) report('columns', `Gap: number ${n} is not covered by any column.`, n);
      if (hits > 1) report('columns', `Overlap: number ${n} is covered by ${hits} columns.`, n);
    }
  }
  return columns;
}

function validateDefaults(raw: unknown, report: Report): BingoDefaults | null {
  if (!isRecord(raw)) {
    report('defaults', 'Defaults must be an object.');
    return null;
  }
  const { layout, pattern, autoDelaySec, revealSec, recentCount, soundOn } = raw;
  let ok = true;
  const check = (valid: boolean, field: string, message: string) => {
    if (valid) return;
    ok = false;
    report(`defaults.${field}`, message);
  };
  const among = (value: unknown, allowed: readonly unknown[]) => allowed.includes(value);
  check(among(layout, LAYOUT_IDS), 'layout', `Must be one of: ${LAYOUT_IDS.join(', ')}.`);
  check(among(pattern, PATTERN_IDS), 'pattern', `Must be one of: ${PATTERN_IDS.join(', ')}.`);
  check(
    isIntegerIn(autoDelaySec, AUTO_DELAY_MIN, AUTO_DELAY_MAX),
    'autoDelaySec',
    `Must be a whole number from ${AUTO_DELAY_MIN} to ${AUTO_DELAY_MAX}.`,
  );
  check(
    among(revealSec, REVEAL_SECONDS),
    'revealSec',
    `Must be one of: ${REVEAL_SECONDS.join(', ')}.`,
  );
  check(
    among(recentCount, RECENT_COUNTS),
    'recentCount',
    `Must be one of: ${RECENT_COUNTS.join(', ')}.`,
  );
  check(typeof soundOn === 'boolean', 'soundOn', 'Must be true or false.');
  return ok ? ({ ...raw } as unknown as BingoDefaults) : null;
}

/** Validates untrusted config JSON. Pure, so it also serves the on-the-day override. */
export function validateBingoConfig(raw: unknown): ConfigResult {
  const errors: ConfigProblem[] = [];
  const warnings: ConfigProblem[] = [];
  const report: Report = (field, message, number = null) => errors.push({ number, field, message });

  if (!isRecord(raw)) {
    return {
      ok: false,
      errors: [{ number: null, field: 'config', message: 'Config must be a JSON object.' }],
    };
  }
  if (raw['configVersion'] !== 1) report('configVersion', 'configVersion must be 1.');

  const event = raw['event'];
  const title = isRecord(event) ? event['title'] : null;
  const dateLabel = isRecord(event) ? event['dateLabel'] : null;
  if (!isText(title)) report('event.title', 'Event title must be a non-empty string.');
  if (!isText(dateLabel)) report('event.dateLabel', 'Date label must be a non-empty string.');

  const columns = validateColumns(raw['columns'], report);
  const defaults = validateDefaults(raw['defaults'], report);

  const words = new Map<number, { word: string; clue: string }>();
  const rawWords = raw['words'];
  if (!Array.isArray(rawWords)) {
    report('words', 'Words must be an array.');
  } else {
    if (rawWords.length !== BINGO_NUMBER_COUNT) {
      report('words', `Expected exactly ${BINGO_NUMBER_COUNT} words, found ${rawWords.length}.`);
    }
    const seenText = new Map<string, number>();
    rawWords.forEach((item: unknown, index) => {
      const field = `words[${index}]`;
      if (!isRecord(item)) {
        report(field, 'Word entry must be an object.');
        return;
      }
      const { number, word, clue } = item;
      if (!isIntegerIn(number, 1, BINGO_NUMBER_COUNT)) {
        report(`${field}.number`, `Number must be a whole number from 1 to ${BINGO_NUMBER_COUNT}.`);
        return;
      }
      if (words.has(number)) {
        report(`${field}.number`, `Duplicate number ${number}.`, number);
        return;
      }
      if (clue !== undefined && typeof clue !== 'string') {
        report(`${field}.clue`, `Number ${number} has a clue that is not text.`, number);
      }
      const text = typeof word === 'string' ? word.trim() : '';
      if (!text) {
        report(`${field}.word`, `Number ${number} has an empty word.`, number);
      } else if (text !== word) {
        report(`${field}.word`, `Number ${number} has leading or trailing spaces.`, number);
      } else if (text.length > MAX_WORD_LENGTH) {
        report(
          `${field}.word`,
          `Number ${number} is longer than ${MAX_WORD_LENGTH} characters.`,
          number,
        );
      } else {
        const first = seenText.get(text.toLowerCase());
        if (first === undefined) {
          seenText.set(text.toLowerCase(), number);
        } else {
          warnings.push({
            number,
            field: `${field}.word`,
            message: `Same word as number ${first}.`,
          });
        }
      }
      words.set(number, { word: text, clue: typeof clue === 'string' ? clue.trim() : '' });
    });
    for (let n = 1; n <= BINGO_NUMBER_COUNT; n++) {
      if (!words.has(n)) report('words', `Missing number ${n}.`, n);
    }
  }

  if (errors.length > 0 || !defaults || !isText(title) || !isText(dateLabel)) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    warnings,
    config: Object.freeze({
      configVersion: 1,
      event: { title: title.trim(), dateLabel: dateLabel.trim() },
      columns,
      defaults,
      words: [...words.entries()]
        .sort(([a], [b]) => a - b)
        .map(([number, entry]) => ({
          number,
          letter: columns.find((c) => number >= c.min && number <= c.max)!.letter,
          word: entry.word,
          clue: entry.clue,
        })),
    }),
  };
}
