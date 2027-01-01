import type { CallGuide, FitReading, JdReading } from '../../../supabase/functions/slate-ai/logic';
import { CALL_FIELDS, type CallFieldKey } from '../callFacts';
import type { KeywordSet } from '../keywords';
import type { Occurrence } from '../recurrence';
import type { ConfigOption, PipelineRow } from '../types';
import { DIFFICULTIES } from '../types';
import { fmtDateShort, fmtTime, type DateStr, addDays } from '../../lib/time';
import { dashboardTool, findPeople, interviewPrep, searchStrategy, type Person } from './extra';
import { readTaskLines, type ChatTask } from './taskLines';
import { findMandates, runTool, type ToolCtx, type ToolResult } from './tools';

/**
 * RUNNING WHAT THE CHAT ASKS FOR. A tool name and its arguments — from the quick reader or from the AI's plan, so always untrusted — become either an answer to show
 * or a PREVIEW of a change. Nothing here writes: a change is only described (`PendingAction`), and the chat saves it when the recruiter presses Confirm.
 */
export type PendingAction =
  | { kind: 'add_tasks'; tasks: ChatTask[]; skipped: { line: string; why: string }[]; /** what the recruiter should know before confirming (how the tasks were laid out, what does not fit) */ notes?: string[] }
  | { kind: 'add_note'; candidateId: string; candidateName: string; mandateId: string | null; mandateTitle: string | null; text: string }
  | { kind: 'move_stage'; candidateId: string; candidateName: string; mandateId: string; mandateTitle: string; fromLabel: string; toKey: string; toLabel: string }
  | { kind: 'set_priority'; mandateId: string; mandateTitle: string; from: string; to: 'Low' | 'Medium' | 'High' | 'Critical' }
  | { kind: 'assign_mandate'; mandateId: string; mandateTitle: string; fromName: string | null; memberId: string | null; memberName: string | null }
  | { kind: 'update_candidate'; candidateId: string; candidateName: string; changes: { key: CallFieldKey; label: string; from: string; to: string | boolean }[] }
  | { kind: 'remember'; text: string };
export type Outcome = { kind: 'result'; result: ToolResult } | { kind: 'action'; action: PendingAction };

export interface Focus { candidateId?: string; mandateId?: string }
export interface ChatData {
  prep(candidateId: string, mandateId: string): Promise<{ ai: FitReading | null; guide: CallGuide | null; findings: { topic: string; answer: string }[] }>;
  strategy(mandateId: string): Promise<{ jd: JdReading | null; builtin: KeywordSet | null }>;
  scores(candidateId: string): Promise<{ mandate_id: string; ai: number | null; aiConfidence: string | null }[]>;
  /** a candidate who is on no mandate yet has no pipeline row: name, role and place only (never contact details), for the digest the assistant may write from */
  candidateBasic?(candidateId: string): Promise<{ name: string; role: string | null; location: string | null } | null>;
  /** every score on one mandate (built-in and AI), for the digest the assistant may write from */
  mandateScores?(mandateId: string): Promise<{ candidate_id: string; ai: number | null }[]>;
  occurrences(from: DateStr, to: DateStr): Promise<Occurrence[]>;
  /** the owner's recruiters and who has which mandate */
  recruiters?(): Promise<{ user_id: string; username: string }[]>; assignments?(): Promise<{ mandate_id: string; member_id: string; member_name: string }[]>;
  /** a candidate's record as it is now (for "from → to") */
  candidateFields?(id: string): Promise<Record<CallFieldKey, string | boolean | null> | null>;
  /** the notes this person has asked the assistant to keep */
  memory?(): Promise<string[]>;
  /** a web search (the question only goes out); the answer and where it came from */
  web?(query: string): Promise<{ reply: string; sources: { title: string; url: string }[]; searched: boolean }>;
}
export interface ExecEnv { ctx: ToolCtx; focus: Focus; categories: string[]; stages: ConfigOption[]; data: ChatData; today: DateStr }

