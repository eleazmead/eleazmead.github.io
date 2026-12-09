import { TestBed } from '@angular/core/testing';
import { AUTO_REVEAL_FALLBACK_SEC, REVEAL_MANUAL } from '../models/bingo.models';
import { BINGO_CONFIG, validateBingoConfig } from '../config/bingo-config';
import { fixtureConfig, MemoryStorage, namedError } from '../testing/bingo-fixtures';
import { BingoConfigService } from './bingo-config.service';
import { BingoGameService } from './bingo-game.service';
import { BingoSoundService } from './bingo-sound.service';
import { BingoStateService } from './bingo-state.service';
import { BINGO_LOCAL_STORAGE, BingoStorageService, STORAGE_KEYS } from './bingo-storage.service';
import { sanitizeSettings } from './bingo-state.validation';
import { parseSequence, randomInt, RandomProvider, ScriptedProvider } from './draw-engine';

const DELAY_MS = 7000;

describe('draw engine', () => {
  it('rejects biased values before reducing', () => {
    const values = [0xffffffff, 7];
    expect(randomInt(75, (b) => (b[0] = values.shift()!))).toBe(7);
  });

  it('draws all 75 numbers once', () => {
    const provider = new RandomProvider();
    const drawn = new Set<number>();
    for (let i = 0; i < 75; i++) drawn.add(provider.next(drawn)!);
    expect(drawn.size).toBe(75);
    expect(provider.next(drawn)).toBeNull();
  });

  it('follows a script, then continues at random', () => {
    const provider = new ScriptedProvider([9, 2], { next: () => 33 });
    expect(provider.next(new Set())).toBe(9);
    expect(provider.next(new Set([9]))).toBe(2);
    expect(provider.next(new Set([9, 2]))).toBe(33);
  });

  it('validates pasted sequences', () => {
    expect(parseSequence('[3, 1\n2]')).toEqual([3, 1, 2]);
    for (const bad of ['', '0', '76', '1 1', '1.5', 'one']) expect(parseSequence(bad)).toBeNull();
  });
});

