import { DEGREE_ENTRIES, INDUSTRY_ENTRIES, SKILL_ENTRIES, bestAlias, countEntry, isGenericDegree } from './scoring/match';
import { isStop, lines as splitLines, normalise, prepare, pretty, stems, tokenize } from './scoring/text';
import { citiesIn } from './cv/places';
import { isKnownCompany } from './cv/companies';
import { sameCompany } from './cv/experience';

/**
 * Probable search keywords for a mandate, read from the job description, the mandate's own title / location, the hiring manager's extra
 * criteria and the recruiter's comments. Pure and deterministic — nothing leaves the device, nothing is invented: every keyword is either
 * a word the text uses, a well-known spelling of a title the text uses, or a city / employer the text names.
 */
export type KwGroup = 'title' | 'skill' | 'industry' | 'degree' | 'employer' | 'place';
export type KwFrom = 'title' | 'jd' | 'criteria' | 'comment';
export type KwStrength = 'must' | 'core' | 'nice';
export interface Keyword { text: string; group: KwGroup; from: KwFrom; strength: KwStrength; /** why it was suggested, in a few words (shown on hover) */ why: string }
export interface KeywordInput {
  title: string; location?: string | null; company?: string | null; jdText?: string | null;
  comments?: string[]; criteria?: { text: string; importance: string }[];
}
export interface KeywordSet { titles: Keyword[]; skills: Keyword[]; industries: Keyword[]; degrees: Keyword[]; employers: Keyword[]; places: Keyword[]; avoid: Keyword[]; /** how many comments were read */ commentsRead: number; hasJd: boolean }

const MAX = { titles: 8, skills: 14, industries: 4, degrees: 3, employers: 8, places: 5, avoid: 8 };
/** Short capitals that appear in recruiters' notes but are not skills. */
const NOISE = new Set(['HM', 'SPOC', 'ASAP', 'FYI', 'NP', 'TAT', 'LWD', 'ECTC', 'CCTC', 'CTC', 'JD', 'CV', 'EOD', 'TBD', 'OK', 'PM', 'AM', 'FTE', 'CEO\'S', 'MD\'S', 'RM', 'TA', 'POC', 'BD', 'ETA']);
const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s\-–—:;,.]+|[\s\-–—:;,.]+$/g, '').trim();
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9&]+/g, ' ').trim();

// ------------------------------------------------------------------------------------------------ titles
interface Form { re: RegExp; forms: string[] }
/** Spellings of one seniority, and the titles that sit beside it. Level groups follow the scoring ladder. */
const SAME: Form[] = [
  { re: /^(?:vice president|vp)$/i, forms: ['Vice President', 'VP'] }, { re: /^(?:assistant vice president|associate vice president|avp)$/i, forms: ['Assistant Vice President', 'AVP'] },
  { re: /^(?:senior vice president|svp)$/i, forms: ['Senior Vice President', 'SVP'] }, { re: /^(?:general manager|gm)$/i, forms: ['General Manager', 'GM'] },
  { re: /^(?:deputy general manager|dgm)$/i, forms: ['Deputy General Manager', 'DGM'] }, { re: /^(?:assistant general manager|agm)$/i, forms: ['Assistant General Manager', 'AGM'] },
  { re: /^(?:senior manager|sr\.? manager)$/i, forms: ['Senior Manager', 'Sr Manager'] }, { re: /^head(?: of)?$/i, forms: ['Head', 'Head of'] },
];
const PEERS: Record<string, string[]> = {
  '7': ['Vice President', 'Head', 'Director'], '6': ['Assistant Vice President', 'Deputy General Manager', 'Associate Director'],
  '5': ['Senior Manager', 'Assistant General Manager'], '8': ['Senior Vice President', 'Senior Director'],
};
const LEVEL_OF_FORM: [RegExp, string][] = [
  [/^(?:vice president|vp|head(?: of)?|director|general manager|gm)$/i, '7'], [/^(?:assistant vice president|associate vice president|avp|deputy general manager|dgm|associate director)$/i, '6'],
  [/^(?:senior manager|sr\.? manager|assistant general manager|agm)$/i, '5'], [/^(?:senior vice president|svp|senior director)$/i, '8'],
];
const LEAD_LEVEL = /^(senior vice president|svp|assistant vice president|associate vice president|avp|vice president|vp|deputy general manager|dgm|assistant general manager|agm|general manager|gm|senior director|associate director|director|head of|head|senior manager|sr\.? manager)\b[\s,:|/\-–—]*(?:of\s+)?(.+)$/i;
const TRAIL_LEVEL = /^(.+?)[\s,|/\-–—]+(vice president|vp|head|director|general manager|gm)$/i;
const FUNCTIONS: string[][] = [
  ['Procurement', 'Purchase', 'Sourcing'], ['Supply Chain', 'SCM', 'Logistics'], ['HR', 'Human Resources', 'People'], ['Talent Acquisition', 'Recruitment'],
  ['Sales', 'Business Development'], ['IT', 'Information Technology'], ['Manufacturing', 'Operations'], ['Finance', 'Finance & Accounts'],
];
const OFFICER: [RegExp, string[]][] = [
  [/^(?:cfo|chief financial officer)$/i, ['CFO', 'Chief Financial Officer']], [/^(?:chro|chief human resources? officer|chief people officer)$/i, ['CHRO', 'Chief Human Resources Officer', 'Chief People Officer']],
  [/^(?:cto|chief technology officer)$/i, ['CTO', 'Chief Technology Officer']], [/^(?:cio|chief information officer)$/i, ['CIO', 'Chief Information Officer']],
  [/^(?:coo|chief operating officer|chief operations officer)$/i, ['COO', 'Chief Operating Officer']], [/^(?:cmo|chief marketing officer)$/i, ['CMO', 'Chief Marketing Officer']],
  [/^(?:cpo|chief procurement officer)$/i, ['CPO', 'Chief Procurement Officer']],
];

