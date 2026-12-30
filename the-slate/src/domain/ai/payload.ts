// What the screen sends to the AI reader, and the small decisions around it. Pure, so it is tested (payload.test.ts).
import type { FitReading, Importance, JdReading, Payload } from '../../../supabase/functions/slate-ai/logic';

/** A short fingerprint of what a stored AI result was made from: if any of it changes, the result is out of date. */
export function aiKey(...parts: (string | number | null | undefined | boolean)[]): string {
  const s = parts.map((p) => String(p ?? '')).join('␟'); let h = 5381; let g = 52711;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h = ((h << 5) + h + c) | 0; g = ((g << 5) ^ (g >>> 3) ^ c) | 0; }
  return `${(h >>> 0).toString(36)}${(g >>> 0).toString(36)}${s.length.toString(36)}`;
}

/** The names that must not leave: the candidate's, and the client's when the mandate is confidential. */
export function maskNames(candidateName?: string | null, company?: string | null, confidential?: boolean): string[] {
  return [candidateName, confidential ? company : null].filter((x): x is string => !!x && x.trim().length >= 3);
}

/** The rubric the CV is judged against: what the JD reading derived, then the hiring manager's own extra criteria (never dropped, never weaker than the manager said). */
export function mergeRubric(jd: Pick<JdReading, 'screening_rubric'> | null | undefined, criteria: { text: string; importance: string }[] = []): { criterion: string; importance: Importance }[] {
  const out: { criterion: string; importance: Importance }[] = []; const at = new Map<string, number>(); const rank: Record<Importance, number> = { must: 0, important: 1, nice: 2 };
  const imp = (v: string): Importance => (v === 'must' || v === 'nice' ? v : 'important');
  for (const r of [...(jd?.screening_rubric ?? []).map((x) => ({ criterion: x.criterion, importance: x.importance })), ...criteria.map((c) => ({ criterion: c.text, importance: imp(c.importance) }))]) {
    const k = r.criterion.trim().toLowerCase(); if (!k) continue; const i = at.get(k);
    if (i === undefined) { at.set(k, out.length); out.push({ criterion: r.criterion.trim(), importance: r.importance }); } else if (rank[r.importance] < rank[out[i].importance]) out[i].importance = r.importance;
  }
  return out.slice(0, 40);
}

/** What the candidate has told us, in one line, so pay and notice questions can be tailored. No name, phone or e-mail. */
export function candidateFacts(c: { current_ctc?: string | null; expected_ctc?: string | null; notice_period?: string | null; open_to_relocate?: boolean | null; current_location?: string | null; designation?: string | null }): string {
  return [c.designation && `current role ${c.designation}`, c.current_location && `based in ${c.current_location}`, c.current_ctc && `current CTC ${c.current_ctc}`, c.expected_ctc && `expects ${c.expected_ctc}`, c.notice_period && `notice ${c.notice_period}`,
    c.open_to_relocate === true ? 'open to relocate' : c.open_to_relocate === false ? 'not open to relocate' : ''].filter(Boolean).join('; ');
}

/** The checked fit reading, reduced to what the call guide needs (keeps the request small). */
export function slimFit(f: FitReading): unknown {
  return { summary: f.summary, confidence: f.confidence, score: f.rubric_score,
    criteria: f.criteria.map((c) => ({ criterion: c.criterion, importance: c.importance, verdict: c.verdict, note: c.note })),
    risks: f.risks.map((r) => ({ risk: r.risk, severity: r.severity, how_to_test: r.how_to_test })), gaps_not_in_cv: f.gaps_not_in_cv, hidden_strengths: f.hidden_strengths.map((h) => h.point), motivation_hypotheses: f.motivation_hypotheses, career_pattern: f.career_pattern };
}

/** Builds the request for each task. The text of the documents is passed in as read on this device. */
export const jdPayload = (m: { title: string; company_name: string | null; location: string | null; exp_min: number | null; exp_max: number | null; confidential: boolean; level?: string | null },
  jdText: string, criteria: { text: string; importance: string }[], comments: string[], today?: string): Payload => ({
  today, title: m.title, company: m.confidential ? undefined : m.company_name ?? undefined, location: m.location ?? undefined, level: m.level ?? undefined, jdText, criteria, comments, mask: maskNames(null, m.company_name, m.confidential),
  exp: m.exp_min != null || m.exp_max != null ? `${m.exp_min ?? ''}${m.exp_max != null ? `–${m.exp_max}` : '+'} years` : undefined });
export const fitPayload = (m: Parameters<typeof jdPayload>[0], c: { name: string } & Parameters<typeof candidateFacts>[0], jdText: string, cvText: string, rubric: ReturnType<typeof mergeRubric>, criteria: { text: string; importance: string }[], findings: { topic: string; answer: string }[], today?: string, callNotes: string[] = []): Payload =>
  ({ ...jdPayload(m, jdText, criteria, [], today), cvText, rubric, findings, callNotes, candidateFacts: candidateFacts(c), mask: maskNames(c.name, m.company_name, m.confidential) });

/** The recruiter's own free-text comments on a candidate — call notes, a pasted transcript — oldest first, for this mandate or for the candidate in general. These are first-hand evidence the AI must read beside the CV. */
export function callNotesOf(comments: { mandate_id: string | null; candidate_id: string | null; body: string; created_at?: string }[], candidateId: string, mandateId: string): string[] {
  return comments.filter((c) => c.candidate_id === candidateId && (c.mandate_id === null || c.mandate_id === mandateId) && c.body.trim()).sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? ''))).map((c) => c.body.trim()).slice(-300);
}
export const callPayload = (m: Parameters<typeof jdPayload>[0], c: { name: string } & Parameters<typeof candidateFacts>[0], jdText: string, cvText: string, fit: FitReading, today?: string): Payload =>
  ({ ...jdPayload(m, jdText, [], [], today), cvText, fit: slimFit(fit), candidateFacts: candidateFacts(c), mask: maskNames(c.name, m.company_name, m.confidential) });

/** The must-haves the checked reading found missing: the usual reason a strong built-in score and a weak AI score part ways. */
export function missingMusts(criteria: { criterion: string; importance: string; verdict: string }[] = []): string[] { return criteria.filter((c) => c.importance === 'must' && c.verdict === 'missing').map((c) => c.criterion); }

export type Level = 'high' | 'medium' | 'low';
/**
 * The confidence to SHOW. The stored one says how well the evidence supports the AI's own read; it cannot know the built-in score. When the two methods
 * part ways the overall verdict is not one to be sure of, whatever each is sure of on its own: 15+ points apart caps it at "medium", 40+ at "low".
 */
export function shownConfidence(stored: Level | undefined, engine: number | null | undefined, ai: number | null | undefined): { level: Level; cappedBy: string | null } {
  const level: Level = stored ?? 'medium'; const cmp = compareScores(engine, ai); if (!cmp || cmp.agree) return { level, cappedBy: null };
  const cap: Level = cmp.gap >= 40 ? 'low' : 'medium'; const order: Level[] = ['low', 'medium', 'high']; if (order.indexOf(level) <= order.indexOf(cap)) return { level, cappedBy: null };
  return { level: cap, cappedBy: `the built-in score (${engine}) and the AI rubric (${ai}) are ${cmp.gap} points apart, so neither should be trusted alone until you check the criteria` };
}

/** The built-in score and the AI's: do they tell the same story? */
export function compareScores(engine: number | null | undefined, ai: number | null | undefined): { gap: number; agree: boolean } | null {
  if (engine == null || ai == null) return null; const gap = Math.abs(engine - ai); return { gap, agree: gap < 15 };
}
