import { DestroyRef, Directive, ElementRef, afterNextRender, inject } from '@angular/core';

/** Opens a native dialog as a modal as soon as it is rendered (focus trap and Escape included). */
@Directive({ selector: 'dialog[appBingoModal]' })
export class BingoModalDirective {
  constructor() {
    const dialog = inject<ElementRef<HTMLDialogElement>>(ElementRef).nativeElement;
    const opener = document.activeElement as HTMLElement | null;
    // Hand focus back to whatever opened the dialog.
    inject(DestroyRef).onDestroy(() => queueMicrotask(() => opener?.focus?.()));
    afterNextRender(() => {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    });
  }
}
