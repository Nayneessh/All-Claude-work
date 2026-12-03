import { DEGREES, INDUSTRIES, SKILLS, SOFT } from './vocab';
import { countPhrase, normalise, stems, tokenize, type Prepared } from './text';

export type Kind = 'skill' | 'industry' | 'degree';
/** One thing a job description can ask for, in a form that can be searched for in a CV. */
export interface Entry { label: string; kind: Kind; /** stemmed word sequences that all mean this thing */ phrases: string[][]; /** very short aliases ("IT", "AI", "CA") — only counted when written in capitals */ caps: string[]; soft: boolean; /** each wording as written, with how it is searched — so the score can show the word the job description used */ aliases: { text: string; phrase?: string[]; cap?: string }[] }

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const GENERIC_DEGREE = new Set(['diploma', 'post graduate', 'postgraduate', 'graduate', 'bachelor', 'bachelors', 'master', 'masters']);

function compile(rows: string[][], kind: Kind): Entry[] {
  return rows.map((row) => {
    const phrases: string[][] = []; const caps: string[] = []; const aliases: Entry['aliases'] = [];
    for (const alias of row) {
      const toks = tokenize(normalise(alias)); if (toks.length === 0) continue;
      if (toks.length === 1 && toks[0].length <= 2) { caps.push(toks[0].toUpperCase()); aliases.push({ text: alias, cap: toks[0].toUpperCase() }); } else { const st = stems(toks); phrases.push(st); aliases.push({ text: alias, phrase: st }); }
    }
    return { label: row[0], kind, phrases, caps, soft: SOFT.has(row[0].toLowerCase()), aliases };
  }).filter((e) => e.phrases.length + e.caps.length > 0);
}
export const SKILL_ENTRIES = compile(SKILLS, 'skill');
export const INDUSTRY_ENTRIES = compile(INDUSTRIES, 'industry');
export const DEGREE_ENTRIES = compile(DEGREES, 'degree');
export const isGenericDegree = (label: string): boolean => GENERIC_DEGREE.has(label.toLowerCase());

const capsRe = new Map<string, RegExp>();
export function countCaps(raw: string, token: string): number {
  let re = capsRe.get(token); if (!re) { re = new RegExp(`(?<![A-Za-z0-9])${escape(token)}(?![A-Za-z0-9])`, 'g'); capsRe.set(token, re); }
  return raw.match(re)?.length ?? 0;
}
/** How many times the entry (any of its wordings) appears in the text. */
export function countEntry(p: Prepared, e: { phrases: string[][]; caps: string[]; /** how far apart the words of a phrase may be (default 2) */ window?: number }): number {
  let n = 0;
  for (const ph of e.phrases) { if (!p.set.has(ph[0])) continue; n += countPhrase(p, ph, ph.length > 1 ? (e.window ?? 2) : 1); }
  for (const c of e.caps) n += countCaps(p.raw, c);
  return n;
}

/** The wording of an entry that the text uses most (so a JD that says "Kafka" is shown "Kafka", not the group name "data engineering"). */
export function bestAlias(p: Prepared, e: Entry): string {
  let best = e.label; let bestN = 0;
  for (const a of e.aliases) { const n = a.phrase ? (p.set.has(a.phrase[0]) ? countPhrase(p, a.phrase, a.phrase.length > 1 ? 2 : 1) : 0) : countCaps(p.raw, a.cap!); if (n > bestN) { bestN = n; best = a.text; } }
  return best;
}
