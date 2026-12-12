/**
 * Which agency submitted a candidate. The record already supports this without any new field: the dashboard's "Agency-wise delivery" counts a candidate for an agency when the
 * candidate's SOURCE equals that agency's name (analytics.agencyStats). So the agency box on the candidate form simply saves the agency's name as the source.
 */
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** What to save as the source: the agency's name as spelled in your Agencies list when it matches, else what was typed (single spaces); empty when nothing was typed. */
export function canonicalAgency(typed: string, names: string[]): string {
  const t = typed.replace(/\s+/g, ' ').trim(); if (!t) return '';
  return names.find((n) => key(n) === key(t)) ?? t;
}
/** The agency a stored source stands for, or null when the source is an ordinary one ("LinkedIn", "Referral"). */
export function agencyOfSource(source: string | null | undefined, names: string[]): string | null {
  const s = (source ?? '').trim(); if (!s) return null;
  return names.find((n) => key(n) === key(s)) ?? null;
}
