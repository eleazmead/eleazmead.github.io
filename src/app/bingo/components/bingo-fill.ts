import { Pipe, PipeTransform } from '@angular/core';

/** Replaces {0}, {1}, ... in a translated string. */
export function fill(template: string, ...values: readonly (string | number)[]): string {
  return values.reduce<string>(
    (text, value, index) => text.replaceAll(`{${index}}`, String(value)),
    template,
  );
}

@Pipe({ name: 'bingoFill' })
export class BingoFillPipe implements PipeTransform {
  transform(template: string, ...values: readonly (string | number)[]): string {
    return fill(template, ...values);
  }
}

export function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
