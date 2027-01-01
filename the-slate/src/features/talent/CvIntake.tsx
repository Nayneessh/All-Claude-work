import { useRef, useState, type ReactNode } from 'react';
import { useToast } from '../../ui/Toast';
import { BulkCv, BULK_MAX } from './BulkCv';
import { CandidateForm, type CvImport } from './CandidateForm';

export const CV_ACCEPT = '.pdf,.doc,.docx,.jpg,.jpeg,.png,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png'; // a photo or scan of a CV is welcome; it is read by the AI when that is switched on in Settings

/**
 * Uploading CVs to create candidates, shared by the Talent Pool and a mandate page.
 * One file opens the new-candidate form pre-filled from it; several open the review queue. A `presetMandateId` is carried through
 * to the form, to the queue and to where each CV is filed — so a CV uploaded from a mandate page lands on that mandate.
 */
export function useCvIntake({ presetMandateId, onSaved, afterBatch }: { presetMandateId?: string; onSaved: (id: string) => void; afterBatch?: () => void }) {
  const toast = useToast(); const fileRef = useRef<HTMLInputElement>(null);
  const [cv, setCv] = useState<CvImport | null>(null); const [batch, setBatch] = useState<File[] | null>(null); const [reading, setReading] = useState(false);

  /** Read one CV on this device, then open the form pre-filled from it (or empty, with the file attached, if it can't be read). */
  async function one(file: File) {
    setReading(true);
    const { readCv } = await import('../../lib/cvImport'); // the CV reader (and the PDF engine behind it) loads only when a CV is chosen
    const r = await readCv(file); setReading(false);
    if (r.ok) setCv({ file, result: r.result, text: r.text, note: Object.keys(r.result.fields).length === 0 ? 'No details could be read from this CV — please fill the form in. The file will still be saved with the candidate.' : undefined });
    else if (r.reason === 'invalid') toast.error(r.message); else setCv({ file, note: r.message });
  }
  function take(list: FileList | File[] | null | undefined) {
    const files = [...(list ?? [])]; if (fileRef.current) fileRef.current.value = ''; if (files.length === 0 || reading) return;
    if (files.length === 1) { void one(files[0]); return; }
    if (files.length > BULK_MAX) toast.warn(`Taking the first ${BULK_MAX} of ${files.length} CVs — upload the rest after saving these.`);
    setBatch(files.slice(0, BULK_MAX));
  }
  const input: ReactNode = <input ref={fileRef} type="file" hidden aria-label="Upload a CV" multiple accept={CV_ACCEPT} onChange={(e) => take(e.target.files)} />;
  const dialogs: ReactNode = <>
    {batch && <BulkCv files={batch} presetMandateId={presetMandateId} onClose={() => { setBatch(null); afterBatch?.(); }} />}
    {cv && <CandidateForm cv={cv} presetMandateId={presetMandateId} onClose={() => setCv(null)} onSaved={(id) => { setCv(null); onSaved(id); }} />}
  </>;
  return { choose: () => fileRef.current?.click(), take, input, dialogs, reading };
}
