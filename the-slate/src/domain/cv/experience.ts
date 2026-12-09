import { isKnownCompany } from './companies';
import { placeOf } from './places';

/**
 * Reads the JOBS in a CV, the way a person does: find every dated job entry, work out for each which words are the job title, which the
 * employer and which the place, then take the one that is current. Rules only; nothing is guessed from thin air — every value is a piece of
 * text that is on the CV, and a part the CV does not give stays empty.
 *
 * How: a date range ("Apr 2026 – Present", "Nov'18 - Current", "since 29/12/2017 to till date") marks a job. The lines just above and below
 * it, and the line itself, are cut into pieces at | · – , / ( ) "at" "with"; each piece is scored as a title, a company or a place; the best
 * combination wins (a title next to a company on the same line, a place close by). The CV's own layout is learned from its clearest entries
 * ("company | title" or "title, company") and used to settle the unclear ones.
 */
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const D_FULL = '\\d{1,2}\\s*[/.\\-]\\s*\\d{1,2}\\s*[/.\\-]\\s*(?:19|20)\\d{2}';
const D_MON = `${MONTH}\\.?,?\\s*(?:(?:19|20)\\d{2}|['’]\\s*\\d{2})`;
const D_NUM = '(?:0?[1-9]|1[0-2])\\s*[/.\\-]\\s*(?:19|20)\\d{2}';
const D_YEAR = '(?:19|20)\\d{2}';
const DATE = `(?:${D_FULL}|${D_MON}|${D_NUM}|${D_YEAR})`;
const NOW = '(?:present|current(?:ly)?|till\\s+date|to\\s+date|till\\s+now|till\\s+today|ongoing|continuing|now|date|today)';
const RANGE = new RegExp(`(${DATE})\\s*(?:-|–|—|to|till|until)\\s*(${DATE}|${NOW})(?![\\w/])`, 'i');
const SINCE = new RegExp(`\\b(?:since|from|w\\.?e\\.?f\\.?|joined(?:\\s+in)?)\\s*:?\\s*(${DATE})(?![\\w/])`, 'i');
const LEAD_FROM = /\b(?:from|since)\s*:?\s*$/i;

