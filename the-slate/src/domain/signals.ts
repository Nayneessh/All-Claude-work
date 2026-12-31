import { addDays, diffDays, type DateStr } from '../lib/time';
import { lakhsOf } from './scoring/fit';
import type { MC } from './analytics';
import type { MandateRow, PipelineRow } from './types';

/**
 * SIGNALS: predictions made by CODE from the recruiter's own records — never guessed by a model. Each one names what it rests on, says how little (or how much) history stands behind it,
 * and never claims certainty: with a handful of closed searches a forecast is a rule of thumb, and it says so. The AI is handed these signals to explain, advise and counsel from;
 * it may not invent a probability of its own. No contact detail and no pay figure appears in any text here (the text is shown on screen and also goes to the assistant as facts).
 */
export type Level = 'low' | 'medium' | 'high';
export interface Reason { text: string; tone: 'good' | 'warn' | 'bad' }

// ---------------------------------------------------------------- small readers
/** "90 days", "3 months", "2 weeks", "immediate", "serving notice" → days (null when it cannot be read). */
export function noticeDays(s: string | null | undefined): number | null {
  const t = (s ?? '').toLowerCase().trim(); if (!t) return null;
  if (/\b(immediate|immediately|serving|nil|none|0 ?days?)\b/.test(t)) return 0;
  const m = t.match(/(\d+(?:\.\d+)?)\s*(days?|d|weeks?|wks?|w|months?|mos?|m)\b/); if (m) { const n = Number(m[1]); const u = m[2]; return Math.round(u[0] === 'w' ? n * 7 : u[0] === 'm' ? n * 30 : n); }
  const bare = t.match(/^(\d{1,3})$/); return bare ? Number(bare[1]) : null;
}
const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); const h = Math.floor(s.length / 2); return s.length % 2 ? s[h] : Math.round((s[h - 1] + s[h]) / 2); };
const level = (reasons: Reason[]): Level => { const bad = reasons.filter((r) => r.tone === 'bad').length; const warn = reasons.filter((r) => r.tone === 'warn').length; return bad >= 2 || (bad >= 1 && warn >= 1) ? 'high' : bad + warn >= 1 ? 'medium' : 'low'; };
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---------------------------------------------------------------- how long your searches really take
export interface History { n: number; medianDays: number | null; fastest: number | null; slowest: number | null }
/** How long the FILLED searches in the records took from work start to close. Only searches with both dates count. */
export function closeHistory(mandates: MandateRow[]): History {
  const days = mandates.filter((m) => m.close_outcome === 'filled' && m.closed_at && (m.started_on ?? m.received_on)).map((m) => diffDays(m.closed_at!.slice(0, 10) as DateStr, (m.started_on ?? m.received_on)!)).filter((d) => d >= 0 && d < 1000);
  return days.length ? { n: days.length, medianDays: median(days), fastest: Math.min(...days), slowest: Math.max(...days) } : { n: 0, medianDays: null, fastest: null, slowest: null };
}

