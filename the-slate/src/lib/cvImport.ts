import { parseCv, type CvResult } from '../domain/cv/cvParser';
import { cvKind, extractCvText } from './cvText';
import { validateDocument } from './storage';

export type CvReadOutcome =
  | { ok: true; result: CvResult; kind: 'pdf' | 'docx' | 'doc' }
  | { ok: false; reason: 'invalid' | 'scanned' | 'unreadable'; message: string };

/**
 * Reads one uploaded CV on this device and proposes the candidate's details. The file is not sent anywhere by this step.
 * Whatever happens, the caller can still attach the file to a new candidate and fill the form by hand.
 */
export async function readCv(file: File): Promise<CvReadOutcome> {
  const bad = validateDocument(file); if (bad) return { ok: false, reason: 'invalid', message: bad };
  const kind = cvKind(file.name, file.type); if (!kind) return { ok: false, reason: 'invalid', message: 'Only PDF and Word documents (.pdf, .doc, .docx) can be read.' };
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let pdfjs; if (kind === 'pdf') pdfjs = await (await import('./pdfjsBrowser')).loadPdfJs();
    const t = await extractCvText(bytes, kind, pdfjs);
    if (t.scanned) return { ok: false, reason: 'scanned', message: 'This CV looks like a scan or a photo — it has no text to read. You can still attach it and type the details in.' };
    return { ok: true, result: parseCv(t.text, { fileName: file.name }), kind };
  } catch {
    return { ok: false, reason: 'unreadable', message: kind === 'pdf' ? 'This PDF could not be read (it may be protected or damaged). You can still attach it and type the details in.' : 'This Word file could not be read (it may be password-protected or damaged). Saving it as PDF or .docx usually helps. You can still attach it and type the details in.' };
  }
}