/** The role as written, then its usual spellings and (a little further down the list) titles of the same level. */
export function titleVariants(raw: string): string[] {
  const title = clean(raw.replace(/\([^)]*\)/g, ' ')); if (!title) return [];
  const out: string[] = [clean(raw)];
  const add = (s: string) => { const t = clean(s); if (t && !out.some((o) => key(o) === key(t))) out.push(t); };
  for (const [re, forms] of OFFICER) if (re.test(title)) { forms.forEach(add); return out.slice(0, MAX.titles); }
  let level = '', fn = '';
  const lead = title.match(LEAD_LEVEL); const trail = !lead ? title.match(TRAIL_LEVEL) : null;
  if (lead) { level = lead[1]; fn = lead[2]; } else if (trail) { level = trail[2]; fn = trail[1]; }
  if (!level) { const sr = title.match(/^(?:senior|sr\.?)\s+(.{3,60})$/i); if (sr) { add(`Sr ${sr[1]}`); add(`Senior ${sr[1]}`); add(sr[1]); return out.slice(0, MAX.titles); } }
  fn = clean(fn); if (!level || !fn || fn.split(/\s+/).length > 5) return out.slice(0, MAX.titles);
  const same = SAME.find((s) => s.re.test(level))?.forms ?? [level.replace(/^./, (c) => c.toUpperCase())];
  const group = PEERS[LEVEL_OF_FORM.find(([re]) => re.test(level))?.[1] ?? ''] ?? [];
  const fns = [fn]; const hit = FUNCTIONS.find((g) => g.some((x) => key(x) === key(fn)));
  if (hit) for (const x of hit) if (key(x) !== key(fn)) fns.push(x);
  for (const l of same.slice(0, 3)) add(`${l} ${fn}`);                       // the same level, spelled the other ways
  for (const l of group.filter((x) => x !== 'General Manager').slice(0, 4)) add(`${l} ${fn}`); // neighbouring titles of the same level
  for (const f of fns.slice(1, 3)) add(`${same[0]} ${f}`);                  // the function under its other names
  return out.slice(0, MAX.titles);
}

