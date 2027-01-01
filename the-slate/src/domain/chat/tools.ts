import { applyMandateFilters, DEFAULT_FILTERS, type MandateSort, type MandateView } from '../mandateFilters';
import { mandateKpis, upcomingJoiners, type MC } from '../analytics';
import { fmtDate, fmtDateShort, relativeDays, type DateStr } from '../../lib/time';
import { URGENCIES, type CandidateStatus, type PipelineRow, type Urgency } from '../types';

/**
 * THE CHAT BOX'S TOOLS — read-only questions over the data the app already loaded.
 * They use the app's own functions and definitions (the mandate filters of the Mandates page, the mandate KPIs and the joiners list of the Dashboard),
 * so the chat can never give a different number from the screens. Nothing here writes anything, and phone numbers, e-mail addresses, CV text,
 * notes and comments are never part of a result (a result may be sent to the AI service; see docs/CHAT.md).
 */
export const TOOL_NAMES = ['get_overview', 'list_mandates', 'get_mandate', 'list_candidates', 'upcoming_joiners'] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

export interface ToolCtx { mandates: MC[]; pipeline: PipelineRow[]; today: DateStr; stageLabel: (key: string) => string }
/** How a column shows in the narrow chat panel: the first is the row's title, `sub` goes under it, `badge` is a coloured chip, `meta` is a short fact written as `prefix value suffix`. */
export interface ChatColumn { key: string; label: string; role?: 'title' | 'sub' | 'badge' | 'meta'; prefix?: string; suffix?: string }
export interface ChatRow { cells: Record<string, string | number>; /** where a click goes (an app route) */ href?: string }
export interface ChatTable { title: string; columns: ChatColumn[]; rows: ChatRow[]; /** how many matched, of which `rows` shows the first ones */ total: number }
/** `local`: shown on the screen only — never put into the conversation that goes to the AI (pay, notice period…). */
export interface ChatFact { label: string; value: string; local?: boolean }
export interface ChatTile { label: string; value: string; tone?: 'good' | 'warn' | 'bad' }
export interface ChatBars { title: string; rows: { label: string; value: number; color?: string }[] }
/** A titled list: talking points, questions, keywords… `copy` is the same list as plain text, for the Copy button. */
export interface ChatSection { title: string; items: { text: string; sub?: string; href?: string }[]; copy?: string; /** a short line under the title */ hint?: string }
export interface ToolResult {
  ok: boolean;
  /** one plain sentence, shown if the AI is off and given to the AI as the headline */
  summary: string;
  table?: ChatTable; facts?: ChatFact[]; factsTitle?: string; tiles?: ChatTile[]; bars?: ChatBars[]; sections?: ChatSection[]; links?: { label: string; href: string; /** a page on the web, opened in a new tab (not an app route) */ external?: boolean }[];
  /** compact JSON for the AI: facts only, capped, no contact details or free text */
  data: unknown;
}

export const ROW_CAP = 50;
const clampLimit = (v: unknown, dflt = 25): number => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(ROW_CAP, Math.max(1, n)) : dflt; };
const str = (v: unknown, max = 120): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const oneOf = <T extends string>(v: unknown, allowed: readonly T[]): T | undefined => (typeof v === 'string' ? allowed.find((a) => a.toLowerCase() === v.trim().toLowerCase()) : undefined);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export const VIEWS: readonly MandateView[] = ['open', 'all', 'active', 'on_track', 'idle', 'overdue', 'on_hold', 'closed', 'critical', 'near_close', 'waiting'];
export const SORTS: readonly MandateSort[] = ['priority', 'idle', 'newest', 'target', 'days_open', 'candidates'];
export const CANDIDATE_VIEWS = ['all', 'live', 'active', 'on_hold', 'selected', 'offered', 'joined', 'rejected', 'dropped'] as const;
type CandidateView = (typeof CANDIDATE_VIEWS)[number];
const VIEW_WORDS: Record<MandateView, string> = { open: 'open', all: 'all', active: 'active', on_track: 'on-track', idle: 'idle', inactive: 'idle', overdue: 'overdue', on_hold: 'on-hold', closed: 'closed', critical: 'critical-priority open', near_close: 'near-closing', waiting: 'waiting-on-someone' };

