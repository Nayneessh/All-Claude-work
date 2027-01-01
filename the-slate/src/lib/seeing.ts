import type { SeenText } from '../../supabase/functions/slate-ai/logic';
import { runAi } from '../features/ai/aiClient';

/**
 * READING PICTURES. A scanned CV, a photo of a CV, a screenshot of a profile, a photo of handwritten call notes or a WhatsApp screenshot has no text to read on the device.
 * Here the pages are drawn small on this device (long side 1400 px, JPEG), sent once to the AI reader, and the text that comes back is used exactly like typed text — it goes
 * through the same checked readers as any other document. Because a picture of a CV shows the person's name, phone and e-mail, and nothing can be removed from a picture before it
 * is read, this is OFF until the recruiter switches it on (per device, Settings → Reading pictures).
 */
const KEY = 'slate.scanReader';
export const scanReaderOn = (): boolean => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
export const setScanReaderOn = (on: boolean): void => { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* the choice just will not be remembered */ } };

export const IMAGE_ACCEPT = 'image/jpeg,image/png,.jpg,.jpeg,.png';
export const isImageFile = (f: { name: string; type?: string }): boolean => /^image\/(jpeg|png)$/.test(f.type ?? '') || /\.(jpe?g|png)$/i.test(f.name);
export const MAX_PAGES_READ = 8; const PER_REQUEST = 3; const LONG_SIDE = 1400; const QUALITY = 0.72;

/** The size a picture is drawn at: its long side at most `max`, never enlarged. */
export function fitSize(w: number, h: number, max = LONG_SIDE): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h, 1)); return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}
function toJpeg(src: CanvasImageSource, sw: number, sh: number): string {
  const { w, h } = fitSize(sw, sh); const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); if (!g) throw new Error('no canvas');
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(src, 0, 0, w, h); return c.toDataURL('image/jpeg', QUALITY);
}
/** One photo or screenshot → one small JPEG data URL. */
export async function imageToDataUrl(file: File): Promise<string> {
  const bmp = await createImageBitmap(file); try { return toJpeg(bmp, bmp.width, bmp.height); } finally { bmp.close?.(); }
}
interface RenderPage { getViewport(o: { scale: number }): { width: number; height: number }; render(o: { canvasContext: CanvasRenderingContext2D; viewport: unknown }): { promise: Promise<void> } }
interface RenderDoc { numPages: number; getPage(n: number): Promise<RenderPage>; destroy?: () => Promise<void> | void }
/** The pages of a PDF, drawn as small JPEGs (first `MAX_PAGES_READ` pages). */
export async function pdfPagesToDataUrls(bytes: Uint8Array, pdfjs: { getDocument(s: unknown): { promise: Promise<unknown> } }): Promise<{ urls: string[]; total: number }> {
  const doc = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise as RenderDoc; const urls: string[] = [];
  try {
    for (let i = 1; i <= Math.min(doc.numPages, MAX_PAGES_READ); i++) {
      const page = await doc.getPage(i); const v1 = page.getViewport({ scale: 1 }); const { w } = fitSize(v1.width, v1.height); const viewport = page.getViewport({ scale: w / v1.width });
      const c = document.createElement('canvas'); c.width = Math.round(viewport.width); c.height = Math.round(viewport.height); const g = c.getContext('2d'); if (!g) throw new Error('no canvas');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); await page.render({ canvasContext: g, viewport }).promise; urls.push(c.toDataURL('image/jpeg', QUALITY));
    }
    return { urls, total: doc.numPages };
  } finally { try { await doc.destroy?.(); } catch { /* nothing to clean up */ } }
}

/** The text in the pictures, read by the AI (three pages to a request). Throws the plain-words error of the service when it cannot be done. */
export async function seeText(images: string[], purpose: 'cv' | 'jd' | 'notes'): Promise<SeenText> {
  const parts: string[] = []; let unreadable = true;
  for (let i = 0; i < images.length; i += PER_REQUEST) {
    const { result } = await runAi<SeenText>('see', { images: images.slice(i, i + PER_REQUEST), purpose }); if (!result.unreadable) { unreadable = false; parts.push(result.text); }
  }
  return { text: parts.join('\n\n').trim(), unreadable, pages: images.length };
}
