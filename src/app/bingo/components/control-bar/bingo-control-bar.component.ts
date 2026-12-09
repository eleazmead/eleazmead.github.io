import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { BINGO_PATTERNS } from '../../data/bingo-patterns';
import {
  AUTO_DELAY_MAX,
  AUTO_DELAY_MIN,
  BingoPatternId,
  LAYOUT_IDS,
  REVEAL_CHOICES,
  REVEAL_MANUAL,
} from '../../models/bingo.models';
import { BingoGameService } from '../../services/bingo-game.service';
import { BingoSoundService } from '../../services/bingo-sound.service';
import { BingoStateService } from '../../services/bingo-state.service';
import { BingoStorageService } from '../../services/bingo-storage.service';
import { TranslatePipe } from '../../../shared/translate.pipe';
import { BingoFillPipe } from '../bingo-fill';
import { BingoIconComponent } from '../bingo-icon.component';
import { BingoPatternGridComponent } from '../pattern-card/bingo-pattern-grid.component';

export type BingoPopover = 'reveal' | 'pattern' | 'help';
export type BingoBarAction = 'undo' | 'reset' | 'settings' | 'fullscreen' | 'display';

/** The hover pop-up over a bar control. */
export interface BingoTip {
  readonly titleKey: string;
  readonly bodyKey: string;
  readonly shortcut: string | null;
  readonly left: number;
  readonly bottom: number;
}

export const TIP_DELAY_MS = 300;
const TIP_WIDTH = 320;
const TIP_MARGIN = 8;
const TIP_ID = 'bingo-bar-tip';

export const SHORTCUTS = [
  { key: 'Space', label: 'draw' },
  { key: 'A', label: 'auto' },
  { key: 'U', label: 'undo' },
  { key: 'F', label: 'fullscreen' },
  { key: 'L', label: 'layout' },
  { key: 'P', label: 'pattern' },
] as const;

@Component({
  selector: 'app-bingo-control-bar',
  imports: [TranslatePipe, BingoFillPipe, BingoIconComponent, BingoPatternGridComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'closeOnOutsideClick($event)',
    '(document:keydown.escape)': 'hideTip()',
    '(click)': 'releaseFocus($event)',
    '(pointerover)': 'hover($event)',
    '(pointerleave)': 'hideTip()',
    '(pointerdown)': 'hideTip()',
    '(focusin)': 'focusTip($event)',
    '(focusout)': 'hideTip()',
  },
  templateUrl: './bingo-control-bar.component.html',
  styleUrl: './bingo-control-bar.component.scss',
})
export class BingoControlBarComponent {
  protected readonly state = inject(BingoStateService);
  protected readonly game = inject(BingoGameService);
  protected readonly storage = inject(BingoStorageService);
  private readonly sound = inject(BingoSoundService);

  readonly popover = model<BingoPopover | null>(null);
  readonly fullscreen = input(false);
  readonly fullscreenSupported = input(true);
  readonly displayMode = input(false);
  readonly action = output<BingoBarAction>();
  /** Narrow screens only: hides everything but Draw and the toggle itself. */
  protected readonly collapsed = signal(false);
  protected readonly tip = signal<BingoTip | null>(null);