/** The status words the cards use (Status first, then health). */
export function stateLabel({ m, clock }: MC): string {
  if (clock.state === 'closed') return m.status === 'cancelled' ? 'Cancelled' : 'Closed';
  return ({ active: 'Active · on track', inactive: 'Active · idle', overdue: 'Active · overdue', on_hold: 'On hold' } as Record<string, string>)[clock.state] ?? clock.state;
}
const mandateHref = (m: { id: string }) => `/mandates/${m.id}`;

// ------------------------------------------------------------------------------------------------ overview
export function getOverview(ctx: ToolCtx): ToolResult {
  const k = mandateKpis(ctx.mandates);
  const byStatus = new Map<CandidateStatus, number>(); for (const p of ctx.pipeline) byStatus.set(p.status, (byStatus.get(p.status) ?? 0) + 1);
  const people = new Set(ctx.pipeline.map((p) => p.candidate_id)).size; const joiners = upcomingJoiners(ctx.pipeline, ctx.today, 30);
  const facts: ChatFact[] = [
    { label: 'Open mandates (active + on hold)', value: String(k.open) }, { label: 'Active — on track', value: String(k.onTrack) }, { label: 'Active — idle', value: String(k.idle) }, { label: 'Active — overdue', value: String(k.overdue) },
    { label: 'On hold', value: String(k.onHold) }, { label: 'Closed', value: String(k.closed) }, { label: 'Critical priority (open)', value: String(k.critical) }, { label: 'Near target close', value: String(k.nearClose) },
    { label: 'All mandates ever', value: String(k.total) }, { label: 'Candidates (people)', value: String(people) },
    { label: 'In process', value: String(byStatus.get('active') ?? 0) }, { label: 'Selected', value: String(byStatus.get('selected') ?? 0) }, { label: 'Offered', value: String(byStatus.get('offered') ?? 0) }, { label: 'Joined', value: String(byStatus.get('joined') ?? 0) },
    { label: 'Joining in the next 30 days', value: String(joiners.length) },
  ];
  return { ok: true, summary: `${plural(k.open, 'open mandate')} — ${k.active} active (${k.onTrack} on track, ${k.idle} idle, ${k.overdue} overdue) and ${k.onHold} on hold; ${k.closed} closed.`, factsTitle: 'Overview', facts,
    data: { mandates: k, candidates: { people, byStatus: Object.fromEntries(byStatus) }, joiningNext30Days: joiners.length, definitions: 'open = active + on_hold; active = on_track + idle + overdue; total = active + on_hold + closed' } };
}

