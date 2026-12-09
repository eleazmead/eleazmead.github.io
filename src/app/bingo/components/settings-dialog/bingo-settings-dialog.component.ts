import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { ConfigProblem } from '../../config/bingo-config';
import { BingoConfig, BingoStateV1, RECENT_COUNTS, RecentCount } from '../../models/bingo.models';
import { BingoConfigService } from '../../services/bingo-config.service';
import { BingoGameService } from '../../services/bingo-game.service';
import { BingoStateService } from '../../services/bingo-state.service';
import { BingoStorageService } from '../../services/bingo-storage.service';
import { parseSequence } from '../../services/draw-engine';
import { TranslatePipe } from '../../../shared/translate.pipe';
import { BingoFillPipe, downloadText } from '../bingo-fill';
import { BingoModalDirective } from './bingo-dialog.directive';

interface PendingWords {
  readonly raw: unknown;
  readonly config: BingoConfig;
}

interface PendingRestore {
  readonly state: BingoStateV1;
  readonly configOverride: unknown;
}

@Component({
  selector: 'app-bingo-settings-dialog',
  imports: [TranslatePipe, BingoFillPipe, BingoModalDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bingo-settings-dialog.component.html',
  styleUrl: './bingo-dialog.scss',
})
export class BingoSettingsDialogComponent {
  protected readonly state = inject(BingoStateService);
  protected readonly config = inject(BingoConfigService);
  private readonly game = inject(BingoGameService);
  private readonly storage = inject(BingoStorageService);

  readonly closed = output<void>();

  protected readonly counts = RECENT_COUNTS;
  protected readonly scriptInvalid = signal(false);
  protected readonly pendingWords = signal<PendingWords | null>(null);
  protected readonly wordProblems = signal<readonly ConfigProblem[]>([]);
  protected readonly wordsNotSaved = signal(false);
  protected readonly pendingRestore = signal<PendingRestore | null>(null);
  protected readonly restoreErrors = signal<readonly string[]>([]);
  protected readonly restored = signal(false);
  protected readonly confirmingClear = signal(false);

  protected setCount(value: string): void {
    this.state.updateSettings({ recentCount: Number(value) as RecentCount });
  }

  protected applySequence(text: string): void {
    const sequence = parseSequence(text);
    this.scriptInvalid.set(!sequence);
    if (sequence) {
      this.state.updateSettings({ drawOrder: 'scripted', scriptedSequence: sequence });
    }
  }

  protected useRandom(): void {
    this.scriptInvalid.set(false);
    this.state.updateSettings({ drawOrder: 'random', scriptedSequence: null });
  }

  protected async loadSequence(input: HTMLInputElement, box: HTMLTextAreaElement): Promise<void> {
    const text = await this.readFile(input);
    if (text !== null) box.value = text;
  }

  protected async loadWords(input: HTMLInputElement): Promise<void> {
    const text = await this.readFile(input);
    if (text === null) return;
    this.pendingWords.set(null);
    this.wordsNotSaved.set(false);
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      this.wordProblems.set([{ number: null, field: 'file', message: 'Not valid JSON.' }]);
      return;
    }
    const result = this.config.check(raw);
    this.wordProblems.set(result.ok ? [] : result.errors);
    if (result.ok) this.pendingWords.set({ raw, config: result.config });
  }

  protected sample(config: BingoConfig): string {
    return config.words
      .slice(0, 3)
      .map((w) => `${w.letter} ${w.number} ${w.word}`)
      .join(', ');
  }

  protected useWords(): void {
    const pending = this.pendingWords();
    if (!pending) return;
    this.wordsNotSaved.set(!this.config.applyOverride(pending.raw));
    this.pendingWords.set(null);
  }

  protected download(): void {
    const date = new Date().toISOString().slice(0, 10);
    downloadText(`bingo-backup-${date}.json`, this.state.exportJson());
  }

  protected async chooseBackup(input: HTMLInputElement): Promise<void> {
    const text = await this.readFile(input);
    if (text === null) return;
    const result = this.storage.importJson(text, this.config.config().defaults);
    this.restored.set(false);
    this.restoreErrors.set(result.ok ? [] : result.errors);
    this.pendingRestore.set(result.ok ? result : null);
  }

  protected restore(): void {
    const pending = this.pendingRestore();
    if (!pending) return;
    this.game.interrupt();
    // An override that fails validation is ignored by applyOverride.
    if (pending.configOverride === null) this.config.clearOverride();
    else this.config.applyOverride(pending.configOverride);
    this.state.importState(pending.state);
    this.pendingRestore.set(null);
    this.restored.set(true);
  }

  protected clearAll(): void {
    this.game.interrupt();
    this.state.clearAll();
    this.confirmingClear.set(false);
    this.closed.emit();
  }

  /** Reads the chosen file as text and lets the same file be picked again. */
  private async readFile(input: HTMLInputElement): Promise<string | null> {
    const file = input.files?.[0];
    if (!file) return null;
    const text = await file.text();
    input.value = '';
    return text;
  }
}
