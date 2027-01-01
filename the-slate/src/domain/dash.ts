import { addDays, dayOf, diffDays, fmtDateShort, startOfWeek, type DateStr } from '../lib/time';
import type { ActivityRow, FunnelRow, FunnelStep, MC } from './analytics';
import type { ClockState } from './mandateClock';
import type { Agency, CandidateStatus, ConfigOption, MandateAgency, MandateRow, PipelineRow, Urgency } from './types';

// ------------------------------------------------------------------------------------------------ data bundle
/** One row of candidate_status_history, reduced to what the charts need. */
export interface FlowEvent { day: DateStr; from_stage: string | null; to_stage: string; to_status: CandidateStatus; mandate_id: string | null; candidate_id: string; stage_move: boolean }
/** Everything the dashboards draw from. */
export interface DashData {
  mandates: MandateRow[]; pipeline: PipelineRow[]; flow: FlowEvent[]; links: MandateAgency[]; agencies: Agency[]; activity: ActivityRow[];
}
export const NONE_LOCATION = '(no location)';

// ------------------------------------------------------------------------------------------------ periods
export type RangeKey = 'day' | '7d' | '30d' | '90d' | '6m' | '1y';
/** Window lengths are whole multiples of their bucket size so every chart has complete buckets. */
export const RANGES: { key: RangeKey; label: string; days: number }[] = [
  { key: 'day', label: 'Day', days: 1 }, { key: '7d', label: 'Week', days: 7 }, { key: '30d', label: 'Month', days: 30 }, { key: '90d', label: 'Quarter', days: 91 }, { key: '6m', label: '6 months', days: 182 }, { key: '1y', label: '12 months', days: 364 },
];
/** A single day ("Day") shows the numbers for that date against the day before, and the charts per day for the fortnight that ends on it. */
export const DAY_CHART_DAYS = 14;
/** What a window is compared with, in words: "vs the previous …". */
export const vsLabel = (range: RangeKey, days: number): string => (range === 'day' ? 'day' : days <= 31 ? `${days} days` : range === '90d' ? 'quarter' : range === '6m' ? '6 months' : '12 months');
export const rangeDays = (k: RangeKey): number => RANGES.find((r) => r.key === k)?.days ?? 30;
export const rangeLabel = (k: RangeKey): string => RANGES.find((r) => r.key === k)?.label ?? '30 days';

export interface Bucket { from: DateStr; to: DateStr; label: string; long: string }
/** Daily buckets up to 31 days, weekly up to 26 weeks, then 4-week buckets. The last bucket always ends today. */
export function bucketsFor(today: DateStr, days: number): Bucket[] {
  const size = days <= 31 ? 1 : days <= 182 ? 7 : 28; const n = Math.max(1, Math.round(days / size)); const out: Bucket[] = [];
  for (let i = 0; i < n; i++) {
    const to = addDays(today, -(n - 1 - i) * size); const from = addDays(to, -(size - 1));
    out.push({ from, to, label: fmtDateShort(from), long: size === 1 ? fmtDateShort(to) : `${fmtDateShort(from)} – ${fmtDateShort(to)}` });
  }
  return out;
}
/** Count events (given as YYYY-MM-DD days) per bucket. */
export function countByBucket(days: DateStr[], buckets: Bucket[]): number[] {
  const out = buckets.map(() => 0);
  for (const d of days) for (let i = 0; i < buckets.length; i++) if (d >= buckets[i].from && d <= buckets[i].to) { out[i]++; break; }
  return out;
}
export interface Compare { cur: number; prev: number; delta: number; pct: number | null }
/** This window vs the equally long window before it. `pct` is null when there is nothing to compare against. */
export function compareWindows(days: DateStr[], today: DateStr, windowDays: number): Compare {
  const curFrom = addDays(today, -(windowDays - 1)); const prevFrom = addDays(curFrom, -windowDays); const prevTo = addDays(curFrom, -1);
  let cur = 0, prev = 0; for (const d of days) { if (d >= curFrom && d <= today) cur++; else if (d >= prevFrom && d <= prevTo) prev++; }
  return { cur, prev, delta: cur - prev, pct: prev === 0 ? (cur === 0 ? 0 : null) : Math.round(((cur - prev) / prev) * 100) };
}