// ------------------------------------------------------------------------------------------------ mandates
export interface ListMandatesInput { view?: MandateView; priority?: Urgency; company?: string; location?: string; consultant?: string; search?: string; sort?: MandateSort; limit?: number }
export function normaliseListMandates(raw: Record<string, unknown>): ListMandatesInput {
  const view = oneOf(raw.view, [...VIEWS, 'inactive'] as const) as MandateView | undefined;
  return { view: view === ('inactive' as MandateView) ? 'idle' : view, priority: oneOf(raw.priority, URGENCIES), company: str(raw.company) || undefined, location: str(raw.location) || undefined, consultant: str(raw.consultant) || undefined,
    search: str(raw.search) || undefined, sort: oneOf(raw.sort, SORTS), limit: clampLimit(raw.limit) };
}
export function listMandates(ctx: ToolCtx, raw: Record<string, unknown>): ToolResult {
  const i = normaliseListMandates(raw);
  const list = applyMandateFilters(ctx.mandates, { ...DEFAULT_FILTERS, view: i.view ?? 'open', urgency: i.priority ?? '', company: i.company ?? '', location: i.location ?? '', consultant: i.consultant ?? '', q: i.search ?? '', sort: i.sort ?? 'priority' });
  const shown = list.slice(0, i.limit ?? 25);
  const bits = [VIEW_WORDS[i.view ?? 'open'], i.priority && `${i.priority}-priority`, i.company && `at ${i.company}`, i.location && `in ${i.location}`, i.consultant && `with ${i.consultant}`, i.search && `matching “${i.search}”`].filter(Boolean).join(' ');
  const rows: ChatRow[] = shown.map((x) => ({ href: mandateHref(x.m), cells: { mandate: x.m.title, company: x.m.company_name ?? '—', location: x.m.location ?? '—', priority: x.m.urgency, status: stateLabel(x), days: x.clock.daysOpen, idle: x.clock.idleDays, candidates: x.m.candidate_total, target: fmtDateShort(x.m.target_close) } }));
  const title = `${list.length} ${bits} mandate${list.length === 1 ? '' : 's'}`;
  return { ok: true, summary: list.length ? `${title}${list.length > shown.length ? ` (showing the first ${shown.length})` : ''}.` : `No ${bits} mandates.`,
    table: list.length ? { title, total: list.length, rows, columns: [{ key: 'mandate', label: 'Mandate' }, { key: 'company', label: 'Company', role: 'sub' }, { key: 'location', label: 'Location', role: 'sub' }, { key: 'priority', label: 'Priority', role: 'badge' }, { key: 'status', label: 'Status', role: 'badge' }, { key: 'days', label: 'Days open', role: 'meta', suffix: 'days open' }, { key: 'candidates', label: 'Candidates', role: 'meta', suffix: 'candidates' }, { key: 'target', label: 'Target close', role: 'meta', prefix: 'target' }] } : undefined,
    data: { matched: list.length, shown: shown.length, filter: { view: i.view ?? 'open', priority: i.priority, company: i.company, location: i.location, consultant: i.consultant, search: i.search },
      mandates: shown.map((x) => ({ id: x.m.id, title: x.m.title, company: x.m.company_name, location: x.m.location, priority: x.m.urgency, status: stateLabel(x), daysOpen: x.clock.daysOpen, idleDays: x.clock.idleDays, candidates: x.m.candidate_total, targetClose: x.m.target_close })) } };
}

