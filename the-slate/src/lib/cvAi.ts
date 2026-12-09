import { z } from 'zod';
import type { CvResult } from '../domain/cv/cvParser';
import { placeOf } from '../domain/cv/places';
import { sameCompany } from '../domain/cv/experience';
import { supabase } from './supabase';

/**
 * The OPTIONAL second reader for CVs.
 *
 * Privacy first: by default a CV is read on this device and its text goes nowhere. Only when the recruiter turns this on (a per-device
 * switch in Settings, off by default) AND the server has an AI key, the CV's text is sent — once, to the `slate-parse` function — to
 * double-check three things: current company, designation and location. Whatever comes back must quote the CV word for word or it is thrown away
 * on the server; and the answer never replaces a confident rule-based result silently — a disagreement is flagged for the recruiter.
 */
const KEY = 'slate.cvAiReader';
export function cvAiEnabled(): boolean { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } }
export function setCvAiEnabled(on: boolean): void { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* the choice just will not be remembered */ } }

export interface AiCv { fields: { designation?: string; current_company?: string; current_location?: string }; inferred: string[]; ambiguous: Record<string, string> }
const schema = z.object({ fields: z.record(z.string(), z.unknown()), inferred: z.array(z.string()).default([]), ambiguous: z.record(z.string(), z.string()).default({}) });
const KEYS = ['designation', 'current_company', 'current_location'] as const;

/** Is an AI key set up on the server? (reveals nothing else) */
export async function cvAiAvailable(): Promise<boolean> {
  try {
    const { data, error } = await supabase.functions.invoke('slate-parse', { method: 'GET' } as never);
    return !error && !!(data as { ai?: boolean } | null)?.ai;
  } catch { return false; }
}

/** Asks the AI reader. Returns null — and the rule-based result stands alone — on any problem, a missing key included. */
export async function aiReadCv(text: string): Promise<AiCv | null> {
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 25_000);
    const { data, error } = await supabase.functions.invoke('slate-parse', { body: { kind: 'cv', text }, signal: ctl.signal } as never);
    clearTimeout(t);
    if (error || !data || (data as { error?: string }).error) return null;
    const p = schema.safeParse(data); if (!p.success) return null;
    const fields: AiCv['fields'] = {}; for (const k of KEYS) { const v = p.data.fields[k]; if (typeof v === 'string' && v.trim()) fields[k] = v.trim(); }
    return { fields, inferred: p.data.inferred.filter((k) => k in fields), ambiguous: p.data.ambiguous };
  } catch { return null; }
}

const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9& ]+/g, ' ').replace(/\s+/g, ' ').trim();
function agree(k: (typeof KEYS)[number], a: string, b: string): boolean {
  if (k === 'current_company') return sameCompany(a, b) || flat(a) === flat(b);
  if (k === 'current_location') { const x = placeOf(a)?.value ?? a, y = placeOf(b)?.value ?? b; return flat(x) === flat(y) || flat(x).startsWith(`${flat(y)} `) || flat(y).startsWith(`${flat(x)} `); }
  const x = flat(a), y = flat(b); return x === y || x.includes(y) || y.includes(x);
}

/**
 * Puts the two readings together (pure). Rules:
 *  - the rule reader found nothing → take the AI value, flagged "please confirm";
 *  - both agree → keep the value; if the rule reader had flagged it, the flag is cleared (two independent readers agree);
 *  - they differ and the rule reader had itself flagged the value → take the AI value, flagged, and say what the rules read;
 *  - they differ and the rule reader was confident → keep it, but flag it and show the AI's reading.
 * Location: the AI's blank never erases a place the rules found; the AI value is normalised the same way the rule reader does.
 */
export function mergeCv(rules: CvResult, ai: AiCv | null): CvResult {
  if (!ai) return rules;
  const fields = { ...rules.fields }; const inferred = new Set(rules.inferred); const ambiguous = { ...rules.ambiguous }; const missing = new Set(rules.missing);
  for (const k of KEYS) {
    let av = ai.fields[k]; if (!av) continue;
    if (k === 'current_location') { const p = placeOf(av); if (!p) continue; av = p.value; }
    const rv = fields[k];
    if (!rv) { fields[k] = av; inferred.add(k); ambiguous[k] = 'Read by the AI reader — please confirm.'; missing.delete(k); continue; }
    if (agree(k, rv, av)) { if (inferred.has(k) || ambiguous[k]) { inferred.delete(k); delete ambiguous[k]; } continue; }
    const wasFlagged = inferred.has(k) || !!ambiguous[k];
    if (wasFlagged) { fields[k] = av; inferred.add(k); ambiguous[k] = `The AI reader found “${av}”; the rule reader found “${rv}”. Please confirm.`; }
    else { inferred.add(k); ambiguous[k] = `The AI reader suggests “${av}”; the rule reader found “${rv}”. Please confirm.`; }
  }
  return { ...rules, fields, inferred: [...inferred], ambiguous, missing: [...missing] };
}