// ---------------------------------------------------------------- one mandate
export interface MandateSignal {
  id: string; title: string; company: string | null;
  /** where the search is: finished, closing (someone selected or offered), building (3+ live), thin (1–2 live), empty (none) */
  shape: 'done' | 'closing' | 'building' | 'thin' | 'empty';
  pace: 'done' | 'ahead' | 'on_track' | 'behind' | 'unknown';
  /** the estimated date this search fills, or null when it cannot honestly be estimated */
  expectedBy: DateStr | null; basis: string; confidence: 'low' | 'medium';
  risk: Level; reasons: Reason[]; next: string;
}
export function mandateSignal(mc: MC, history: History, today: DateStr): MandateSignal {
  const m = mc.m; const c = mc.clock; const live = m.candidate_live; const closing = m.selected_count + m.offered_count;
  const base = { id: m.id, title: m.title, company: m.company_name };
  if (m.status === 'closed' || m.status === 'cancelled' || (m.positions > 0 && m.joined_count >= m.positions)) return { ...base, shape: 'done', pace: 'done', expectedBy: null, basis: 'This search is finished.', confidence: 'medium', risk: 'low', reasons: [], next: 'Nothing to do: it is closed.' };
  const shape: MandateSignal['shape'] = closing > 0 ? 'closing' : live >= 3 ? 'building' : live >= 1 ? 'thin' : 'empty';
  const reasons: Reason[] = [];
  if (m.status === 'on_hold') reasons.push({ text: 'The search is on hold, so the clock is not running.', tone: 'warn' });
  if (c.overdueDays > 0) reasons.push({ text: `${plural(c.overdueDays, 'day')} past the target close date.`, tone: 'bad' });
  else if (c.nearClose && closing === 0) reasons.push({ text: 'The target close date is near and nobody is selected yet.', tone: 'bad' });
  if (live === 0 && m.status === 'active') reasons.push({ text: 'No live candidates in the pipeline.', tone: 'bad' });
  else if (live > 0 && live < 3 && closing === 0) reasons.push({ text: `Only ${plural(live, 'live candidate')}: a thin pipeline loses a candidate or two before the offer.`, tone: 'warn' });
  if (m.positions > 1 && closing + m.joined_count < m.positions && live > 0) reasons.push({ text: `${plural(m.positions, 'position')} to fill, ${closing + m.joined_count} selected, offered or joined.`, tone: 'warn' });
  if (c.idleDays >= 7 && m.status === 'active') reasons.push({ text: `No meaningful activity for ${plural(c.idleDays, 'day')}.`, tone: c.idleDays >= 14 ? 'bad' : 'warn' });
  if (m.waiting_since && m.waiting_on) { const w = diffDays(today, m.waiting_since); if (w >= 7) reasons.push({ text: `Waiting on ${m.waiting_on} for ${plural(w, 'day')}.`, tone: w >= 14 ? 'bad' : 'warn' }); }
  if (m.overdue_steps > 0) reasons.push({ text: `${plural(m.overdue_steps, 'checklist step')} overdue.`, tone: 'warn' });
  if (closing > 0) reasons.push({ text: `${plural(closing, 'candidate')} selected or offered — the search is in its closing stretch.`, tone: 'good' });
  else if (live >= 3) reasons.push({ text: `${plural(live, 'live candidate')} in the pipeline.`, tone: 'good' });

  // the estimate: your own history if there is enough of it, otherwise the tool's 30-day clock; then bounded by what the pipeline can honestly support
  const start = (m.started_on ?? m.received_on) as DateStr | null; const useOwn = history.n >= 3 && history.medianDays !== null; const span = useOwn ? history.medianDays! : 30;
  let expectedBy: DateStr | null = null; let basis: string;
  if (shape === 'empty') { basis = 'It cannot be estimated: there is nobody in the pipeline to close.'; }
  else if (!start) { basis = 'It cannot be estimated: work has not started on this search (no start date).'; }
  else {
    expectedBy = addDays(start, span); const floor = shape === 'closing' ? addDays(today, 7) : shape === 'building' ? addDays(today, 14) : addDays(today, 28); if (expectedBy < floor) expectedBy = floor;
    basis = `${useOwn ? `Your ${history.n} filled searches took ${history.medianDays} days from start (fastest ${history.fastest}, slowest ${history.slowest})` : `Too few filled searches in your records to learn from (${history.n}), so the tool's ${span}-day clock is used`}; then pushed out to what ${shape === 'closing' ? 'a closing' : shape === 'building' ? 'a building' : 'a thin'} pipeline can support. A rule of thumb, not a promise.`;
  }
  const target = m.target_close as DateStr | null;
  const pace: MandateSignal['pace'] = shape === 'empty' || !expectedBy ? 'unknown' : c.overdueDays > 0 || (target && expectedBy > target && diffDays(expectedBy, target) > 3) ? 'behind' : target && expectedBy < addDays(target, -7) ? 'ahead' : 'on_track';
  const next = shape === 'empty' ? 'Source and screen first: there is nothing to close without candidates.' : m.waiting_on && m.waiting_since && diffDays(today, m.waiting_since) >= 7 ? `Chase ${m.waiting_on}: the search is waiting on them.` : shape === 'thin' ? 'Add more candidates to the pipeline before pushing for closure.' : shape === 'closing' ? 'Protect the offer: confirm joining dates and keep the candidates warm.' : c.idleDays >= 7 ? 'Move the best two candidates to the next stage this week.' : 'Keep the pace: push the top candidates and schedule the next interviews.';
  return { ...base, shape, pace, expectedBy, basis, confidence: useOwn && history.n >= 5 ? 'medium' : 'low', risk: level(reasons), reasons, next };
}