const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' ? String(v) : '');
const flat = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const SELF = /^(this|that|the|him|her|them|he|she|they|this (candidate|person|profile|one)|the candidate|current( candidate)?)$/i;
const say = (summary: string, extra: Partial<ToolResult> = {}): Outcome => ({ kind: 'result', result: { ok: false, summary, data: { ok: false }, ...extra } });
const ok = (result: ToolResult): Outcome => ({ kind: 'result', result });

type Resolved<T> = { found: T } | { ask: Outcome };
function whichPerson(env: ExecEnv, raw: string): Resolved<Person> {
  const q = str(raw, 120); const people = env.ctx.pipeline;
  if ((!q || SELF.test(q)) && env.focus.candidateId) { const rows = people.filter((p) => p.candidate_id === env.focus.candidateId); if (rows.length) return { found: { candidate_id: rows[0].candidate_id, name: rows[0].name, rows } }; }
  if (!q || SELF.test(q)) return { ask: say('Which candidate? Give me the name, or open the candidate first and say “this candidate”.') };
  const hits = findPeople(people, q);
  if (!hits.length) return { ask: say(`No candidate matches “${q}”. Check the spelling, or give the first and last name.`) };
  const exact = hits.filter((h) => flat(h.name) === flat(q));
  if (hits.length === 1 || exact.length === 1) return { found: exact.length === 1 ? exact[0] : hits[0] };
  return { ask: ok({ ok: true, summary: `${hits.length} candidates match “${q}” — which one? Ask again with the full name.`, data: { ambiguous: true, matches: hits.slice(0, 8).map((h) => h.name) },
    table: { title: `${hits.length} candidates match “${q}”`, total: hits.length, columns: [{ key: 'name', label: 'Candidate' }, { key: 'role', label: 'Current role', role: 'sub' }, { key: 'mandates', label: 'Mandates', role: 'meta' }],
      rows: hits.slice(0, 8).map((h) => ({ href: `/talent/${h.candidate_id}`, cells: { name: h.name, role: [h.rows[0].designation, h.rows[0].current_company].filter(Boolean).join(' · ') || '—', mandates: h.rows.length } })) } }) };
}
/** Which of the candidate's mandates is meant: the one named, the one open on screen, the only live one, or the only one — otherwise ask. */
function whichRow(env: ExecEnv, p: Person, mandateQ: string): Resolved<PipelineRow> {
  const q = str(mandateQ, 160);
  if (q && !SELF.test(q)) {
    const ids = new Set(findMandates(env.ctx.mandates, q).map((m) => m.m.id)); const rows = p.rows.filter((r) => ids.has(r.mandate_id));
    if (rows.length === 1) return { found: rows[0] };
    if (!rows.length) return { ask: say(`${p.name} is not on a mandate matching “${q}”. They are on: ${p.rows.map((r) => r.mandate_title).join('; ')}.`) };
    return { ask: say(`${p.name} is on several mandates matching “${q}” — name it more exactly: ${rows.map((r) => `${r.mandate_title}${r.mandate_company ? ` (${r.mandate_company})` : ''}`).join('; ')}.`) };
  }
  const onScreen = env.focus.mandateId ? p.rows.find((r) => r.mandate_id === env.focus.mandateId) : undefined; if (onScreen) return { found: onScreen };
  const live = p.rows.filter((r) => r.status === 'active' || r.status === 'selected' || r.status === 'offered' || r.status === 'on_hold');
  if (live.length === 1) return { found: live[0] }; if (p.rows.length === 1) return { found: p.rows[0] };
  return { ask: say(`${p.name} is on ${p.rows.length} mandates — which one? ${p.rows.map((r) => `${r.mandate_title}${r.mandate_company ? ` (${r.mandate_company})` : ''}`).join('; ')}.`) };
}
const tidyList = (rows: PipelineRow[]) => rows.map((r) => `${r.mandate_title}${r.mandate_company ? ` · ${r.mandate_company}` : ''}`);