// ------------------------------------------------------------------------------------------------ filters (cross-filtering)
/** Mandate-level dimensions (state … level) plus two candidate-level ones (status, source). A chart ignores its own dimension so you can always switch. */
export interface DashFilter { state?: ClockState; urgency?: Urgency; location?: string; company?: string; level?: string; status?: CandidateStatus; source?: string }
export const without = (f: DashFilter, k: keyof DashFilter): DashFilter => ({ ...f, [k]: undefined });
export const hasFilter = (f: DashFilter): boolean => Object.values(f).some(Boolean);
export const locKey = (v: string | null | undefined): string => (v ?? '').trim().replace(/\s+/g, ' ').toLowerCase() || NONE_LOCATION;
/** Case- and spacing-insensitive key for a free-text value; `none` stands in for blanks. Filters and groupings share it so they always agree. */
export const normKey = (v: string | null | undefined, none: string): string => (v ?? '').trim().replace(/\s+/g, ' ').toLowerCase() || none;
export function filterMandates(mcs: MC[], f: DashFilter): MC[] {
  return mcs.filter(({ m, clock }) => (!f.state || clock.state === f.state) && (!f.urgency || m.urgency === f.urgency) && (!f.location || locKey(m.location) === f.location)
    && (!f.company || normKey(m.company_name, '(no company)') === f.company) && (!f.level || normKey(m.level, '(no level)') === f.level));
}
export interface Scoped { mcs: MC[]; pipeline: PipelineRow[]; flow: FlowEvent[] }
/** Applies the cross-filter to mandates, and keeps only candidates/events that belong to the surviving mandates. */
export function scoped(data: DashData, mcs: MC[], f: DashFilter): Scoped {
  if (!hasFilter(f)) return { mcs, pipeline: data.pipeline, flow: data.flow };
  const keep = filterMandates(mcs, f); const ids = new Set(keep.map((x) => x.m.id));
  let pl = data.pipeline.filter((p) => ids.has(p.mandate_id)); let flow = data.flow.filter((e) => e.mandate_id && ids.has(e.mandate_id));
  if (f.status) pl = pl.filter((p) => p.status === f.status);
  if (f.source) pl = pl.filter((p) => (p.source ?? '').trim().toLowerCase() === f.source);
  if (f.status || f.source) { const pairs = new Set(pl.map((p) => `${p.candidate_id}|${p.mandate_id}`)); flow = flow.filter((e) => pairs.has(`${e.candidate_id}|${e.mandate_id}`)); }
  return { mcs: keep, pipeline: pl, flow };
}

// ------------------------------------------------------------------------------------------------ event streams
export type EventKey = 'opened' | 'filled' | 'cancelled' | 'candidates' | 'selected' | 'offered' | 'joined' | 'rejected' | 'dropped' | 'moves';
export const EVENT_LABELS: Record<EventKey, string> = {
  opened: 'Mandates opened', filled: 'Mandates filled', cancelled: 'Mandates cancelled', candidates: 'Candidates added', selected: 'Selections', offered: 'Offers',
  joined: 'Joinings', rejected: 'Rejections', dropped: 'Drop-outs', moves: 'Stage movements',
};
/** The day each event happened, per stream. Opened = the received date (or the day it was created); filled/cancelled = the day it closed. */
/** The day a mandate counts as "opened": the date it was received, else the day it was created. */
export const openedDay = (m: MandateRow, tz?: string): DateStr => m.received_on ?? dayOf(m.created_at, tz);

// ------------------------------------------------------------------------------------------------ the names behind a number
/** One line in a hover list: just the name (a role title, a person), with an optional muted note such as the company. */
export interface NameItem { text: string; sub?: string }
const URGENCY_RANK: Record<Urgency, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };
/** Role titles of the mandates — most urgent first, then A–Z. `withCompany` adds the company as a note; leave it off when the chart is already grouped by company. */
export function mandateNames(mcs: MC[], withCompany = true): NameItem[] {
  return [...mcs].sort((a, b) => URGENCY_RANK[a.m.urgency] - URGENCY_RANK[b.m.urgency] || a.m.title.localeCompare(b.m.title))
    .map(({ m }) => (withCompany && m.company_name ? { text: m.title, sub: m.company_name } : { text: m.title }));
}
/** Candidates by name; the mandate they are on is the muted note (a person on two mandates appears once per mandate). */
export function candidateNames(rows: PipelineRow[], withMandate = true): NameItem[] {
  return [...rows].sort((a, b) => a.name.localeCompare(b.name)).map((p) => (withMandate && p.mandate_title ? { text: p.name, sub: p.mandate_title } : { text: p.name }));
}
export type NamedStackRow = Omit<StackRow, 'stack'> & { items: NameItem[]; stack: (StackRow['stack'][number] & { items: NameItem[] })[] };
/** Adds the role titles to stacked-bar rows: the whole row, and each status segment inside it. The folded "Other" row gathers every mandate not shown by name. */
export function withStackNames(rows: StackRow[], mcs: MC[], keyOf: (m: MandateRow) => string | null | undefined, none: string, withCompany = true): NamedStackRow[] {
  const named = new Set(rows.filter((r) => !r.folded).map((r) => r.key));
  return rows.map((r) => {
    const mine = mcs.filter((x) => { const k = normKey(keyOf(x.m), none); return r.folded ? !named.has(k) : k === r.key; });
    return { ...r, items: mandateNames(mine, withCompany), stack: r.stack.map((sg) => ({ ...sg, items: mandateNames(mine.filter((x) => x.clock.state === sg.key), withCompany) })) };
  });
}

