import { analyseJd, type JdTerm } from './scoring/jd';
import { aliasesOf, isConceptWording } from './scoring/match';
import { pretty } from './scoring/text';
import { citiesIn } from './cv/places';
import { isKnownCompany } from './cv/companies';
import { sameCompany } from './cv/experience';

/**
 * Probable search keywords for a mandate. They are the same things the CV screening looks for: the job description is read by the screening's own reader (sections, concepts,
 * standards, tools — see scoring/jd.ts and glossary.ts), so what the recruiter is told to search for is what a good CV will be scored on. The hiring manager's extra criteria and the
 * mandate's own comments are read the same way. Pure and deterministic: nothing leaves the device, and every keyword is a concept the text names, a well-known wording of it,
 * a spelling of a title the mandate uses, or a city / employer the recruiter named.
 */
export type KwGroup = 'title' | 'skill' | 'industry' | 'degree' | 'employer' | 'place';
export type KwFrom = 'title' | 'jd' | 'criteria' | 'comment';
export type KwStrength = 'must' | 'core' | 'nice';
export interface Keyword {
  text: string; group: KwGroup; from: KwFrom; strength: KwStrength; /** why it was suggested, in a few words (shown on hover) */ why: string;
  /** other wordings of the same thing ("data center", "datacenter") — searched together with it */ alts?: string[];
  /** the field the job itself is named after ("power electronics" in "Chief Engineer — Power Electronics") */ field?: boolean;
}
export interface KeywordInput {
  title: string; location?: string | null; company?: string | null; jdText?: string | null;
  /** comments written about the MANDATE (not notes about individual candidates) */ comments?: string[]; criteria?: { text: string; importance: string }[];
}
export interface KeywordSet { titles: Keyword[]; skills: Keyword[]; industries: Keyword[]; degrees: Keyword[]; employers: Keyword[]; places: Keyword[]; avoid: Keyword[]; /** how many comments were read */ commentsRead: number; hasJd: boolean }

const MAX = { titles: 14, skills: 14, industries: 4, degrees: 3, employers: 8, places: 5, avoid: 8 };
/** Short capitals that appear in recruiters' notes but are not skills. */
const NOISE = new Set(['HM', 'SPOC', 'ASAP', 'FYI', 'NP', 'TAT', 'LWD', 'ECTC', 'CCTC', 'CTC', 'JD', 'CV', 'EOD', 'TBD', 'OK', 'PM', 'AM', 'FTE', 'RM', 'TA', 'POC', 'BD', 'ETA', 'LPA', 'NOC', 'WFH']);
const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s\-–—:;,.]+|[\s\-–—:;,.]+$/g, '').trim();
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9&]+/g, ' ').trim();

