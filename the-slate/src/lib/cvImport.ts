import { parseCv, type CvResult } from '../domain/cv/cvParser';
import { cvKind, extractCvText } from './cvText';
import { validateDocument } from './storage';
import { aiReadCv, cvAiEnabled, mergeCv } from './cvAi';

export type CvReadOutcome =
  | { ok: true; result: CvResult; kind: 'pdf' | 'docx' | 'doc'; /** the CV's plain text, read on this device (used to compare it with a job description) */ text: string }
  | { ok: false; reason: 'invalid' | 'scanned' | 'unreadable'; message: string };

export type TextOutcome =
  | { ok: true; text: string; kind: 'pdf' | 'docx' | 'doc' }
  | { ok: false; reason: 'invalid' | 'scanned' | 'unreadable'; message: string };

/** The plain text of a PDF or Word file, read on this device. Used for CVs and for job descriptions. */
export async function readText(file: File): Promise<TextOutcome> {
  const bad = validateDocument(file); if (bad) return { ok: false, reason: 'invalid', message: bad };
  const kind = cvKind(file.name, file.type); if (!kind) return { ok: false, reason: 'invalid', message: 'Only PDF and Word documents (.pdf, .doc, .docx) can be read.' };
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let pdfjs; if (kind === 'pdf') pdfjs = await (await import('./pdfjsBrowser')).loadPdfJs();
    const t = await extractCvText(bytes, kind, pdfjs);
    if (t.scanned) return { ok: false, reason: 'scanned', message: 'This file looks like a scan or a photo — it has no text to read.' };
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
  const t = await readText(file);
  if (!t.ok) {
    if (t.reason === 'scanned') return { ok: false, reason: 'scanned', message: 'This CV looks like a scan or a photo — it has no text to read. You can still attach it and type the details in.' };
    if (t.reason === 'unreadable') return { ok: false, reason: 'unreadable', message: `${t.message} You can still attach it and type the details in${file.name.toLowerCase().endsWith('.pdf') ? '' : '; saving it as PDF or .docx usually helps'}.` };
    return t;
  }
  let result = parseCv(t.text, { fileName: file.name });
  // optional second reader — only if switched on in Settings and the server has a key; any problem leaves the rule-based result as it is
  if (cvAiEnabled()) result = mergeCv(result, await aiReadCv(t.text));
  return { ok: true, result, kind: t.kind, text: t.text };
}
