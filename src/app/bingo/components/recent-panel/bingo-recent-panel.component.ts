import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RECENT_COUNTS, RecentCount } from '../../models/bingo.models';
import { BingoConfigService } from '../../services/bingo-config.service';
import { BingoGameService } from '../../services/bingo-game.service';
import { BingoStateService } from '../../services/bingo-state.service';
import { TranslatePipe } from '../../../shared/translate.pipe';
import { TranslationService } from '../../../shared/translation.service';

const CLOCK_MS = 10_000;
const LOCALE_TAGS: Record<string, string> = { en: 'en-SG', fil: 'fil-PH', zh: 'zh-Hans-SG' };

export function relativeTime(then: number, now: number, locale: string, justNow: string): string {
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 45) return justNow;
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'always', style: 'short' });
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return format.format(-minutes, 'minute');
  const hours = Math.round(minutes / 60);
  return hours < 24 ? format.format(-hours, 'hour') : format.format(-Math.round(hours / 24), 'day');
}

@Component({
  selector: 'app-bingo-recent-panel',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bingo-recent-panel.component.html',
  styleUrl: './bingo-recent-panel.component.scss',
})
export class BingoRecentPanelComponent {
  protected readonly state = inject(BingoStateService);
  protected readonly game = inject(BingoGameService);
  private readonly config = inject(BingoConfigService);
  private readonly translations = inject(TranslationService);
  private readonly now = signal(Date.now());

  protected readonly counts = RECENT_COUNTS;

  protected readonly rows = computed(() => {
    const locale = LOCALE_TAGS[this.translations.locale()] ?? 'en-SG';
    const justNow = this.translations.t('bingo.recent.justNow');
    const now = this.now();
    const draws = this.game.landedDraws();
    return draws
      .slice(-this.state.settings().recentCount)
      .reverse()
      .map((draw, index) => {
        const then = Date.parse(draw.drawnAt);
        const word = this.config.word(draw.number);
        return {
          ...draw,
          letter: word.letter,
          word: word.word,
          latest: index === 0,
          ago: relativeTime(then, Math.max(now, then), locale, justNow),
          exact: new Date(then).toLocaleString(locale),
        };
      });
  });

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), CLOCK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  /** Brings the card back; if that is not possible right now, just flash its tile. */
  protected show(number: number): void {
    if (!this.game.replay(number)) this.game.pulseTile(number);
  }

  protected setCount(value: string): void {
    this.state.updateSettings({ recentCount: Number(value) as RecentCount });
  }
}
