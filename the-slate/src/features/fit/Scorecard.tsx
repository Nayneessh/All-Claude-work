import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../data/api';
import { useSettings } from '../../data/hooks';
import { ENGINE } from '../../domain/scoring';
import type { FitScoreFull, ScreeningFinding } from '../../domain/types';
import { buildScorecard, MAX_NOTE, MAX_TRANSCRIPT, PAGE_H, PAGE_W, SCALE, type Scorecard, type ScorecardInput } from '../../lib/scorecard/card';
import { buildPdf, type PdfPage } from '../../lib/scorecard/pdf';
import { saveBlob, slug } from '../../lib/scorecard/save';
import { fmtDate, fmtDateTime, todayIn } from '../../lib/time';
import { Icon } from '../../ui/kit';
import { Modal } from '../../ui/Modal';
import { inputsKey } from './scoring';
import { useToast } from '../../ui/Toast';

/** The button in the fit report. Everything it opens is made on this device: nothing is sent anywhere and nothing is stored in the database. */
export function ScorecardButton(p: { fit: FitScoreFull; candidateId: string; mandateId: string; who: string; mandate: string; findings: ScreeningFinding[]; stale?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="btn" onClick={() => setOpen(true)} aria-label="Make a scorecard to share (PDF or image)"><Icon n="download" size={14} /> Scorecard (PDF / image)</button>
    {open && <ScorecardDialog {...p} onClose={() => setOpen(false)} />}
  </>;
}

const draftKey = (c: string, m: string) => `slate:scorecard:${c}:${m}`;
/** Whose name is printed top right ("PREPARED BY - …"). Remembered on this device; one name for every scorecard. */
const BY_KEY = 'slate:scorecard:prepared-by'; const DEFAULT_BY = 'Nayneessh Joshi';
const loadBy = (): string => { try { return localStorage.getItem(BY_KEY) ?? DEFAULT_BY; } catch { return DEFAULT_BY; } };
const saveBy = (v: string) => { try { localStorage.setItem(BY_KEY, v); } catch { /* a convenience */ } };
interface Draft { note: string; transcript: string; include: boolean }
function loadDraft(c: string, m: string): Draft { try { const d = JSON.parse(localStorage.getItem(draftKey(c, m)) ?? 'null') as Partial<Draft> | null; if (d) return { note: String(d.note ?? ''), transcript: String(d.transcript ?? ''), include: d.include !== false }; } catch { /* private window or blocked storage */ } return { note: '', transcript: '', include: true }; }
function saveDraft(c: string, m: string, d: Draft) { try { if (!d.note && !d.transcript) localStorage.removeItem(draftKey(c, m)); else localStorage.setItem(draftKey(c, m), JSON.stringify({ ...d, transcript: d.transcript.slice(0, MAX_TRANSCRIPT) })); } catch { /* the draft is a convenience */ } }

/** The web font must be ready before anything is measured or drawn, including the glyphs this card needs (names, ₹, accents). */
async function fontsReady(sample: string) {
  try { await Promise.all(['400', '600', '650', '700', '800'].map((w) => document.fonts.load(`${w} 12px "Inter Variable"`, sample)).concat(document.fonts.load('italic 400 12px "Inter Variable"', sample))); await document.fonts.ready; } catch { /* draw with whatever font is there */ }
}
const newCanvas = (scale: number) => { const c = document.createElement('canvas'); c.width = Math.round(PAGE_W * scale); c.height = Math.round(PAGE_H * scale); return c; };
const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('The image could not be made.'))), type, q));
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

