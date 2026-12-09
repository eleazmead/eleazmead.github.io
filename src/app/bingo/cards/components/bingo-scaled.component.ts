import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Shows full-size (millimetre) content smaller on screen, reserving exactly the scaled space. */
@Component({
  selector: 'app-bingo-scaled',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.width.mm]': 'widthMm() * scale()',
    '[style.height.mm]': 'heightMm() * scale()',
  },
  template: `<div class="inner" [style.transform]="'scale(' + scale() + ')'"><ng-content /></div>`,
  styles: `
    :host {
      display: block;
      overflow: hidden;
    }

    .inner {
      transform-origin: 0 0;
      width: max-content;
    }
  `,
})
export class BingoScaledComponent {
  readonly widthMm = input.required<number>();
  readonly heightMm = input.required<number>();
  readonly scale = input(1);
}