const flat = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9& ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Mandates matching the words of a name — all words must appear in the title, company, location or hiring manager. Best matches first. */
export function findMandates(all: MC[], query: string): MC[] {
  const words = flat(query).split(' ').filter(Boolean); if (!words.length) return [];
  const scored = all.map((x) => {
    const title = flat(x.m.title); const hay = flat([x.m.title, x.m.company_name, x.m.location, x.m.stakeholder].filter(Boolean).join(' '));
    if (!words.every((w) => hay.includes(w))) return null;
    const exact = flat(query) === title ? 3 : title.includes(flat(query)) ? 2 : 0; const open = x.clock.state === 'closed' ? 0 : 1;
    return { x, score: exact * 10 + open * 5 + words.filter((w) => title.includes(w)).length };
  }).filter((s): s is { x: MC; score: number } => !!s).sort((a, b) => b.score - a.score);
  return scored.map((s) => s.x);
}
export function getMandate(ctx: ToolCtx, raw: Record<string, unknown>): ToolResult {
  const id = str(raw.id, 60); const q = str(raw.query, 160);
  const hits = id ? ctx.mandates.filter((x) => x.m.id === id) : findMandates(ctx.mandates, q);
  if (!hits.length) return { ok: false, summary: q || id ? `No mandate matches “${q || id}”.` : 'Tell me which mandate — its title or company.', data: { found: false, query: q || id } };
  // one clear winner: a single hit, or the best hit is an exact/contained title match and the next one is not
  const top = hits[0]; const clear = hits.length === 1 || (flat(top.m.title) === flat(q) && flat(hits[1].m.title) !== flat(q));
  if (!clear) {
    const shown = hits.slice(0, 10);
    return { ok: true, summary: `${hits.length} mandates match “${q}” — which one?`, data: { ambiguous: true, matches: shown.map((x) => ({ id: x.m.id, title: x.m.title, company: x.m.company_name, location: x.m.location, status: stateLabel(x) })) },
      table: { title: `${hits.length} mandates match “${q}”`, total: hits.length, columns: [{ key: 'mandate', label: 'Mandate' }, { key: 'company', label: 'Company', role: 'sub' }, { key: 'location', label: 'Location', role: 'sub' }, { key: 'status', label: 'Status', role: 'badge' }],
        rows: shown.map((x) => ({ href: mandateHref(x.m), cells: { mandate: x.m.title, company: x.m.company_name ?? '—', location: x.m.location ?? '—', status: stateLabel(x) } })) } };
  }
  const { m, clock } = top; const late = clock.daysToClose !== null && clock.daysToClose < 0;
  const close = m.target_close ? `${fmtDate(m.target_close)} (${clock.state === 'closed' ? 'closed' : late ? `${-clock.daysToClose!} days late` : `${clock.daysToClose} days left`})` : 'not set';
  const lastActivity = m.last_activity_at ? relativeDays(m.last_activity_at.slice(0, 10), ctx.today) : 'none yet';
  const alerts = clock.state === 'closed' ? [] : clock.alerts.map((a) => a.message);
  const facts: ChatFact[] = [
    { label: 'Status', value: stateLabel(top) }, { label: 'Priority', value: m.urgency }, { label: 'Company', value: m.company_name ?? '—' }, { label: 'Location', value: m.location ?? '—' }, ...(m.level ? [{ label: 'Level', value: m.level }] : []),
    { label: 'Positions', value: `${m.positions} (${m.joined_count} joined)` }, { label: 'Days open', value: clock.clockStarted ? `${clock.daysOpen} (clock day ${clock.clockDay} of 30)` : `${clock.daysOpen} (30-day clock not started)` },
    { label: 'Last activity', value: lastActivity }, { label: 'Idle for', value: `${clock.idleDays} days` }, { label: 'Target close', value: close },
    { label: 'Candidates', value: `${m.candidate_total} — ${m.candidate_live} in process, ${m.selected_count} selected, ${m.offered_count} offered, ${m.joined_count} joined, ${m.rejected_count} rejected, ${m.dropped_count} dropped` },
    ...(m.waiting_on ? [{ label: 'Waiting on', value: m.waiting_on }] : []), ...(m.status_note ? [{ label: 'Note on status', value: m.status_note.slice(0, 200) }] : []),
    ...(m.open_steps ? [{ label: 'Checklist', value: `${m.open_steps} open${m.overdue_steps ? `, ${m.overdue_steps} overdue` : ''}` }] : []), ...(alerts.length ? [{ label: 'Needs attention', value: alerts.join('; ') }] : []),
  ];
  return { ok: true, summary: `${m.title}${m.company_name ? ` (${m.company_name})` : ''} — ${stateLabel(top)}, ${m.urgency} priority, ${plural(m.candidate_total, 'candidate')}.`, factsTitle: m.title, facts,
    data: { id: m.id, href: mandateHref(m), title: m.title, company: m.company_name, location: m.location, status: stateLabel(top), priority: m.urgency, positions: m.positions, joined: m.joined_count, daysOpen: clock.daysOpen, clockDay: clock.clockDay, idleDays: clock.idleDays, lastActivity,
      targetClose: m.target_close, daysToClose: clock.daysToClose, waitingOn: m.waiting_on, statusNote: m.status_note?.slice(0, 200) ?? null, alerts, candidates: { total: m.candidate_total, inProcess: m.candidate_live, selected: m.selected_count, offered: m.offered_count, joined: m.joined_count, rejected: m.rejected_count, dropped: m.dropped_count }, openChecklistSteps: m.open_steps, overdueChecklistSteps: m.overdue_steps } };
}