// ------------------------------------------------------------------------------------------------ titles
/** Spellings of one seniority, and the titles that sit beside it. */
const SAME: { re: RegExp; forms: string[] }[] = [
  { re: /^(?:vice president|vp)$/i, forms: ['VP', 'Vice President'] }, { re: /^(?:assistant vice president|associate vice president|avp)$/i, forms: ['AVP', 'Assistant Vice President'] },
  { re: /^(?:senior vice president|svp)$/i, forms: ['SVP', 'Senior Vice President'] }, { re: /^(?:general manager|gm)$/i, forms: ['General Manager', 'GM'] },
  { re: /^(?:deputy general manager|dgm)$/i, forms: ['DGM', 'Deputy General Manager'] }, { re: /^(?:assistant general manager|agm)$/i, forms: ['AGM', 'Assistant General Manager'] },
  { re: /^(?:senior manager|sr\.? manager)$/i, forms: ['Senior Manager', 'Sr Manager'] }, { re: /^head(?: of)?$/i, forms: ['Head', 'Head of'] }, { re: /^director$/i, forms: ['Director'] },
];
const PEERS: Record<string, string[]> = { '7': ['VP', 'Head', 'Director'], '6': ['AVP', 'DGM', 'Associate Director'], '5': ['Senior Manager', 'AGM'], '8': ['SVP', 'Senior Director'] };
const LEVEL_OF_FORM: [RegExp, string][] = [
  [/^(?:vice president|vp|head(?: of)?|director|general manager|gm)$/i, '7'], [/^(?:assistant vice president|associate vice president|avp|deputy general manager|dgm|associate director)$/i, '6'],
  [/^(?:senior manager|sr\.? manager|assistant general manager|agm)$/i, '5'], [/^(?:senior vice president|svp)$/i, '8'],
];
/** A bare level is not a title to search for. */
const LEVEL_ONLY = /^(?:vice[\s-]?president|vp|svp|avp|head(?: of)?|director|gm|general manager|dgm|agm|manager|senior manager|chief|president|associate director)$/i;
const LEAD_LEVEL = /^(senior vice president|svp|assistant vice president|associate vice president|avp|vice president|vp|deputy general manager|dgm|assistant general manager|agm|general manager|gm|senior director|associate director|director|head of|head|senior manager|sr\.? manager|chief)\b[\s,:|/\-–—]*(?:of\s+)?(.+)$/i;
const TRAIL_LEVEL = /^(.+?)[\s,|/\-–—]+(vice president|vp|head|director|general manager|gm)$/i;
const FUNCTIONS: string[][] = [
  ['Procurement', 'Purchase', 'Sourcing'], ['Supply Chain', 'SCM', 'Logistics'], ['HR', 'Human Resources', 'People'], ['Talent Acquisition', 'Recruitment'],
  ['Sales', 'Business Development'], ['IT', 'Information Technology'], ['Manufacturing', 'Operations'], ['Finance', 'Finance & Accounts'], ['Marketing', 'Brand'],
];
/** The "chief" title of a function: the senior hire in engineering is often called a Chief Engineer. */
const CHIEF_OF: Record<string, string[]> = {
  engineering: ['Chief Engineer'], technology: ['CTO'], 'r&d': ['Chief Scientist', 'Head R&D'], finance: ['CFO'], hr: ['CHRO'], 'human resources': ['CHRO'], marketing: ['CMO'], operations: ['COO'], manufacturing: ['Head Manufacturing', 'Plant Head'],
  procurement: ['CPO'], 'supply chain': ['Chief Supply Chain Officer'], sales: ['Chief Revenue Officer', 'CRO'], 'information technology': ['CIO'], it: ['CIO'],
};
/** What a title reading "Chief Engineer" is also called. */
const CHIEF_ALSO: Record<string, string[]> = { 'chief engineer': ['Head of Engineering', 'Engineering Head', 'VP Engineering', 'Director Engineering'], 'chief technology officer': ['CTO', 'VP Technology', 'Head of Technology'] };
const OFFICER: [RegExp, string[]][] = [
  [/^(?:cfo|chief financial officer)$/i, ['CFO', 'Chief Financial Officer', 'Finance Head', 'VP Finance']], [/^(?:chro|chief human resources? officer|chief people officer)$/i, ['CHRO', 'Chief Human Resources Officer', 'Chief People Officer', 'HR Head']],
  [/^(?:cto|chief technology officer)$/i, ['CTO', 'Chief Technology Officer', 'VP Technology', 'Head of Engineering']], [/^(?:cio|chief information officer)$/i, ['CIO', 'Chief Information Officer', 'Head IT']],
  [/^(?:coo|chief operating officer|chief operations officer)$/i, ['COO', 'Chief Operating Officer', 'Head of Operations']], [/^(?:cmo|chief marketing officer)$/i, ['CMO', 'Chief Marketing Officer', 'Head of Marketing']],
  [/^(?:cpo|chief procurement officer)$/i, ['CPO', 'Chief Procurement Officer', 'Head of Procurement']],
];

/**
 * The role as titled, and the other ways the same job is titled: the level spelled other ways ("Head of Engineering", "Engineering Head", "VP Engineering"), the same level in other
 * words, the function's "chief" title, and the field the job is named after ("Head of Power Electronics"). The part after a dash ("— Data Centre") is a qualifier, so the role is also offered without it.
 */