const MON_IDX: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
/** A date as months since year 0; `end` rounds a bare year up to December. */
export function monthIndex(raw: string, end = false): number | null {
  const s = raw.trim().toLowerCase();
  let m = s.match(/(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*((?:19|20)\d{2})/); if (m) return Number(m[3]) * 12 + Math.min(11, Math.max(0, Number(m[2]) - 1));
  m = s.match(new RegExp(`(${MONTH.slice(3, -1)})[a-z]*\\.?,?\\s*(?:((?:19|20)\\d{2})|['’]\\s*(\\d{2}))`, 'i')); if (m) { const y = m[2] ? Number(m[2]) : 2000 + Number(m[3]); return y * 12 + MON_IDX[m[1].slice(0, 3).toLowerCase()]; }
  m = s.match(/(0?[1-9]|1[0-2])\s*[/.-]\s*((?:19|20)\d{2})/); if (m) return Number(m[2]) * 12 + Number(m[1]) - 1;
  m = s.match(/((?:19|20)\d{2})/); if (m) return Number(m[1]) * 12 + (end ? 11 : 0);
  return null;
}

// ------------------------------------------------------------------------------------------------ vocabularies
const ROLE_NOUN = new Set(('manager director officer engineer developer architect analyst consultant specialist associate executive coordinator supervisor administrator controller accountant auditor scientist designer strategist advisor adviser partner president founder owner ' +
  'ceo cfo cto coo cio cmo chro cxo cpo cro cdo ciso vp avp svp evp gm agm dgm md hrbp sde pm technician representative planner buyer recruiter trainer teacher professor lecturer doctor physician surgeon nurse pharmacist lawyer counsel attorney secretary assistant intern trainee ' +
  'head lead fellow expert evangelist programmer tester operator foreman superintendent inspector underwriter banker trader broker agent officer chairman chairperson mentor researcher').split(' '));
const SENIORITY = new Set('chief senior sr jr junior associate assistant deputy vice executive principal staff lead global regional group general managing zonal area country national divisional corporate acting interim'.split(' '));
const COMPANY_VOCAB = new Set(('technologies technology systems solutions services industries industry group bank holdings enterprises consultants consulting labs laboratories pharma pharmaceuticals pharmaceutical motors aerospace healthcare logistics retail capital finance financial insurance airlines airways telecom ' +
  'communications media entertainment networks software ventures partners associates institute university college school hospital foundation trust authority ministry corporation company foods beverages chemicals steel power energy electric electricals electronics automotive automobiles cement paper textiles ' +
  'infrastructure construction engineering projects realty properties hotels resorts airport shipping lines exports imports traders trading mills products brands stores supermarkets').split(' '));
const DEPTISH = new Set(('finance financial accounts accounting operations sales marketing hr human resources it technology engineering procurement sourcing supply chain plant manufacturing quality production logistics strategy business development commercial legal audit risk treasury research product design ' +
  'administration admin data analytics digital enterprise projects project programs programme delivery customer client clients services global regional corporate compliance taxation tax payroll talent learning people culture planning customer success support').split(' '));
/** Subjects and disciplines: "Electrical Engineering", "Mechanical Systems" are what someone studied or works on, never an employer on their own. */
const FIELDISH = new Set([...DEPTISH, ...'electrical mechanical civil chemical computer electronics electronic electric science sciences commerce arts mathematics physics chemistry biotechnology information automobile automotive industrial applied general power powertrain systems software hardware embedded firmware instrumentation controls control mechatronics aerospace materials metallurgy textile environmental'.split(' ')]);
const GENERIC = /^(?:self[-\s]?employed|freelanc(?:e|er|ing)|independent|stealth(?:\s+startup)?|confidential|various|multiple|n\/a|na|experience|work experience|professional experience|summary|profile|roles?|responsibilit(?:y|ies)|key responsibilit(?:y|ies)|duration|skills?|education|projects?|achievements?|objective|present|current|company|employer|organi[sz]ation|designation|position|location|duties|description|references?|declaration|personal details|career|history|timeline|key skills|core competencies|technical skills|languages|interests|certifications?)$/i;
const LEGAL = /(?:^|[\s,(])(?:ltd|limited|pvt|private|inc|incorporated|llc|llp|plc|gmbh|ag|sa|bv|nv|pte|sdn|bhd|pty|corp|corporation|co|company|lp)\.?(?:$|[\s,)])/i;
const MULTI_LOWER_STOP = new Set('and of for the in at to with a an on by from as is are was were be been'.split(' '));

const tok = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}&]+/gu, ' ').trim().split(' ').filter(Boolean);
const wordsOf = (s: string) => s.split(/\s+/).filter(Boolean);
const ABBR = /\b(?:ltd|inc|co|corp|pvt|pte|llc|plc|sr|jr)$/i;
const trimEdge = (s: string) => { const t = s.replace(/^[\s,;:.|\-–—@/•·│¦*]+|[\s,;:.|\-–—@/•·│¦*]+$/g, '').replace(/\s+/g, ' '); return ABBR.test(t) && /\.\s*$/.test(s.trimEnd().replace(/[,;|]+$/, '')) ? `${t}.` : t; };