export function eventDays(s: Scoped, tz?: string): Record<EventKey, DateStr[]> {
  const out: Record<EventKey, DateStr[]> = { opened: [], filled: [], cancelled: [], candidates: [], selected: [], offered: [], joined: [], rejected: [], dropped: [], moves: [] };
  for (const { m } of s.mcs) {
    out.opened.push(openedDay(m, tz));
    if (m.closed_at) (m.close_outcome === 'cancelled' || m.status === 'cancelled' ? out.cancelled : out.filled).push(dayOf(m.closed_at, tz));
  }
  for (const p of s.pipeline) out.candidates.push(dayOf(p.added_at, tz));
  for (const e of s.flow) {
    if (e.to_status === 'selected') out.selected.push(e.day); else if (e.to_status === 'offered') out.offered.push(e.day); else if (e.to_status === 'joined') out.joined.push(e.day);
    else if (e.to_status === 'rejected') out.rejected.push(e.day); else if (e.to_status === 'dropped') out.dropped.push(e.day);
    if (e.stage_move) out.moves.push(e.day);
  }
  return out;
}

/**
 * The names behind one point of a time series: which role titles were opened, or which candidates were added / selected / offered / joined / rejected / dropped,
 * between `from` and `to` (inclusive). Uses the same rules as `eventDays`, so the list always matches the count shown next to it.
 */
export function eventNames(s: Scoped, key: EventKey, from: DateStr, to: DateStr, tz?: string): NameItem[] {
  const inRange = (d: DateStr) => d >= from && d <= to;
  if (key === 'opened') return mandateNames(s.mcs.filter(({ m }) => inRange(openedDay(m, tz))));
  if (key === 'candidates') return candidateNames(s.pipeline.filter((p) => inRange(dayOf(p.added_at, tz))));
  const status = key === 'selected' || key === 'offered' || key === 'joined' || key === 'rejected' || key === 'dropped' ? key : null;
  if (!status) return [];
  const nameOf = new Map(s.pipeline.map((p) => [p.candidate_id, p.name])); const mandateOf = new Map(s.mcs.map(({ m }) => [m.id, m.title]));
  return s.flow.filter((e) => e.to_status === status && inRange(e.day))
    .map((e) => ({ text: nameOf.get(e.candidate_id) ?? 'A candidate', sub: (e.mandate_id && mandateOf.get(e.mandate_id)) || undefined }))
    .sort((a, b) => a.text.localeCompare(b.text));
}

/** Average days from work start to close for mandates filled in the window, and in the window before it. */
export function timeToFill(mcs: MC[], today: DateStr, windowDays: number, tz?: string): { cur: number | null; prev: number | null; n: number } {
  const curFrom = addDays(today, -(windowDays - 1)); const prevFrom = addDays(curFrom, -windowDays); const prevTo = addDays(curFrom, -1);
  const cur: number[] = [], prev: number[] = [];
  for (const { m } of mcs) {
    if (!m.closed_at || m.close_outcome === 'cancelled' || m.status === 'cancelled') continue;
    const closed = dayOf(m.closed_at, tz); const start = m.started_on ?? m.received_on ?? dayOf(m.created_at, tz); const d = Math.max(0, diffDays(closed, start));
    if (closed >= curFrom && closed <= today) cur.push(d); else if (closed >= prevFrom && closed <= prevTo) prev.push(d);
  }
  const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  return { cur: avg(cur), prev: avg(prev), n: cur.length };
}

// ------------------------------------------------------------------------------------------------ mixes
export interface StateMeta { key: ClockState; label: string; color: string }
/** Semantic colours: green = healthy, amber = needs a nudge, blue = paused, red = late, slate = finished. Always shown with a label and count. */
/**
 * Each mandate sits in exactly one of these. "Active" is NOT one of them: a mandate is Active when its status is active, and then it is On track, Idle or Overdue
 * (most serious first). So Active = On track + Idle + Overdue, and every mandate you have not put on hold or closed is counted as Active.
 */
export const STATE_META: StateMeta[] = [
  { key: 'active', label: 'On track', color: 'var(--green)' }, { key: 'inactive', label: 'Idle', color: 'var(--amber)' }, { key: 'on_hold', label: 'On hold', color: 'var(--info)' },
  { key: 'overdue', label: 'Overdue', color: 'var(--red)' }, { key: 'closed', label: 'Closed', color: 'var(--viz-other)' },
];
/** The states that make up "Active" (status active). */
export const ACTIVE_STATES: ClockState[] = ['active', 'inactive', 'overdue'];
export const isActiveMandate = (x: MC): boolean => ACTIVE_STATES.includes(x.clock.state);
export const stateMix = (mcs: MC[]): { key: ClockState; label: string; color: string; value: number }[] => STATE_META.map((s) => ({ ...s, value: mcs.filter((x) => x.clock.state === s.key).length }));
export type UrgencyRow = { urgency: Urgency; total: number } & Record<ClockState, number>;
export function urgencyByState(mcs: MC[]): UrgencyRow[] {
  return (['Critical', 'High', 'Medium', 'Low'] as Urgency[]).map((u) => {
    const r = { urgency: u, total: 0, active: 0, inactive: 0, on_hold: 0, overdue: 0, closed: 0 } as UrgencyRow;
    for (const { m, clock } of mcs) if (m.urgency === u) { r[clock.state]++; r.total++; }
    return r;
  });
}
export interface StackRow { key: string; label: string; value: number; stack: { key: string; label: string; value: number; color: string }[]; folded?: boolean }
/** One row per distinct value of a free-text field (company, level …), each split by mandate status — for stacked bars. */
export function stateStacks(mcs: MC[], keyOf: (m: MandateRow) => string | null | undefined, none: string): StackRow[] {
  const names = canon(mcs.map((x) => keyOf(x.m))); const map = new Map<string, StackRow>();
  for (const { m, clock } of mcs) {
    const k = normKey(keyOf(m), none); let r = map.get(k);
    if (!r) { r = { key: k, label: names.get(k) ?? none, value: 0, stack: STATE_META.map((s) => ({ key: s.key, label: s.label, value: 0, color: s.color })) }; map.set(k, r); }
    r.value++; r.stack.find((s) => s.key === clock.state)!.value++;
  }
  return [...map.values()].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}
