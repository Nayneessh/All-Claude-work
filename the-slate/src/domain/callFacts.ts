import type { Candidate } from './types';

/**
 * WHAT A CALL CAN FILL IN. After the recruiter types or pastes what was said, the AI may find facts the candidate stated about themselves. Only fields that are EMPTY on the
 * candidate are ever looked for or filled; a field that already has a value is never touched. The values come back with a quote that the server has checked against the text.
 */
export const CALL_FIELDS = [
  { key: 'notice_period', label: 'Notice period' }, { key: 'current_ctc', label: 'Current pay' }, { key: 'expected_ctc', label: 'Expected pay' }, { key: 'current_location', label: 'Location' },
  { key: 'open_to_relocate', label: 'Open to relocate' }, { key: 'current_company', label: 'Current company' }, { key: 'designation', label: 'Designation' }, { key: 'additional_benefits', label: 'Other benefits' },
] as const;
export type CallFieldKey = (typeof CALL_FIELDS)[number]['key'];
export const labelOfField = (k: string): string => CALL_FIELDS.find((f) => f.key === k)?.label ?? k;

type CandFields = Pick<Candidate, 'notice_period' | 'current_ctc' | 'expected_ctc' | 'current_location' | 'open_to_relocate' | 'current_company' | 'designation' | 'additional_benefits'>;
/** The fields that have nothing in them yet. */
export function emptyFields(c: CandFields): CallFieldKey[] {
  return CALL_FIELDS.map((f) => f.key).filter((k) => { const v = c[k]; return v === null || v === undefined || (typeof v === 'string' && v.trim() === ''); });
}
/** A patch for the candidate record from the facts found: empty fields only, in the shape the record uses (open to relocate is yes / no → true / false). */
export function patchFrom(c: CandFields, found: { key: string; value: string }[]): { patch: Partial<Record<CallFieldKey, string | boolean>>; applied: { key: CallFieldKey; value: string }[] } {
  const empty = new Set(emptyFields(c)); const patch: Partial<Record<CallFieldKey, string | boolean>> = {}; const applied: { key: CallFieldKey; value: string }[] = [];
  for (const f of found) {
    const key = f.key as CallFieldKey; if (!empty.has(key) || !f.value.trim()) continue;
    if (key === 'open_to_relocate') { const v = f.value.trim().toLowerCase(); if (v !== 'yes' && v !== 'no') continue; patch[key] = v === 'yes'; applied.push({ key, value: v }); }
    else { patch[key] = f.value.trim().slice(0, 200); applied.push({ key, value: f.value.trim().slice(0, 200) }); }
    empty.delete(key);
  }
  return { patch, applied };
}

/** The candidate record exactly as the save function wants it: it overwrites every field, so a change is sent as the whole record with the change in it. */
export const recordOf = (c: Candidate, patch: Record<string, unknown>) => { const t = (v: string | null) => v ?? ''; return { id: c.id, name: c.name, current_company: t(c.current_company), designation: t(c.designation), phone: t(c.phone), phone2: t(c.phone2), email: t(c.email), email2: t(c.email2), source: t(c.source),
  current_ctc: t(c.current_ctc), expected_ctc: t(c.expected_ctc), additional_benefits: t(c.additional_benefits), notice_period: t(c.notice_period), current_location: t(c.current_location), open_to_relocate: c.open_to_relocate, notes: t(c.notes), ...patch }; };
