import { parseCv, type CvResult } from '../domain/cv/cvParser';
import { cvKind, extractCvText } from './cvText';
import { validateDocument } from './storage';
import { aiReadCv, cvAiEnabled, mergeCv } from './cvAi';
import { imageToDataUrl, isImageFile, pdfPagesToDataUrls, scanReaderOn, seeText } from './seeing';

export type CvReadOutcome =
  | { ok: true; result: CvResult; kind: 'pdf' | 'docx' | 'doc' | 'image'; /** the CV's plain text, read on this device (used to compare it with a job description) */ text: string }
  | { ok: false; reason: 'invalid' | 'scanned' | 'unreadable'; message: string };

export type TextOutcome =
  | { ok: true; text: string; kind: 'pdf' | 'docx' | 'doc' | 'image'; /** read from pictures by the AI, not typed text in the file */ seen?: boolean }
  | { ok: false; reason: 'invalid' | 'scanned' | 'unreadable'; message: string };

/** The plain text of a PDF or Word file, read on this device. Used for CVs and for job descriptions. */
const SWITCH_ON = 'Switch on “Read scans and photos with AI” in Settings to have it read.';
const seeFail = (e: unknown): TextOutcome => ({ ok: false, reason: 'unreadable', message: `The AI could not read the pictures${e instanceof Error && e.message ? ` (${e.message.replace(/\.$/, '')})` : ''}.` });
/** `images`: a photo or screenshot of a CV is also accepted (CV uploads only). A scanned PDF or a picture is read by the AI when the recruiter has switched that on; otherwise it is left as it was. */
export async function readText(file: File, opts: { images?: boolean; purpose?: 'cv' | 'jd' } = {}): Promise<TextOutcome> {
  if (opts.images && isImageFile(file)) {
    if (file.size === 0) return { ok: false, reason: 'invalid', message: 'The file is empty.' }; if (file.size > 10 * 1024 * 1024) return { ok: false, reason: 'invalid', message: 'The file is larger than 10 MB.' };
    if (!scanReaderOn()) return { ok: false, reason: 'scanned', message: `This is a picture, so there is no text to read on this device. ${SWITCH_ON}` };
    try { const r = await seeText([await imageToDataUrl(file)], 'cv'); return r.unreadable ? { ok: false, reason: 'scanned', message: 'Nothing legible could be read in this picture.' } : { ok: true, text: r.text, kind: 'image', seen: true }; } catch (e) { return seeFail(e); }
  }
  const bad = validateDocument(file); if (bad) return { ok: false, reason: 'invalid', message: bad };
  const kind = cvKind(file.name, file.type); if (!kind) return { ok: false, reason: 'invalid', message: 'Only PDF and Word documents (.pdf, .doc, .docx) can be read.' };
  try {
    const bytes = new Uint8Array(await file.arrayBuffer()); const spare = kind === 'pdf' ? bytes.slice() : null; // pdf.js takes the buffer it is given: a second copy is kept for drawing the pages of a scan
    let pdfjs; if (kind === 'pdf') pdfjs = await (await import('./pdfjsBrowser')).loadPdfJs();
    const t = await extractCvText(bytes, kind, pdfjs);
    if (t.scanned) {
      if (kind !== 'pdf') return { ok: false, reason: 'scanned', message: 'This file looks like a scan or a photo — it has no text to read.' };
      if (!scanReaderOn()) return { ok: false, reason: 'scanned', message: `This file looks like a scan or a photo — it has no text to read on this device. ${SWITCH_ON}` };
      try { const { urls } = await pdfPagesToDataUrls(spare!, pdfjs as never); const r = await seeText(urls, opts.purpose ?? 'cv'); return r.unreadable ? { ok: false, reason: 'scanned', message: 'Nothing legible could be read in this scan.' } : { ok: true, text: r.text, kind, seen: true }; } catch (e) { return seeFail(e); }
    }
    return { ok: true, text: t.text, kind };
  } catch {
    return { ok: false, reason: 'unreadable', message: kind === 'pdf' ? 'This PDF could not be read (it may be protected or damaged).' : 'This Word file could not be read (it may be password-protected or damaged).' };
  }
}

/**
 * Reads one uploaded CV on this device and proposes the candidate's details. The file is not sent anywhere by this step (unless the recruiter has switched the optional AI reader on in Settings).
 * Whatever happens, the caller can still attach the file to a new candidate and fill the form by hand.
 */
export async function readCv(file: File): Promise<CvReadOutcome> {
  const t = await readText(file, { images: true });
  if (!t.ok) {
    if (t.reason === 'scanned') return { ok: false, reason: 'scanned', message: `${t.message.replace(/^This (file|CV) looks like/, 'This CV looks like')} You can still attach it and type the details in.` };
    if (t.reason === 'unreadable') return { ok: false, reason: 'unreadable', message: `${t.message} You can still attach it and type the details in${file.name.toLowerCase().endsWith('.pdf') ? '' : '; saving it as PDF or .docx usually helps'}.` };
    return t;
  }
  let result = parseCv(t.text, { fileName: file.name });
  // optional second reader — only if switched on in Settings and the server has a key; any problem leaves the rule-based result as it is
  if (cvAiEnabled()) result = mergeCv(result, await aiReadCv(t.text));
  return { ok: true, result, kind: t.kind, text: t.text };
}