export function titleVariants(raw: string, ctx: { fields?: string[] } = {}): string[] {
  const out: string[] = []; const add = (s: string) => { const t = clean(s); if (t && !LEVEL_ONLY.test(t) && !out.some((o) => key(o) === key(t))) out.push(t); };
  const clipped = clean(raw.replace(/\([^)]*\)/g, ' ')); if (!clipped) return [];
  add(raw);
  const [roleRaw, ...rest] = clipped.split(/\s[-–—]\s|\s*[,|]\s*/); const role = clean(roleRaw); const qual = clean(rest.join(' '));
  add(role);
  for (const [re, forms] of OFFICER) if (re.test(role)) { forms.forEach(add); return out.slice(0, MAX.titles); }
  const also = CHIEF_ALSO[role.toLowerCase()]; if (also) also.forEach(add);
  let level = ''; let fn = ''; let leadForm = false;
  const lead = role.match(LEAD_LEVEL); const trail = !lead ? role.match(TRAIL_LEVEL) : null;
  if (lead && lead[1].toLowerCase() !== 'chief') { level = lead[1]; fn = lead[2]; leadForm = true; } else if (trail) { level = trail[2]; fn = trail[1]; }
  fn = clean(fn);
  if (!level) { const sr = role.match(/^(?:senior|sr\.?)\s+(.{3,60})$/i); if (sr) { add(`Sr ${sr[1]}`); add(`Senior ${sr[1]}`); add(sr[1]); } }
  if (level && fn && fn.split(/\s+/).length <= 5) {
    const same = SAME.find((s) => s.re.test(level))?.forms ?? [level.replace(/^./, (c) => c.toUpperCase())]; const short = same[0];
    const group = (PEERS[LEVEL_OF_FORM.find(([re]) => re.test(level))?.[1] ?? ''] ?? []).filter((x) => key(x) !== key(short));
    // the same level, spelled the other ways
    for (const l of same.slice(0, 3)) { add(`${l} ${fn}`); if (/^(?:head|director|vp|vice president)$/i.test(l)) add(`${fn} ${l}`); }
    if (!leadForm) add(`${short} of ${fn}`);
    // neighbouring titles of the same level
    for (const p of group.slice(0, 3)) add(`${p} ${fn}`);
    // the function's own "chief" title
    for (const c of CHIEF_OF[fn.toLowerCase()] ?? []) add(c);
    // the function under its other names
    const alt = FUNCTIONS.find((g) => g.some((x) => key(x) === key(fn)))?.filter((x) => key(x) !== key(fn)).slice(0, 2) ?? []; for (const f of alt) add(`${short} ${f}`);
    // the field the job is named after
    for (const f of (ctx.fields ?? []).slice(0, 2).map(titleCase)) if (key(f) !== key(fn) && !key(fn).includes(key(f))) { add(`${short} ${f}`); add(`${short} of ${f}`); }
    if (qual && !(ctx.fields ?? []).some((f) => key(f) === key(qual))) add(`${short} ${qual}`);
  } else if (CHIEF_OF[role.toLowerCase()]) CHIEF_OF[role.toLowerCase()].forEach(add);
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
      let took = 0; for (let n = Math.min(4, w.length - i); n >= 1; n--) { const cand = w.slice(i, i + n).join(' ').replace(/[.,]$/, ''); if (isKnownCompany(cand) && !(cand === cand.toUpperCase() && isConceptWording(cand))) { if (!out.some((o) => key(o) === key(cand))) out.push(cand); took = n; break; } }
      i += took || 1;
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ the suggester
const WHY: Record<KwFrom, (strength: KwStrength, inTitle: boolean) => string> = {
  title: () => 'In the job title', criteria: () => 'From the hiring manager’s criteria', comment: () => 'From your comments',
  jd: (s, inTitle) => (inTitle ? 'The field the job is named after' : s === 'must' ? 'Asked for as essential in the job description' : s === 'nice' ? 'Marked as a plus in the job description' : 'Mentioned in the job description'),
};
const SHOW: Record<string, string> = { sic: 'SiC', gan: 'GaN', mtech: 'M.Tech', btech: 'B.Tech', phd: 'PhD', mba: 'MBA', be: 'B.E.', me: 'M.E.', pgdm: 'PGDM', bcom: 'B.Com', mcom: 'M.Com', bsc: 'B.Sc', msc: 'M.Sc', ca: 'CA', cma: 'CMA', cfa: 'CFA', '800vdc': '800VDC', '48vdc': '48VDC' };
const nice = (label: string) => { const t = label.replace(/\s+/g, ' ').trim(); if (SHOW[t.toLowerCase()]) return SHOW[t.toLowerCase()]; return pretty(t).replace(/\bDC DC\b/gi, 'DC-DC').replace(/\bAC DC\b/gi, 'AC-DC').replace(/\bSIC\b/g, 'SiC').replace(/\bGAN\b/g, 'GaN'); };
const titleCase = (s: string) => s.replace(/\b([a-z])([a-z]*)\b/g, (m, a: string, r: string) => (/^(?:of|and|for|the|in|&)$/.test(m) ? m : a.toUpperCase() + r));
const GENERIC_ISH = new Set(['analytics', 'management', 'planning', 'design', 'control', 'quality', 'operations', 'strategy', 'process', 'development', 'reporting', 'compliance', 'sales', 'marketing', 'finance', 'audit', 'risk', 'testing', 'training', 'engineering']);
/** Industry words too broad to search on. */
const BROAD_INDUSTRY = new Set(['engineering', 'manufacturing', 'technology', 'services', 'infrastructure', 'consulting']);

