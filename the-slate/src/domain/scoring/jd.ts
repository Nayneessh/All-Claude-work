import { DEGREE_ENTRIES, INDUSTRY_ENTRIES, SKILL_ENTRIES, bestAlias, countEntry, isGenericDegree, type Entry, type Kind } from './match';
import { LADDER } from './vocab';
import { isStop, lines, normalise, prepare, pretty, stems, tokenize, type Prepared } from './text';
import { GENERIC_TERMS } from './glossary';
import { titleLevel } from '../titleLevel';

/** One thing the job description asks for. */
export interface JdTerm { label: string; kind: Kind; /** the entry it came from: neighbours of a family earn part credit */ family?: number; /** the entry's own name, to tell it from its neighbours */ entry?: string; phrases: string[][]; caps: string[]; /** how far apart the words of a phrase may be (default 2) */ window?: number; soft: boolean; /** how much the JD cares: 1 is an ordinary mention */ weight: number; must: boolean; nice: boolean; /** appears among the job's responsibilities */ resp: boolean; mentions: number; inTitle: boolean }
export interface JdProfile {
  title: string; skills: JdTerm[]; industries: JdTerm[]; degrees: JdTerm[];
  years: { min: number | null; max: number | null; text: string | null };
  level: number | null; words: number; prepared: Prepared;
}

export type Section = 'must' | 'resp' | 'nice' | 'about' | 'other';
/**
 * Which kind of section a heading opens. Read by the words in it, not by an exact list, so "Key responsibilities", "Required qualifications" and "About the role" all land right
 * ("About the role" describes the job and counts; "About us" is the company's own story and does not).
 */
