import type { CandidateStatus, PipelineRow } from './types';
import { rankRows } from './rankOrder';

/**
 * SORTING AND FILTERING FOR LISTS — pure and the same everywhere (candidates of a mandate, the Talent Pool, tasks, agencies, the dashboard tables).
 * Nothing here changes what is stored or how anything is worked out: it only changes the order and the selection of rows already on the screen.
 */
export type SortDir = 'asc' | 'desc';
export interface SortState<K extends string = string> { key: K; dir: SortDir }
export type Accessor<T> = (row: T) => string | number | null | undefined;

const blank = (v: unknown) => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
/** Numbers as numbers; text without caring about capitals, "Round 2" before "Round 10". */
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;
export function compareValues(a: string | number, b: string | number): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  const x = String(a); const y = String(b);
  // timestamps are compared as moments in time: read as text with "numbers as numbers", ".81124" would be smaller than ".243439" (the database drops a trailing zero), and two things made in the same second would swap
  if (ISO_TIME.test(x) && ISO_TIME.test(y)) {
    const tx = Date.parse(x); const ty = Date.parse(y);
    if (Number.isFinite(tx) && Number.isFinite(ty)) { if (tx !== ty) return tx - ty; const f = (s: string) => (s.match(/\.(\d+)/)?.[1] ?? '').padEnd(9, '0'); return f(x) < f(y) ? -1 : f(x) > f(y) ? 1 : 0; }
  }
  return x.localeCompare(y, 'en', { numeric: true, sensitivity: 'base' });
}
/** Sorts a copy. Empty values go last whichever way you sort (a blank is not "the smallest"); ties keep the order the rows came in. No sort (or an unknown key) returns the rows as they are. */
export function sortRows<T, K extends string>(rows: readonly T[], by: Partial<Record<K, Accessor<T>>>, sort: SortState<K> | null | undefined): T[] {
  const get = sort ? by[sort.key] : undefined; if (!sort || !get) return [...rows];
  const m = sort.dir === 'asc' ? 1 : -1;
  return rows.map((r, i) => ({ r, i, v: get(r) })).sort((x, y) => {
    const bx = blank(x.v); const by2 = blank(y.v); if (bx || by2) return bx && by2 ? x.i - y.i : bx ? 1 : -1;
    return compareValues(x.v as string | number, y.v as string | number) * m || x.i - y.i;
  }).map((x) => x.r);
}
/** What a click on a column header does: sort by it (first the natural way), a second click reverses, a third goes back to the page's own order. */
export function nextSort<K extends string>(cur: SortState<K> | null | undefined, key: K, firstDir: SortDir = 'asc'): SortState<K> | null {
  if (!cur || cur.key !== key) return { key, dir: firstDir };
  if (cur.dir === firstDir) return { key, dir: firstDir === 'asc' ? 'desc' : 'asc' };
  return null;
}
/** Every word typed must appear somewhere in the row's text (any order, any capitals). */
export function textMatches(parts: readonly (string | number | null | undefined)[], query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return true;
  const hay = parts.filter((p) => p !== null && p !== undefined).join(' ').toLowerCase(); return words.every((w) => hay.includes(w));
}

// ================================================================================================ the candidates of one mandate
export interface CandRow { c: PipelineRow; score?: { score: number; band: string } | null; state?: string; /** the AI deep read's score, when there is one */ ai?: number | null }
export type CandSortKey = 'ranked' | 'default' | 'fit' | 'ai' | 'name' | 'company' | 'stage' | 'status' | 'source' | 'updated' | 'added' | 'joining';
export const CAND_SORTS: { value: CandSortKey; label: string; firstDir: SortDir }[] = [
  { value: 'ranked', label: 'Best fit first (turned down last)', firstDir: 'desc' }, { value: 'fit', label: 'Fit score', firstDir: 'desc' }, { value: 'ai', label: 'AI score', firstDir: 'desc' }, { value: 'name', label: 'Name', firstDir: 'asc' }, { value: 'company', label: 'Current company', firstDir: 'asc' },
  { value: 'stage', label: 'Stage', firstDir: 'asc' }, { value: 'status', label: 'Status', firstDir: 'asc' }, { value: 'source', label: 'Source', firstDir: 'asc' },
  { value: 'updated', label: 'Last updated', firstDir: 'desc' }, { value: 'added', label: 'Date added', firstDir: 'desc' }, { value: 'joining', label: 'Joining date', firstDir: 'asc' }, { value: 'default', label: 'Order added (as stored)', firstDir: 'asc' },
];
/** From most to least advanced in the process, then those who left. */
export const STATUS_ORDER: CandidateStatus[] = ['offered', 'selected', 'active', 'on_hold', 'joined', 'rejected', 'dropped'];
export const STATUS_WORD: Record<CandidateStatus, string> = { active: 'In process', on_hold: 'On hold', selected: 'Selected', offered: 'Offered', joined: 'Joined', rejected: 'Rejected', dropped: 'Dropped' };
export const LIVE_STATUSES: CandidateStatus[] = ['active', 'on_hold', 'selected', 'offered'];
export const FIT_BANDS = [{ value: 'strong', label: 'Strong fit (80+)' }, { value: 'good', label: 'Good fit (65–79)' }, { value: 'possible', label: 'Possible fit (50–64)' }, { value: 'weak', label: 'Weak fit (under 50)' }, { value: 'none', label: 'Not scored' }];
export interface CandFilter { q: string; stage: string; status: string; source: string; fit: string }
export const NO_CAND_FILTER: CandFilter = { q: '', stage: '', status: '', source: '', fit: '' };
export const candFilterOn = (f: CandFilter) => !!(f.q.trim() || f.stage || f.status || f.source || f.fit);

export function filterCands<T extends CandRow>(rows: readonly T[], f: CandFilter): T[] {
  return rows.filter(({ c, score }) => {
    if (f.stage && c.stage !== f.stage) return false;
    if (f.status && !(f.status === 'live' ? LIVE_STATUSES.includes(c.status) : c.status === f.status)) return false;
    if (f.source && (c.source ?? '') !== f.source) return false;
    if (f.fit && (f.fit === 'none' ? !!score : score?.band !== f.fit)) return false;
    return textMatches([c.name, c.current_company, c.designation, c.current_location, c.source, c.stage], f.q);
  });
}
/** `stageOrder` is the pipeline's own order of stages (from Settings), so "Stage" sorts by progress, not alphabetically. */
export function sortCands<T extends CandRow>(rows: readonly T[], key: CandSortKey, dir: SortDir, stageOrder: readonly string[]): T[] {
  if (key === 'default') return [...rows];
  if (key === 'ranked') return rankRows([...rows], (r) => ({ status: r.c.status, closedReason: r.c.closed_reason, score: r.score?.score }));
  const by: Partial<Record<CandSortKey, Accessor<T>>> = {
    fit: (r) => r.score?.score, ai: (r) => r.ai, name: (r) => r.c.name, company: (r) => r.c.current_company, source: (r) => r.c.source, updated: (r) => r.c.stage_updated_at, added: (r) => r.c.added_at, joining: (r) => r.c.joining_date,
    stage: (r) => { const i = stageOrder.indexOf(r.c.stage); return i < 0 ? stageOrder.length : i; }, status: (r) => STATUS_ORDER.indexOf(r.c.status),
  };
  return sortRows(rows, by, { key, dir });
}