function ScorecardDialog({ fit, candidateId, mandateId, who, mandate, findings, stale: staleFromHost, onClose }: { fit: FitScoreFull; candidateId: string; mandateId: string; who: string; mandate: string; findings: ScreeningFinding[]; stale?: boolean; onClose: () => void }) {
  const { settings } = useSettings(); const toast = useToast();
  const cand = useQuery({ queryKey: ['candidate-sc', candidateId], queryFn: () => api.candidate(candidateId) });
  const mand = useQuery({ queryKey: ['mandate', mandateId], queryFn: () => api.mandate(mandateId) });
  // the card is never made from a score that is out of date — checked here as well, whatever the screen that opened this already knew
  const cv = useQuery({ queryKey: ['cv-latest', candidateId], queryFn: () => api.latestCv(candidateId) });
  const jd = useQuery({ queryKey: ['cur-jd', mandateId], queryFn: () => api.currentJd(mandateId) });
  const crit = useQuery({ queryKey: ['criteria', mandateId], queryFn: () => api.criteria(mandateId) });
  const checking = cand.isLoading || mand.isLoading || cv.isLoading || jd.isLoading || crit.isLoading;
  const stale = !!staleFromHost || (!checking && !!cand.data && !!mand.data && (fit.engine !== ENGINE || fit.cv_file_id !== (cv.data?.id ?? null) || fit.jd_doc_id !== (jd.data?.id ?? null)
    || fit.inputs_key !== inputsKey(cand.data, mand.data, { criteria: crit.data ?? [], findings })));
  const [by, setBy] = useState<string>(loadBy); const [draft, setDraft] = useState<Draft>(() => loadDraft(candidateId, mandateId)); const [busy, setBusy] = useState<'pdf' | 'png' | null>(null); const [info, setInfo] = useState<Scorecard | null>(null); const [err, setErr] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const t = setTimeout(() => saveDraft(candidateId, mandateId, draft), 300); return () => clearTimeout(t); }, [candidateId, mandateId, draft]);
  useEffect(() => { const t = setTimeout(() => saveBy(by), 300); return () => clearTimeout(t); }, [by]);
  const input = useMemo<ScorecardInput | null>(() => {
    if (checking) return null;
    return {
      name: cand.data?.name ?? who, designation: cand.data?.designation, company: cand.data?.current_company, location: cand.data?.current_location,
      mandate: mand.data?.title ?? mandate, mandateCompany: mand.data?.company_name, fit: fit.result,
      calculatedOn: fmtDateTime(fit.computed_at, settings.timezone), preparedOn: fmtDate(todayIn(settings.timezone)), preparedBy: by,
      findings: findings.map((f) => ({ key: f.key, topic: f.topic, answer: f.answer })), note: draft.note, transcript: draft.include ? draft.transcript : '',
    };
  }, [checking, cand.data, mand.data, who, mandate, fit, findings, settings.timezone, draft, by]);
  const sample = useMemo(() => input ? [input.name, input.designation, input.company, input.location, input.mandate, input.mandateCompany, ...findings.map((f) => f.topic + f.answer), input.note, (input.transcript ?? '').slice(0, 4000), '₹ — ’ “ ”'].join(' ') : '', [input, findings]);

  // the on-screen preview of page 1 (redrawn a moment after you stop typing)
  useEffect(() => {
    if (!input) return; let live = true;
    const t = setTimeout(async () => {
      try {
        await fontsReady(sample); if (!live || !canvas.current) return; const el = canvas.current; const sc = 1.6; el.width = Math.round(PAGE_W * sc); el.height = Math.round(PAGE_H * sc);
        const ctx = el.getContext('2d'); if (!ctx) throw new Error('This browser cannot draw the preview.'); const card = buildScorecard(input, ctx); ctx.setTransform(1, 0, 0, 1, 0, 0); card.paint(0, ctx, sc); setInfo(card); setErr('');
      } catch (e) { if (live) setErr(e instanceof Error ? e.message : 'The preview could not be drawn.'); }
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [input, sample]);

  const base = `${slug(input?.name ?? who)}-${slug(input?.mandate ?? mandate)}-scorecard`;
  async function makePng() {
    if (!input) return; setBusy('png'); setErr('');
    try { await fontsReady(sample); const c = newCanvas(SCALE); const ctx = c.getContext('2d')!; const card = buildScorecard(input, ctx); ctx.setTransform(1, 0, 0, 1, 0, 0); card.paint(0, ctx, SCALE); saveBlob(`${base}.png`, await toBlob(c, 'image/png')); toast.ok('Scorecard image saved'); }
    catch (e) { setErr(e instanceof Error ? e.message : 'The image could not be made.'); } finally { setBusy(null); }
  }
  async function makePdf() {
    if (!input) return; setBusy('pdf'); setErr('');
    try {
      await fontsReady(sample); const first = newCanvas(1); const card = buildScorecard(input, first.getContext('2d')!); const pages: PdfPage[] = [];
      // page 1 at print quality (200 dpi); the transcript pages at 150 dpi, which keeps a long transcript's file small enough to e-mail
      for (let i = 0; i < card.pages; i++) {
        const scale = i === 0 ? SCALE : SCALE * 0.75; const c = newCanvas(scale); const ctx = c.getContext('2d')!; const text = card.paint(i, ctx, scale);
        const jpeg = new Uint8Array(await (await toBlob(c, 'image/jpeg', i === 0 ? 0.9 : 0.85)).arrayBuffer()); pages.push({ jpeg, width: c.width, height: c.height, text }); c.width = c.height = 1; await tick();
      }
      const pdf = buildPdf(pages, { title: `Scorecard — ${input.name}, ${input.mandate}`, subject: 'Candidate scorecard' }); saveBlob(`${base}.pdf`, new Blob([pdf as BlobPart], { type: 'application/pdf' }));
      toast.ok(card.pages === 1 ? 'Scorecard PDF saved' : `Scorecard PDF saved — ${card.pages} pages`);
    } catch (e) { setErr(e instanceof Error ? e.message : 'The PDF could not be made.'); } finally { setBusy(null); }
  }
  const words = draft.transcript.trim() ? draft.transcript.trim().split(/\s+/).length : 0; const over = draft.transcript.length > MAX_TRANSCRIPT;
  return (
    <Modal wide onClose={onClose} title={`Scorecard — ${who}`}
      footer={<><button type="button" className="btn" onClick={onClose}>Close</button>
        <button type="button" className="btn" onClick={makePng} disabled={!input || !!busy || !!stale}>{busy === 'png' ? <span className="spinner" /> : <><Icon n="file" size={14} /> Save as image (page 1)</>}</button>
        <button type="button" className="btn primary" onClick={makePdf} disabled={!input || !!busy || !!stale}>{busy === 'pdf' ? <span className="spinner" /> : <><Icon n="download" size={14} /> Save as PDF{info && info.pages > 1 ? ` (${info.pages} pages)` : ''}</>}</button></>}>
      <div className="sc-grid">
        <div className="sc-preview"><canvas ref={canvas} role="img" aria-label={`Preview of the scorecard for ${who}`} width={Math.round(PAGE_W * 1.6)} height={Math.round(PAGE_H * 1.6)} />{!input && <div className="tiny muted">Preparing…</div>}</div>
        <div className="stack">
          {stale && <div className="banner warn small" role="status"><div><b>This score is out of date.</b> The CV, the job description or the candidate’s details changed since it was calculated. Close this, press <b>Re-score now</b> in the report, then make the scorecard.</div></div>}
          <p className="small dim sc-lead">A one-page scorecard to send to the people who decide: the score and how it was made, what was probed and what you found. A transcript or any pages that do not fit follow it. It is made on this device — nothing is uploaded.</p>
          <div><label className="lbl" htmlFor="sc-by">Prepared by <span className="muted">(printed top right, in capitals)</span></label>
            <input id="sc-by" className="input" value={by} maxLength={60} onChange={(e) => setBy(e.target.value)} /></div>
          <div><label className="lbl" htmlFor="sc-note">Your note for the stakeholders <span className="muted">(optional)</span></label>
            <textarea id="sc-note" className="textarea" rows={4} maxLength={MAX_NOTE} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder="e.g. Strong on treasury and lender relationships. One gap to close: IFRS. I would move him to the next round." />
            <div className="tiny muted">{draft.note.length.toLocaleString('en-IN')} characters — a long note continues on the next page in full</div></div>
          <div><label className="lbl" htmlFor="sc-transcript">Call transcript <span className="muted">(optional — paste all of it)</span></label>
            <textarea id="sc-transcript" className="textarea" rows={8} value={draft.transcript} onChange={(e) => setDraft({ ...draft, transcript: e.target.value })} placeholder={'Paste the whole transcript here. Lines that start with a name, like “Recruiter: …”, are set out as a conversation.'} />
            <div className="row wrap tiny muted"><span>{words ? `${words.toLocaleString('en-IN')} words` : 'Nothing pasted'}</span>{over && <span className="red">Only the first {MAX_TRANSCRIPT.toLocaleString('en-IN')} characters will be included.</span>}
              {draft.transcript && <label className="row sc-inc"><input type="checkbox" checked={draft.include} onChange={(e) => setDraft({ ...draft, include: e.target.checked })} /> Add it after the scorecard</label>}</div></div>
          <div className="row wrap tiny muted"><span className="grow">Your note and the transcript are kept only in this browser (so you can come back to them) — not in the database. Findings you recorded in the report are included automatically.</span>
            {(draft.note || draft.transcript) && <button type="button" className="btn xs" onClick={() => setDraft({ note: '', transcript: '', include: true })}>Clear note and transcript</button>}</div>
          {info && info.summary.findings > info.summary.shown && <div className="tiny muted">{info.summary.findings - info.summary.shown} finding{info.summary.findings - info.summary.shown === 1 ? '' : 's'} did not fit on page 1 and follow in full on the next page.</div>}
          {err && <div className="banner warn small" role="alert">{err}</div>}
        </div>
      </div>
    </Modal>
  );
}