export function suggestKeywords(input: KeywordInput): KeywordSet {
  const comments = (input.comments ?? []).map((c) => c.trim()).filter(Boolean);
  const jd = (input.jdText ?? '').trim(); const hasJd = jd.length >= 40; const company = (input.company ?? '').trim();
  const all = new Map<string, Keyword & { n: number; at: number; w: number }>(); const avoid = new Map<string, Keyword & { n: number; at: number; w: number }>();
  const rank: Record<KwStrength, number> = { must: 0, core: 1, nice: 2 }; let seq = 0;
  const put = (m: typeof all, k: Keyword, w = 1) => {
    const id = m === avoid ? key(k.text) : `${k.group}:${key(k.text)}`; const cur = m.get(id);
    if (!cur) m.set(id, { ...k, n: 1, at: seq++, w });
    else { cur.n++; cur.w = Math.max(cur.w, w); if (rank[k.strength] < rank[cur.strength]) { cur.strength = k.strength; cur.why = k.why; if (cur.from !== 'jd') cur.from = k.from; } if (k.field) cur.field = true; if (k.alts && !cur.alts) cur.alts = k.alts; }
  };
  const fromTerm = (t: JdTerm, from: KwFrom, strength: KwStrength): Keyword | null => {
    if (t.soft || NOISE.has(t.label.toUpperCase()) || t.label.length < 2) return null;
    // the discipline of a degree ("Mechanical engineering", "Electrical engineering") is an education keyword, not a skill
    const discipline = t.kind === 'skill' && /^(?:mechanical|electrical|civil|chemical|electronics|instrumentation|computer|electronics and communication|production|industrial) (?:engineering|science)$/i.test(t.label);
    const group: KwGroup = discipline ? 'degree' : t.kind === 'skill' ? 'skill' : t.kind === 'industry' ? 'industry' : 'degree';
    if (discipline) strength = 'nice';
    // a sector's other wordings are spelling variants only ("data centre" / "data center" / "datacenter"), not its neighbours
    const lw = key(t.label).split(' '); const shares = (a: string) => { const aw = key(a).split(' '); return a.replace(/\s/g, '').toLowerCase() === t.label.replace(/\s/g, '').toLowerCase() || (aw.length === lw.length && aw.filter((w) => lw.includes(w)).length >= aw.length - 1 && aw.length > 1); };
    const alts = t.entry ? aliasesOf(t.kind, t.entry).map((a) => nice(a)).filter((a, i, arr) => arr.findIndex((b) => key(b) === key(a)) === i && key(a) !== key(t.label) && (t.kind === 'skill' || shares(a))).slice(0, 3) : [];
    if (t.kind === 'industry' && BROAD_INDUSTRY.has(key(t.label))) return null;
    return { text: nice(t.label), group, from, strength, why: WHY[from](strength, !!t.inTitle), alts: alts.length ? alts : undefined, field: t.inTitle && t.kind === 'skill' ? true : undefined };
  };
  const strengthOf = (t: JdTerm, topW: number): KwStrength => (t.nice && !t.must ? 'nice' : t.inTitle || (t.must && t.weight >= 0.55 * topW) ? 'must' : 'core');
  const readJd = (text: string, from: KwFrom, force?: KwStrength) => {
    const p = analyseJd(text, from === 'jd' ? input.title : '', { company, noTitle: from !== 'jd' });
    const topW = Math.max(1, ...p.skills.map((t) => t.weight));
    for (const t of [...p.skills, ...p.industries, ...p.degrees]) { const st = force ?? strengthOf(t, topW); const k = fromTerm(t, from, t.kind === 'degree' && st === 'core' ? 'nice' : st); if (k) put(all, k, t.weight); }
    return p;
  };

  // 1. the job description — read by the screening's own reader
  const prof = hasJd ? readJd(jd, 'jd') : null;
  const fields = [...all.values()].filter((k) => k.field).map((k) => k.text);

  // 2. titles: the role as titled, its other wordings, the JD's own heading
  const jdFirst = hasJd ? (jd.split(/\n/).map((l) => l.trim()).find(Boolean) ?? '') : '';
  const jdTitle = prof?.title && prof.title !== input.title && prof.title.split(/\s+/).length <= 9 && !/[.:;!?]$/.test(prof.title) ? prof.title : (jdFirst.length <= 70 && jdFirst.split(/\s+/).length <= 8 && !/[.:;!?]$/.test(jdFirst) && /(?:head|director|chief|vp|president|manager|engineer|lead|officer)/i.test(jdFirst) ? jdFirst : '');
  const mine = titleVariants(input.title); const withFields = titleVariants(input.title, { fields });
  const titles = mine.slice(0, 8);
  if (jdTitle && key(jdTitle) !== key(input.title)) for (const v of titleVariants(jdTitle).slice(0, 3)) if (!titles.some((t) => key(t) === key(v))) titles.push(v);
  for (const v of withFields) if (!titles.some((t) => key(t) === key(v))) titles.push(v);
  titles.slice(0, MAX.titles).forEach((t, i) => put(all, { text: t, group: 'title', from: 'title', strength: i === 0 ? 'must' : 'core', why: i === 0 ? 'The role as titled' : 'Another way this role is titled' }, 10 - i * 0.1));
  // what the title itself names ("Data Centre") when there is no JD to read
  if (!hasJd) readJd(input.title.replace(/\([^)]*\)/g, ' '), 'title', 'must');

  // 3. the hiring manager's extra criteria (each one is a deliberate ask)
  for (const c of input.criteria ?? []) {
    const text = clean(c.text); if (!text) continue; const strength: KwStrength = c.importance === 'must' ? 'must' : c.importance === 'nice' ? 'nice' : 'core';
    const before = all.size; readJd(text, 'criteria', strength);
    if (all.size === before && text.split(/\s+/).length <= 5 && !/[.!?;]/.test(text) && !AVOID.test(text)) put(all, { text, group: 'skill', from: 'criteria', strength, why: 'From the hiring manager’s criteria' }, 2);
  }

  // 4. comments, sentence by sentence — what to look for, what is only a plus, and what to avoid
  const wanted: string[] = []; const optional: string[] = []; const musts: string[] = []; const avoidS: string[] = [];
  for (const c of comments) for (const s of sentencesOf(c)) {
    if (AVOID.test(s)) avoidS.push(s); else if (OPTIONAL.test(s)) optional.push(s); else if (NEGATED.test(s)) continue; else if (MUSTY.test(s)) musts.push(s); else wanted.push(s);
  }
  if (musts.length) readJd(musts.join('\n'), 'comment', 'must');
  if (wanted.length) readJd(wanted.join('\n'), 'comment', 'core');
  if (optional.length) readJd(optional.join('\n'), 'comment', 'nice');
  const avoidText = avoidS.join('\n');
  if (avoidText) { const p = analyseJd(avoidText, '', { company, noTitle: true }); for (const t of [...p.skills, ...p.industries]) if (!t.soft && !NOISE.has(t.label.toUpperCase())) put(avoid, { text: nice(t.label), group: t.kind === 'industry' ? 'industry' : 'skill', from: 'comment', strength: 'core', why: 'You noted to avoid this' }); }

  // 5. employers: named in a comment or criterion (never the hiring company itself); named in an avoid-sentence → avoid
  const notOwn = (e: string) => !company || !sameCompany(e, company);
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

  // tidy: a skill that is also a sector is listed once (as the sector); a shorter wording next to a longer one of the same thing says nothing more
  const industryKeys = new Set([...all.values()].filter((k) => k.group === 'industry').map((k) => key(k.text)));
  for (const [id, k] of all) if (k.group === 'skill' && industryKeys.has(key(k.text))) all.delete(id);
  const skillKeys = [...all.entries()].filter(([, k]) => k.group === 'skill').map(([id, k]) => ({ id, k: ` ${key(k.text)} ` }));
  for (const a of skillKeys) if (a.k.trim().split(' ').length >= 2 && skillKeys.some((b) => b !== a && b.k.length > a.k.length && b.k.includes(a.k))) all.delete(a.id);
  // a one-word skill that is part of a longer one ("BI" in "Power BI", "Analytics" in "Spend analytics") adds nothing
  for (const a of skillKeys) { const w = a.k.trim(); if (!w.includes(' ') && (w.length <= 2 || GENERIC_ISH.has(w)) && skillKeys.some((b) => b !== a && b.k.includes(a.k))) all.delete(a.id); }
  // an industry that is also in the title's field is the field, not "an industry"
  for (const [id, k] of all) if (k.group === 'industry' && [...all.values()].some((o) => o.group === 'skill' && o.field && key(o.text) === key(k.text))) all.delete(id);

  // order: must → core → nice, then the heavier first (the JD's own weights), then the order found
  const by = (g: KwGroup, max: number): Keyword[] => [...all.values()].filter((k) => k.group === g && !skipPlace(k)).sort((a, b) => rank[a.strength] - rank[b.strength] || (g === 'title' || g === 'place' || g === 'employer' ? 0 : b.w - a.w || b.n - a.n) || a.at - b.at).slice(0, max).map(({ n: _n, at: _a, w: _w, ...k }) => { void _n; void _a; void _w; return k; });
  return {
    titles: by('title', MAX.titles), skills: by('skill', MAX.skills), industries: by('industry', MAX.industries), degrees: by('degree', MAX.degrees), employers: by('employer', MAX.employers), places: by('place', MAX.places),
    avoid: [...avoid.values()].slice(0, MAX.avoid).map(({ n: _n, at: _a, w: _w, ...k }) => { void _n; void _a; void _w; return k; }), commentsRead: comments.length, hasJd,
  };
}

