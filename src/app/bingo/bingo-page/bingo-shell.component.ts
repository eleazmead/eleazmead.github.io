import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { LAYOUT_IDS, PATTERN_IDS } from '../models/bingo.models';
import { BingoConfigService } from '../services/bingo-config.service';
import { BingoGameService } from '../services/bingo-game.service';
import { BingoSoundService } from '../services/bingo-sound.service';
import { BingoStateService } from '../services/bingo-state.service';
import { BingoStorageService } from '../services/bingo-storage.service';
import { TranslatePipe } from '../../shared/translate.pipe';
import { TranslationService } from '../../shared/translation.service';
import { downloadText, fill } from '../components/bingo-fill';
import { BingoIconComponent } from '../components/bingo-icon.component';
import { BingoBoardComponent } from '../components/board/bingo-board.component';
import {
  BingoBarAction,
  BingoControlBarComponent,
  BingoPopover,
} from '../components/control-bar/bingo-control-bar.component';
import { BingoPatternCardComponent } from '../components/pattern-card/bingo-pattern-card.component';
import { BingoRecentPanelComponent } from '../components/recent-panel/bingo-recent-panel.component';
import { BingoRevealOverlayComponent } from '../components/reveal-overlay/bingo-reveal-overlay.component';
import { BingoResetDialogComponent } from '../components/settings-dialog/bingo-reset-dialog.component';
import { BingoSettingsDialogComponent } from '../components/settings-dialog/bingo-settings-dialog.component';

export const IDLE_HIDE_MS = 4000;
export const TOAST_MS = 5000;

interface Toast {
  readonly message: string;
  readonly redo: boolean;
}

function cycle<T>(list: readonly T[], current: T): T {
  return list[(list.indexOf(current) + 1) % list.length];
}

/** Page layout, keyboard shortcuts, banners and toasts. Game state lives in the services. */
@Component({
  selector: 'app-bingo-shell',
  imports: [
    TranslatePipe,
    BingoIconComponent,
    BingoBoardComponent,
    BingoControlBarComponent,
    BingoPatternCardComponent,
    BingoRecentPanelComponent,
    BingoRevealOverlayComponent,
    BingoResetDialogComponent,
    BingoSettingsDialogComponent,
  ],
  providers: [
    BingoStorageService,
    BingoConfigService,
    BingoStateService,
    BingoSoundService,
    BingoGameService,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.idle]': 'barHidden()',
    '[style.--bingo-bar-height.px]': 'barHeight()',
    '(document:keydown)': 'onKey($event)',
    '(document:pointermove)': 'wake()',
    '(document:pointerdown)': 'wake()',
    '(document:focusin)': 'wake()',
    '(document:fullscreenchange)': 'onFullscreenChange()',
  },
  templateUrl: './bingo-shell.component.html',
  styleUrl: './bingo-shell.component.scss',
})
export class BingoShellComponent {
  protected readonly state = inject(BingoStateService);
  protected readonly game = inject(BingoGameService);
  protected readonly config = inject(BingoConfigService);
  private readonly translations = inject(TranslationService);

  protected readonly popover = signal<BingoPopover | null>(null);
  protected readonly dialog = signal<'settings' | 'reset' | null>(null);
  protected readonly drawerOpen = signal(false);
  protected readonly fullscreen = signal(false);
  protected readonly displayMode = signal(false);
  protected readonly toast = signal<Toast | null>(null);
  private readonly idle = signal(false);
  protected readonly fullscreenSupported = !!document.fullscreenEnabled;

  protected readonly barHidden = computed(
    () => this.displayMode() && this.idle() && !this.popover() && !this.dialog(),
  );

