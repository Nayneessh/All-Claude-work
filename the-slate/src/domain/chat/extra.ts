import type { CallGuide, FitReading, JdReading } from '../../../supabase/functions/slate-ai/logic';
import { stateMix, candidateStatusMix, isActiveMandate } from '../dash';
import { mandateKpis, upcomingJoiners } from '../analytics';
import { booleanString, keywordList, type KeywordSet } from '../keywords';
import type { FitResult } from '../scoring';
import type { PipelineRow } from '../types';
import { fmtDateShort } from '../../lib/time';
import { stateLabel, type ChatSection, type ToolCtx, type ToolResult } from './tools';

/**
 * What the chat can build from data the app already holds — a dashboard, a search plan for a mandate, talking points before an interview.
 * Pure: every function takes what has been loaded and returns a ToolResult; nothing is fetched or written here (see features/chat/loaders.ts).
 */
const flat = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const uniq = (xs: string[]): string[] => { const seen = new Set<string>(); return xs.filter((x) => { const k = flat(x).slice(0, 60); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const plain = (sections: ChatSection[]) => sections.map((s) => `${s.title}\n${s.items.map((i, n) => `${n + 1}. ${i.text}${i.sub ? ` — ${i.sub}` : ''}`).join('\n')}`).join('\n\n');

// ------------------------------------------------------------------------------------------------ people
export interface Person { candidate_id: string; name: string; rows: PipelineRow[] }
/** The candidates whose name contains every word asked for ("divya", "wadhiya divya"), best match first. */
export function findPeople(pipeline: PipelineRow[], query: string): Person[] {
  const q = flat(query); const words = q.split(' ').filter((w) => w.length > 1 || /^\d$/.test(w)); if (!words.length) return [];
  const by = new Map<string, Person>();
  for (const p of pipeline) { const e = by.get(p.candidate_id); if (e) e.rows.push(p); else by.set(p.candidate_id, { candidate_id: p.candidate_id, name: p.name, rows: [p] }); }
  return [...by.values()].map((x) => ({ x, n: flat(x.name) })).filter(({ n }) => words.every((w) => n.includes(w)))
    .sort((a, b) => Number(b.n === q) - Number(a.n === q) || Number(b.n.startsWith(q)) - Number(a.n.startsWith(q)) || a.n.localeCompare(b.n)).map(({ x }) => x);
}

// ------------------------------------------------------------------------------------------------ dashboard
export function dashboardTool(ctx: ToolCtx, o: { tasksToday?: number; tasksOverdue?: number } = {}): ToolResult {
  const k = mandateKpis(ctx.mandates); const joiners = upcomingJoiners(ctx.pipeline, ctx.today, 14); const count = (s: string) => ctx.pipeline.filter((p) => p.status === s).length;
  const attention = ctx.mandates.filter((x) => isActiveMandate(x) && (x.clock.state === 'overdue' || x.clock.state === 'inactive' || x.clock.nearClose))
    .sort((a, b) => Number(b.clock.state === 'overdue') - Number(a.clock.state === 'overdue') || Number(b.m.urgency === 'Critical') - Number(a.m.urgency === 'Critical') || b.clock.idleDays - a.clock.idleDays);
  const prio = ['Critical', 'High', 'Medium', 'Low'].map((u) => ({ label: u, value: ctx.mandates.filter((x) => x.clock.state !== 'closed' && x.m.urgency === u).length })).filter((r) => r.value);
  const tiles: ToolResult['tiles'] = [
    { label: 'Open mandates', value: String(k.open) }, { label: 'On track', value: String(k.onTrack), tone: 'good' }, { label: 'Idle', value: String(k.idle), tone: k.idle ? 'warn' : undefined }, { label: 'Overdue', value: String(k.overdue), tone: k.overdue ? 'bad' : undefined },
    { label: 'On hold', value: String(k.onHold) }, { label: 'Critical', value: String(k.critical), tone: k.critical ? 'warn' : undefined }, { label: 'In process', value: String(count('active')) }, { label: 'Selected', value: String(count('selected')) },
    { label: 'Offered', value: String(count('offered')) }, { label: 'Joining in 14 days', value: String(joiners.length), tone: joiners.length ? 'good' : undefined },
    ...(o.tasksToday != null ? [{ label: 'Tasks today', value: String(o.tasksToday) }] : []), ...(o.tasksOverdue ? [{ label: 'Tasks overdue', value: String(o.tasksOverdue), tone: 'bad' as const }] : []),
  ];
  const sections: ChatSection[] = [];
  if (attention.length) sections.push({ title: 'Needs attention', hint: 'overdue first, then critical and idle', items: attention.slice(0, 6).map((x) => ({ text: `${x.m.title}${x.m.company_name ? ` · ${x.m.company_name}` : ''}`, sub: `${stateLabel(x)}${x.m.urgency === 'Critical' ? ' · critical' : ''} · idle ${x.clock.idleDays} days · ${x.m.candidate_live} in process`, href: `/mandates/${x.m.id}` })) });
  if (joiners.length) sections.push({ title: 'Joining in the next 14 days', items: joiners.slice(0, 6).map((j) => ({ text: `${j.row.name} — ${j.row.mandate_title}`, sub: fmtDateShort(j.row.joining_date), href: `/talent/${j.row.candidate_id}` })) });
  return { ok: true, summary: `${k.open} open mandates — ${k.onTrack} on track, ${k.idle} idle, ${k.overdue} overdue; ${count('active')} candidates in process, ${joiners.length} joining in the next 14 days.`, factsTitle: 'Dashboard',
    tiles, bars: [{ title: 'Mandates by health', rows: stateMix(ctx.mandates).filter((r) => r.value).map((r) => ({ label: r.label, value: r.value, color: r.color })) }, { title: 'Candidates by status', rows: candidateStatusMix(ctx.pipeline).filter((r) => r.value).map((r) => ({ label: r.label, value: r.value, color: r.color })) },
      ...(prio.length ? [{ title: 'Open mandates by priority', rows: prio }] : [])], sections, links: [{ label: 'Open the full dashboard', href: '/' }],
    data: { mandates: k, candidates: Object.fromEntries(['active', 'selected', 'offered', 'joined'].map((s) => [s, count(s)])), joiningNext14Days: joiners.length, needsAttention: attention.slice(0, 6).map((x) => x.m.title) } };
}

// ------------------------------------------------------------------------------------------------ before an interview
export interface PrepInput { who: string; mandate: string; fit: FitResult | null; ai: FitReading | null; guide: CallGuide | null; findings: { topic: string; answer: string }[]; href: string }
export function interviewPrep(i: PrepInput): ToolResult {
  const { fit, ai, guide } = i; const sources = [fit && 'the built-in score', ai && 'the AI deep read', guide && 'the call guide'].filter(Boolean) as string[];
  if (!sources.length) return { ok: false, summary: `There is nothing to prepare ${i.who}'s interview from yet — no score, no AI read and no call guide for ${i.mandate}. Open their Fit tab and score them (the CV and the job description must be uploaded), then ask me again.`, links: [{ label: `Open ${i.who}`, href: i.href }], data: { prepared: false } };
  const sections: ChatSection[] = [];
  const open = guide?.opening ? [guide.opening] : fit?.approach.slice(0, 2) ?? [];
  if (open.length) sections.push({ title: 'Open with', hint: 'the first minute', items: open.map((text) => ({ text })) });
  const talk = uniq([...(guide?.hooks ?? []), ...(ai?.hidden_strengths.map((h) => h.point) ?? []), ...(fit?.reasons.filter((r) => r.tone === 'plus').map((r) => `${r.title}${r.detail ? ` — ${r.detail}` : ''}`) ?? [])]).slice(0, 6);
  if (talk.length) sections.push({ title: 'Talking points — what will land with them', items: talk.map((text) => ({ text: cut(text, 220) })) });
  const asked = [...(guide?.questions.map((q) => ({ text: q.question, sub: `${q.listen_for ? `Listen for: ${q.listen_for}. ` : ''}${q.red_flag_answer ? `Worrying: ${q.red_flag_answer}.` : ''}`.trim() || undefined })) ?? []), ...(fit?.questions.map((q) => ({ text: q.q, sub: q.why ? `Why: ${q.why}` : undefined })) ?? [])];
  const seen = new Set<string>(); const questions = asked.filter((q) => { const k = flat(q.text).slice(0, 50); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 10);
  if (questions.length) sections.push({ title: 'Questions to ask', hint: 'in this order', items: questions });
  const probes = [...(fit?.probes.map((p) => ({ text: `${p.topic}: ${p.detail}` })) ?? []), ...(ai?.gaps_not_in_cv.map((g) => ({ text: `Not in the CV: ${g}` })) ?? []), ...(ai?.risks.map((r) => ({ text: `Risk (${r.severity}): ${r.risk}`, sub: r.how_to_test ? `Test it: ${r.how_to_test}` : undefined })) ?? [])].slice(0, 10);
  if (probes.length) sections.push({ title: 'Probe — missing, unclear or risky', items: probes });
  if (i.findings.length) sections.push({ title: 'Already settled on your calls', hint: 'do not ask these again', items: i.findings.slice(0, 6).map((f) => ({ text: f.topic, sub: cut(f.answer.replace(/\s+/g, ' '), 140) })) });
  if (guide?.verify_facts.length) sections.push({ title: 'Confirm the facts', items: guide.verify_facts.slice(0, 6).map((text) => ({ text })) });
  const money = [...(guide?.commercials.ask_about ?? []).map((text) => ({ text })), ...(guide?.commercials.watch_outs ?? []).map((text) => ({ text: `Watch out: ${text}` }))];
  if (money.length) sections.push({ title: 'Pay, notice and offers', items: money.slice(0, 8) });
  if (guide?.likely_objections.length) sections.push({ title: 'Likely objections', items: guide.likely_objections.slice(0, 5).map((x) => ({ text: x.objection, sub: x.response })) });
  const gone = [!ai && 'the AI deep read', !guide && 'the call guide'].filter(Boolean);
  const n = questions.length;
  return { ok: true, summary: `Interview prep for ${i.who} (${i.mandate}) — ${n} question${n === 1 ? '' : 's'} and ${probes.length} thing${probes.length === 1 ? '' : 's'} to probe, from ${sources.join(', ')}.`, factsTitle: `Prep: ${i.who}`,
    sections: sections.map((s, k) => (k === 0 ? { ...s, copy: plain(sections) } : s)), links: [{ label: `Open ${i.who}`, href: i.href }],
    data: { prepared: true, sources, questions: n, probes: probes.length, missingSources: gone },
    ...(gone.length ? { facts: [{ label: 'Sharper with', value: `${gone.join(' and ')} — run ${gone.length > 1 ? 'them' : 'it'} on the candidate page` }] } : {}) };
}

// ------------------------------------------------------------------------------------------------ keywords and search strategy
export interface StrategyInput { mandate: string; href: string; jd: JdReading | null; builtin: KeywordSet | null }
export function searchStrategy(i: StrategyInput): ToolResult {
  const { jd, builtin } = i; const sections: ChatSection[] = []; let copy = ''; let from = '';
  if (jd) {
    from = 'the AI reading of the job description'; const k = jd.keywords; const add = (title: string, items: string[], hint?: string) => { if (items.length) sections.push({ title, hint, items: items.map((text) => ({ text })) }); };
    add('Job titles to search', k.titles); add('Must-have skills', k.must_skills); add('Adjacent skills — people who can grow into it', k.adjacent_skills); add('Tools and standards', k.tools_and_standards); add('Target companies', k.target_companies);
    if (jd.talent_pools.length) sections.push({ title: 'Where the right people are', items: jd.talent_pools.slice(0, 8).map((t) => ({ text: t.value, sub: t.why })) });
    add('Leave out', k.exclude); if (jd.boolean_strings.length) sections.push({ title: 'Boolean strings', hint: 'paste into LinkedIn, Naukri or Google', items: jd.boolean_strings.slice(0, 4).map((text) => ({ text })) });
    if (jd.questions_for_hiring_manager.length) sections.push({ title: 'Settle with the hiring manager first', items: jd.questions_for_hiring_manager.slice(0, 5).map((text) => ({ text })) });
    copy = [`Search plan — ${i.mandate}`, ...sections.filter((s) => !s.title.startsWith('Settle')).map((s) => `${s.title}: ${s.items.map((x) => x.text).join('; ')}`)].join('\n');
  } else if (builtin && (builtin.titles.length || builtin.skills.length)) {
    from = builtin.hasJd ? 'the job description and your notes on this mandate (the built-in keyword finder)' : 'the job title only (the built-in keyword finder) — there is no job description on file yet, so upload one for a real plan'; const names = (l: { text: string }[]) => l.map((x) => ({ text: x.text }));
    const add = (title: string, l: { text: string }[]) => { if (l.length) sections.push({ title, items: names(l) }); };
    add('Job titles to search', builtin.titles); add('Skills', builtin.skills); add('Industries', builtin.industries); add('Education and certifications', builtin.degrees); add('Companies to look in', builtin.employers); add('Places', builtin.places); add('Leave out', builtin.avoid);
    const bool = booleanString(builtin); if (bool) sections.push({ title: 'Boolean string', hint: 'paste into LinkedIn, Naukri or Google', items: [{ text: bool }] });
    copy = `Search plan — ${i.mandate}\n${keywordList(builtin)}${bool ? `\n\nBoolean: ${bool}` : ''}`;
  } else return { ok: false, summary: `There is nothing to build a search plan from yet — ${i.mandate} has no job description on file. Upload the JD on the mandate page and ask again.`, links: [{ label: 'Open the mandate', href: i.href }], data: { found: false } };
  if (sections.length) sections[0] = { ...sections[0], copy };
  return { ok: true, summary: `Search plan for ${i.mandate}, from ${from}${jd || !builtin?.hasJd ? '' : ' — run the AI read of the JD on the mandate page for a sharper one'}.`, factsTitle: `Search plan: ${i.mandate}`, sections, links: [{ label: 'Open the mandate', href: i.href }],
    data: { found: true, source: jd ? 'ai' : 'built-in', titles: (jd?.keywords.titles ?? builtin?.titles.map((t) => t.text) ?? []).slice(0, 8), skills: (jd?.keywords.must_skills ?? builtin?.skills.map((t) => t.text) ?? []).slice(0, 10) } };
}
