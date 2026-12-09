import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import en from '../../../../public/i18n/en.json';
import fil from '../../../../public/i18n/fil.json';
import zh from '../../../../public/i18n/zh.json';
import { BINGO_CONFIG, validateBingoConfig } from '../config/bingo-config';
import { LAYOUT_IDS, PATTERN_IDS } from '../models/bingo.models';
import { BINGO_LOCAL_STORAGE, STORAGE_KEYS } from '../services/bingo-storage.service';
import { fixtureConfig, MemoryStorage } from '../testing/bingo-fixtures';
import { BingoPageComponent } from './bingo-page.component';

describe('bingo page', () => {
  let memory: MemoryStorage;
  let fixture: ComponentFixture<BingoPageComponent>;
  let page: HTMLElement;

  async function render(config: unknown = fixtureConfig()): Promise<void> {
    TestBed.configureTestingModule({
      imports: [BingoPageComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: BINGO_LOCAL_STORAGE, useValue: memory },
        { provide: BINGO_CONFIG, useValue: validateBingoConfig(config) },
      ],
    });
    fixture = TestBed.createComponent(BingoPageComponent);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController).expectOne('i18n/en.json').flush(en);
    page = fixture.nativeElement;
    await settle();
  }

  async function settle(ms = 0): Promise<void> {
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  }

  const find = <T extends Element = HTMLElement>(selector: string) =>
    page.querySelector<T & HTMLElement>(selector)!;
  const drawn = () => page.querySelectorAll('app-bingo-tile:not([data-state="undrawn"])');
  const saved = () => JSON.parse(memory.data.get(STORAGE_KEYS.state)!);
  const press = (key: string) =>
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

  beforeEach(() => {
    vi.useFakeTimers();
    memory = new MemoryStorage();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('keeps the three locales structurally identical for bingo copy', () => {
    const keys = (value: unknown, prefix = ''): string[] =>
      typeof value === 'object' && value
        ? Object.entries(value).flatMap(([k, v]) => keys(v, `${prefix}.${k}`))
        : [prefix];
    expect(keys(fil.bingo)).toEqual(keys(en.bingo));
    expect(keys(zh.bingo)).toEqual(keys(en.bingo));
  });

  it('lists the problems of an invalid config and starts no game', async () => {
    const config = fixtureConfig();
    config.words.splice(0, 1);
    await render(config);
    expect(page.textContent).toContain('Missing number 1.');
    expect(page.querySelector('app-bingo-shell')).toBeNull();
    expect(memory.data.size).toBe(0);
  });

  it('shows all 75 items with the configured title and columns', async () => {
    await render();
    expect(page.querySelectorAll('app-bingo-tile').length).toBe(75);
    expect(find('h1').textContent).toContain('Fixture Night');
    expect([...page.querySelectorAll('app-bingo-board h2')].map((h) => h.textContent)).toEqual([
      'V',
      'W',
      'X',
      'Y',
      'Z',
    ]);
  });

  it('reveals a draw, then lands it on the board', async () => {
    await render();
    find<HTMLButtonElement>('button.draw').click();
    await settle();
    const word = find('app-bingo-reveal-overlay .word').textContent!;
    expect(word).toMatch(/^Word \d+$/);
    expect(find('[data-announcer]').textContent).toContain(`: ${word}`);
    expect(find<HTMLButtonElement>('button.draw').disabled).toBe(true);
    expect(drawn().length).toBe(0);

    await settle(1300);
    expect(page.querySelector('app-bingo-reveal-overlay .card')).toBeNull();
    expect(drawn().length).toBe(1);
    expect(find('app-bingo-tile[data-state="latest"]').textContent).toContain(word);
    expect(page.querySelectorAll('app-bingo-recent-panel li').length).toBe(1);
  });

  it.each(LAYOUT_IDS)('switches to the %s layout without losing draws', async (layout) => {
    await render();
    press(' ');
    await settle(1300);
    find<HTMLButtonElement>(`.layouts button:nth-child(${LAYOUT_IDS.indexOf(layout) + 1})`).click();
    await settle(200);
    expect(page.querySelectorAll('app-bingo-tile').length).toBe(75);
    expect(drawn().length).toBe(1);
    expect(saved().settings.layout).toBe(layout);
  });

  it('hides words on undrawn tiles of the mystery wall', async () => {
    await render();
    press('l');
    await settle();
    expect(saved().settings.layout).toBe('mystery');
    expect(find('app-bingo-board').textContent).not.toContain('Word');
  });

  it('draws with Space, undoes with U and offers redo', async () => {
    await render();
    press(' ');
    await settle(1300);
    press('u');
    await settle();
    expect(drawn().length).toBe(0);
    find<HTMLButtonElement>('.toast button').click();
    await settle();
    expect(drawn().length).toBe(1);
  });

  it('cycles patterns with P and shows the free square', async () => {
    await render();
    for (let i = 0; i < PATTERN_IDS.length; i++) {
      press('p');
      await settle();
      expect(find('app-bingo-pattern-card .free').textContent!.trim()).toBe('F');
    }
    expect(saved().settings.pattern).toBe('x');
  });

  it('draws the heart with the free square in its top dip', async () => {
    await render();
    for (let i = 0; i < PATTERN_IDS.length - PATTERN_IDS.indexOf('x'); i++) press('p');
    await settle();
    const cells = [...page.querySelectorAll('app-bingo-pattern-card .cell')];
    expect(cells.flatMap((c, i) => (c.classList.contains('on') ? [i] : []))).toEqual([
      1, 3, 5, 7, 9, 10, 14, 16, 18, 22,
    ]);
    expect(cells[7].classList.contains('free')).toBe(true);
  });

  it('accepts only a delay inside the allowed range', async () => {
    await render();
    const box = find<HTMLInputElement>('input[type="number"]');
    box.value = '99';
    box.dispatchEvent(new Event('change'));
    await settle(200);
    expect(box.value).toBe('60');
    expect(saved().settings.autoDelaySec).toBe(60);
  });

  it('shows a countdown while auto draw runs', async () => {
    await render();
    find<HTMLButtonElement>('.auto-toggle').click();
    await settle(1000);
    expect(find('.countdown').textContent).toContain('6 s');
  });

  it('requires the typed word before resetting', async () => {
    await render();
    press(' ');
    await settle(1300);
    find<HTMLButtonElement>('[data-action="reset"]').click();
    await settle();
    const submit = find<HTMLButtonElement>('app-bingo-reset-dialog button[type="submit"]');
    expect(submit.disabled).toBe(true);
    const input = find<HTMLInputElement>('app-bingo-reset-dialog input[type="text"]');
    input.value = 'reset';
    input.dispatchEvent(new Event('input'));
    await settle();
    submit.click();
    await settle();
    expect(saved().draws).toEqual([]);
    expect(page.querySelector('app-bingo-reset-dialog')).toBeNull();
  });

  it('gives no on-screen hint of a scripted order', async () => {
    await render();
    find<HTMLButtonElement>('[data-action="settings"]').click();
    await settle();
    const box = find<HTMLTextAreaElement>('textarea');
    box.value = '5, 6';
    find<HTMLButtonElement>('details button.primary').click();
    await settle();
    expect(saved().settings.drawOrder).toBe('scripted');
    find<HTMLButtonElement>('app-bingo-settings-dialog header button').click();
    await settle();
    expect(page.textContent!.toLowerCase()).not.toContain('script');
  });

  it('auto hides the controls in display mode and brings them back', async () => {
    await render();
    find<HTMLButtonElement>(`[aria-label="${en.bingo.displayOn}"]`).click();
    await settle(4100);
    expect(find('app-bingo-shell').classList.contains('idle')).toBe(true);
    press('Shift');
    await settle();
    expect(find('app-bingo-shell').classList.contains('idle')).toBe(false);
  });
});