/** A mandate by name (or "this mandate" when one is open). */
function whichMandate(env: ExecEnv, raw: string): Resolved<{ id: string; title: string }> {
  const q = str(raw, 160);
  if ((!q || SELF.test(q) || /^this (mandate|role|search|position|job)$/i.test(q)) && env.focus.mandateId) { const m = env.ctx.mandates.find((x) => x.m.id === env.focus.mandateId); if (m) return { found: { id: m.m.id, title: m.m.title } }; }
  if (!q || SELF.test(q)) return { ask: say('Which mandate? Give me its title or the company, or open the mandate first and say “this mandate”.') };
  const hits = findMandates(env.ctx.mandates, q);
  if (!hits.length) return { ask: say(`No mandate matches “${q}”.`) };
  const exact = hits.filter((h) => flat(h.m.title) === flat(q));
  if (hits.length === 1 || exact.length === 1) { const h = exact.length === 1 ? exact[0] : hits[0]; return { found: { id: h.m.id, title: `${h.m.title}${h.m.company_name ? ` — ${h.m.company_name}` : ''}` } }; }
  return { ask: ok(runTool('get_mandate', { query: q }, env.ctx)) }; // the same "which one?" list the status question gives
}

// ------------------------------------------------------------------------------------------------ the tools
export async function execCall(name: string, rawArgs: unknown, env: ExecEnv): Promise<Outcome> {
  const a = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? (rawArgs as Record<string, unknown>) : {};
  try {
    switch (name) {
      case 'get_overview': case 'list_mandates': case 'get_mandate': case 'list_candidates': case 'upcoming_joiners': {
        if (name === 'get_mandate' && !str(a.query) && env.focus.mandateId) return ok(runTool('get_mandate', { id: env.focus.mandateId }, env.ctx));
        return ok(runTool(name, a, env.ctx));
      }
      case 'dashboard': return ok(dashboardTool(env.ctx, await taskCounts(env)));
      case 'get_candidate': return await getCandidate(a, env);
      case 'search_strategy': { const m = whichMandate(env, str(a.mandate)); if ('ask' in m) return m.ask; const d = await env.data.strategy(m.found.id); return ok(searchStrategy({ mandate: m.found.title, href: `/mandates/${m.found.id}`, jd: d.jd, builtin: d.builtin })); }
      case 'interview_prep': {
        const p = whichPerson(env, str(a.candidate ?? a.name)); if ('ask' in p) return p.ask; const r = whichRow(env, p.found, str(a.mandate)); if ('ask' in r) return r.ask;
        const d = await env.data.prep(p.found.candidate_id, r.found.mandate_id);
        return ok(interviewPrep({ who: p.found.name, mandate: `${r.found.mandate_title}${r.found.mandate_company ? ` — ${r.found.mandate_company}` : ''}`, ...d, href: `/talent/${p.found.candidate_id}` }));
      }
      case 'list_tasks': return await listTasks(str(a.when), env);
      case 'add_tasks': {
        const lines = readTaskLines(str(a.text, 20_000).replace(/^\s*(add|create)\s+tasks?\s*:?\s*/i, 'Add tasks: '), env.today, env.categories);
        if (!lines || !lines.tasks.length) return say('I could not find a task in that. Write them one per line as “Task name - Time - Effort - Category”, for example “Call Rahul - 4pm - easy - Calls”.');
        return { kind: 'action', action: { kind: 'add_tasks', tasks: lines.tasks, skipped: lines.skipped } };
      }
      case 'add_note': {
        const text = str(a.text, 100_000); if (!text) return say('What should the note say?');
        const p = whichPerson(env, str(a.candidate ?? a.name)); if ('ask' in p) return p.ask;
        const q = str(a.mandate); let row: PipelineRow | null = null;
        if (q || env.focus.mandateId) { const r = whichRow(env, p.found, q); if ('ask' in r) { if (q) return r.ask; } else row = r.found; } // with no mandate named and none open, the note belongs to the candidate in general
        return { kind: 'action', action: { kind: 'add_note', candidateId: p.found.candidate_id, candidateName: p.found.name, mandateId: row?.mandate_id ?? null, mandateTitle: row?.mandate_title ?? null, text } };
      }
      case 'move_stage': return moveStage(a, env);
      case 'set_priority': {
        const m = whichMandate(env, str(a.mandate)); if ('ask' in m) return m.ask;
        const want = (['Low', 'Medium', 'High', 'Critical'] as const).find((x) => x.toLowerCase() === str(a.priority, 20).toLowerCase()); if (!want) return say('Which priority? Low, Medium, High or Critical.');
        const cur = env.ctx.mandates.find((x) => x.m.id === m.found.id)?.m.urgency ?? ''; if (cur === want) return say(`${m.found.title} is already ${want}.`);
        return { kind: 'action', action: { kind: 'set_priority', mandateId: m.found.id, mandateTitle: m.found.title, from: cur, to: want } };
      }
      case 'assign_mandate': {
        const m = whichMandate(env, str(a.mandate)); if ('ask' in m) return m.ask;
        const people = (await env.data.recruiters?.().catch(() => [])) ?? []; const asg = (await env.data.assignments?.().catch(() => [])) ?? []; const cur = asg.find((x) => x.mandate_id === m.found.id) ?? null;
        const who = flat(str(a.recruiter, 60)); if (!who) return say(`Who should have it? ${people.length ? `Your recruiters: ${people.map((p) => p.username).join(', ')}.` : 'There is no recruiter profile yet.'}`);
        if (/^(me|myself|nobody|no one|none|owner|unassign|take it back|back to me)$/.test(who)) { if (!cur) return say(`${m.found.title} is already with you.`); return { kind: 'action', action: { kind: 'assign_mandate', mandateId: m.found.id, mandateTitle: m.found.title, fromName: cur.member_name, memberId: null, memberName: null } }; }
        if (!people.length) return say('There is no recruiter profile to hand it to yet.');
        const hit = people.filter((p) => flat(p.username) === who || flat(p.username).includes(who) || who.includes(flat(p.username))); if (hit.length !== 1) return say(`${hit.length ? 'Which one?' : `No recruiter matches “${str(a.recruiter, 40)}”.`} Your recruiters: ${people.map((p) => p.username).join(', ')}.`);
        if (cur?.member_id === hit[0].user_id) return say(`${m.found.title} is already with ${hit[0].username}.`);
        return { kind: 'action', action: { kind: 'assign_mandate', mandateId: m.found.id, mandateTitle: m.found.title, fromName: cur?.member_name ?? null, memberId: hit[0].user_id, memberName: hit[0].username } };
      }
      case 'update_candidate': {
        const p = whichPerson(env, str(a.candidate ?? a.name)); if ('ask' in p) return p.ask;
        const now = (await env.data.candidateFields?.(p.found.candidate_id).catch(() => null)) ?? null; const row = p.found.rows[0] as unknown as Record<string, string | boolean | null>;
        const changes: Extract<PendingAction, { kind: 'update_candidate' }>['changes'] = [];
        for (const f of CALL_FIELDS) {
          if (a[f.key] === undefined || a[f.key] === null || String(a[f.key]).trim() === '') continue;
          let to: string | boolean = str(a[f.key], 200);
          if (f.key === 'open_to_relocate') { const v = to.toLowerCase(); if (/^(yes|true|y|open)/.test(v)) to = true; else if (/^(no|false|n|not)/.test(v)) to = false; else continue; }
          const was = now ? now[f.key] : row?.[f.key]; const show = (v: unknown) => (v === null || v === undefined || v === '' ? '' : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v));
          if (show(was).toLowerCase() === show(to).toLowerCase()) continue; changes.push({ key: f.key, label: f.label, from: show(was), to });
        }
        if (!changes.length) return say(`Nothing to change on ${p.found.name}: say which fact, for example “notice period 60 days”. I can update ${CALL_FIELDS.map((f) => f.label.toLowerCase()).join(', ')}.`);
        return { kind: 'action', action: { kind: 'update_candidate', candidateId: p.found.candidate_id, candidateName: p.found.name, changes } };
      }
      case 'remember': { const text = str(a.text, 600); if (text.length < 3) return say('What should I remember? One short sentence.'); return { kind: 'action', action: { kind: 'remember', text } }; }
      case 'web_search': {
        const query = str(a.query, 200); if (!query) return say('What should I look up?'); if (!env.data.web) return say('The web search is not available right now.');
        const w = await env.data.web(query);
        return ok({ ok: true, summary: w.searched ? `From the web — ${w.sources.length} source${w.sources.length === 1 ? '' : 's'}` : 'Answered from general knowledge (no live search was possible)', links: w.sources.map((s) => ({ label: s.title, href: s.url, external: true })), data: { web: true, searched: w.searched, answer: w.reply.slice(0, 6000), sources: w.sources.map((s) => s.title) } });
      }
      default: return say(`I don't have a way to do “${str(name, 40)}”.`);
    }
  } catch { return say('That did not work — try again in a moment.'); }
}