describe('bingo state and game', () => {
  let memory: MemoryStorage;
  let state: BingoStateService;
  let game: BingoGameService;
  let config: BingoConfigService;

  function create(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        BingoStorageService,
        BingoConfigService,
        BingoStateService,
        BingoSoundService,
        BingoGameService,
        { provide: BINGO_LOCAL_STORAGE, useValue: memory },
        { provide: BINGO_CONFIG, useValue: validateBingoConfig(fixtureConfig()) },
      ],
    });
    state = TestBed.inject(BingoStateService);
    game = TestBed.inject(BingoGameService);
    config = TestBed.inject(BingoConfigService);
  }

  const stored = () => JSON.parse(memory.data.get(STORAGE_KEYS.state)!);

  function drawAndLand(): void {
    game.finishReveal(game.draw()!);
  }

  function setHidden(hidden: boolean): void {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (hidden ? 'hidden' : 'visible'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    memory = new MemoryStorage();
    create();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    setHidden(false);
    vi.useRealTimers();
  });

  it('saves a draw immediately, before the reveal ends', () => {
    const record = game.draw()!;
    expect(game.busy()).toBe(true);
    expect(stored().draws).toEqual([record]);
    expect(game.landedDraws()).toEqual([]);
  });

  it('ignores a second draw while revealing', () => {
    game.draw();
    expect(game.draw()).toBeNull();
    expect(state.draws().length).toBe(1);
  });

  it('exhausts the deck without repeats and stops', () => {
    for (let i = 0; i < 75; i++) drawAndLand();
    expect(state.drawnSet().size).toBe(75);
    expect(state.complete()).toBe(true);
    expect(game.draw()).toBeNull();
    game.startAuto();
    expect(game.autoRunning()).toBe(false);
  });

  it('undoes, persists and can redo', () => {
    drawAndLand();
    drawAndLand();
    const last = state.lastDraw()!;
    expect(game.undo()).toEqual(last);
    expect(stored().draws.length).toBe(1);
    expect(game.redo()).toBe(true);
    expect(state.lastDraw()).toEqual(last);
  });

  it('forgets the redo after a new draw', () => {
    drawAndLand();
    game.undo();
    drawAndLand();
    expect(game.redo()).toBe(false);
  });

  it('keeps settings on reset unless asked not to', () => {
    drawAndLand();
    state.updateSettings({ layout: 'balls' });
    const session = state.state().sessionId;
    game.reset(false);
    expect(state.draws()).toEqual([]);
    expect(state.settings().layout).toBe('balls');
    expect(state.state().sessionId).not.toBe(session);
    game.reset(true);
    expect(state.settings().layout).toBe('rows');
  });

  it('restores draws and settings after a refresh, with auto paused', () => {
    drawAndLand();
    state.updateSettings({ pattern: 'plus' });
    game.startAuto();
    const before = state.state();
    create();
    expect(state.state()).toEqual(before);
    expect(game.autoRunning()).toBe(false);
  });

  it('flushes a debounced setting when the page hides', () => {
    game.setDelay(30);
    expect(stored().settings.autoDelaySec).toBe(7);
    window.dispatchEvent(new Event('pagehide'));
    expect(stored().settings.autoDelaySec).toBe(30);
  });

  it('follows the scripted order', () => {
    state.updateSettings({ drawOrder: 'scripted', scriptedSequence: [40, 3, 71] });
    for (let i = 0; i < 3; i++) drawAndLand();
    expect(state.draws().map((d) => d.number)).toEqual([40, 3, 71]);
  });

  it('counts the delay from the end of each reveal', () => {
    game.startAuto();
    vi.advanceTimersByTime(DELAY_MS - 200);
    expect(state.draws().length).toBe(0);
    vi.advanceTimersByTime(200);
    expect(state.draws()[0].mode).toBe('auto');
    expect(game.remainingMs()).toBeNull();
    game.finishReveal(game.reveal()!);
    expect(game.remainingMs()).toBe(DELAY_MS);
  });

  it('restarts the full delay on resume', () => {
    game.startAuto();
    vi.advanceTimersByTime(5000);
    game.toggleAuto();
    game.toggleAuto();
    expect(game.remainingMs()).toBe(DELAY_MS);
  });

  it('pauses while hidden and never bursts', () => {
    game.startAuto();
    vi.advanceTimersByTime(3000);
    setHidden(true);
    vi.advanceTimersByTime(60_000);
    expect(state.draws().length).toBe(0);
    setHidden(false);
    vi.advanceTimersByTime(DELAY_MS - 3000);
    expect(state.draws().length).toBe(1);
  });

  it.each([
    ['a manual draw', () => game.draw()],
    ['undo', () => game.undo()],
    ['reset', () => game.reset(false)],
    ['opening a dialog', () => game.setDialogOpen(true)],
  ])('stops auto draw on %s', (_, action) => {
    drawAndLand();
    game.startAuto();
    action();
    expect(game.autoRunning()).toBe(false);
  });

  describe('manual reveal', () => {
    beforeEach(() => state.updateSettings({ revealSec: REVEAL_MANUAL }));

    it('keeps the card up until it is released, however long that takes', () => {
      const record = game.draw()!;
      expect(game.waiting()).toBe(true);
      expect(game.holdMs()).toBeNull();
      vi.advanceTimersByTime(10 * 60 * 1000);
      expect(game.busy()).toBe(true);
      game.releaseHold();
      expect(game.waiting()).toBe(false);
      expect(game.busy()).toBe(true);
      game.finishReveal(record);
      expect(game.busy()).toBe(false);
      expect(game.draw()).not.toBeNull();
    });

    it('does not draw while the card waits', () => {
      game.draw();
      expect(game.draw()).toBeNull();
      expect(state.draws().length).toBe(1);
    });

    it('closes a released card that never reports back', () => {
      game.draw();
      game.releaseHold();
      vi.advanceTimersByTime(3100);
      expect(game.busy()).toBe(false);
    });

    it('gives auto draw a timed hold instead of waiting', () => {
      game.draw('auto');
      expect(game.waiting()).toBe(false);
      expect(game.holdMs()).toBe(AUTO_REVEAL_FALLBACK_SEC * 1000);
      vi.advanceTimersByTime(AUTO_REVEAL_FALLBACK_SEC * 1000 + 3100);
      expect(game.busy()).toBe(false);
    });

    it('is dropped by undo', () => {
      game.draw();
      game.undo();
      expect(game.busy()).toBe(false);
      expect(game.waiting()).toBe(false);
    });
  });

  it('uses the chosen timed hold', () => {
    state.updateSettings({ revealSec: 8 });
    game.draw();
    expect(game.holdMs()).toBe(8000);
    expect(game.waiting()).toBe(false);
  });

  describe('showing a drawn number again', () => {
    it('waits for release, changes nothing and leaves the board as it was', () => {
      drawAndLand();
      const [record] = state.draws();
      const saved = JSON.stringify(stored());
      expect(game.replay(record.number)).toBe(true);
      expect(game.reveal()).toEqual(record);
      expect(game.replaying()).toBe(true);
      expect(game.waiting()).toBe(true);
      expect(game.landedDraws()).toEqual([record]);
      expect(game.draw()).toBeNull();
      game.releaseHold();
      game.finishReveal(record);
      expect(game.busy()).toBe(false);
      expect(game.replaying()).toBe(false);
      expect(JSON.stringify(stored())).toBe(saved);
    });

    it('refuses a number that is not drawn, a busy board and an open dialog', () => {
      drawAndLand();
      const drawn = state.draws()[0].number;
      expect(game.replay(drawn === 1 ? 2 : 1)).toBe(false);
      game.setDialogOpen(true);
      expect(game.replay(drawn)).toBe(false);
      game.setDialogOpen(false);
      game.draw();
      expect(game.replay(drawn)).toBe(false);
    });

    it('pauses auto draw so nothing is drawn behind the card', () => {
      drawAndLand();
      game.startAuto();
      game.replay(state.draws()[0].number);
      expect(game.autoRunning()).toBe(false);
      vi.advanceTimersByTime(DELAY_MS * 3);
      expect(state.draws().length).toBe(1);
    });

    it('is dropped by undo', () => {
      drawAndLand();
      game.replay(state.draws()[0].number);
      game.undo();
      expect(game.busy()).toBe(false);
      expect(game.replaying()).toBe(false);
    });
  });

  it('keeps manual as a live setting but not in the saved defaults', () => {
    const defaults = state.settings();
    expect(sanitizeSettings({ revealSec: REVEAL_MANUAL }, defaults).revealSec).toBe(REVEAL_MANUAL);
    expect(sanitizeSettings({ revealSec: 8 }, defaults).revealSec).toBe(8);
    expect(sanitizeSettings({ revealSec: 6 }, defaults).revealSec).toBe(defaults.revealSec);
  });

  it('closes a reveal that never reports back', () => {
    game.draw();
    vi.advanceTimersByTime(4000);
    expect(game.busy()).toBe(false);
  });

  it('keeps playing in memory when storage is full', () => {
    memory.failWrites = namedError('QuotaExceededError');
    drawAndLand();
    expect(state.draws().length).toBe(1);
    expect(state.saveFailed()).toBe(true);
    expect(JSON.parse(state.exportJson()).state.draws.length).toBe(1);
  });

  it('picks up changes from another tab and pauses auto', () => {
    game.startAuto();
    const next = { ...state.state(), draws: [{ ...state.state(), seq: 1 }] };
    const external = {
      ...next,
      draws: [{ seq: 1, number: 12, drawnAt: new Date().toISOString(), mode: 'manual' }],
    };
    memory.data.set(STORAGE_KEYS.state, JSON.stringify(external));
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.state }));
    expect(state.draws().map((d) => d.number)).toEqual([12]);
    expect(game.autoRunning()).toBe(false);
  });

  it('blocks drawing while another tab is in control, until taken over', () => {
    memory.data.set(STORAGE_KEYS.tab, JSON.stringify({ id: 'other', at: Date.now() }));
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.tab }));
    expect(game.lockedByOther()).toBe(true);
    expect(game.draw()).toBeNull();
    game.takeControl();
    expect(game.draw()).not.toBeNull();
  });

  it('releases the lock once the other tab goes quiet', () => {
    memory.data.set(STORAGE_KEYS.tab, JSON.stringify({ id: 'other', at: Date.now() }));
    vi.advanceTimersByTime(1000);
    expect(game.lockedByOther()).toBe(true);
    vi.advanceTimersByTime(6000);
    expect(game.lockedByOther()).toBe(false);
  });

  it('ignores an invalid stored words override', () => {
    memory.data.set(STORAGE_KEYS.config, '{"configVersion":1}');
    create();
    expect(config.hasOverride()).toBe(false);
    expect(config.word(1).word).toBe('Word 1');
  });

  it('applies a words override and restores the bundled words', () => {
    const custom = fixtureConfig();
    custom.words[0].word = 'Swapped';
    expect(config.applyOverride(custom)).toBe(true);
    expect(config.word(1).word).toBe('Swapped');
    config.clearOverride();
    expect(config.word(1).word).toBe('Word 1');
    expect(memory.data.has(STORAGE_KEYS.config)).toBe(false);
  });
});
