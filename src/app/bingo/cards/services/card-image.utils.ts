/** Reading and shrinking the images an admin uploads for a card. */

export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_SIDE_PX = 1200;

export type ImageProblem = 'type' | 'size' | 'unreadable';

export class ImageUploadError extends Error {
  constructor(readonly problem: ImageProblem) {
    super(problem);
  }
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new ImageUploadError('unreadable'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new ImageUploadError('unreadable'));
    image.src = src;
  });
}

/**
 * Checks the file, then returns it as a data URL no bigger than 1200px a side. SVG is refused
 * on purpose: the PDF is drawn by html2canvas, which cannot read SVG images safely.
 * Transparent PNG and WebP stay lossless so a monogram keeps its clean edges.
 */
export async function prepareCardImage(file: File): Promise<string> {
  if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    throw new ImageUploadError('type');
  }
  if (file.size > MAX_UPLOAD_BYTES) throw new ImageUploadError('size');
  const original = await readAsDataUrl(file);
  const image = await loadImage(original);
  const longest = Math.max(image.naturalWidth, image.naturalHeight);
  if (longest <= MAX_SIDE_PX) return original;
  const ratio = MAX_SIDE_PX / longest;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * ratio);
  canvas.height = Math.round(image.naturalHeight * ratio);
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return file.type === 'image/jpeg'
    ? canvas.toDataURL('image/jpeg', 0.9)
    : canvas.toDataURL('image/png');
}