async function taskCounts(env: ExecEnv): Promise<{ tasksToday?: number; tasksOverdue?: number }> {
  try {
    const occ = await env.data.occurrences(addDays(env.today, -30), env.today); const todays = occ.filter((o) => o.day === env.today);
    return { tasksToday: todays.length, tasksOverdue: occ.filter((o) => o.day < env.today && !o.done).length };
  } catch { return {}; }
}

async function listTasks(when: string, env: ExecEnv): Promise<Outcome> {
  const w = /tomorrow/i.test(when) ? 'tomorrow' : /week/i.test(when) ? 'week' : /overdue|late|pending/i.test(when) ? 'overdue' : 'today';
  const [from, to] = w === 'tomorrow' ? [addDays(env.today, 1), addDays(env.today, 1)] : w === 'week' ? [env.today, addDays(env.today, 6)] : w === 'overdue' ? [addDays(env.today, -30), addDays(env.today, -1)] : [env.today, env.today];
  const occ = (await env.data.occurrences(from, to)).filter((o) => w !== 'overdue' || !o.done);
  const label = w === 'overdue' ? 'overdue tasks' : w === 'week' ? 'tasks in the next 7 days' : `tasks ${w}`; const title = `${occ.length} ${label}`;
  if (!occ.length) return ok({ ok: true, summary: `No ${label}.`, data: { count: 0 }, links: [{ label: 'Open The Slate', href: '/slate' }] });
  const effort = (d: string) => DIFFICULTIES.find((x) => x.value === d)?.label ?? d;
  return ok({ ok: true, summary: `${title}.`, data: { count: occ.length, tasks: occ.slice(0, 40).map((o) => ({ title: o.task.title, day: o.day, time: o.start, done: o.done })) },
    table: { title, total: occ.length, columns: [{ key: 'task', label: 'Task' }, { key: 'cat', label: 'Category', role: 'sub' }, { key: 'when', label: 'When', role: 'badge' }, { key: 'effort', label: 'Effort', role: 'meta' }, { key: 'state', label: 'State', role: 'meta' }],
      rows: occ.slice(0, 40).map((o) => ({ href: '/slate', cells: { task: o.task.title, cat: o.task.category ?? '—', when: `${w === 'today' ? '' : `${fmtDateShort(o.day)} `}${o.start ? fmtTime(o.start) : 'any time'}`.trim(), effort: effort(o.task.difficulty), state: o.done ? 'done' : 'to do' } })) } });
}

