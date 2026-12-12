import type { CandidateStatus } from './types';

/**
 * Where a candidate stands in a mandate, for the "rank by fit" list. A list ranked by the CV alone would put a candidate the hiring manager has already turned down at the top;
 * so the people still in the process come first, then those who left on their own (withdrew, took another offer — still good matches), then those turned down.
 * Inside each group the order is the fit score.
 */
export type Standing = 'live' | 'left' | 'turned_down';
export const STANDING_ORDER: Record<Standing, number> = { live: 0, left: 1, turned_down: 2 };
const TURNED_DOWN = /\b(reject|turned down|declined by|not (?:a )?(?:suitable|fit|shortlisted|selected)|mismatch|screened out|hiring manager|\bhm\b|client (?:rejected|feedback|said)|profile|overqualified|under-?qualified|weak|not good enough)\b/i;

export function standingOf(status: CandidateStatus, closedReason: string | null | undefined): Standing {
  if (status === 'rejected') return 'turned_down';
  if (status === 'dropped') return TURNED_DOWN.test(closedReason ?? '') ? 'turned_down' : 'left';
  return 'live';
}
export const STANDING_LABEL: Record<Standing, string> = { live: 'In the process', left: 'Left the process', turned_down: 'Turned down' };

/** Sorts rows by standing, then fit (highest first), then the order they came in. Rows without a score go to the end of their group. */
export function rankRows<T>(rows: T[], get: (r: T) => { status: CandidateStatus; closedReason: string | null | undefined; score: number | null | undefined }): T[] {
  return rows.map((r, i) => ({ r, i, g: get(r) })).sort((a, b) => STANDING_ORDER[standingOf(a.g.status, a.g.closedReason)] - STANDING_ORDER[standingOf(b.g.status, b.g.closedReason)] || (b.g.score ?? -1) - (a.g.score ?? -1) || a.i - b.i).map((x) => x.r);
}
