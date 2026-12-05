import { api } from '../../data/api';
import { ENGINE, scoreFit, type FitResult } from '../../domain/scoring';
import type { FitScoreRow } from '../../domain/types';
import { cvStore, jdStore } from '../../lib/storage';

/** What a score depends on besides the two files. If any of it changes, the stored score is out of date. */
interface CandFacts { designation?: string | null; current_company?: string | null; current_location?: string | null; expected_ctc?: string | null; notice_period?: string | null; open_to_relocate?: boolean | null }
interface MandFacts { title: string; location?: string | null; exp_min?: number | null; exp_max?: number | null; work_mode?: string | null; budget?: string | null }
/** The recruiter's own input to a score: the mandate's extra criteria and what was found out about this candidate on a call. */
export interface Extras { criteria?: { text: string; importance: string }[]; findings?: { key: string; answer: string }[] }
export function inputsKey(c: CandFacts, m: MandFacts, x: Extras = {}): string {
  const crit = (x.criteria ?? []).map((k) => `${k.text.trim().toLowerCase()}~${k.importance}`).sort().join('␞');
  // only the words count (older findings also carried a verdict and points; those are ignored, so they no longer change a score)
  const found = (x.findings ?? []).filter((f) => f.answer.trim()).map((f) => `${f.key}~${f.answer.trim()}`).sort().join('␞');
  const s = [c.designation, c.current_company, c.current_location, c.expected_ctc, c.notice_period, c.open_to_relocate, m.title, m.location, m.exp_min, m.exp_max, m.work_mode, m.budget, crit, found].map((v) => String(v ?? '').trim().toLowerCase()).join('␟');
  let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export type FitState = 'ok' | 'stale' | 'unscored' | 'no_cv';
/** Is this candidate's stored score still good? `cvId` is their newest CV, `jdId` the mandate's current JD. */
export function fitState(score: FitScoreRow | undefined, cvId: string | undefined, jdId: string | undefined, key: string): FitState {
  if (!cvId) return 'no_cv'; if (!score) return 'unscored';
  return score.engine === ENGINE && score.cv_file_id === cvId && score.jd_doc_id === jdId && score.inputs_key === key ? 'ok' : 'stale';
}

export type ScoreOutcome = { ok: true; score: number; result: FitResult } | { ok: false; reason: 'no_jd' | 'jd_unreadable' | 'no_cv' | 'cv_unreadable' | 'error'; message: string };

/** The text of a stored file: from the database if it was read at upload, otherwise the file is downloaded, read on this device, and the text kept for next time. */
export async function textOf(kind: 'cv' | 'jd', row: { id: string; path: string; file_name: string }): Promise<string | null> {
  const saved = await api.fileText(kind, row.id); if (saved) return saved;
  const blob = await (kind === 'cv' ? cvStore : jdStore).download(row.path);
  const { readText } = await import('../../lib/cvImport');
  const t = await readText(new File([blob], row.file_name, { type: blob.type || undefined })); if (!t.ok) return null;
  await api.saveFileText(kind, row.id, t.text).catch(() => undefined);
  return t.text;
}

/**
 * Scores one candidate against one mandate's job description and stores the result. Everything is read and calculated on this device;
 * only the finished score is saved. `cv` lets an upload hand over the text it has just read, so nothing is read twice.
 */
export async function scoreCandidate(candidateId: string, mandateId: string, cv?: { id: string; text: string }): Promise<ScoreOutcome> {
  try {
    const jd = await api.currentJd(mandateId); if (!jd) return { ok: false, reason: 'no_jd', message: 'This mandate has no job description yet.' };
    const jdText = await textOf('jd', jd); if (!jdText || jdText.trim().length < 40) return { ok: false, reason: 'jd_unreadable', message: 'The job description has no readable text (it may be a scan). Upload a text PDF or a Word file.' };
    let cvId: string; let cvText: string | null;
    if (cv) { cvId = cv.id; cvText = cv.text; }
    else { const f = await api.latestCv(candidateId); if (!f) return { ok: false, reason: 'no_cv', message: 'This candidate has no CV on file.' }; cvId = f.id; cvText = await textOf('cv', f); }
    if (!cvText || cvText.trim().length < 40) return { ok: false, reason: 'cv_unreadable', message: 'The CV has no readable text (it may be a scan or a photo), so it cannot be scored.' };
    const [m, c, criteria, findings] = await Promise.all([api.mandate(mandateId), api.candidate(candidateId), api.criteria(mandateId), api.findings(candidateId, mandateId)]);
    if (!m || !c) return { ok: false, reason: 'error', message: 'The candidate or the mandate could not be found.' };
    const result = scoreFit({ jdText, cvText, criteria: criteria.map((k) => ({ text: k.text, importance: k.importance })), findings: findings.map((f) => ({ key: f.key, topic: f.topic, answer: f.answer })), mandate: { title: m.title, location: m.location, expMin: m.exp_min, expMax: m.exp_max, workMode: m.work_mode, budget: m.budget },
      candidate: { name: c.name, designation: c.designation, current_company: c.current_company, current_location: c.current_location, current_ctc: c.current_ctc, expected_ctc: c.expected_ctc, notice_period: c.notice_period, open_to_relocate: c.open_to_relocate } });
    await api.saveFit({ candidate_id: candidateId, mandate_id: mandateId, score: result.score, band: result.band, result, engine: result.engine, cv_file_id: cvId, jd_doc_id: jd.id, inputs_key: inputsKey(c, m, { criteria, findings }) });
    return { ok: true, score: result.score, result };
  } catch (e) { return { ok: false, reason: 'error', message: e instanceof Error ? e.message : 'The score could not be calculated.' }; }
}

export interface BatchSummary { scored: number; noCv: number; unreadable: number; failed: number; noJd: boolean }
/** Scores several candidates one after another (reading a file is the slow part), reporting progress. */
export async function scoreMany(mandateId: string, candidateIds: string[], onProgress?: (done: number, total: number) => void): Promise<BatchSummary> {
  const out: BatchSummary = { scored: 0, noCv: 0, unreadable: 0, failed: 0, noJd: false };
  for (let i = 0; i < candidateIds.length; i++) {
    const r = await scoreCandidate(candidateIds[i], mandateId);
    if (r.ok) out.scored++; else if (r.reason === 'no_cv') out.noCv++; else if (r.reason === 'cv_unreadable') out.unreadable++; else if (r.reason === 'no_jd') { out.noJd = true; break; } else if (r.reason === 'jd_unreadable') { out.failed = candidateIds.length; break; } else out.failed++;
    onProgress?.(i + 1, candidateIds.length);
  }
  return out;
}

/** After a CV is saved: score the candidate against every mandate they are on that has a job description. Never throws — a score is a bonus, not part of saving. */
export async function scoreAfterCv(candidateId: string, cv: { id: string; text: string } | undefined, mandateIds?: string[]): Promise<number | null> {
  try {
    const ids = mandateIds ?? (await api.candidatePipeline(candidateId)).map((p) => p.mandate_id); let best: number | null = null;
    for (const mid of [...new Set(ids)]) { const r = await scoreCandidate(candidateId, mid, cv); if (r.ok) best = best === null ? r.score : Math.max(best, r.score); }
    return best;
  } catch { return null; }
}
