import { unzipSync } from 'fflate';
import { wordDocText } from './wordDoc';

/**
 * Turns an uploaded CV into plain text, entirely on the device — the file is never sent anywhere to be read.
 *   PDF  → pdf.js (loaded only when a PDF is chosen)      DOCX → unzip + read the XML      DOC → a small compound-file reader
 * Scanned CVs (pictures of pages) have no text to read: they come back with `scanned: true` so the screen can say so plainly.
 */
export type CvKind = 'pdf' | 'docx' | 'doc';
export interface CvText { text: string; kind: CvKind; scanned: boolean; pages?: number }

export function cvKind(fileName: string, mime?: string): CvKind | null {
  const ext = fileName.toLowerCase().split('.').pop();
  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (ext === 'docx' || mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx';
  if (ext === 'doc' || mime === 'application/msword') return 'doc';
  return null;
}

const MAX_PAGES = 150; // every page is read (a CV or a job description is never cut at an early page); the limit only stops a runaway file
const TIMEOUT_MS = 90_000;

/** The slice of pdf.js we use (kept structural so tests can pass the Node build). */
export interface PdfJsLike {
  getDocument(src: { data: Uint8Array; isEvalSupported?: boolean; useSystemFonts?: boolean; disableFontFace?: boolean; verbosity?: number }): { promise: Promise<{ numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }> }>; destroy?: () => Promise<void> }> };
}
interface PdfItem { str: string; transform: number[]; width: number; height: number; hasEOL?: boolean }
const isItem = (x: unknown): x is PdfItem => !!x && typeof (x as PdfItem).str === 'string' && Array.isArray((x as PdfItem).transform);

/**
 * Rebuilds lines from pdf.js text pieces, in the order the file draws them: a new line starts when the baseline moves
 * (or the writing jumps back to the left); pieces on one line are joined with a space, or " | " across a wide gap (e.g. a right-aligned date).
 */
export function pdfItemsToText(items: unknown[]): string {
  let out = '', lastY: number | null = null, lastEnd = 0, lastH = 10;
  for (const it of items) {
    if (!isItem(it)) continue; const x = it.transform[4], y = it.transform[5], h = it.height || lastH;
    if (!it.str.trim()) { if (it.hasEOL && !out.endsWith('\n')) { out += '\n'; lastY = null; } continue; }
    if (lastY !== null && Math.abs(y - lastY) <= Math.max(2, h * 0.5) && x >= lastEnd - h) {
      const gap = x - lastEnd; out += gap > h * 4 ? ' | ' : gap > h * 0.15 && !out.endsWith(' ') && !it.str.startsWith(' ') ? ' ' : '';
    } else if (out && !out.endsWith('\n')) out += '\n';
    out += it.str; lastY = y; lastEnd = x + it.width; lastH = h;
    if (it.hasEOL) { out += '\n'; lastY = null; }
  }
  return out;
}

async function extractPdf(bytes: Uint8Array, pdfjs: PdfJsLike): Promise<{ text: string; pages: number }> {
  const doc = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;
  try {
    const pages = Math.min(doc.numPages, MAX_PAGES); let text = '';
    for (let i = 1; i <= pages; i++) { const tc = await (await doc.getPage(i)).getTextContent(); text += pdfItemsToText(tc.items) + '\n\n'; }
    return { text, pages: doc.numPages };
  } finally { try { await doc.destroy?.(); } catch { /* nothing to clean up */ } }
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()] ?? m));

/** WordprocessingML → text: paragraphs, line breaks, tabs and table cells become line/segment breaks; everything else is dropped. */
export function docxXmlToText(xml: string): string {
  const t = xml
    .replace(/<w:tab\s*\/>/g, '\t').replace(/<w:(?:br|cr)\b[^>]*\/>/g, '\n').replace(/<w:noBreakHyphen\s*\/>/g, '-')
    .replace(/<\/w:p>/g, '\n').replace(/<\/w:tc>/g, '\n').replace(/<\/w:tr>/g, '\n')
    .replace(/<w:instrText[^>]*>[\s\S]*?<\/w:instrText>/g, '') // hyperlink / field codes, not visible text
    .replace(/<[^>]+>/g, '');
  const lines = decode(t).split('\n').map((l) => l.replace(/[ \t]+$/g, ''));
  // Word stores text boxes twice (once for old readers): drop a line that merely repeats the one just above
  return lines.filter((l, i) => !(l.trim() && l === lines[i - 1])).join('\n');
}
function extractDocx(bytes: Uint8Array): string {
  const files = unzipSync(bytes, { filter: (f) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(f.name) });
  const dec = new TextDecoder('utf-8'); const names = Object.keys(files);
  const part = (re: RegExp) => names.filter((n) => re.test(n)).sort().map((n) => docxXmlToText(dec.decode(files[n]))).join('\n');
  if (!names.some((n) => n === 'word/document.xml')) throw new Error('not a Word document');
  return `${part(/header/)}\n${part(/^word\/document\.xml$/)}\n${part(/footer/)}`; // header first: many templates keep the contact line there
}

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T> => Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('Reading the file took too long.')), ms))]);

/** `pdfjs` is supplied by the caller (the browser loads it lazily; tests pass the Node build). */
export async function extractCvText(bytes: Uint8Array, kind: CvKind, pdfjs?: PdfJsLike): Promise<CvText> {
  let text = '', pages: number | undefined;
  if (kind === 'pdf') { if (!pdfjs) throw new Error('PDF reader not available'); ({ text, pages } = await withTimeout(extractPdf(bytes, pdfjs), TIMEOUT_MS)); }
  else if (kind === 'docx') text = extractDocx(bytes);
  else text = wordDocText(bytes);
  text = text.replace(/ /g, ' ').replace(/\r\n?/g, '\n');
  return { text, kind, pages, scanned: text.replace(/\s/g, '').length < 40 };
}