// ------------------------------------------------------------------------------------------------ output
export const idOf = (k: Keyword): string => `${k.group}:${key(k.text)}`;
const q = (t: string) => (/[\s&]/.test(t) ? `"${t.replace(/"/g, '')}"` : t);
/** One OR-group: each keyword with its other wordings ("data centre" OR "data center" OR datacenter). */
const orGroup = (list: Keyword[], withAlts = true, cap = 12) => {
  const terms: string[] = []; for (const k of list) for (const t of [k.text, ...(withAlts ? k.alts ?? [] : [])]) if (!terms.some((x) => key(x) === key(t))) terms.push(t);
  return terms.length ? `(${terms.slice(0, cap).map(q).join(' OR ')})` : '';
};
/**
 * A Boolean search string for LinkedIn, Naukri and the like: any of the titles AND the field the job is about AND any of the main skills AND (sector) AND (place), NOT the things to avoid.
 * Each keyword is searched with its other wordings. Employers go in as one more OR-group only when the recruiter has named some. Keywords switched off (`off`) are left out.
 */
export function booleanString(set: KeywordSet, off: Set<string> = new Set()): string {
  const on = (l: Keyword[]) => l.filter((k) => !off.has(idOf(k)));
  const titles = on(set.titles).slice(0, 8); const skills = on(set.skills).filter((k) => k.strength !== 'nice'); const field = skills.filter((k) => k.field).slice(0, 2); const rest = skills.filter((k) => !k.field).slice(0, 6);
  const parts = [orGroup(titles, false), orGroup(field), orGroup(rest, false), orGroup(on(set.industries).slice(0, 3)), orGroup(on(set.employers).slice(0, 8), false), orGroup(on(set.places).slice(0, 4), false)].filter(Boolean);
  const not = on(set.avoid).slice(0, 6); const tail = not.length ? ` NOT ${orGroup(not, false)}` : '';
  return parts.join(' AND ') + tail;
}
/** Every switched-on keyword, one comma-separated line per group — for pasting into a portal's keyword box. */
export function keywordList(set: KeywordSet, off: Set<string> = new Set()): string {
  const line = (label: string, l: Keyword[]) => { const t = l.filter((k) => !off.has(idOf(k))).map((k) => k.text); return t.length ? `${label}: ${t.join(', ')}` : ''; };
  return [line('Titles', set.titles), line('Skills', set.skills), line('Industries', set.industries), line('Education & certifications', set.degrees), line('Companies', set.employers), line('Places', set.places), line('Avoid', set.avoid)].filter(Boolean).join('\n');
}
export const isEmpty = (set: KeywordSet): boolean => !set.titles.length && !set.skills.length && !set.industries.length && !set.employers.length && !set.places.length;