// ---------------------------------------------------------------- one candidate who is selected or offered
export interface JoiningSignal { associationId: string; candidateId: string; name: string; mandate: string; risk: Level; score: number; reasons: Reason[]; next: string }
/** Will this person actually join? Only for people selected or offered and not yet joined. Rules of thumb on what is recorded; no figure is shown. */
export function joiningSignal(r: PipelineRow, today: DateStr): JoiningSignal | null {
  if (r.status !== 'selected' && r.status !== 'offered') return null;
  const reasons: Reason[] = []; const since = diffDays(today, r.stage_updated_at.slice(0, 10) as DateStr);
  if (r.joining_status === 'at_risk') reasons.push({ text: 'Marked as at risk.', tone: 'bad' });
  if (r.joining_status === 'deferred') reasons.push({ text: 'The joining has been deferred.', tone: 'warn' });
  const nd = noticeDays(r.notice_period);
  if (nd !== null && nd >= 90) reasons.push({ text: `A long notice period (${nd} days): a long window for a counter-offer or a change of mind.`, tone: 'bad' });
  else if (nd !== null && nd > 60) reasons.push({ text: `A notice period of ${nd} days leaves room for a counter-offer.`, tone: 'warn' });
  if (r.status === 'offered' && !r.joining_date && since >= 7) reasons.push({ text: `The offer has been out ${plural(since, 'day')} with no joining date agreed.`, tone: since >= 14 ? 'bad' : 'warn' });
  if (r.joining_date) {
    const to = diffDays(r.joining_date, today);
    if (to < 0 && r.joining_status !== 'joined') reasons.push({ text: `The joining date passed ${plural(-to, 'day')} ago and they are not marked as joined.`, tone: 'bad' });
    else if (to <= 14 && r.joining_status !== 'confirmed') reasons.push({ text: `Joining in ${plural(to, 'day')} but not confirmed.`, tone: 'warn' });
    else if (r.joining_status === 'confirmed') reasons.push({ text: 'The joining date is confirmed.', tone: 'good' });
  }
  const ask = lakhsOf(r.expected_ctc); const off = lakhsOf(r.offered_ctc);
  if (ask !== null && off !== null) { if (off < ask * 0.95) reasons.push({ text: 'The offer is below what they said they expect.', tone: 'bad' }); else if (off >= ask) reasons.push({ text: 'The offer meets what they expect.', tone: 'good' }); }
  if (r.status === 'selected' && since >= 14) reasons.push({ text: `Selected ${plural(since, 'day')} ago and still no offer — momentum is fading.`, tone: 'warn' });
  const score = Math.min(100, reasons.reduce((n, x) => n + (x.tone === 'bad' ? 35 : x.tone === 'warn' ? 15 : 0), 0));
  const top = reasons.find((x) => x.tone === 'bad') ?? reasons.find((x) => x.tone === 'warn');
  const next = !top ? 'Stay in touch weekly until the joining date; nothing worrying is recorded.' : /counter-offer|notice/i.test(top.text) ? 'Talk through the counter-offer early, before their employer does, and stay close through the notice period.' : /below what they/.test(top.text) ? 'Close the pay gap or explain the case for the role before they hear another offer.' : /joining date|confirmed|deferred/.test(top.text) ? 'Get the joining date confirmed in writing.' : /offer has been out/.test(top.text) ? 'Call them today: find out what is holding the decision.' : 'Re-engage them this week.';
  return { associationId: r.association_id, candidateId: r.candidate_id, name: r.name, mandate: r.mandate_title, risk: score >= 50 ? 'high' : score >= 15 ? 'medium' : 'low', score, reasons, next };
}