/** Keep the biggest n-1 rows and merge the rest into one "Other" row (stacks merged too). */
export function foldStacks(rows: StackRow[], n: number): StackRow[] {
  if (rows.length <= n) return rows; const head = rows.slice(0, n - 1); const tail = rows.slice(n - 1);
  const stack = STATE_META.map((s) => ({ key: s.key, label: s.label, color: s.color, value: tail.reduce((t, r) => t + (r.stack.find((x) => x.key === s.key)?.value ?? 0), 0) }));
  return [...head, { key: '__other', label: `Other (${tail.length})`, value: tail.reduce((t, r) => t + r.value, 0), stack, folded: true }];
}

export const CAND_STATUS_META: { key: CandidateStatus; label: string; color: string }[] = [
  { key: 'active', label: 'In process', color: 'var(--info)' }, { key: 'selected', label: 'Selected', color: 'var(--band-selected)' }, { key: 'offered', label: 'Offered', color: 'var(--band-offered)' },
  { key: 'joined', label: 'Joined', color: 'var(--band-joined)' }, { key: 'rejected', label: 'Rejected', color: 'var(--red)' }, { key: 'dropped', label: 'Dropped out', color: 'var(--amber)' },
  { key: 'on_hold', label: 'On hold', color: 'var(--viz-other)' },
];
export const candidateStatusMix = (pipeline: PipelineRow[]) => CAND_STATUS_META.map((s) => ({ ...s, value: pipeline.filter((p) => p.status === s.key).length }));

