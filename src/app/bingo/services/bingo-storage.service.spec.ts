import { TestBed } from '@angular/core/testing';
import { validateBingoConfig } from '../config/bingo-config-validator';
import { BingoStateV1, DrawRecord } from '../models/bingo.models';
import { fixtureConfig, MemoryStorage, namedError } from '../testing/bingo-fixtures';
import { createState, parseState, runMigrations } from './bingo-state.validation';
import { BINGO_LOCAL_STORAGE, BingoStorageService, STORAGE_KEYS } from './bingo-storage.service';

const result = validateBingoConfig(fixtureConfig());
if (!result.ok) throw new Error('bad fixture');
const defaults = result.config.defaults;

const record = (seq: number, number: number): DrawRecord => ({
  seq,
  number,
  drawnAt: '2027-01-16T10:00:00.000Z',
  mode: 'manual',
});

describe('BingoStorageService', () => {
  let memory: MemoryStorage;

  function create(): BingoStorageService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [BingoStorageService, { provide: BINGO_LOCAL_STORAGE, useValue: memory }],
    });
    return TestBed.inject(BingoStorageService);
  }

  const sample = (draws: DrawRecord[] = [record(1, 8), record(2, 38)]): BingoStateV1 => ({
    ...createState(defaults),
    draws,
  });

  beforeEach(() => (memory = new MemoryStorage()));

  it('starts fresh with the config defaults', () => {
    const loaded = create().load(defaults);
    expect(loaded.status).toBe('fresh');
    expect(loaded.state.settings.layout).toBe(defaults.layout);
    expect(loaded.state.settings.autoDelaySec).toBe(defaults.autoDelaySec);
  });

  it('round trips, including through a new instance', () => {
    const state = sample();
    expect(create().save(state)).toEqual({ ok: true });
    const loaded = create().load(defaults);
    expect(loaded.status).toBe('ok');
    expect(loaded.state).toEqual(state);
  });

  it('writes only namespaced keys', () => {
    const service = create();
    service.save(sample());
    service.save(sample());
    expect([...memory.data.keys()].every((k) => k.startsWith('eleazmead.bingo.v1.'))).toBe(true);
    expect(memory.data.has(STORAGE_KEYS.backup)).toBe(true);
  });

  it.each([
    ['duplicate numbers', { draws: [record(1, 8), record(2, 8)] }],
    ['numbers out of range', { draws: [record(1, 76)] }],
    ['a broken sequence', { draws: [record(2, 8)] }],
    ['a bad draw mode', { draws: [{ ...record(1, 8), mode: 'magic' }] }],
    ['wrong types', { draws: 'none' }],
  ])('rejects %s', (_, patch) => {
    expect(parseState({ ...sample(), ...patch }, defaults).kind).toBe('invalid');
  });

  it('clamps bad settings to the defaults', () => {
    const state = sample();
    const parsed = parseState(
      { ...state, settings: { ...state.settings, layout: 'cube', autoDelaySec: 600 } },
      defaults,
    );
    expect(parsed.kind === 'ok' && parsed.state.settings).toMatchObject({
      layout: defaults.layout,
      autoDelaySec: defaults.autoDelaySec,
    });
  });

  it('recovers from the backup and keeps the corrupt text', () => {
    const good = sample([record(1, 5)]);
    memory.data.set(STORAGE_KEYS.state, '{broken');
    memory.data.set(STORAGE_KEYS.backup, JSON.stringify(good));
    const loaded = create().load(defaults);
    expect(loaded.status).toBe('recovered');
    expect(loaded.state).toEqual(good);
    expect(loaded.corruptRaw).toBe('{broken');
  });

  it('starts fresh when both copies are bad, keeping one corrupt copy', () => {
    memory.data.set(`${STORAGE_KEYS.corruptPrefix}1`, 'older');
    memory.data.set(STORAGE_KEYS.state, 'bad');
    memory.data.set(STORAGE_KEYS.backup, 'worse');
    const loaded = create().load(defaults);
    expect(loaded.status).toBe('corrupt-reset');
    expect(loaded.state.draws).toEqual([]);
    const corrupt = [...memory.data].filter(([k]) => k.startsWith(STORAGE_KEYS.corruptPrefix));
    expect(corrupt.map(([, v]) => v)).toEqual(['bad']);
  });

  it('never overwrites data from a newer version', () => {
    const newer = JSON.stringify({ ...sample(), schemaVersion: 9 });
    memory.data.set(STORAGE_KEYS.state, newer);
    const service = create();
    expect(service.load(defaults).status).toBe('future');
    expect(service.save(sample()).ok).toBe(false);
    expect(memory.data.get(STORAGE_KEYS.state)).toBe(newer);
  });

  it.each([
    ['QuotaExceededError', 'quota'],
    ['SecurityError', 'blocked'],
  ])('reports %s on save', (name, error) => {
    const service = create();
    memory.failWrites = namedError(name);
    expect(service.save(sample())).toEqual({ ok: false, error });
    expect(service.status()).toBe('unavailable');
  });

  it('copes with completely blocked storage', () => {
    memory.failReads = namedError('SecurityError');
    const service = create();
    expect(service.load(defaults).status).toBe('unavailable');
    expect(service.isAvailable()).toBe(false);
  });

  it('runs ordered migrations', () => {
    const migrations = [
      { from: 0, to: 1, up: (d: Record<string, unknown>) => ({ ...d, a: 1 }) },
      { from: 1, to: 2, up: (d: Record<string, unknown>) => ({ ...d, b: 2 }) },
    ];
    expect(runMigrations({ schemaVersion: 0 }, migrations, 2)).toEqual({
      schemaVersion: 2,
      a: 1,
      b: 2,
    });
    expect(runMigrations({ schemaVersion: 0 }, [], 2)).toBeNull();
  });

  it('migrates an old document while parsing', () => {
    const old = { ...sample(), schemaVersion: 0, draws: undefined, history: [] };
    const up = (d: Record<string, unknown>) => ({ ...d, draws: d['history'] });
    expect(parseState(old, defaults, [{ from: 0, to: 1, up }]).kind).toBe('ok');
  });

  it('exports and imports a backup with the words override', () => {
    const service = create();
    service.writeOverride(fixtureConfig());
    const state = sample();
    const imported = service.importJson(service.exportJson(state), defaults);
    expect(imported.ok && imported.state).toEqual(state);
    expect(imported.ok && imported.configOverride).toEqual(fixtureConfig());
    expect(service.importJson('{"nope":true}', defaults).ok).toBe(false);
    expect(service.importJson('not json', defaults).ok).toBe(false);
  });

  it('clears only its own keys', () => {
    memory.data.set('eleazmead_locale', 'fil');
    memory.data.set(`${STORAGE_KEYS.corruptPrefix}1`, 'x');
    const service = create();
    service.save(sample());
    service.clear();
    expect([...memory.data.keys()]).toEqual(['eleazmead_locale']);
  });
});