export function headingKind(h: string): Section | null {
  const t = h.toLowerCase().replace(/[:：]\s*$/, '').trim();
  if (/\b(?:preferred|good to have|nice to have|desirable|bonus|added advantage|plus points?|would be (?:a )?plus|desired but not required|beneficial)\b/.test(t)) return 'nice';
  if (/^about (?:the )?(?:role|position|job|opportunity|assignment|mandate|vacancy)\b/.test(t)) return 'other';
  if (/^(?:about (?:us|the company|our company|the organi[sz]ation|the group|the business|[a-z&.]+(?: [a-z&.]+){0,2})|who we are|our company|company (?:profile|overview|background)|benefits|what we offer|perks|why join|equal opportunity|how to apply|diversity|our culture|our values|compensation|location and)$/.test(t)) return 'about';
  if (/responsib|\bduties\b|accountab|what you(?:'ll| will) do|role (?:and|&)|key results?|\bkras?\b|deliverable|day to day|\bscope\b|your role|^the role|job description|job summary|role summary|purpose of the role|key activities/.test(t)) return 'resp';
  if (/required|requirement|qualification|essential|must[- ]haves?|what you(?:'ll| will)? bring|looking for|who you are|you have|you are|candidate profile|ideal candidate|desired candidate|\bskills\b|competenc|eligib|person specification|about you|your profile|education|experience (?:and|&)|desired profile|profile required|minimum/.test(t)) return 'must';
  return null;
}
const NICE_LINE = /\b(preferred|good to have|nice to have|desirable|added advantage|is a plus|would be a plus|a plus|bonus|advantageous|not mandatory|not essential)\b/i;
const MUST_LINE = /\b(must|mandatory|essential|required|requirement|should have|need to have|necessarily|compulsory|minimum)\b/i;
const SECTION_WEIGHT: Record<Section, number> = { must: 1.6, resp: 1, other: 0.85, nice: 0.5, about: 0 };

/** Words that open a skill phrase but are not the skill ("strong experience in …"). */
const LEAD = new Set('strong good proven extensive deep solid sound hands on hands-on working practical thorough in-depth indepth demonstrated excellent prior significant relevant'.split(' '));
/** Where a captured phrase stops being the skill and starts being the rest of the sentence. */
const CUT = new Set(['is', 'are', 'essential', 'mandatory', 'required', 'preferred', 'desirable', 'plus', 'advantage', 'needed', 'with', 'at', 'least', 'years', 'year', 'yrs', 'role', 'roles', 'where', 'who', 'which', 'that', 'for', 'within', 'as', 'preferably', 'especially', 'including']);
const TOO_GENERIC = new Set(['finance', 'business', 'management', 'technical', 'industry', 'sector', 'domain', 'field', 'similar', 'areas', 'area', 'function', 'functions', 'organisation', 'organization', 'company', 'process', 'processes', 'systems', 'system']);
const ACRONYM_SKIP = new Set(['DC', 'AC', 'IEC', 'ISO', 'IEEE', 'EN', 'KW', 'KVA', 'MW', 'VDC', 'VAC', 'JD', 'CV', 'CTC', 'LLP', 'PVT', 'LTD', 'INR', 'USD', 'FAQ', 'KRA', 'KPI', 'KPIS', 'PDF', 'AM', 'PM', 'UK', 'US', 'UAE', 'EOE', 'MS', 'MR', 'MRS', 'DR', 'ALL', 'AND', 'THE', 'FOR', 'YOU', 'OUR', 'ASAP', 'FMCG', 'BFSI', 'NBFC', 'OEM', 'EPC', 'IT', 'HR', 'MBA', 'CA', 'CS', 'ICAI', 'PGDM', 'ESOP', 'ESOPS', 'LPA', 'CEO', 'CFO', 'COO', 'CTO', 'CHRO', 'CMO', 'CIO', 'GM', 'VP', 'SVP', 'AVP', 'DGM', 'AGM', 'MD', 'BU', 'USA', 'ISO']);

/** The title reader's bands expressed on the ladder the scoring uses (VP and Head/Director/GM sit side by side at 7; a Senior Manager is 5). */
const RANK_TO_LADDER: Record<number, number> = { 9: 9, 8: 8, 7: 7, 6: 7, 5: 6, 4: 5, 3: 4, 2: 3, 1: 2, 0: 1 };
export function levelOf(title: string): number | null {
  // the role part of the title decides ("Senior Manager - Head of Inverter Engineering" is a senior manager's job; "Project Manager - CHRO's Office" is not a CXO's)
  const tl = titleLevel(title); if (tl) return RANK_TO_LADDER[tl.rank];
  const t = normalise(title);
  for (const [re, lvl] of LADDER) if (re.test(t)) return lvl;
  return null;
}
/** The level written in the mandate's "hiring level" field (its labels are the user's own, so this only recognises the obvious ones). */
export function levelOfLabel(label: string | null | undefined): number | null {
  if (!label) return null; const t = label.toLowerCase();
  if (/\b(cxo|c-suite|c suite|md|managing director|bu head|business unit head|ceo)\b/.test(t)) return 9;
  if (/\b(president|svp|senior vice president)\b/.test(t)) return 8;
  if (/\b(vp|vice president|director|gm|general manager)\b/.test(t)) return 7;
  return levelOf(label);
}

function mentionsIn(p: Prepared, e: Entry): number { return countEntry(p, e); }

/** Names that belong to the hiring company or its group ("Syrma SGS Group"): they are not skills, whatever they look like. */
function entityWordsOf(jdText: string, company?: string | null): Set<string> {
  const out = new Set<string>(); const add = (x: string) => { for (const w of tokenize(normalise(x))) if (w.length >= 2) out.add(w); };
  if (company) add(company);
  for (const m of jdText.matchAll(/^\s*(?:entity|company|organi[sz]ation|employer|client|group|business unit)\s*[:\-–]\s*(.{2,80})$/gim)) add(m[1]);
  for (const m of jdText.matchAll(/\b([A-Z][A-Za-z&]+(?:\s+[A-Z][A-Za-z&]+){0,3})\s+(?:Group|Ltd\.?|Limited|Pvt\.?|Private|Inc\.?|LLP|Corp(?:oration)?|Technologies|Industries|Holdings|Enterprises)\b/g)) add(m[1]);
  return out;
}
const ENTITY_STOP = new Set(['the', 'and', 'for', 'our', 'role', 'about', 'with', 'senior', 'chief', 'head', 'engineering', 'engineer', 'power', 'data', 'design']);
export function analyseJd(jdText: string, mandateTitle: string, opts: { company?: string | null; /** a note or a comment, not a job description: no line of it is taken for the job title */ noTitle?: boolean } = {}): JdProfile {
  const prepared = prepare(jdText); const all = lines(jdText); const entity = entityWordsOf(jdText, opts.company); for (const w of ENTITY_STOP) entity.delete(w);
  // ---- the title: an explicit label, else the first short line, else the mandate's own title
  let title = ''; for (const l of all.slice(0, 12)) { const m = l.match(/^(?:job title|position|role|designation)\s*[:\-–]\s*(.{3,90})$/i); if (m) { title = m[1]; break; } }
  if (!title && !opts.noTitle && all[0] && all[0].length <= 90 && !/[.!?]$/.test(all[0])) title = all[0];
  if (!title && !opts.noTitle) title = mandateTitle;
  const titleP = prepare(`${title} ${mandateTitle}`);

  // ---- walk the JD line by line, tracking which section we are in
  interface L { text: string; p: Prepared; section: Section; nice: boolean; must: boolean }
  const rows: L[] = []; let section: Section = 'other';
  for (const raw of all) {
    const bare = raw.replace(/^[\s*•·▪■●○◦>\-–—\d.)]+/, '').replace(/[:：]\s*$/, '').trim();
    const isHeading = bare.length > 0 && bare.length <= 60 && (/[:：]\s*$/.test(raw) || bare.split(/\s+/).length <= 5 && !/[.;,]/.test(bare));
    if (isHeading) { const h = headingKind(bare); if (h) { section = h; continue; } }
    rows.push({ text: raw, p: prepare(raw), section, nice: NICE_LINE.test(raw) || section === 'nice', must: MUST_LINE.test(raw) || section === 'must' });
  }

  // ---- candidate terms: the vocabulary, "experience in …" phrases, and acronyms
  const found = new Map<string, JdTerm>();
  const upsert = (key: string, base: Omit<JdTerm, 'weight' | 'must' | 'nice' | 'resp' | 'mentions' | 'inTitle'>, row: L | null, inTitle: boolean, n: number, ignoreAbout = false) => {
    if (!row && !inTitle) return;
    const secW = row ? (ignoreAbout && row.section === 'about' ? 0.6 : SECTION_WEIGHT[row.section]) : 1;
    if (secW === 0 && !inTitle) return;
    const lineW = (row?.must ? 1.15 : 1) * (row?.nice ? 0.6 : 1) * (secW || 1); const cur = found.get(key);
    if (!cur) found.set(key, { ...base, weight: lineW + Math.min(1, 0.25 * (n - 1)), must: !!row?.must && !row.nice, nice: !!row?.nice && !row.must, resp: row?.section === 'resp', mentions: n, inTitle });
    else { cur.weight = Math.max(cur.weight, lineW) + Math.min(0.5, 0.25 * n); cur.mentions += n; cur.resp = cur.resp || row?.section === 'resp'; cur.must = cur.must || (!!row?.must && !row.nice); cur.nice = cur.nice && !!row?.nice && !row.must; cur.inTitle = cur.inTitle || inTitle; }
  };
  const scan = (entries: Entry[], ignoreAbout: boolean) => {
    for (const e of entries) {
      if (e.kind === 'degree' && isGenericDegree(e.label)) continue;
      const inTitle = countEntry(titleP, e) > 0 && e.kind === 'skill';
      let seen = false; const shown = () => pretty(bestAlias(prepared, e));
      for (const row of rows) {
        if (e.kind === 'industry' && row.section === 'resp') continue; // "manage relationships with banks" is not a request for banking experience
        const n = mentionsIn(row.p, e); if (n > 0) { seen = true; upsert(`${e.kind}:${e.label}`, { label: shown(), kind: e.kind, family: e.family, entry: e.label, phrases: e.phrases, caps: e.caps, soft: e.soft }, row, inTitle, n, ignoreAbout); }
      }
      if (!seen && inTitle) upsert(`${e.kind}:${e.label}`, { label: shown(), kind: e.kind, family: e.family, entry: e.label, phrases: e.phrases, caps: e.caps, soft: e.soft }, null, true, 1);
    }
  };
  scan(SKILL_ENTRIES, false); scan(INDUSTRY_ENTRIES, true); scan(DEGREE_ENTRIES, false);

  // "experience in X, Y and Z" — skills the vocabulary does not know
  const known = new Set<string>(); for (const e of SKILL_ENTRIES) for (const ph of e.phrases) known.add(ph.join(' '));
  const PHRASE = /(?:experience|expertise|knowledge|exposure|proficiency|proficient|background|skills?|understanding|command|hands[- ]on)\s+(?:in|of|with|on|across|using)\s+([^.;:()\n]{3,160})/gi;
  for (const row of rows) {
    if (row.section === 'about') continue;
    for (const m of normaliseKeepAmp(row.text).matchAll(PHRASE)) {
      for (const piece of m[1].split(/,|\band\b|\bor\b|&|\/|;/)) {
        const cut = tokenize(normalise(piece)); const stop = cut.findIndex((t) => CUT.has(t)); let toks = (stop >= 0 ? cut.slice(0, stop) : cut).filter((t) => !isStop(t) || ['p&l'].includes(t)); while (toks.length && LEAD.has(toks[0])) toks = toks.slice(1);
        if (toks.length === 0 || toks.length > 4 || toks.every((t) => GENERIC_TERMS.has(t) || isStop(t) || t === 'one') || toks.some((t) => entity.has(t)) || (toks.length === 1 && GENERIC_TERMS.has(toks[0])) || toks.some((t) => /^\d/.test(t)) || levelOf(toks.join(' ')) !== null || (toks.length === 1 && TOO_GENERIC.has(toks[0])) || toks.every((t) => t.length < 3 && !/^[a-z]\d|\d/.test(t))) continue;
        const st = stems(toks); const key = st.join(' '); if (known.has(key) || /^\d/.test(key)) continue;
        if ([...known].some((k) => k === key || (st.length === 1 && k.split(' ').includes(key)))) continue;
        { const joined = ` ${st.join(' ')} `; if ([...known].some((k) => k.includes(' ') && joined.includes(` ${k} `))) continue; } // a longer wording of a concept already found ("wide bandgap devices")
        upsert(`skill:${key}`, { label: toks.join(' '), kind: 'skill', phrases: [st], caps: [], soft: false }, row, false, 1);
        const t = found.get(`skill:${key}`); if (t) t.weight *= 0.85;
      }
    }
  }
  // acronyms the vocabulary does not know (SAP-like names, standards, systems)
  const knownCaps = new Set<string>(); for (const e of [...SKILL_ENTRIES, ...INDUSTRY_ENTRIES, ...DEGREE_ENTRIES]) for (const c of e.caps) knownCaps.add(c);
  const knownWords = new Set<string>(); for (const e of [...SKILL_ENTRIES, ...INDUSTRY_ENTRIES, ...DEGREE_ENTRIES]) for (const ph of e.phrases) if (ph.length === 1) knownWords.add(ph[0]);
  for (const row of rows) {
    if (row.section === 'about') continue;
    for (const m of row.text.matchAll(/(?<![A-Za-z0-9])([A-Z][A-Z0-9&]{1,5})(?![A-Za-z0-9a-z])/g)) {
      const a = m[1]; if (ACRONYM_SKIP.has(a) || knownCaps.has(a) || knownWords.has(a.toLowerCase()) || /^\d+$/.test(a) || entity.has(a.toLowerCase()) || /\b[A-Z][a-z]+\s$/.test(row.text.slice(Math.max(0, (m.index ?? 0) - 24), m.index ?? 0))) continue;
      const allCaps = row.text.replace(/[^A-Za-z]/g, '') === row.text.replace(/[^A-Za-z]/g, '').toUpperCase(); if (allCaps) continue; // a SHOUTED line is not a list of acronyms
      upsert(`skill:${a.toLowerCase()}`, { label: a, kind: 'skill', phrases: [[a.toLowerCase()]], caps: [a], soft: false }, row, false, 1);
      const t = found.get(`skill:${a.toLowerCase()}`); if (t) t.weight *= 0.85;
    }
  }

  const byWeight = (a: JdTerm, b: JdTerm) => b.weight - a.weight;
  const all3 = [...found.values()];
  const skills = all3.filter((t) => t.kind === 'skill').map((t) => (t.soft ? { ...t, weight: t.weight * 0.6 } : t)).sort(byWeight).slice(0, 30);
  const industries = all3.filter((t) => t.kind === 'industry').sort(byWeight).slice(0, 4);
  const degrees = all3.filter((t) => t.kind === 'degree').sort(byWeight).slice(0, 6);

  // ---- years of experience asked for
  let min: number | null = null; let max: number | null = null; let yText: string | null = null;
  for (const l of all) {
    if (!/\b(years?|yrs?)\b/i.test(l)) continue; const t = l.toLowerCase().replace(/[–—]/g, '-');
    if (!/experience|exp\b|background|career/.test(t)) continue;
    // every years figure in the line; the largest "total" one is the requirement ("18+ years … at least 5 years as CFO" asks for 18)
    for (const m of t.matchAll(/(\d{1,2})\s*(?:\+|plus)?\s*(?:-|to)\s*(\d{1,2})\s*(?:\+|plus)?\s*(?:years?|yrs?)/g)) { const lo = Number(m[1]); const hi = Number(m[2]); if (hi <= 50 && hi >= lo && (min === null || lo > min)) { min = lo; max = hi; yText = l; } }
    for (const m of t.matchAll(/(\d{1,2})\s*(?:\+|plus)?\s*(?:years?|yrs?)/g)) { const n = Number(m[1]); if (n > 0 && n <= 50 && (min === null || n > min) && !(t.slice(Math.max(0, (m.index ?? 0) - 12), m.index ?? 0).match(/\d\s*(?:-|to)\s*$/))) { min = n; max = null; yText = l; } }
  }
  return { title, skills, industries, degrees, years: { min, max, text: yText }, level: levelOf(title) ?? levelOf(mandateTitle), words: prepared.words, prepared };
}

/** Like normalise() but keeps "&" and dashes between letters out of the way — used only to read "experience in A & B" phrases. */
function normaliseKeepAmp(s: string): string { return s.toLowerCase(); }