// ------------------------------------------------------------------------------------------------ comments
/** A sentence of a comment says what to avoid, what is optional, or what is wanted. */
const AVOID = /\b(?:avoid|exclude|excluding|rule[sd]? out|don'?t want|do not want|not looking for|not interested in|reject(?:ed|s)? (?:anyone|candidates?)|no one from|nobody from|not from|should not be from|shouldn'?t be from|non[- ]?compete|conflict)\b/i;
const OPTIONAL = /\b(?:not (?:mandatory|essential|required|necessary|a must)|optional|nice to have|good to have|preferred|desirable|plus|advantage|bonus)\b/i;
const MUSTY = /\b(?:must|mandatory|essential|only|compulsory|strictly|needs? to|has to|should have)\b/i;
const NEGATED = /\b(?:no|not|never|without|none)\b/i;
export function sentencesOf(text: string): string[] { return text.split(/(?<=[.!?;])\s+|\n+/).map((s) => s.replace(/^[\s*•·▪\-–—\d.)]+/, '').trim()).filter((s) => s.length > 2); }

// ------------------------------------------------------------------------------------------------ employers
/** Well-known employers named in a text, in the words the text uses. A run of Capitalised Words is searched from every start for the longest known name. */
export function employersIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\b[A-Z][A-Za-z0-9&'’-]*(?:\s+(?:&\s+)?[A-Z][A-Za-z0-9&'’-]*){0,4}/g)) {
    const w = m[0].split(/\s+/); let i = 0;
    while (i < w.length) {
      let took = 0; for (let n = Math.min(4, w.length - i); n >= 1; n--) { const cand = w.slice(i, i + n).join(' ').replace(/[.,]$/, ''); if (isKnownCompany(cand)) { if (!out.some((o) => key(o) === key(cand))) out.push(cand); took = n; break; } }
      i += took || 1;
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ reading a text for terms
interface Hit { text: string; group: KwGroup; strength: KwStrength }
const H_ABOUT = /^(?:about (?:us|the company|the organi[sz]ation|our company|[a-z&\s]{2,30})|who we are|our company|company (?:profile|overview)|benefits|what we offer|perks|why join|equal opportunity|how to apply|diversity)\b/i;
const H_NICE = /^(?:preferred|good to have|nice to have|desirable|bonus|added advantage|plus points?)\b/i;
const H_MUST = /^(?:requirements?|qualifications?|skills?(?: required| and experience| & experience)?|key skills|required skills|must haves?|essentials?|what you(?:'ll| will)? bring|what we(?:'re| are) looking for|who you are|you have)\b/i;
const H_ANY = /^(?:key )?(?:responsibilit|duties|accountabilit|deliverables|scope|the role|your role|role (?:and|&) responsibilit|what you(?:'ll| will) do|job (?:description|summary)|role summary)/i;
const VERB = /\b(?:lead(?:ing)?|own(?:ing)?|drive|driving|manage|managing|build(?:ing)?|develop(?:ing)?|implement(?:ing)?|oversee(?:ing)?|handle|handling|spearhead(?:ing)?|establish(?:ing)?|run(?:ning)?|deliver(?:ing)?|design(?:ing)?|execut(?:e|ing)|negotiat(?:e|ing)|streamlin(?:e|ing)|optimi[sz](?:e|ing)|defin(?:e|ing)|formulat(?:e|ing)|champion(?:ing)?|creat(?:e|ing)|strengthen(?:ing)?|improv(?:e|ing)|plan(?:ning)?|responsible for|accountable for|set(?:ting)? up|experience (?:in|of|with)|expertise (?:in|of|with)|knowledge of|exposure to|proficiency in|background in|hands[- ]on (?:in|with)|skilled in|understanding of|command (?:of|over)|worked (?:on|with|in)|familiar(?:ity)? with|handled|handling|exposure (?:in|to)|knows?|good at)\s+/gi;
const PREP = /\s+(?:for|across|in|to|with|of|at|through|using|from|by|on|within|into|that|which|while|as|so|who|where|when|such|like|including|especially|particularly|based|related|oriented|driven)\s+/i;
const LEADWORDS = new Set('the our an a all overall end-to-end end to strong good proven extensive deep solid sound hands-on hands on working practical thorough in-depth demonstrated excellent prior significant relevant key core day-to-day day to day complete full entire new existing various multiple company business wide global regional'.split(' '));
const GENERIC1 = new Set('team teams people organisation organization business function functions strategy strategic project projects initiative initiatives process processes operations operation stakeholders stakeholder vendors vendor customers customer company companies results performance policy policies systems system budget budgets plant plants goals objectives targets growth culture quality department departments environment standards best practices practice management leadership'.split(' '));
const ACRO_SKIP = new Set(['CFO', 'CEO', 'CTO', 'COO', 'CIO', 'CHRO', 'CMO', 'CPO', 'VP', 'SVP', 'AVP', 'GM', 'DGM', 'AGM', 'MD', 'HOD', 'AS', 'IS', 'IT\'S', 'OR', 'IN', 'ON', 'AT', 'TO', 'OF', 'NO', 'SO', 'WE', 'THE', 'AND', 'FOR', 'YOU', 'ALL', 'USA', 'UK', 'US', 'UAE', 'INR', 'USD', 'LPA', 'PDF', 'EOE', 'MR', 'MRS', 'MS', 'DR', 'IST', 'PST', 'GST', 'VAT', 'KPI', 'KPIS', 'KRA', 'LLP', 'PVT', 'LTD', 'INC', 'EXP', 'MIN', 'MAX', 'ETC', 'ASAP', 'WFH', 'WFO', 'HRBP', 'MBA', 'PGDM', 'BE', 'BTECH', 'MTECH', 'CA', 'CFA', 'CMA']);
const DEGREE_SHOW: Record<string, string> = { btech: 'B.Tech', mtech: 'M.Tech', be: 'B.E.', me: 'M.E.', mba: 'MBA', pgdm: 'PGDM', ca: 'CA', cma: 'CMA', cfa: 'CFA', icwa: 'ICWA', bcom: 'B.Com', mcom: 'M.Com', bsc: 'B.Sc', msc: 'M.Sc' };
const DEGREEISH = /\b(?:b\.?\s?e|b\.?\s?tech|m\.?\s?tech|mba|pgdm|degree|graduate|bachelor|master|diploma|qualification)\b/i;


const TWO = new Set(['HR', 'IT', 'AI', 'ML', 'BI', 'QA', 'QC', 'PR', 'UX', 'UI', 'BD', 'SQ', 'R&D']);
let aliasSet: Set<string> | null = null;
/** Every wording the scoring vocabulary knows, lower-cased — a capital word that is one of these is handled by the vocabulary, not mined. */
function vocabAliases(): Set<string> { if (!aliasSet) { aliasSet = new Set(); for (const e of [...SKILL_ENTRIES, ...INDUSTRY_ENTRIES, ...DEGREE_ENTRIES]) for (const a of e.aliases) aliasSet.add(a.text.toLowerCase()); } return aliasSet; }
const NOT_TOOLS = new Set('the a an our this that these those we you your i it its is are as and or in on at to of for from with by india indian english hindi hybrid remote onsite office full part time monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december lpa inr usd ctc strong good excellent experience knowledge'.split(' '));
/** Tools and systems named in a list: "using Spark, Kafka and Airflow", "AWS (S3, Glue, Redshift)", "in Tableau or Power BI". */
function mineTools(line: string): string[] {
  const out: string[] = []; const item = (x: string) => { const t = x.replace(/^[\s(]+|[\s).,;:]+$/g, '').trim(); if (t.length < 2 || t.length > 24 || !/^[A-Z]/.test(t) || NOT_TOOLS.has(t.toLowerCase()) || t.split(/\s+/).every((w) => NOT_TOOLS.has(w.toLowerCase())) || citiesIn(t).length || isKnownCompany(t) || /^\d/.test(t)) return; if (!out.some((o) => key(o) === key(t))) out.push(t); };
  const CAP = '[A-Z][A-Za-z0-9+#.]*(?:\\s[A-Z][A-Za-z0-9+#.]*)?';
  for (const m of line.matchAll(new RegExp(`\\b(?:using|with|via|through|on|in|such as|like|including|e\\.g\\.?|stack|tools?|technologies)\\s*:?\\s+(${CAP}(?:\\s*(?:,|/|\\bor\\b|\\band\\b|&)\\s*${CAP})*)`, 'g'))) for (const x of m[1].split(/\s*(?:,|\/|\bor\b|\band\b|&)\s*/)) item(x);
  for (const m of line.matchAll(/\(([^()]{3,80})\)/g)) { const parts = m[1].split(/\s*,\s*/); if (parts.length >= 2 && parts.every((x) => /^[A-Z][A-Za-z0-9+#.]*(?:\s[A-Z][A-Za-z0-9+#.]*)?$/.test(x.trim()))) parts.forEach(item); }
  return out;
}

/** "negotiation of long-term agreements" → "negotiation"; "strategic sourcing and category management" → two phrases. */
function minePhrases(line: string, single = false): string[] {
  const out: string[] = []; const found = [...line.matchAll(VERB)]; if (!found.length) return out;
  const m = found[0]; const rest = line.slice((m.index ?? 0) + m[0].length).replace(/\([^)]*\)/g, ' ').split(/[.;:]/)[0];
  for (const piece of rest.split(/,|\band\b|&|\s\/\s|\bor\b/i)) {
    const cut = piece.split(PREP)[0]; const toks = tokenize(normalise(cut)).filter((t) => !/^\d+$/.test(t));
    while (toks.length && (LEADWORDS.has(toks[0]) || isStop(toks[0]))) toks.shift(); while (toks.length && isStop(toks[toks.length - 1])) toks.pop();
    if (toks.some((t) => /^\d/.test(t))) continue;
    if (single && toks.length === 1 && toks[0].length >= 5 && !GENERIC1.has(toks[0]) && !isStop(toks[0])) { out.push(toks[0]); continue; }
    if (toks.length < 2 || toks.length > 3 || toks.every((t) => isStop(t) || GENERIC1.has(t)) || toks.some((t) => t.length < 2) || toks.join(' ').length < 6) continue;
    if (toks.length === 2 && GENERIC1.has(toks[1]) && toks[1] !== 'management') continue; // "operational excellence" stays, "vendor team" does not
    out.push(toks.join(' '));
  }
  return out;
}

/** Everything a text asks for, line by line. `fixed` forces one strength (a criterion or a comment sentence already classified). */
function mine(text: string, fixed?: KwStrength, vocabOnly = false): Hit[] {
  const hits: Hit[] = []; let section: 'other' | 'must' | 'nice' | 'about' = 'other';
  for (const raw of splitLines(text)) {
    const bare = raw.replace(/^[\s*•·▪■●○◦>\-–—\d.)]+/, '').replace(/[:：]\s*$/, '').trim(); if (!bare) continue;
    const heading = bare.length <= 60 && (/[:：]\s*$/.test(raw) || (bare.split(/\s+/).length <= 5 && !/[.;,]/.test(bare)));
    if (heading && !fixed) { if (H_ABOUT.test(bare)) { section = 'about'; continue; } if (H_NICE.test(bare)) { section = 'nice'; continue; } if (H_MUST.test(bare)) { section = 'must'; continue; } if (H_ANY.test(bare)) { section = 'other'; continue; } }
    if (section === 'about' && !fixed) continue;
    const strength: KwStrength = fixed ?? (OPTIONAL.test(raw) || section === 'nice' ? 'nice' : MUSTY.test(raw) || section === 'must' ? 'must' : 'core');
    const lineStart = hits.length; const p = prepare(raw); const degreeLine = DEGREEISH.test(raw);
    for (const e of SKILL_ENTRIES) if (!e.soft && countEntry(p, e) > 0) hits.push({ text: pretty(bestAlias(p, e)), group: 'skill', strength });
    if (!degreeLine && !vocabOnly) for (const e of INDUSTRY_ENTRIES) if (countEntry(p, e) > 0) hits.push({ text: pretty(bestAlias(p, e)), group: 'industry', strength });
    if (!vocabOnly) for (const e of DEGREE_ENTRIES) if (!isGenericDegree(e.label) && countEntry(p, e) > 0) { const lab = pretty(bestAlias(p, e)); hits.push({ text: DEGREE_SHOW[lab.toLowerCase()] ?? lab, group: 'degree', strength: strength === 'must' ? 'must' : 'nice' }); }
    if (vocabOnly) continue;
    for (const ph of minePhrases(raw, !!fixed)) hits.push({ text: pretty(ph), group: /\b(?:industry|industries|sector|sectors)$/.test(ph) ? 'industry' : 'skill', strength });
    if (!degreeLine) for (const t of mineTools(raw)) hits.push({ text: t, group: 'skill', strength });
    if (raw.replace(/[^A-Za-z]/g, '') !== raw.replace(/[^A-Za-z]/g, '').toUpperCase())
      for (const a of raw.matchAll(/(?<![A-Za-z0-9])([A-Z][A-Z0-9&/]{1,7})(?![A-Za-z0-9a-z])/g)) { const w = a[1]; if (!ACRO_SKIP.has(w) && !NOISE.has(w) && !/^\d+$/.test(w) && !(w.length === 2 && !TWO.has(w)) && !vocabAliases().has(w.toLowerCase())) hits.push({ text: w, group: 'skill', strength }); }
    // within one line: an industry word that is part of a skill ("Power" in "Power BI"), and an acronym that is part of a longer hit ("BI" in "Power BI"), are not separate keywords
    const mine1 = hits.slice(lineStart); const words = (t: string) => ` ${stems(tokenize(normalise(t))).join(' ')} `;
    for (let i = hits.length - 1; i >= lineStart; i--) {
      const h = hits[i]; const others = mine1.filter((o) => o !== h && key(o.text) !== key(h.text));
      if ((h.group === 'industry' && others.some((o) => o.group === 'skill' && words(o.text).includes(words(h.text)))) || (h.group === 'skill' && !/\s/.test(h.text) && others.some((o) => o.group === 'skill' && /\s/.test(o.text) && words(o.text).includes(words(h.text)))) || (h.group === 'skill' && /^[A-Z0-9&/]{2,8}$/.test(h.text) && others.some((o) => o.text.length > h.text.length && words(o.text).includes(words(h.text))))) hits.splice(i, 1);
    }
  }
  return hits;
}

// ------------------------------------------------------------------------------------------------ the suggester
export function suggestKeywords(input: KeywordInput): KeywordSet {
  const comments = (input.comments ?? []).map((c) => c.trim()).filter(Boolean);
  const jd = (input.jdText ?? '').trim(); const hasJd = jd.length >= 40;
  const all = new Map<string, Keyword & { n: number; at: number }>(); const avoid = new Map<string, Keyword & { n: number; at: number }>();
  const rank: Record<KwStrength, number> = { must: 0, core: 1, nice: 2 }; let seq = 0;
  const put = (m: typeof all, k: Keyword) => {
    const id = m === avoid ? key(k.text) : `${k.group}:${key(k.text)}`; const cur = m.get(id);
    if (!cur) m.set(id, { ...k, n: 1, at: seq++ });
    else { cur.n++; if (rank[k.strength] < rank[cur.strength]) { cur.strength = k.strength; cur.why = k.why; if (cur.from !== 'jd') cur.from = k.from; } }
  };
  const WHY: Record<KwFrom, (h: Hit) => string> = {
    title: () => 'In the job title', criteria: () => 'From the hiring manager’s criteria', comment: () => 'From your comments',
    jd: (h) => (h.strength === 'must' ? 'Asked for as essential in the job description' : h.strength === 'nice' ? 'Marked as a plus in the job description' : 'Mentioned in the job description'),
  };
  const readText = (text: string, from: KwFrom, strength?: KwStrength, vocabOnly = false) => { for (const h of mine(text, strength, vocabOnly)) if (h.text.length >= 2 && !NOISE.has(h.text.toUpperCase())) put(all, { text: h.text, group: h.group, from, strength: h.strength, why: WHY[from](h) }); };

  // 1. titles: the mandate's own title first (and what it says), then the job description's heading if it is a different, title-like line
  const titles = titleVariants(input.title);
  const jdFirst = hasJd ? splitLines(jd)[0] ?? '' : ''; const jdTitle = (jdFirst.match(/^(?:job title|position|role|designation)\s*[:\-–]\s*(.{3,90})$/i)?.[1] ?? (jdFirst.length <= 70 && jdFirst.split(/\s+/).length <= 8 && !/[.:;!?]$/.test(jdFirst) && LEAD_LEVEL.test(jdFirst) ? jdFirst : '')).trim();
  if (jdTitle && key(jdTitle) !== key(input.title)) for (const v of titleVariants(jdTitle).slice(0, 3)) if (!titles.some((t) => key(t) === key(v))) titles.push(v);
  titles.slice(0, MAX.titles).forEach((t, i) => put(all, { text: t, group: 'title', from: 'title', strength: i === 0 ? 'must' : 'core', why: i === 0 ? 'The role as titled' : 'Another way this role is titled' }));
  readText(input.title.replace(/\([^)]*\)/g, ' '), 'title', 'must', true); // what the title itself says ("Procurement")

  // 2. the job description
  if (hasJd) readText(jd, 'jd');

  // 3. the hiring manager's extra criteria (each one is a deliberate ask)
  for (const c of input.criteria ?? []) {
    const text = clean(c.text); if (!text) continue; const strength: KwStrength = c.importance === 'must' ? 'must' : c.importance === 'nice' ? 'nice' : 'core';
    const before = all.size; readText(text, 'criteria', strength);
    if (all.size === before && text.split(/\s+/).length <= 5 && !/[.!?;]/.test(text) && !AVOID.test(text)) put(all, { text, group: 'skill', from: 'criteria', strength, why: 'From the hiring manager’s criteria' });
  }

  // 4. comments, sentence by sentence — what to look for, what is only a plus, and what to avoid
  const wanted: string[] = []; const optional: string[] = []; const musts: string[] = []; const avoidS: string[] = [];
  for (const c of comments) for (const s of sentencesOf(c)) {
    if (AVOID.test(s)) avoidS.push(s); else if (OPTIONAL.test(s)) optional.push(s); else if (NEGATED.test(s)) continue; else if (MUSTY.test(s)) musts.push(s); else wanted.push(s);
  }
  if (musts.length) readText(musts.join('\n'), 'comment', 'must');
  if (wanted.length) readText(wanted.join('\n'), 'comment', 'core');
  if (optional.length) readText(optional.join('\n'), 'comment', 'nice');
  const avoidText = avoidS.join('\n');
  for (const h of mine(avoidText, 'core')) if (h.group !== 'degree' && !NOISE.has(h.text.toUpperCase())) put(avoid, { text: h.text, group: h.group, from: 'comment', strength: 'core', why: 'You noted to avoid this' });

  // 5. employers: named in a comment or criterion (never the hiring company itself); named in an avoid-sentence → avoid
  const own = (input.company ?? '').trim();
  const notOwn = (e: string) => !own || !sameCompany(e, own);
  const fromComments = [...musts, ...wanted, ...optional].join('\n'); const fromCriteria = (input.criteria ?? []).map((c) => c.text).join('\n');
  for (const e of employersIn(`${fromComments}\n${fromCriteria}`)) if (notOwn(e)) put(all, { text: e, group: 'employer', from: 'comment', strength: 'core', why: 'A company you named' });
  for (const e of employersIn(avoidText)) put(avoid, { text: e, group: 'employer', from: 'comment', strength: 'core', why: 'A company you noted to avoid' });
  if (hasJd) for (const s of sentencesOf(jd)) if (/\b(?:such as|like|e\.g\.?|including|preferably from|ideally from|from companies|background (?:in|from)|candidates from)\b/i.test(s)) for (const e of employersIn(s)) if (notOwn(e)) put(all, { text: e, group: 'employer', from: 'jd', strength: 'core', why: 'A company the job description points to' });

  // 6. places: the mandate's location, then any named in comments; if there is none at all, the JD's
  const places: string[] = []; const addPlace = (c: string, why: string, from: KwFrom) => { if (!places.includes(c)) { places.push(c); put(all, { text: c, group: 'place', from, strength: from === 'title' ? 'must' : 'core', why }); } };
  for (const c of citiesIn(input.location ?? '')) addPlace(c, 'The mandate’s location', 'title');
  for (const c of citiesIn(fromComments)) addPlace(c, 'A place you mentioned', 'comment');
  if (!places.length && hasJd) for (const c of citiesIn(jd).slice(0, 2)) addPlace(c, 'The location in the job description', 'jd');
  const avoidPlaces = new Set(citiesIn(avoidText)); const skipPlace = (k: Keyword) => k.group === 'place' && avoidPlaces.has(k.text);

  // a skill found only in "industry" wording, or twice under two groups, is listed once; a skill that is also the title's function is not repeated as a "skill"
  const industryKeys = new Set([...all.values()].filter((k) => k.group === 'industry').map((k) => key(k.text.replace(/\s+(?:industry|industries|sector)$/i, ''))));
  for (const [id, k] of all) if (k.group === 'skill' && industryKeys.has(key(k.text.replace(/\s+(?:industry|industries|sector)$/i, '')))) all.delete(id);
  for (const [id, k] of all) if (k.group === 'industry' && /\s(?:industry|industries|sector)$/i.test(k.text)) { const t = k.text.replace(/\s+(?:industry|industries|sector)$/i, ''); all.delete(id); put(all, { ...k, text: pretty(t.toLowerCase()) }); }

  // "financial planning" next to "financial planning and analysis": the longer one says it
  const skillKeys = [...all.entries()].filter(([, k]) => k.group === 'skill').map(([id, k]) => ({ id, k: ` ${key(k.text)} ` }));
  for (const a of skillKeys) if (a.k.trim().split(' ').length >= 2 && skillKeys.some((b) => b !== a && b.k.length > a.k.length && b.k.includes(a.k))) all.delete(a.id);

  // order: must → core → nice, then the ones the text says most, then the order they were found in
  const by = (g: KwGroup, max: number): Keyword[] => [...all.values()].filter((k) => k.group === g && !skipPlace(k)).sort((a, b) => rank[a.strength] - rank[b.strength] || (g === 'title' || g === 'place' ? 0 : b.n - a.n) || a.at - b.at).slice(0, max).map(({ n: _n, at: _a, ...k }) => { void _n; void _a; return k; });
  return {
    titles: by('title', MAX.titles), skills: by('skill', MAX.skills), industries: by('industry', MAX.industries), degrees: by('degree', MAX.degrees), employers: by('employer', MAX.employers), places: by('place', MAX.places),
    avoid: [...avoid.values()].slice(0, MAX.avoid).map(({ n: _n, at: _a, ...k }) => { void _n; void _a; return k; }), commentsRead: comments.length, hasJd,
  };
}

// ------------------------------------------------------------------------------------------------ output
export const idOf = (k: Keyword): string => `${k.group}:${key(k.text)}`;
const q = (t: string) => (/[\s&]/.test(t) ? `"${t.replace(/"/g, '')}"` : t);
const orGroup = (list: Keyword[]) => (list.length ? `(${list.map((k) => q(k.text)).join(' OR ')})` : '');
/**
 * A Boolean search string for LinkedIn, Naukri and the like: any of the titles AND any of the main skills AND (industry) AND (place), NOT the things to avoid.
 * Employers go in as one more OR-group only when the recruiter has named some. Keywords switched off (`off`) are left out.
 */
export function booleanString(set: KeywordSet, off: Set<string> = new Set()): string {
  const on = (l: Keyword[]) => l.filter((k) => !off.has(idOf(k)));
  const titles = on(set.titles).slice(0, 6); const skills = on(set.skills).filter((k) => k.strength !== 'nice').slice(0, 5);
  const parts = [orGroup(titles), orGroup(skills), orGroup(on(set.industries).slice(0, 3)), orGroup(on(set.employers).slice(0, 8)), orGroup(on(set.places).slice(0, 4))].filter(Boolean);
  const not = on(set.avoid).slice(0, 6); const tail = not.length ? ` NOT ${orGroup(not)}` : '';
  return parts.join(' AND ') + tail;
}
/** Every switched-on keyword, one comma-separated line per group — for pasting into a portal's keyword box. */
export function keywordList(set: KeywordSet, off: Set<string> = new Set()): string {
  const line = (label: string, l: Keyword[]) => { const t = l.filter((k) => !off.has(idOf(k))).map((k) => k.text); return t.length ? `${label}: ${t.join(', ')}` : ''; };
  return [line('Titles', set.titles), line('Skills', set.skills), line('Industries', set.industries), line('Education & certifications', set.degrees), line('Companies', set.employers), line('Places', set.places), line('Avoid', set.avoid)].filter(Boolean).join('\n');
}
export const isEmpty = (set: KeywordSet): boolean => !set.titles.length && !set.skills.length && !set.industries.length && !set.employers.length && !set.places.length;
