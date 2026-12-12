import { DEGREES, INDUSTRIES, SKILLS, SOFT } from './vocab';
import { MORE_INDUSTRIES, MORE_SKILLS, type Row } from './glossary';
import { countPhrase, normalise, stems, tokenize, type Prepared } from './text';

export type Kind = 'skill' | 'industry' | 'degree';
/** One thing a job description can ask for, in a form that can be searched for in a CV. */
export interface Entry { label: string; kind: Kind; /** the glossary line it sits on: concepts of one family are neighbours */ family?: number; /** stemmed word sequences that all mean this thing */ phrases: string[][]; /** very short aliases ("IT", "AI", "CA") — only counted when written in capitals */ caps: string[]; soft: boolean; /** each wording as written, with how it is searched — so the score can show the word the job description used */ aliases: { text: string; phrase?: string[]; cap?: string }[] }

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const GENERIC_DEGREE = new Set(['diploma', 'post graduate', 'postgraduate', 'graduate', 'bachelor', 'bachelors', 'master', 'masters']);

/** The glossary's rows are merged into the base rows: a concept that is already there gains the new wordings, a new one is added. */
function merge(base: string[][], more: Row[]): Row[] {
  // a glossary concept joins a base concept only when they have the same NAME; otherwise it stands on its own (the base lists lump tools into broad groups, and the glossary keeps them apart)
  const rows: Row[] = base.map((r) => [...r]); const key = (a: string) => a.replace(/^\^/, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); const name = (r: string[]) => key(r.find((a) => !a.startsWith('^')) ?? r[0]);
  const at = new Map<string, number>(); rows.forEach((r, i) => at.set(name(r), i));
  for (const r of more) {
    const hit = at.get(name(r));
    if (hit !== undefined) { const have = new Set(rows[hit].map(key)); for (const a of r) if (!have.has(key(a))) rows[hit].push(a); if (rows[hit].fam === undefined) rows[hit].fam = r.fam; } else { const nr: Row = [...r]; nr.fam = r.fam; rows.push(nr); at.set(name(r), rows.length - 1); }
  }
  return rows;
}

function compile(rows: Row[], kind: Kind): Entry[] {
  return rows.map((row) => {
    const phrases: string[][] = []; const caps: string[] = []; const aliases: Entry['aliases'] = [];
    for (const raw of row) {
      const forceCaps = raw.startsWith('^'); const alias = forceCaps ? raw.slice(1) : raw; // "^UPS": counts only when written in capitals
      const toks = tokenize(normalise(alias)); if (toks.length === 0) continue;
      if (toks.length === 1 && (forceCaps || toks[0].length <= 2)) { caps.push(toks[0].toUpperCase()); aliases.push({ text: alias, cap: toks[0].toUpperCase() }); } else { const st = stems(toks); phrases.push(st); aliases.push({ text: alias, phrase: st }); }
    }
    const label = row.find((a) => !a.startsWith('^')) ?? row[0].slice(1);
    return { label, kind, family: row.fam, phrases, caps, soft: SOFT.has(label.toLowerCase()), aliases };
  }).filter((e) => e.phrases.length + e.caps.length > 0);
}
export const SKILL_ENTRIES = compile(merge(SKILLS, MORE_SKILLS), 'skill');
const FAMILIES = new Map<number, Entry[]>(); for (const e of SKILL_ENTRIES) if (e.family !== undefined) FAMILIES.set(e.family, [...(FAMILIES.get(e.family) ?? []), e]);
/** How many OTHER concepts of the same family the text shows — a CV that has built rectifiers, UPS and SMPS has worked in power electronics even if it never says so. */
export function neighboursIn(p: Prepared, family: number | undefined, self: string): number { if (family === undefined) return 0; return (FAMILIES.get(family) ?? []).filter((e) => e.label !== self && countEntry(p, e) > 0).length; }
export const INDUSTRY_ENTRIES = compile(merge(INDUSTRIES, MORE_INDUSTRIES), 'industry');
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

/** The other ways a concept is written ("data centre" → data center, datacenter), for a search that should find all of them. */
export function aliasesOf(kind: Kind, label: string): string[] {
  const list = kind === 'industry' ? INDUSTRY_ENTRIES : kind === 'degree' ? DEGREE_ENTRIES : SKILL_ENTRIES;
  const e = list.find((x) => x.label === label); return e ? e.aliases.map((a) => a.text).filter((a) => a.toLowerCase() !== label.toLowerCase()) : [];
}

/** Is this wording one of the concepts the screening knows ("UPS", "rectifier")? Used to keep a skill from being taken for a company. */
export function isConceptWording(text: string): boolean {
  const k = (a: string) => a.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); const t = k(text); if (!t) return false;
  return SKILL_ENTRIES.some((e) => e.aliases.some((a) => k(a.text) === t)) || INDUSTRY_ENTRIES.some((e) => e.aliases.some((a) => k(a.text) === t));
}