// ------------------------------------------------------------------------------------------------ candidates
const LIVE: CandidateStatus[] = ['active', 'on_hold', 'selected', 'offered'];
const STATUS_RANK: Record<CandidateStatus, number> = { offered: 0, selected: 1, active: 2, on_hold: 3, joined: 4, rejected: 5, dropped: 6 };
const STATUS_WORD: Record<CandidateStatus, string> = { active: 'in process', on_hold: 'on hold', selected: 'selected', offered: 'offered', joined: 'joined', rejected: 'rejected', dropped: 'dropped' };
export function listCandidates(ctx: ToolCtx, raw: Record<string, unknown>): ToolResult {
  const view = (oneOf(raw.status, CANDIDATE_VIEWS) ?? 'all') as CandidateView; const mq = str(raw.mandate, 160); const q = flat(str(raw.search, 80)); const limit = clampLimit(raw.limit);
  let ids: Set<string> | null = null; let mandateName = '';
  if (mq) {
    const hits = findMandates(ctx.mandates, mq);
    if (!hits.length) return { ok: false, summary: `No mandate matches “${mq}”.`, data: { found: false, mandate: mq } };
    // several mandates can match a company name: take all of them when the words only match the company, one when the title matches
    ids = new Set(hits.map((h) => h.m.id)); mandateName = hits.length === 1 ? hits[0].m.title : `“${mq}” (${plural(hits.length, 'mandate')})`;
  }
  const rows = ctx.pipeline.filter((p) => (!ids || ids.has(p.mandate_id)) && (view === 'all' || (view === 'live' ? LIVE.includes(p.status) : p.status === view))
    && (!q || flat([p.name, p.current_company, p.designation].filter(Boolean).join(' ')).includes(q))).sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.name.localeCompare(b.name));
  const shown = rows.slice(0, limit); const bits = [view !== 'all' && (view === 'live' ? 'live' : STATUS_WORD[view]), mandateName && `for ${mandateName}`, q && `matching “${str(raw.search, 80)}”`].filter(Boolean).join(' ');
  const title = `${rows.length} candidate${rows.length === 1 ? '' : 's'}${bits ? ` ${bits}` : ''}`;
  return { ok: true, summary: rows.length ? `${title}${rows.length > shown.length ? ` (showing the first ${shown.length})` : ''}.` : `No candidates${bits ? ` ${bits}` : ''}.`,
    table: rows.length ? { title, total: rows.length, columns: [{ key: 'name', label: 'Candidate' }, { key: 'role', label: 'Current role', role: 'sub' }, { key: 'mandate', label: 'Mandate', role: 'sub' }, { key: 'stage', label: 'Stage', role: 'meta', prefix: 'stage' }, { key: 'status', label: 'Status', role: 'badge' }, { key: 'joining', label: 'Joining', role: 'meta', prefix: 'joining' }],
      rows: shown.map((p) => ({ href: `/talent/${p.candidate_id}`, cells: { name: p.name, role: [p.designation, p.current_company].filter(Boolean).join(' · ') || '—', mandate: p.mandate_title, stage: ctx.stageLabel(p.stage), status: STATUS_WORD[p.status], joining: p.joining_date ? fmtDateShort(p.joining_date) : '—' } })) } : undefined,
    data: { matched: rows.length, shown: shown.length, filter: { status: view, mandate: mq || undefined, search: str(raw.search, 80) || undefined },
      candidates: shown.map((p) => ({ name: p.name, currentRole: [p.designation, p.current_company].filter(Boolean).join(' at ') || null, mandate: p.mandate_title, company: p.mandate_company, stage: ctx.stageLabel(p.stage), status: STATUS_WORD[p.status], joiningDate: p.joining_date })) } };
}