// ------------------------------------------------------------------------------------------------ location, source, level
/** Canonical spelling per case-insensitive key (the most frequent spelling wins). */
const upper = (t: string): number => (t.match(/[A-Z]/g) ?? []).length;
function canon(values: (string | null | undefined)[]): Map<string, string> {
  const seen = new Map<string, Map<string, number>>();
  for (const raw of values) { const t = (raw ?? '').trim().replace(/\s+/g, ' '); if (!t) continue; const k = t.toLowerCase(); const m = seen.get(k) ?? new Map<string, number>(); m.set(t, (m.get(t) ?? 0) + 1); seen.set(k, m); }
  const out = new Map<string, string>();
  for (const [k, m] of seen) out.set(k, [...m.entries()].sort((a, b) => b[1] - a[1] || upper(b[0]) - upper(a[0]) || a[0].localeCompare(b[0]))[0][0]); // most frequent spelling; on a tie, the one with capitals
  return out;
}
export interface LocStat { key: string; label: string; open: number; total: number; critical: number; idle: number; avgDays: number; candidates: number; joined: number; positions: number }
/** Where the work is: mandates and candidates per mandate location, with how old the open ones are. */
export function locationStats(mcs: MC[], pipeline: PipelineRow[], inactivityDays: number): LocStat[] {
  const names = canon([...mcs.map((x) => x.m.location), ...pipeline.map((p) => p.mandate_location)]); const map = new Map<string, LocStat>();
  const get = (k: string): LocStat => { let s = map.get(k); if (!s) { s = { key: k, label: names.get(k) ?? NONE_LOCATION, open: 0, total: 0, critical: 0, idle: 0, avgDays: 0, candidates: 0, joined: 0, positions: 0 }; map.set(k, s); } return s; };
  const days = new Map<string, number[]>(); const byMandate = new Map<string, string>();
  for (const { m, clock } of mcs) {
    const k = locKey(m.location); const s = get(k); byMandate.set(m.id, k); s.total++; s.positions += m.positions;
    if (clock.state !== 'closed') { s.open++; days.set(k, [...(days.get(k) ?? []), clock.daysOpen]); if (m.urgency === 'Critical') s.critical++; if (m.status === 'active' && clock.idleDays >= inactivityDays) s.idle++; }
  }
  for (const p of pipeline) { const k = byMandate.get(p.mandate_id) ?? locKey(p.mandate_location); if (!byMandate.has(p.mandate_id) && !map.has(k)) continue; const s = get(k); s.candidates++; if (p.status === 'joined') s.joined++; }
  for (const [k, d] of days) get(k).avgDays = Math.round(d.reduce((a, b) => a + b, 0) / d.length);
  return [...map.values()].sort((a, b) => b.open - a.open || b.total - a.total || a.label.localeCompare(b.label));
}
export interface CandLocStat { key: string; label: string; people: number; advanced: number; joined: number }
/** Where candidates currently are (their own location), counted once per person. */
export function candidateLocationStats(pipeline: PipelineRow[]): CandLocStat[] {
  const names = canon(pipeline.map((p) => p.current_location)); const people = new Map<string, Map<string, CandidateStatus>>();
  const rank: Record<CandidateStatus, number> = { joined: 5, offered: 4, selected: 3, active: 2, on_hold: 1, rejected: 0, dropped: 0 };
  for (const p of pipeline) {
    const k = locKey(p.current_location); const m = people.get(k) ?? new Map<string, CandidateStatus>(); const cur = m.get(p.candidate_id);
    if (!cur || rank[p.status] > rank[cur]) m.set(p.candidate_id, p.status); people.set(k, m);
  }
  return [...people.entries()].map(([k, m]) => { const st = [...m.values()]; return { key: k, label: names.get(k) ?? '(not recorded)', people: m.size, advanced: st.filter((s) => s === 'selected' || s === 'offered' || s === 'joined').length, joined: st.filter((s) => s === 'joined').length }; })
    .sort((a, b) => b.people - a.people || a.label.localeCompare(b.label));
}
export interface SourceStat { source: string; candidates: number; advanced: number; joined: number; shareOfCandidates: number; shareOfJoiners: number; joinRate: number }
/** Which sources bring volume, and which bring people who actually advance and join. */
export function sourceStats(pipeline: PipelineRow[]): SourceStat[] {
  const names = canon(pipeline.map((p) => p.source)); const map = new Map<string, { source: string; candidates: number; advanced: number; joined: number }>();
  for (const p of pipeline) {
    const k = (p.source ?? '').trim().toLowerCase() || '(not recorded)'; const e = map.get(k) ?? { source: names.get(k) ?? '(not recorded)', candidates: 0, advanced: 0, joined: 0 };
    e.candidates++; if (['selected', 'offered', 'joined'].includes(p.status)) e.advanced++; if (p.status === 'joined') e.joined++; map.set(k, e);
  }
  const total = pipeline.length; const joiners = [...map.values()].reduce((s, e) => s + e.joined, 0);
  return [...map.values()].map((e) => ({ ...e, shareOfCandidates: total ? Math.round((e.candidates / total) * 100) : 0, shareOfJoiners: joiners ? Math.round((e.joined / joiners) * 100) : 0, joinRate: e.candidates ? Math.round((e.joined / e.candidates) * 100) : 0 }))
    .sort((a, b) => b.candidates - a.candidates || a.source.localeCompare(b.source));
}
export interface CountRow { key: string; label: string; value: number }
export function countBy<T>(rows: T[], f: (r: T) => string | null | undefined, none = '(not recorded)'): CountRow[] {
  const names = canon(rows.map(f)); const m = new Map<string, number>();
  for (const r of rows) { const k = (f(r) ?? '').trim().replace(/\s+/g, ' ').toLowerCase() || none; m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m.entries()].map(([key, value]) => ({ key, label: names.get(key) ?? none, value })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}
/** Keep the biggest `n` rows and fold the rest into one grey "Other" row (never a generated hue). */
export function foldTop<T extends { key: string; label: string; value: number }>(rows: T[], n: number, otherLabel = 'Other'): { key: string; label: string; value: number; folded?: boolean }[] {
  if (rows.length <= n) return rows;
  const head = rows.slice(0, n - 1); const tail = rows.slice(n - 1);
  return [...head, { key: '__other', label: `${otherLabel} (${tail.length})`, value: tail.reduce((s, r) => s + r.value, 0), folded: true }];
}

// ------------------------------------------------------------------------------------------------ heatmap
export interface HeatWeek { start: DateStr; cells: { day: DateStr; n: number; future: boolean }[] }
/** A calendar grid of activity: `weeks` columns × 7 days, weeks starting Monday, oldest first. */
export function activityGrid(rows: ActivityRow[], today: DateStr, weeks = 26): HeatWeek[] {
  const per = new Map<DateStr, number>(); for (const r of rows) per.set(r.day, (per.get(r.day) ?? 0) + Number(r.n));
  const lastStart = startOfWeek(today, 1); const out: HeatWeek[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const start = addDays(lastStart, -7 * w);
    out.push({ start, cells: Array.from({ length: 7 }, (_, i) => { const day = addDays(start, i); return { day, n: day > today ? 0 : per.get(day) ?? 0, future: day > today }; }) });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ funnel
/**
 * "Ever reached" funnel, same rule as the server's slate_funnel: a candidate in a mandate counts at every stage up to the furthest funnel stage
 * they have been in (history + current). Computed here so it follows the dashboard's filters.
 */
export function computeFunnel(stages: ConfigOption[], pipeline: PipelineRow[], flow: FlowEvent[]): FunnelRow[] {
  const ord = stages.filter((s) => s.active && s.meta?.funnel).sort((a, b) => a.sort_order - b.sort_order); const order = new Map(ord.map((s) => [s.key, s.sort_order]));
  const best = new Map<string, number>(); const current = new Map<string, number>();
  const bump = (cand: string, mand: string, stage: string) => { const o = order.get(stage); if (o === undefined) return; const k = `${cand}|${mand}`; if (o > (best.get(k) ?? -Infinity)) best.set(k, o); };
  for (const e of flow) if (e.mandate_id) bump(e.candidate_id, e.mandate_id, e.to_stage);
  for (const p of pipeline) { bump(p.candidate_id, p.mandate_id, p.stage); current.set(p.stage, (current.get(p.stage) ?? 0) + 1); }
  const vals = [...best.values()];
  return ord.map((s) => ({ stage_key: s.key, label: s.label, sort_order: s.sort_order, reached: vals.filter((v) => v >= s.sort_order).length, current_count: current.get(s.key) ?? 0 }));
}
export interface FunnelLeak { from: FunnelStep; to: FunnelStep; kept: number; lost: number }
/** The step with the largest relative loss, judged only where at least `minBase` candidates entered the previous step. */
export function funnelLeak(steps: FunnelStep[], minBase = 5): FunnelLeak | null {
  let worst: FunnelLeak | null = null;
  for (let i = 1; i < steps.length; i++) {
    const a = steps[i - 1], b = steps[i]; if (a.reached < minBase) continue;
    const kept = Math.round((b.reached / a.reached) * 100); if (!worst || kept < worst.kept) worst = { from: a, to: b, kept, lost: a.reached - b.reached };
  }
  return worst && worst.lost > 0 ? worst : null;
}

// ------------------------------------------------------------------------------------------------ insights
export interface Insight { id: string; tone: 'bad' | 'warn' | 'good' | 'info'; title: string; detail: string; filter?: DashFilter; href?: string; /** the numbers the finding is based on (shown on hover) */ evidence?: { label: string; value: string }[] }
const TONE_RANK = { bad: 0, warn: 1, good: 2, info: 3 } as const;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const dir = (c: Compare) => (c.delta > 0 ? 'up' : c.delta < 0 ? 'down' : 'flat');
const pctText = (c: Compare) => (c.pct === null ? 'new' : `${Math.abs(c.pct)}%`);

export interface InsightCtx {
  s: Scoped; days: Record<EventKey, DateStr[]>; today: DateStr; windowDays: number; inactivityDays: number; locations: LocStat[]; funnel?: FunnelStep[]; sources?: SourceStat[]; tz?: string;
}
type Ev = NonNullable<Insight['evidence']>;
const evRows = (...rows: [string, string | number][]): Ev => rows.map(([label, value]) => ({ label, value: String(value) }));
const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));
/** "this period vs the one before" rows for a count comparison. */
const evCompare = (c: Compare, noun: string, win: string): Ev => evRows([`${noun}, last ${win}`, c.cur], [`${noun}, the ${win} before`, c.prev], ['Change', c.pct === null ? signed(c.delta) : `${signed(c.delta)} (${signed(c.pct)}%)`]);
/** The mandates behind a finding, worst first (at most 5, then "and n more"). */
const evMandates = (xs: MC[], value: (x: MC) => string, n = 5): Ev => [...xs.slice(0, n).map((x) => ({ label: `${x.m.title}${x.m.company_name ? ` — ${x.m.company_name}` : ''}`, value: value(x) })), ...(xs.length > n ? [{ label: `and ${xs.length - n} more`, value: '' }] : [])];

/** Plain-English findings from the numbers on screen. Deterministic rules with minimum sample sizes — never a guess. Each carries the numbers it is based on. */
export function mandateInsights(c: InsightCtx): Insight[] {
  const out: Insight[] = []; const open = c.s.mcs.filter((x) => x.clock.state !== 'closed'); const win = rangeText(c.windowDays);
  const critIdle = open.filter((x) => x.m.urgency === 'Critical' && x.m.status === 'active' && x.clock.idleDays >= c.inactivityDays).sort((a, b) => b.clock.idleDays - a.clock.idleDays);
  if (critIdle.length) out.push({ id: 'crit-idle', tone: 'bad', title: `${plural(critIdle.length, 'critical mandate')} gone quiet`, detail: `No activity for ${c.inactivityDays}+ days — longest idle ${critIdle[0].clock.idleDays} days.`, href: '/mandates?view=critical', evidence: evMandates(critIdle, (x) => `${x.clock.idleDays} days idle`) });
  const overdue = open.filter((x) => x.clock.state === 'overdue').sort((a, b) => b.clock.overdueDays - a.clock.overdueDays);
  if (overdue.length) out.push({ id: 'overdue', tone: 'bad', title: `${plural(overdue.length, 'mandate')} past target close`, detail: `Furthest behind: ${overdue[0].clock.overdueDays} days over.`, filter: { state: 'overdue' }, evidence: evMandates(overdue, (x) => `${x.clock.overdueDays} days over target`) });
  const empty = open.filter((x) => x.m.status === 'active' && x.m.candidate_total === 0 && x.clock.daysOpen >= 3).sort((a, b) => b.clock.daysOpen - a.clock.daysOpen);
  if (empty.length) out.push({ id: 'empty', tone: 'warn', title: `${plural(empty.length, 'open mandate')} with no candidates`, detail: 'Open 3+ days and nobody has been added yet.', href: '/mandates?view=active', evidence: evMandates(empty, (x) => `${x.clock.daysOpen} days open`) });
  const totalOpen = open.length; const top = c.locations[0];
  if (top && totalOpen >= 3 && top.open / totalOpen >= 0.4) out.push({ id: 'loc-conc', tone: 'info', title: `${top.label} holds ${Math.round((top.open / totalOpen) * 100)}% of open mandates`, detail: `${top.open} of ${totalOpen} open mandates; ${plural(top.critical, 'critical mandate')} among them.`, filter: { location: top.key },
    evidence: [...c.locations.filter((l) => l.open > 0).slice(0, 5).map((l) => ({ label: l.label, value: `${l.open} open · avg ${l.avgDays} d` })), { label: 'All locations', value: `${totalOpen} open` }] });
  const allAvg = open.length ? open.reduce((s, x) => s + x.clock.daysOpen, 0) / open.length : 0;
  const slow = c.locations.filter((l) => l.open >= 2 && l.avgDays >= 14 && l.avgDays >= allAvg * 1.25).sort((a, b) => b.avgDays - a.avgDays)[0];
  if (slow) out.push({ id: 'loc-slow', tone: 'warn', title: `${slow.label} mandates are the oldest`, detail: `Average ${slow.avgDays} days open vs ${Math.round(allAvg)} across all locations.`, filter: { location: slow.key }, evidence: evRows([`${slow.label}: average days open`, slow.avgDays], ['All open mandates: average days open', Math.round(allAvg)], [`Open in ${slow.label}`, slow.open], [`Critical in ${slow.label}`, slow.critical]) });
  const cmp = (k: EventKey) => compareWindows(c.days[k], c.today, c.windowDays);
  const intake = cmp('opened');
  if (intake.cur + intake.prev >= 4 && intake.pct !== null && Math.abs(intake.pct) >= 30) out.push({ id: 'intake', tone: 'info', title: `New mandates ${dir(intake)} ${pctText(intake)}`, detail: `${intake.cur} opened in the last ${win} vs ${intake.prev} in the ${win} before.`, evidence: evCompare(intake, 'Mandates received', win) });
  const cand = cmp('candidates');
  if (cand.cur + cand.prev >= 6 && cand.pct !== null && Math.abs(cand.pct) >= 30) out.push({ id: 'sourcing', tone: cand.delta > 0 ? 'good' : 'warn', title: `Candidate sourcing ${dir(cand)} ${pctText(cand)}`, detail: `${cand.cur} added in the last ${win} vs ${cand.prev} before.`, evidence: evCompare(cand, 'Candidates added', win) });
  const join = cmp('joined');
  if (join.cur > 0 && join.cur >= join.prev) out.push({ id: 'joins', tone: 'good', title: `${plural(join.cur, 'joining')} in the last ${win}`, detail: join.prev ? `${join.prev} in the ${win} before.` : 'None in the period before.', evidence: evCompare(join, 'Joinings', win) });
  const rej = cmp('rejected');
  if (rej.cur >= 4 && rej.cur >= rej.prev * 1.5) out.push({ id: 'rejects', tone: 'warn', title: `Rejections ${dir(rej)} ${pctText(rej)}`, detail: `${rej.cur} in the last ${win} vs ${rej.prev} before — check the reasons.`, evidence: evCompare(rej, 'Rejections', win) });
  const ttf = timeToFill(c.s.mcs, c.today, c.windowDays, c.tz);
  if (ttf.cur !== null && ttf.prev !== null && ttf.prev > 0 && Math.abs(ttf.cur - ttf.prev) / ttf.prev >= 0.2) out.push({ id: 'ttf', tone: ttf.cur < ttf.prev ? 'good' : 'warn', title: `Time to fill ${ttf.cur < ttf.prev ? 'improving' : 'slipping'}`, detail: `${ttf.cur} days on average, vs ${ttf.prev} in the ${win} before.`,
    evidence: evRows([`Average days to fill, last ${win}`, ttf.cur], [`Average days to fill, the ${win} before`, ttf.prev], ['Mandates filled in the last period', ttf.n]) });
  if (c.funnel) { const leak = funnelLeak(c.funnel); if (leak && leak.kept <= 50) out.push({ id: 'leak', tone: 'warn', title: `Biggest leak: ${leak.from.label} → ${leak.to.label}`, detail: `Only ${leak.kept}% move on (${leak.lost} lost of ${leak.from.reached}).`, evidence: evRows([`Reached ${leak.from.label}`, leak.from.reached], [`Went on to ${leak.to.label}`, leak.to.reached], ['Share that moved on', `${leak.kept}%`], ['Lost at this step', leak.lost]) }); }
  return rank(out);
}
export function candidateInsights(c: InsightCtx & { joiners7: number; atRisk: number; joinerList?: Ev; atRiskList?: Ev }): Insight[] {
  const out: Insight[] = []; const win = rangeText(c.windowDays); const cmp = (k: EventKey) => compareWindows(c.days[k], c.today, c.windowDays);
  if (c.joiners7) out.push({ id: 'join-soon', tone: 'info', title: `${plural(c.joiners7, 'candidate')} joining within 7 days`, detail: 'Confirm dates and documents this week.', evidence: c.joinerList });
  if (c.atRisk) out.push({ id: 'at-risk', tone: 'bad', title: `${plural(c.atRisk, 'joining')} marked at risk`, detail: 'The expected joiner may not arrive — line up a fallback.', evidence: c.atRiskList });
  const cand = cmp('candidates');
  if (cand.cur + cand.prev >= 6 && cand.pct !== null && Math.abs(cand.pct) >= 30) out.push({ id: 'sourcing', tone: cand.delta > 0 ? 'good' : 'warn', title: `Candidate intake ${dir(cand)} ${pctText(cand)}`, detail: `${cand.cur} added in the last ${win} vs ${cand.prev} before.`, evidence: evCompare(cand, 'Candidates added', win) });
  const off = cmp('offered');
  if (off.cur + off.prev >= 3 && off.pct !== null && Math.abs(off.pct) >= 30) out.push({ id: 'offers', tone: off.delta > 0 ? 'good' : 'warn', title: `Offers ${dir(off)} ${pctText(off)}`, detail: `${off.cur} in the last ${win} vs ${off.prev} before.`, evidence: evCompare(off, 'Offers', win) });
  const drop = cmp('dropped');
  if (drop.cur >= 3 && drop.cur >= drop.prev * 1.5) out.push({ id: 'drops', tone: 'warn', title: `Drop-outs ${dir(drop)} ${pctText(drop)}`, detail: `${drop.cur} candidates withdrew in the last ${win} vs ${drop.prev} before.`, evidence: evCompare(drop, 'Drop-outs', win) });
  const rej = cmp('rejected');
  if (rej.cur >= 4 && rej.cur >= rej.prev * 1.5) out.push({ id: 'rejects', tone: 'warn', title: `Rejections ${dir(rej)} ${pctText(rej)}`, detail: `${rej.cur} in the last ${win} vs ${rej.prev} before.`, evidence: evCompare(rej, 'Rejections', win) });
  const srcs = c.sources ?? [];
  const big = srcs.find((s) => s.candidates >= 5 && s.shareOfCandidates >= 35);
  if (big) out.push({ id: 'src-vol', tone: big.joined === 0 ? 'warn' : 'info', title: `${big.source} supplies ${big.shareOfCandidates}% of candidates`, detail: big.joined === 0 ? 'None of them has joined so far — volume is not converting.' : `${big.joined} joined (${big.joinRate}% conversion).`,
    evidence: evRows([`Candidates from ${big.source}`, big.candidates], ['Share of all candidates', `${big.shareOfCandidates}%`], ['Advanced (selected, offered or joined)', big.advanced], ['Joined', big.joined], ['Share of all joiners', `${big.shareOfJoiners}%`]) });
  const best = srcs.filter((s) => s.candidates >= 5 && s.joined >= 2).sort((a, b) => b.joinRate - a.joinRate)[0];
  if (best && best.source !== big?.source) out.push({ id: 'src-best', tone: 'good', title: `${best.source} converts best`, detail: `${best.joinRate}% of its candidates joined (${best.joined} of ${best.candidates}).`, evidence: evRows([`Candidates from ${best.source}`, best.candidates], ['Joined', best.joined], ['Join rate', `${best.joinRate}%`], ['Share of all joiners', `${best.shareOfJoiners}%`]) });
  if (c.funnel) { const leak = funnelLeak(c.funnel); if (leak && leak.kept <= 50) out.push({ id: 'leak', tone: 'warn', title: `Biggest leak: ${leak.from.label} → ${leak.to.label}`, detail: `Only ${leak.kept}% move on (${leak.lost} lost of ${leak.from.reached}).`, evidence: evRows([`Reached ${leak.from.label}`, leak.from.reached], [`Went on to ${leak.to.label}`, leak.to.reached], ['Share that moved on', `${leak.kept}%`], ['Lost at this step', leak.lost]) }); }
  return rank(out);
}
const rank = (xs: Insight[]): Insight[] => xs.sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone]).slice(0, 6);
const rangeText = (days: number): string => (days <= 1 ? 'day' : days <= 7 ? '7 days' : days <= 31 ? `${days} days` : days <= 91 ? '3 months' : days <= 182 ? '6 months' : 'year');