// ---------------------------------------------------------------- the day
export interface DayLoad { level: 'light' | 'balanced' | 'heavy' | 'overloaded'; planned: number; capacity: number; pct: number; text: string }
/** Planned minutes against a working day (7.5 hours unless told otherwise). */
export function dayLoad(plannedMin: number, overdue = 0, capacityMin = 450): DayLoad {
  const pct = Math.round((100 * plannedMin) / capacityMin); const level: DayLoad['level'] = pct > 110 ? 'overloaded' : pct > 85 ? 'heavy' : pct < 40 ? 'light' : 'balanced';
  const h = (n: number) => `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}`;
  const text = `${h(plannedMin)} planned against a ${h(capacityMin)} day (${pct}%)${overdue ? `, plus ${plural(overdue, 'overdue task')}` : ''}. ${level === 'overloaded' ? 'More than fits: move something or drop something.' : level === 'heavy' ? 'A full day with little slack.' : level === 'light' ? 'There is room to take on more.' : 'A workable day.'}`;
  return { level, planned: plannedMin, capacity: capacityMin, pct, text };
}

// ---------------------------------------------------------------- the whole desk
export interface Radar { mandates: MandateSignal[]; joiners: JoiningSignal[]; history: History }
const RANK: Record<Level, number> = { high: 2, medium: 1, low: 0 };
/** The few things that most need attention: open searches ranked by risk, and people at risk of not joining. */
export function radar(mcs: MC[], pipeline: PipelineRow[], today: DateStr): Radar {
  const history = closeHistory(mcs.map((x) => x.m));
  const mandates = mcs.filter((x) => x.m.status === 'active').map((x) => mandateSignal(x, history, today)).sort((a, b) => RANK[b.risk] - RANK[a.risk] || b.reasons.filter((r) => r.tone === 'bad').length - a.reasons.filter((r) => r.tone === 'bad').length);
  const joiners = pipeline.map((r) => joiningSignal(r, today)).filter((x): x is JoiningSignal => !!x).sort((a, b) => b.score - a.score);
  return { mandates, joiners, history };
}

/** The same signals as plain text for the assistant: names and reasons only. */
export function signalsText(parts: { mandate?: MandateSignal | null; joining?: JoiningSignal[]; radar?: Radar | null }): string {
  const out: string[] = []; const fd = (d: DateStr | null) => (d ? d : 'cannot be estimated');
  const m = parts.mandate;
  if (m) out.push(`## SIGNALS FOR THIS MANDATE (worked out by the app from the recruiter's own records — the only basis for any prediction)\n${m.title}: pipeline shape ${m.shape}; pace ${m.pace}; expected to fill by ${fd(m.expectedBy)} (confidence ${m.confidence}). Basis: ${m.basis}\nRisk ${m.risk}.${m.reasons.length ? `\n${m.reasons.map((r) => `- ${r.text}`).join('\n')}` : ''}\nSuggested next step from the app: ${m.next}`);
  for (const j of parts.joining ?? []) out.push(`## JOINING OUTLOOK FOR ${j.name} on ${j.mandate} (worked out by the app)\nRisk of not joining: ${j.risk}.\n${j.reasons.map((r) => `- ${r.text}`).join('\n')}\nSuggested next step from the app: ${j.next}`);
  const r = parts.radar;
  if (r) {
    const top = r.mandates.filter((x) => x.risk !== 'low').slice(0, 5); const js = r.joiners.filter((x) => x.risk !== 'low').slice(0, 5);
    out.push(`## RADAR (worked out by the app)\n${r.history.n ? `Filled searches in the records: ${r.history.n}, median ${r.history.medianDays} days.` : 'No filled searches in the records yet, so no forecast can learn from history.'}${top.length ? `\nSearches at risk:\n${top.map((x) => `- ${x.title}${x.company ? ` (${x.company})` : ''}: risk ${x.risk}; ${x.reasons.filter((q) => q.tone !== 'good').slice(0, 3).map((q) => q.text).join(' ')}`).join('\n')}` : '\nNo open search shows a risk.'}${js.length ? `\nPeople at risk of not joining:\n${js.map((x) => `- ${x.name} (${x.mandate}): risk ${x.risk}; ${x.reasons.filter((q) => q.tone !== 'good').slice(0, 2).map((q) => q.text).join(' ')}`).join('\n')}` : ''}`);
  }
  return out.join('\n\n');
}
