import { Injectable } from '@angular/core';

/** Print resolutions offered in the wizard. */
export const EXPORT_DPI = [150, 250, 300] as const;
export type ExportDpi = (typeof EXPORT_DPI)[number];

const CSS_DPI = 96;
const JPEG_QUALITY = 0.92;

/**
 * html2canvas finds each font's baseline with a 1x1 <img> beside some text, appended to the
 * live page. The site's global `img { display: block }` pushes that image onto its own line,
 * so every piece of text is drawn too low. This puts just that probe back inline.
 */
const BASELINE_PROBE_CSS =
  'body > div > img[width="1"][height="1"] { display: inline !important; }';

export interface PdfJob {
  readonly pages: readonly HTMLElement[];
  readonly pageWidthMm: number;
  readonly pageHeightMm: number;
  readonly dpi: ExportDpi;
  readonly filename: string;
  readonly onProgress?: (done: number, total: number) => void;
}

/**
 * Turns the full-size sheets into a print-ready PDF, one page per sheet at the paper's real
 * size. html2canvas and jsPDF are loaded only now, so they never weigh on the main bundle.
 */
@Injectable({ providedIn: 'root' })
export class CardSheetExportService {
  async exportPdf(job: PdfJob): Promise<void> {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import('html2canvas'),
      import('jspdf'),
    ]);
    if (document.fonts?.ready) await document.fonts.ready;

    const landscape = job.pageWidthMm > job.pageHeightMm;
    const doc = new jsPDF({
      orientation: landscape ? 'landscape' : 'portrait',
      unit: 'mm',
      format: [
        Math.min(job.pageWidthMm, job.pageHeightMm),
        Math.max(job.pageWidthMm, job.pageHeightMm),
      ],
      compress: true,
    });

    const probeFix = document.createElement('style');
    probeFix.textContent = BASELINE_PROBE_CSS;
    document.head.appendChild(probeFix);
    try {
      await this.drawPages(doc, html2canvas, job);
    } finally {
      probeFix.remove();
    }
    doc.save(job.filename);
  }

  private async drawPages(
    doc: import('jspdf').jsPDF,
    html2canvas: typeof import('html2canvas').default,
    job: PdfJob,
  ): Promise<void> {
    const scale = job.dpi / CSS_DPI;
    for (let index = 0; index < job.pages.length; index++) {
      const canvas = await html2canvas(job.pages[index], {
        scale,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
      });
      if (index > 0) doc.addPage();
      doc.addImage(
        canvas.toDataURL('image/jpeg', JPEG_QUALITY),
        'JPEG',
        0,
        0,
        job.pageWidthMm,
        job.pageHeightMm,
        undefined,
        'FAST',
      );
      // Shrinking to 0x0 frees the backing store at once, so a long batch stays in memory.
      canvas.width = 0;
      canvas.height = 0;
      job.onProgress?.(index + 1, job.pages.length);
      // Let the browser breathe between pages so the progress text can repaint.
      await new Promise((resolve) => setTimeout(resolve));
    }
  }
}
