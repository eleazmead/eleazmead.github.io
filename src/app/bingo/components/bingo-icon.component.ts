import { ChangeDetectionStrategy, Component, input } from '@angular/core';

const PATHS = {
  draw: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
  play: 'M8 5.5v13l11-6.5Z',
  pause: 'M8 5v14M16 5v14',
  stopwatch: 'M12 8a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm0 3.5V15l2.5 1.5M9.5 3h5M12 3v5',
  tote: 'M4 4v16M8 4v16M12 4v16M16 4v16M20 4v16',
  rows: 'M4 4h16M4 8h16M4 12h16M4 16h16M4 20h16',
  mystery: 'M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z',
  story: 'M4 19c8 0-1-7 7-7s0-7 9-7M4 19h.01M20 5h.01',
  balls:
    'M7.5 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm9 0a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM12 13a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z',
  heart:
    'M12 20S4 15 4 9.5C4 6.5 6.2 5 8.3 5c1.6 0 3 .9 3.7 2.3C12.7 5.9 14.1 5 15.7 5 17.8 5 20 6.5 20 9.5 20 15 12 20 12 20Z',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  undo: 'M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6',
  reset: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4',
  soundOn: 'M4 9v6h4l5 4V5L8 9Zm12 0a4 4 0 0 1 0 6m2.5-9a8 8 0 0 1 0 12',
  soundOff: 'M4 9v6h4l5 4V5L8 9Zm12 0 5 6m0-6-5 6',
  fullscreen: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  shrink: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  display: 'M3 5h18v11H3Zm5 15h8M7 12h10',
  sliders:
    'M4 7h9m4 0h3M4 12h3m4 0h9M4 17h9m4 0h3M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm-6 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm6 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
  help: 'M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.1-1.5 2.4m0 4h.01',
  check: 'M5 12.5 10 17l9-10',
  close: 'M6 6l12 12M18 6 6 18',
} as const;

export type BingoIconName = keyof typeof PATHS;

@Component({
  selector: 'app-bingo-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path [attr.d]="path()" />
  </svg>`,
  styles: `
    :host {
      display: inline-flex;
      width: 1.35rem;
      height: 1.35rem;
    }
    svg {
      width: 100%;
      height: 100%;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
})
export class BingoIconComponent {
  readonly name = input.required<BingoIconName>();
  protected path(): string {
    return PATHS[this.name()];
  }
}