/** How much does this piece of text look like a JOB TITLE? 0–1. */
export function titleScore(text: string): number {
  const t = tok(text); if (!t.length || t.length > 12 || /[@]|https?:|www\./i.test(text)) return 0;
  const lowerWords = wordsOf(text).filter((w) => /^[a-z]{4,}$/.test(w) && !MULTI_LOWER_STOP.has(w) && !ROLE_NOUN.has(w) && !SENIORITY.has(w) && !DEPTISH.has(w));
  if (lowerWords.length >= 2) return 0; // a sentence, not a title
  const nouns = t.filter((w) => ROLE_NOUN.has(w)).length; const sen = t.filter((w) => SENIORITY.has(w)).length;
  let s = nouns ? 0.72 + Math.min(0.2, 0.05 * (nouns - 1 + sen)) : sen ? 0.3 : 0;
  if (LEGAL.test(text)) s -= 0.5; if (/\d/.test(text)) s -= 0.25; if (t.length > 8) s -= 0.07 * (t.length - 8);
  return Math.max(0, Math.min(1, s));
}
/** How much does this piece of text look like an EMPLOYER? 0–1. */
export function companyScore(text: string): number {
  const clean = trimEdge(text); if (!clean || clean.length > 64 || /[@:]|https?:|www\./i.test(clean)) return 0;
  const words = wordsOf(clean); if (words.length > 8 || GENERIC.test(clean)) return 0;
  const t = tok(clean); if (!t.length) return 0;
  const legal = LEGAL.test(clean); const known = isKnownCompany(clean); const roleNouns = t.filter((w) => ROLE_NOUN.has(w)).length;
  let c = 0;
  if (legal) c = 0.95; else if (known) c = 0.9; else if (t.some((w) => COMPANY_VOCAB.has(w)) && roleNouns === 0) c = 0.7;
  else if (words.every((w) => /^(?:\p{Lu}[\p{L}\d&'’.\-]*|&|of|and|the|for|de|la|du)$/u.test(w)) && words.length <= 5 && /^\p{Lu}/u.test(clean)) c = words.every((w) => w === w.toUpperCase() || w === '&') ? 0.55 : 0.45;
  if (roleNouns) c -= 0.5;
  if (!legal && !known && placeOf(clean)) c = 0;
  if (/\d/.test(clean) && !legal) c -= 0.3;
  if (!legal && !known && t.every((w) => FIELDISH.has(w) || w === 'and' || w === '&' || MULTI_LOWER_STOP.has(w))) c = Math.min(c, 0.3);
  if (!legal && !known && /^(?:a|an|the)\s/i.test(clean)) c = Math.min(c, 0.3);
  return Math.max(0, Math.min(1, c));
}
const deptLike = (s: string) => { const t = tok(s); return t.length > 0 && t.length <= 6 && t.some((w) => FIELDISH.has(w)); };

// ------------------------------------------------------------------------------------------------ one line → pieces
interface Seg { text: string; sep: string; start: number; end: number }
const SEP_SPLIT = /(\s*[|│¦]\s*|\s+[·•◦]\s+|\s*[-–—]\s+|\s*,\s+|\s+\/\s+|\s+(?:at|with)\s+|\s*@\s*|\s*[()]\s*|\s+:\s+|\s*:\s+(?=\p{Lu}))/giu;
function splitSegments(line: string): Seg[] {
  const out: Seg[] = []; let last = 0; let sep = '';
  for (const m of line.matchAll(SEP_SPLIT)) {
    const idx = m.index ?? 0; const piece = line.slice(last, idx); if (piece.trim()) out.push({ text: trimEdge(piece), sep, start: last, end: idx });
    sep = m[0].trim() || ' '; last = idx + m[0].length;
  }
  const rest = line.slice(last); if (rest.trim()) out.push({ text: trimEdge(rest), sep, start: last, end: line.length });
  return out.filter((s) => s.text);
}
const STRONG = /^[|│¦·•◦]$/;
export interface Atom { text: string; t: number; c: number; l: number; place?: string; side: 'self' | 'above' | 'below'; dist: number; line: number; first: number; last: number; pos: number; lab?: 'T' | 'C' | 'L' }

/** Every sensible piece of a line: single pieces, and runs of pieces (a title with its department, a place with its country). */
function atomsOfLine(raw: string, side: Atom['side'], dist: number, line: number): Atom[] {
  let text = raw; let lab: Atom['lab'];
  const lc = text.match(/^(?:current\s+|present\s+)?(?:company(?:\s+name)?|employer|organi[sz]ation|firm|concern)\s*(?:\|\s*)?[:\-–]?\s+(?=\S)/i); if (lc) { text = text.slice(lc[0].length); lab = 'C'; }
  const lt = !lab && text.match(/^(?:current\s+|present\s+)?(?:designation|position|job\s+title|role|title|post)\s*(?:\|\s*)?:\s*/i); if (lt) { text = text.slice(lt[0].length); lab = 'T'; }
  const ll = !lab && text.match(/^(?:current\s+|present\s+)?(?:location|city|place)\s*:\s*/i); if (ll) { text = text.slice(ll[0].length); lab = 'L'; }
  text = text.replace(/^(?:at|with|in|@)\s+/i, '');
  const segs = splitSegments(text); const out: Atom[] = [];
  const bestCompany = Math.max(0, ...segs.map((s) => companyScore(s.text)));
  for (let i = 0; i < segs.length; i++) {
    for (let j = i; j < Math.min(segs.length, i + 4); j++) {
      let end = segs[j].end; const raw0 = text.slice(segs[i].start, end); const close = /^\s*\)/.exec(text.slice(end)); if (close && raw0.split('(').length > raw0.split(')').length) end += close[0].length;
      const str = trimEdge(j === i ? segs[i].text : text.slice(segs[i].start, end));
      if (!str || str.length > 90) continue;
      const parts = segs.slice(i, j + 1);
      let t = titleScore(str), c = j === i ? companyScore(str) : 0; const pl = j - i <= 2 ? placeOf(str) : null;
      if (j > i) {
        // a run of pieces is a title only when the later pieces are a department / sub-role, joined softly, and not a company, a place or a date
        const head = titleScore(parts[0].text); const tail = parts.slice(1);
        const bare = tok(parts[0].text).length === 1 && ['head', 'lead', 'chief', 'principal', 'vice', 'senior', 'associate', 'deputy', 'assistant', 'executive', 'global', 'group'].includes(tok(parts[0].text)[0]);
        const ok = head >= 0.3 && tail.every((p) => !STRONG.test(p.sep) && (p.sep !== '(' || /^[A-Z]{2,5}$/.test(p.text) || deptLike(p.text)) && companyScore(p.text) < 0.9 && !placeOf(p.text) && wordsOf(p.text).length <= 7 && (bare || titleScore(p.text) >= 0.5 || deptLike(p.text) || (bestCompany >= 0.9 && companyScore(p.text) < 0.9 && wordsOf(p.text).length <= 5 && !LEGAL.test(p.text))));
        t = ok ? Math.min(1, Math.max(head, bare ? 0.72 : 0) + 0.02 * tail.length) : 0;
      }
      if (parts.length >= 1 && parts[0].sep === '(' && j === i && t < 0.5) { /* the words inside brackets after a name: kept as they are */ }
      let l = pl ? pl.score : 0; if (lab === 'L' && l === 0 && placeOf(str)) l = 0.9;
      if (lab === 'C') { c = j === i ? Math.max(c, 0.8) : 0; t = 0; } if (lab === 'T') { t = Math.max(t, 0.8 + 0.02 * (j - i)); c = 0; }
      if (t < 0.3 && c < 0.3 && l < 0.4) continue;
      out.push({ text: str, t, c, l, place: pl?.value, side, dist, line, first: i, last: j, pos: segs[i].start, lab });
    }
  }
  // a short abbreviation in brackets after a title belongs to it: "Head Projects & Technology (GM)"
  return out;
}

// ------------------------------------------------------------------------------------------------ narrative and sections
const BULLET = /^[•▪●◦➢✓✔*\-–—o]\s|^[•▪●◦➢✓✔*]|^[\u{1F300}-\u{1FAFF}☀-➿]/u;
const SECTION_LABEL = /^(?:(?:key\s+)?(?:responsibilit(?:y|ies)|duties|achievements?|description|projects?|accomplishments?|highlights?|reporting\s+to|team\s+size|key\s+deliverables?|skills?\s+used|environment|technologies?)\b|roles?\s*[:|]?\s*$)/i;
function narrative(line: string): boolean {
  if (BULLET.test(line)) return true;
  const w = wordsOf(line); if (w.length > 16) return true;
  const lowerRun = w.filter((x) => /^[a-z]{3,}[,.;]?$/.test(x) && !MULTI_LOWER_STOP.has(x.replace(/[,.;]$/, '')) && !ROLE_NOUN.has(x.replace(/[,.;]$/, '')) && !DEPTISH.has(x.replace(/[,.;]$/, '')));
  if (lowerRun.length >= 3) return true;
  if (/[a-z][.]$/.test(line) && w.length >= 6) return true;
  return SECTION_LABEL.test(line);
}
export const HEADING = new RegExp('^(?:' + [
  '(?:(?:professional|work|employment|career)\\s+)?(?:experience|history|background)', 'employment(?:\\s+(?:history|details|record))?', 'career\\s+(?:history|highlights|timeline|summary|profile|progression)', 'work\\s+history',
  '(?:executive|professional|profile|career|experience)\\s+summary', 'summary', 'profile', 'objective', 'career\\s+objective', 'education(?:al)?(?:\\s+(?:qualifications?|background|details))?', 'academics?', 'academic\\s+(?:qualifications?|background)', 'qualifications?',
  '(?:key|technical|core|it)\\s+skills', 'skills', 'core\\s+(?:competenc(?:y|ies)|strengths)', 'certifications?', 'projects?', 'achievements?', 'awards?', 'publications?', 'languages?', 'interests', 'hobbies', 'personal\\s+(?:details|information|profile|data)', 'declaration', 'references?', 'trainings?',
  'additional\\s+information', 'areas?\\s+of\\s+expertise', 'contact(?:\\s+(?:details|information))?', 'key\\s+responsibilit(?:y|ies)', 'top\\s+skills', 'profile\\s+summary', 'professional\\s+profile', 'technical\\s+proficiency', 'leadership\\s*&\\s*technical\\s+scope', 'executive\\s+value\\s+proposition'].join('|') + ')\\s*:?$', 'i');
export const EXP_HEADING = /^(?:(?:professional|work|employment|career)\s+)?(?:experience|history)\s*:?$|^employment(?:\s+(?:history|details|record))?\s*:?$|^career\s+(?:history|highlights|timeline|progression)\s*:?$|^work\s+history\s*:?$/i;
const EDU_HEADING = /^(?:education(?:al)?(?:\s+(?:qualifications?|background|details))?|academics?|academic\s+(?:qualifications?|background)|qualifications?|scholastic)\s*:?$/i;
// sections whose dated lines are never a job: education, and the clearly separate side sections of a CV
const OFF_HEADING = /^(?:(?:professional\s+|key\s+)?certifications?(?:\s*(?:&|and)\s*(?:trainings?|courses?|licen[cs]es?))?|trainings?(?:\s*(?:&|and)\s*certifications?)?|courses?|licen[cs]es?(?:\s*(?:&|and)\s*certifications?)?|awards?(?:\s*(?:&|and)\s*(?:recognitions?|honou?rs?))?|honou?rs?|publications?|languages?|interests|hobbies|personal\s+(?:details|information|profile|data)|declaration|references?|volunteer(?:ing)?(?:\s+experience)?|extra[\s-]?curricular(?:\s+activities)?)\s*:?$/i;
const DEGREE = /\b(?:b\.?\s?tech|m\.?\s?tech|b\.\s?e\b|m\.\s?e\b|b\.?\s?sc|m\.?\s?sc|b\.?\s?com|m\.?\s?com|b\.\s?a\b|m\.\s?a\b|mba|pgdm|pgp|bba|bca|mca|ph\.?d|diploma|bachelor|master\s+of|post[\s-]?graduat|graduat|class\s+x|hsc|ssc|cbse|icse|ca\s+final|icwa|cfa|cma|llb|llm|b\.\s?arch|m\.\s?arch|b\.?\s?pharm|mbbs)\b/i;

// ------------------------------------------------------------------------------------------------ the reader
export interface Job { line: number; title?: string; company?: string; location?: string; start: number | null; end: number | null; current: boolean; dateText: string; confidence: number; t: number; c: number; layout: string }
interface Anchor { line: number; start: number | null; end: number | null; current: boolean; text: string; rest: string }

function findAnchor(line: string): { start: number | null; end: number | null; current: boolean; text: string; rest: string } | null {
  const r = line.match(RANGE);
  if (r) { const now = new RegExp(`^${NOW}$`, 'i').test(r[2].trim()); const rest = line.replace(r[0], ' ').replace(LEAD_FROM, ' ').replace(/^\s*(?:duration|period|tenure)\s*[:\-–]\s*/i, '').replace(/\(\s*\d+\s*(?:years?|yrs?)(?:\s*\d+\s*(?:months?|mos?))?\s*\)|\(\s*\d+\s*(?:months?|mos?)\s*\)/gi, ' ').replace(/[(\[]\s*[)\]]/g, ' ');
    return { start: monthIndex(r[1]), end: now ? null : monthIndex(r[2], true), current: now, text: r[0], rest }; }
  const s = line.match(SINCE); if (s) return { start: monthIndex(s[1]), end: null, current: true, text: s[0], rest: line.replace(s[0], ' ') };
  return null;
}

export function readJobs(rawLines: string[]): Job[] {
  // a line that stops half way ("… Strategy &" / "Business Development") is joined to the next one
  const lines: string[] = []; const orig: number[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    let l = rawLines[i]; const at = i;
    while (i + 1 < rawLines.length && /(?:&|,|\band|\bof|\bfor|[-–—])$/i.test(l) && !BULLET.test(l) && !findAnchor(l) && !findAnchor(rawLines[i + 1]) && wordsOf(rawLines[i + 1]).length <= 6 && !narrative(rawLines[i + 1]) && wordsOf(l).length <= 10) { l = `${l} ${rawLines[i + 1]}`; i++; }
    lines.push(l); orig.push(at);
  }
  // which lines are education (a heading, and the lines under it), which are narrative
  const edu = new Array(lines.length).fill(false) as boolean[]; let inEdu = false;
  lines.forEach((l, i) => { const h = l.replace(/[:：]\s*$/, '').trim(); if (h.length <= 40 && (EDU_HEADING.test(h) || OFF_HEADING.test(h))) inEdu = true; else if (h.length <= 40 && HEADING.test(h)) inEdu = false; edu[i] = inEdu; });
  const isNarr = lines.map(narrative);
  const anchors: Anchor[] = [];
  lines.forEach((l, i) => {
    const undated = l.replace(RANGE, ' ').replace(SINCE, ' ').replace(/\b(?:since|from|till|until|w\.?e\.?f\.?)\b/gi, ' ');
    if (edu[i] || (isNarr[i] && narrative(undated)) || DEGREE.test(l) && !/\b(?:manager|head|director|engineer|lead|officer|analyst|consultant|vp|president)\b/i.test(l)) return;
    if (/^(?:projects?|project\s+duration)\b/i.test(l)) return;
    const a = findAnchor(l); if (a) anchors.push({ line: i, start: a.start, end: a.end, current: a.current, text: a.text, rest: a.rest });
  });
  if (!anchors.length) return [];
  const anchorLine = new Set(anchors.map((a) => a.line));
  const headingAt = (i: number) => { const h = lines[i].replace(/[:：]\s*$/, '').trim(); return h.length <= 40 && HEADING.test(h) && !/\d/.test(h); };

  const poolFor = (a: Anchor): Atom[] => {
    const pool: Atom[] = [];
    const selfText = a.rest.replace(/\s+/g, ' ').trim();
    if (selfText.replace(/[^\p{L}]/gu, '').length >= 2) pool.push(...atomsOfLine(selfText, 'self', 0, a.line));
    const walk = (dir: -1 | 1) => { let dist = 0; for (let i = a.line + dir; i >= 0 && i < lines.length && dist < 3; i += dir) {
      if (anchorLine.has(i) || headingAt(i) || isNarr[i] || edu[i]) break; if (!lines[i].replace(/[^\p{L}]/gu, '')) continue; dist++;
      pool.push(...atomsOfLine(lines[i], dir === -1 ? 'above' : 'below', dist, i)); } };
    walk(-1); walk(1);
    return pool;
  };

  // pass 1: no layout knowledge; pass 2: with what the clearest entries show
  const choose = (pool: Atom[], prior: { sameLine: 'CT' | 'TC' | null; stacked: 'TC' | 'CT' | null }) => {
    const Ts = pool.filter((x) => x.t >= 0.5).sort((x, y) => y.t - x.t || x.dist - y.dist).slice(0, 5);
    const Cs = pool.filter((x) => x.c >= 0.4).sort((x, y) => y.c - x.c || x.dist - y.dist).slice(0, 5);
    const Ls = pool.filter((x) => x.l >= 0.5).sort((x, y) => y.l - x.l || x.dist - y.dist).slice(0, 3);
    let best: { T?: Atom; C?: Atom; L?: Atom; score: number } | null = null;
    const overlaps = (x: Atom, y: Atom) => x.line === y.line && !(x.last < y.first || y.last < x.first);
    for (const T of [undefined, ...Ts]) for (const C of [undefined, ...Cs]) {
      if (T && C && (overlaps(T, C) || T === C)) continue;
      for (const L of [undefined, ...Ls]) {
        if (L && ((T && overlaps(L, T)) || (C && overlaps(L, C)))) continue;
        let s = (T ? T.t : -0.35) + (C ? C.c : -0.3) + (L ? 0.25 * L.l : 0) - (T ? 0.05 * T.dist : 0) - (C ? 0.05 * C.dist : 0) - (L ? 0.03 * L.dist : 0);
        if (T && C) {
          const same = T.line === C.line; if (same) s += 0.12;
          if (!same && T.side !== C.side && T.side !== 'self' && C.side !== 'self') s -= 0.15;
          if (same && prior.sameLine) s += (T.pos < C.pos ? 'TC' : 'CT') === prior.sameLine ? 0.1 : -0.04;
          if (!same && T.side === C.side && prior.stacked) { const titleFirst = T.side === 'above' ? T.line < C.line : T.line < C.line; s += ((titleFirst ? 'TC' : 'CT') === prior.stacked ? 0.1 : -0.04); }
        }
        if (!best || s > best.score) best = { T, C, L, score: s };
      }
    }
    return best;
  };
  const rawPools = anchors.map(poolFor);
  // Where does this CV put the title and the employer: above the date, or below it? Decide from the entries that are clear, then let each
  // entry look only that way (a place may still be on the other side) — the lines between two jobs belong to ONE of them.
  const none = { sameLine: null, stacked: null };
  const only = (p: Atom[], keep: Atom['side'][]) => p.filter((x) => keep.includes(x.side));
  let up = 0, down = 0; for (const p of rawPools) { const a = choose(only(p, ['self', 'above']), none)?.score ?? -1; const b = choose(only(p, ['self', 'below']), none)?.score ?? -1; if (a - b > 0.25) up++; else if (b - a > 0.25) down++; }
  const orient: 'above' | 'below' | null = up > 0 && up >= 2 * down ? 'above' : down > 0 && down >= 2 * up ? 'below' : null;
  const pools = rawPools.map((p) => (orient ? p.filter((x) => x.side === 'self' || x.side === orient || (x.l >= 0.5 && x.t < 0.5 && x.c < 0.5)) : p));
  const first = pools.map((p) => choose(p, none));
  const tally = { sCT: 0, sTC: 0, vTC: 0, vCT: 0 };
  first.forEach((b) => { if (!b?.T || !b.C || b.T.t < 0.75 || b.C.c < 0.85) return; if (b.T.line === b.C.line) (b.C.pos < b.T.pos ? tally.sCT++ : tally.sTC++); else if (b.T.side === b.C.side) (b.T.line < b.C.line ? tally.vTC++ : tally.vCT++); });
  const prior = { sameLine: tally.sCT > tally.sTC ? 'CT' as const : tally.sTC > tally.sCT ? 'TC' as const : null, stacked: tally.vTC > tally.vCT ? 'TC' as const : tally.vCT > tally.vTC ? 'CT' as const : null };

  const jobs: Job[] = anchors.map((a, k) => {
    const b = choose(pools[k], prior);
    const T = b?.T && b.T.t >= 0.5 ? b.T : undefined; const C = b?.C && b.C.c >= (b.C.dist > 1 ? 0.55 : 0.4) ? b.C : undefined; const L = b?.L;
    const layout = T && C ? (T.line === C.line ? (T.pos < C.pos ? 'TC' : 'CT') : T.line < C.line ? 'T/C' : 'C/T') : T ? 'T' : C ? 'C' : '-';
    return { line: orig[a.line], title: T?.text, company: C?.text, location: L?.place ?? (L ? placeOf(L.text)?.value : undefined), start: a.start, end: a.end, current: a.current, dateText: a.text, confidence: Math.min(T?.t ?? 0, C?.c ?? 0), t: T?.t ?? 0, c: C?.c ?? 0, layout };
  });
  return jobs;
}

/**
 * The current job: the one marked Present / Till date / Since…; if several are, the one that started last (ties: the one listed first); a parent
 * line ("ExxonMobil – Bangalore · Duration: May 2020 – Till Date") and its role lines ("System Architect – … (Feb 2022 – Present)") are put together.
 * With no job marked current the most recent one is returned, flagged.
 */
export function currentJob(jobs: Job[]): { job: Job; marked: boolean } | null {
  if (!jobs.length) return null;
  const cur = jobs.filter((j) => j.current);
  if (cur.length) {
    // is the list newest-first (the usual way) or oldest-first? Look at how the start dates run down the page.
    const starts = jobs.map((j) => j.start).filter((x): x is number => x !== null); let up = 0, down = 0; for (let i = 1; i < starts.length; i++) { if (starts[i] > starts[i - 1]) up++; else if (starts[i] < starts[i - 1]) down++; }
    const oldestFirst = up > down;
    const main = oldestFirst ? cur[cur.length - 1] : cur[0];
    const job = { ...main };
    // a role line without an employer takes the employer of the parent line just above it; a parent line without a role takes the role below it
    const near = cur.filter((j) => j !== main && Math.abs(j.line - main.line) <= 8 && ((j.company && !j.title) || (j.title && !j.company) || (!job.title && j.title) || (!job.company && j.company)));
    for (const n of near) { if (!job.company && n.company) { job.company = n.company; job.c = n.c; } if (!job.location && n.location) job.location = n.location; if (!job.title && n.title) { job.title = n.title; job.t = n.t; } }
    // a weak employer on a role line ("Global Projects") yields to a clear one on the parent line
    const parent = cur.find((n) => n !== main && n.line < job.line && job.line - n.line <= 8 && n.company && n.c >= 0.8 && !n.title);
    if (parent && (job.c < 0.7 || !job.company) && parent.company) { job.company = parent.company; job.c = parent.c; if (parent.location) job.location ??= parent.location; }
    return { job, marked: true };
  }
  const dated = jobs.filter((j) => j.end !== null || j.start !== null).sort((x, y) => (y.end ?? y.start ?? 0) - (x.end ?? x.start ?? 0) || x.line - y.line);
  return dated[0] ? { job: dated[0], marked: false } : null;
}

/** "Mahindra Last Mile Mobility Ltd" and "MAHINDRA LAST MILE MOBILITY" are the same employer. */
export function sameCompany(a: string, b: string): boolean {
  const n = (x: string) => x.toLowerCase().replace(/[^a-z0-9& ]+/g, ' ').replace(/\b(?:ltd|limited|pvt|private|inc|llc|llp|plc|corp|corporation|co|company)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const x = n(a), y = n(b); return !!x && !!y && (x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `));
}
export function hasLegalSuffix(text: string): boolean { return LEGAL.test(text); }
/** A "Title - Company" or "Company | Title" line near the top of a CV (the candidate's own headline): the title and the employer in it, if both are clear. */
export function headlineRole(line: string): { title: string; company: string } | null {
  if (RANGE.test(line) || /@|https?:/i.test(line)) return null;
  const atoms = atomsOfLine(line, 'self', 0, 0); const T = atoms.filter((a) => a.t >= 0.7).sort((x, y) => y.t - x.t)[0]; if (!T) return null;
  const C = atoms.filter((a) => a.c >= 0.7 && !(a.line === T.line && !(a.last < T.first || T.last < a.first))).sort((x, y) => y.c - x.c)[0]; if (!C) return null;
  return { title: T.text, company: C.text };
}
