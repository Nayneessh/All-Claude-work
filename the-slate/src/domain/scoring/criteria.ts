import { SKILL_ENTRIES } from './match';
import type { JdTerm } from './jd';
import { isStop, normalise, stems, tokenize } from './text';

/** A thing the recruiter wants beyond the job description — typically learned from the hiring manager. */
export interface Criterion { text: string; importance: 'must' | 'important' | 'nice' }
export const IMPORTANCE_WEIGHT: Record<Criterion['importance'], number> = { must: 3, important: 2, nice: 1 };

/**
 * Turns "Middle East or GCC market experience" / "SAP S/4HANA, Oracle" into something that can be searched for in a CV.
 * Alternatives (split on commas, "or", "/" and ";") are any-of; words that are only filler ("experience", "strong") are dropped;
 * a wording the built-in skill list already knows brings that skill's other wordings along.
 */
export function criterionTerm(c: Criterion): JdTerm | null {
  const alts = c.text.split(/,|;|\/|\bor\b/i).map((a) => a.trim()).filter(Boolean);
  const phrases: string[][] = []; const caps: string[] = [];
  for (const a of alts) {
    const toks = tokenize(normalise(a)).filter((t) => !isStop(t) || t === 'p&l'); if (toks.length === 0 || toks.length > 6) continue;
    const st = stems(toks); phrases.push(st);
    for (const e of SKILL_ENTRIES) if (e.phrases.some((ph) => ph.join(' ') === st.join(' ')) || (toks.length === 1 && e.caps.includes(toks[0].toUpperCase()))) { phrases.push(...e.phrases); caps.push(...e.caps); }
  }
  if (phrases.length === 0) return null;
  const w = IMPORTANCE_WEIGHT[c.importance];
  return { label: c.text.trim(), kind: 'skill', phrases, caps, window: 5, soft: false, weight: w, must: c.importance === 'must', nice: c.importance === 'nice', resp: false, mentions: 1, inTitle: false };
}