  private tipAnchor: HTMLElement | null = null;
  private tipTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.hideTip());
  }

  protected readonly layouts = LAYOUT_IDS;
  protected readonly patterns = BINGO_PATTERNS;
  protected readonly revealOptions = REVEAL_CHOICES;
  protected readonly manualReveal = REVEAL_MANUAL;
  protected readonly shortcuts = SHORTCUTS;
  protected readonly delayMin = AUTO_DELAY_MIN;
  protected readonly delayMax = AUTO_DELAY_MAX;

  /** Fraction of the countdown still to run, for the ring. */
  protected remainingFraction(): number {
    const left = this.game.remainingMs();
    return left === null ? 0 : left / (this.state.settings().autoDelaySec * 1000);
  }

  protected secondsLeft(): number {
    return Math.ceil((this.game.remainingMs() ?? 0) / 1000);
  }

  protected draw(): void {
    // While a card waits for Space, the button is the same release.
    if (this.game.waiting()) {
      this.game.releaseHold();
      return;
    }
    if (this.state.settings().soundOn) this.sound.unlock();
    this.game.draw('manual');
  }

  protected setDelay(input: HTMLInputElement): void {
    const value = Math.round(Number(input.value));
    if (input.value !== '' && value >= AUTO_DELAY_MIN && value <= AUTO_DELAY_MAX) {
      this.game.setDelay(value);
    }
  }

  /** On leaving the number box, replace anything out of range with the saved value. */
  protected settleDelay(input: HTMLInputElement): void {
    const value = Number(input.value);
    if (input.value !== '' && Number.isFinite(value)) {
      this.game.setDelay(Math.min(AUTO_DELAY_MAX, Math.max(AUTO_DELAY_MIN, Math.round(value))));
    }
    input.value = String(this.state.settings().autoDelaySec);
  }

  protected setReveal(revealSec: number): void {
    this.state.updateSettings({ revealSec });
    this.popover.set(null);
  }

  protected setPattern(pattern: BingoPatternId): void {
    this.state.updateSettings({ pattern });
    this.popover.set(null);
  }

  protected toggleSound(): void {
    const soundOn = !this.state.settings().soundOn;
    this.state.updateSettings({ soundOn });
    if (soundOn) this.sound.unlock();
  }

  protected toggle(popover: BingoPopover): void {
    this.popover.update((open) => (open === popover ? null : popover));
  }

  protected closeOnOutsideClick(event: Event): void {
    const target = event.target as Element | null;
    if (this.popover() && !target?.closest?.('[data-popover]')) this.popover.set(null);
  }

  protected hover(event: PointerEvent): void {
    // Touch has no hover, and the pop-up would only cover the control being tapped.
    if (event.pointerType === 'touch') return;
    const anchor = (event.target as Element).closest<HTMLElement>('[data-tip]');
    if (anchor === this.tipAnchor) return;
    // Moving between neighbouring controls swaps the pop-up without waiting again.
    const delay = this.tip() ? 0 : TIP_DELAY_MS;
    this.hideTip();
    if (!anchor) return;
    this.tipAnchor = anchor;
    this.tipTimer = setTimeout(() => this.showTip(anchor), delay);
  }

  /** Keyboard users get the same explanation as soon as a control is focused. */
  protected focusTip(event: FocusEvent): void {
    const anchor = (event.target as Element).closest<HTMLElement>('[data-tip]');
    if (!anchor?.matches(':focus-visible')) return;
    this.hideTip();
    this.tipAnchor = anchor;
    this.showTip(anchor);
  }

  protected hideTip(): void {
    if (this.tipTimer) clearTimeout(this.tipTimer);
    this.tipTimer = null;
    this.tipAnchor?.removeAttribute('aria-describedby');
    this.tipAnchor = null;
    this.tip.set(null);
  }

  private showTip(anchor: HTMLElement): void {
    const { tip: id, tipTitle: titleKey, tipKey } = anchor.dataset;
    // An open menu already explains itself and sits where the pop-up would.
    if (!id || !titleKey || this.popover()) return;
    const box = anchor.getBoundingClientRect();
    const width = Math.min(TIP_WIDTH, window.innerWidth - TIP_MARGIN * 2);
    const centered = box.left + box.width / 2 - width / 2;
    anchor.setAttribute('aria-describedby', TIP_ID);
    this.tip.set({
      titleKey,
      bodyKey: `bingo.tips.${id}`,
      shortcut: tipKey ?? null,
      left: Math.max(TIP_MARGIN, Math.min(centered, window.innerWidth - width - TIP_MARGIN)),
      bottom: window.innerHeight - box.top + TIP_MARGIN,
    });
  }

  /** After a mouse click, drop focus so Space keeps meaning "Draw". Keyboard users keep it. */
  protected releaseFocus(event: MouseEvent): void {
    if (event.detail === 0) return;
    (event.target as Element).closest<HTMLButtonElement>('button')?.blur();
  }
}