// ------------------------------------------------------------------------------------------------ joiners
export function upcomingJoinersTool(ctx: ToolCtx, raw: Record<string, unknown>): ToolResult {
  const days = Math.min(120, Math.max(1, Math.floor(Number(raw.days)) || 30)); const list = upcomingJoiners(ctx.pipeline, ctx.today, days);
  const when = (n: number) => (n === 0 ? 'today' : n > 0 ? `in ${n} day${n === 1 ? '' : 's'}` : `${-n} day${n === -1 ? '' : 's'} ago`);
  const title = `${plural(list.length, 'joining')} in the next ${days} days`;
  return { ok: true, summary: list.length ? `${title}.` : `Nobody is due to join in the next ${days} days.`,
    table: list.length ? { title, total: list.length, columns: [{ key: 'name', label: 'Candidate' }, { key: 'mandate', label: 'Mandate', role: 'sub' }, { key: 'date', label: 'Joining', role: 'badge' }, { key: 'in', label: 'When', role: 'meta' }, { key: 'stage', label: 'Stage', role: 'meta' }],
      rows: list.slice(0, ROW_CAP).map((j) => ({ href: `/talent/${j.row.candidate_id}`, cells: { name: j.row.name, mandate: `${j.row.mandate_title}${j.row.mandate_company ? ` · ${j.row.mandate_company}` : ''}`, date: fmtDateShort(j.row.joining_date), in: when(j.daysUntil), stage: `${ctx.stageLabel(j.row.stage)}${j.row.joining_status ? ` · ${j.row.joining_status.replace('_', ' ')}` : ''}` } })) } : undefined,
    data: { windowDays: days, count: list.length, joiners: list.slice(0, ROW_CAP).map((j) => ({ name: j.row.name, mandate: j.row.mandate_title, company: j.row.mandate_company, joiningDate: j.row.joining_date, daysUntil: j.daysUntil, stage: ctx.stageLabel(j.row.stage), joiningStatus: j.row.joining_status })) } };
}

// ------------------------------------------------------------------------------------------------ dispatch
/** Runs one tool. The name and the input come from an AI answer, so both are treated as untrusted: unknown names and odd values give a plain error result, never an exception. */
export function runTool(name: string, input: unknown, ctx: ToolCtx): ToolResult {
  const raw = input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  try {
    switch (name) {
      case 'get_overview': return getOverview(ctx);
      case 'list_mandates': return listMandates(ctx, raw);
      case 'get_mandate': return getMandate(ctx, raw);
      case 'list_candidates': return listCandidates(ctx, raw);
      case 'upcoming_joiners': return upcomingJoinersTool(ctx, raw);
      default: return { ok: false, summary: `I don't have a way to look up “${String(name).slice(0, 40)}”.`, data: { error: 'unknown_tool' } };
    }
  } catch { return { ok: false, summary: 'That lookup failed.', data: { error: 'tool_failed' } }; }
}

/** What an earlier answer showed, as plain text — kept in the conversation so a follow-up like “only the Mumbai ones” knows what “ones” are. */
export function digestOf(r: ToolResult): string {
  const lines: string[] = [r.summary];
  if (r.table) for (const row of r.table.rows.slice(0, 40)) lines.push(`- ${Object.values(row.cells).join(' | ')}`);
  if (r.facts) for (const f of r.facts) if (!f.local) lines.push(`- ${f.label}: ${f.value}`);
  if (r.tiles) lines.push(r.tiles.map((t) => `${t.label}: ${t.value}`).join('; '));
  if (r.sections) for (const sec of r.sections) lines.push(`${sec.title}: ${sec.items.slice(0, 8).map((i) => i.text).join(' | ')}`);
  return lines.join('\n').slice(0, 30_000);
}