async function getCandidate(a: Record<string, unknown>, env: ExecEnv): Promise<Outcome> {
  const p = whichPerson(env, str(a.name ?? a.candidate)); if ('ask' in p) return p.ask;
  const top = p.found.rows[0]; const scores = await env.data.scores(p.found.candidate_id).catch(() => []); const by = new Map(scores.map((s) => [s.mandate_id, s]));
  const facts = [{ label: 'Current role', value: [top.designation, top.current_company].filter(Boolean).join(' · ') || '—' }, { label: 'Location', value: top.current_location ?? '—' }, ...(top.source ? [{ label: 'Source', value: top.source }] : []),
    ...(top.notice_period ? [{ label: 'Notice period', value: top.notice_period, local: true }] : []), ...(top.current_ctc ? [{ label: 'Current CTC', value: top.current_ctc, local: true }] : []), ...(top.expected_ctc ? [{ label: 'Expected CTC', value: top.expected_ctc, local: true }] : [])];
  const word: Record<string, string> = { active: 'in process', on_hold: 'on hold', selected: 'selected', offered: 'offered', joined: 'joined', rejected: 'rejected', dropped: 'dropped' };
  return ok({ ok: true, summary: `${p.found.name} — ${[top.designation, top.current_company].filter(Boolean).join(' at ') || 'role not recorded'}; on ${p.found.rows.length} mandate${p.found.rows.length === 1 ? '' : 's'}.`, factsTitle: p.found.name, facts,
    table: { title: `${p.found.name}'s mandates`, total: p.found.rows.length, columns: [{ key: 'mandate', label: 'Mandate' }, { key: 'co', label: 'Company', role: 'sub' }, { key: 'stage', label: 'Stage', role: 'meta', prefix: 'stage' }, { key: 'status', label: 'Status', role: 'badge' }, { key: 'ai', label: 'AI score', role: 'meta', prefix: 'AI' }],
      rows: p.found.rows.map((r) => { const s = by.get(r.mandate_id); return { href: `/talent/${r.candidate_id}`, cells: { mandate: r.mandate_title, co: r.mandate_company ?? '—', stage: env.ctx.stageLabel(r.stage), status: word[r.status] ?? r.status, ai: s?.ai != null ? `${s.ai}${s.aiConfidence ? ` (${s.aiConfidence} confidence)` : ''}` : '—' } }; }) },
    links: [{ label: `Open ${p.found.name}`, href: `/talent/${p.found.candidate_id}` }],
    data: { name: p.found.name, currentRole: [top.designation, top.current_company].filter(Boolean).join(' at ') || null, mandates: tidyList(p.found.rows) } });
}