  protected readonly announcement = signal('');
  /** The hidden bar gives up exactly this much room to the board. */
  protected readonly barHeight = signal(0);
  private readonly bar = viewChild.required(BingoControlBarComponent, { read: ElementRef });

  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const record = this.game.reveal();
      if (!record) return;
      untracked(() => this.announcement.set(this.describe(record.number, ': ')));
    });
    const external = this.state.externalChange$.subscribe(() =>
      this.showToast({ message: this.translations.t('bingo.toast.external'), redo: false }),
    );
    let barSize: ResizeObserver | null = null;
    afterNextRender(() => {
      const bar = this.bar().nativeElement as HTMLElement;
      const measure = () => this.barHeight.set(bar.offsetHeight);
      measure();
      if (typeof ResizeObserver === 'undefined') return;
      barSize = new ResizeObserver(measure);
      barSize.observe(bar);
    });
    inject(DestroyRef).onDestroy(() => {
      barSize?.disconnect();
      external.unsubscribe();
      if (this.idleTimer) clearTimeout(this.idleTimer);
      if (this.toastTimer) clearTimeout(this.toastTimer);
    });
  }

  protected onAction(action: BingoBarAction): void {
    switch (action) {
      case 'undo':
        this.undo();
        break;
      case 'reset':
      case 'settings':
        this.open(action);
        break;
      case 'fullscreen':
        this.toggleFullscreen();
        break;
      case 'display':
        this.displayMode.update((on) => !on);
        this.wake();
        break;
    }
  }

  protected redo(): void {
    this.game.redo();
    this.toast.set(null);
  }

  protected closeDialog(): void {
    this.dialog.set(null);
    this.game.setDialogOpen(false);
  }

  protected downloadBackup(): void {
    downloadText('bingo-backup.json', this.state.exportJson());
  }

  protected downloadRaw(): void {
    downloadText('bingo-saved-data.json', this.state.corruptRaw() ?? '');
  }

  protected wake(): void {
    this.idle.set(false);
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = this.displayMode()
      ? setTimeout(() => this.idle.set(true), IDLE_HIDE_MS)
      : null;
  }

  protected onFullscreenChange(): void {
    const on = !!document.fullscreenElement;
    this.fullscreen.set(on);
    this.displayMode.set(on);
    this.wake();
  }

  protected onKey(event: KeyboardEvent): void {
    this.wake();
    if (event.key === 'Escape') {
      this.popover.set(null);
      this.drawerOpen.set(false);
      return;
    }
    if (this.dialog() || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
    const target = event.target as Element | null;
    if (target?.closest?.('input, textarea, select')) return;

    if (event.key === ' ' || event.key === 'Enter') {
      // A focused button or link keeps its own Space and Enter behaviour. Tiles do not.
      if (target?.closest?.('button, a, summary, [tabindex]:not([data-bingo-tile])')) return;
      event.preventDefault();
      // A card that is waiting is released first, so the next press draws.
      if (this.game.waiting()) this.game.releaseHold();
      else this.game.draw('manual');
      return;
    }
    const settings = this.state.settings();
    switch (event.key.toLowerCase()) {
      case 'a':
        this.game.toggleAuto();
        break;
      case 'u':
        this.undo();
        break;
      case 'f':
        this.toggleFullscreen();
        break;
      case 'l':
        this.state.updateSettings({ layout: cycle(LAYOUT_IDS, settings.layout) });
        break;
      case 'p':
        this.state.updateSettings({ pattern: cycle(PATTERN_IDS, settings.pattern) });
        break;
      case '?':
        this.popover.update((p) => (p === 'help' ? null : 'help'));
        break;
    }
  }

  private open(dialog: 'settings' | 'reset'): void {
    this.popover.set(null);
    this.game.setDialogOpen(true);
    this.dialog.set(dialog);
  }

  private undo(): void {
    const record = this.game.undo();
    if (!record) return;
    const message = fill(
      this.translations.t('bingo.toast.undone'),
      this.describe(record.number, ' '),
    );
    this.announcement.set(message);
    this.showToast({ message, redo: true });
  }

  private describe(number: number, separator: string): string {
    const word = this.config.word(number);
    return `${word.letter} ${number}${separator}${word.word}`;
  }

  private showToast(toast: Toast): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toast.set(toast);
    this.toastTimer = setTimeout(() => this.toast.set(null), TOAST_MS);
  }

  private toggleFullscreen(): void {
    if (!this.fullscreenSupported) return;
    const request = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen();
    request.catch(() => undefined);
  }
}
