import type { PdfJsLike } from './cvText';
// The reader and its worker are separate files, served from our own address (the security policy allows scripts and workers from 'self' only).
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

/** Loaded on demand — a PDF is only read when someone uploads one, so this never weighs on normal page loads. */
export async function loadPdfJs(): Promise<PdfJsLike> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  return pdfjs as unknown as PdfJsLike;
}