function moveStage(a: Record<string, unknown>, env: ExecEnv): Outcome {
  const p = whichPerson(env, str(a.candidate ?? a.name)); if ('ask' in p) return p.ask;
  const r = whichRow(env, p.found, str(a.mandate)); if ('ask' in r) return r.ask;
  const want = flat(str(a.stage)); if (!want) return say(`Which stage? The stages are: ${env.stages.map((s) => s.label).join(', ')}.`);
  const active = env.stages.filter((s) => s.active);
  const hit = active.find((s) => flat(s.label) === want || flat(s.key) === want) ?? (() => { const c = active.filter((s) => flat(s.label).includes(want) || want.includes(flat(s.label))); return c.length === 1 ? c[0] : undefined; })();
  if (!hit) return say(`I don't know a stage called “${str(a.stage, 40)}”. The stages are: ${active.map((s) => s.label).join(', ')}.`);
  const kind = hit.meta.kind ?? 'progress';
  if (kind !== 'progress') return say(`“${hit.label}” needs more than a click — ${kind === 'rejected' || kind === 'dropped' ? 'a reason is asked for' : 'dates and details are asked for'}. Open ${p.found.name} and change it there.`, { links: [{ label: `Open ${p.found.name}`, href: `/talent/${p.found.candidate_id}` }] });
  if (r.found.stage === hit.key) return say(`${p.found.name} is already at “${hit.label}” for ${r.found.mandate_title}.`);
  return { kind: 'action', action: { kind: 'move_stage', candidateId: p.found.candidate_id, candidateName: p.found.name, mandateId: r.found.mandate_id, mandateTitle: r.found.mandate_title, fromLabel: env.ctx.stageLabel(r.found.stage), toKey: hit.key, toLabel: hit.label } };
}
