import { CITIES, type ParseResult } from '../nl/common';
import type { CandidateInput } from '../nl/candidateParser';
import { digitsOf, EMAIL_RE, samePhone } from '../contact';

/**
 * Reads the text of a CV and proposes the candidate's name, phone numbers, email addresses, current company, designation and location.
 *
 * Rules, not guesswork dressed up as certainty:
 *   - e-mails and phone numbers are found by pattern, with dates, pin codes, ID numbers and salary figures ruled out;
 *   - the name is the best-scoring line near the top (cross-checked against the e-mail address); failing that it is read from the e-mail or the file name — and flagged;
 *   - the current role comes from a labelled line, else the job marked Present / Till date, else the top "headline" — and is flagged whenever it was inferred;
 *   - nothing is invented: a field the CV does not clearly give is left empty and listed as "not provided".
 * Pure function: no browser APIs, so it is unit-tested on real PDF / Word files.
 */

export type CvFields = Pick<CandidateInput, 'name' | 'phone' | 'email' | 'current_company' | 'designation' | 'current_location'> & { phone2: string; email2: string };
export type CvResult = ParseResult<CvFields>;
const FIELDS: (keyof CvFields)[] = ['name', 'phone', 'phone2', 'email', 'email2', 'current_company', 'designation', 'current_location'];
const WANTED: (keyof CvFields)[] = ['name', 'phone', 'email', 'current_company', 'designation', 'current_location'];

// ------------------------------------------------------------------------------------------------ vocabularies
const EXTRA_CITIES = ['Greater Noida', 'Ghaziabad', 'Secunderabad', 'Mysuru', 'Mysore', 'Mangaluru', 'Mangalore', 'Thiruvananthapuram', 'Trivandrum', 'Bhopal', 'Patna', 'Ranchi', 'Guwahati', 'Dehradun', 'Ludhiana', 'Amritsar',
  'Kanpur', 'Rajkot', 'Aurangabad', 'Gandhinagar', 'Vijayawada', 'Madurai', 'Jamshedpur', 'Raipur', 'Goa', 'Panaji', 'Pimpri-Chinchwad', 'Abu Dhabi', 'Sharjah', 'Doha', 'Riyadh', 'Jeddah', 'Muscat', 'Kuwait City', 'Manama',
  'New York', 'San Francisco', 'San Jose', 'Toronto', 'Sydney', 'Melbourne', 'Hong Kong', 'Kuala Lumpur', 'Dhaka', 'Kathmandu', 'Colombo', 'Frankfurt', 'Amsterdam', 'Paris', 'Berlin', 'Dublin', 'Tokyo', 'Shanghai'];
const ALL_CITIES = [...new Set([...CITIES.filter((c) => c !== 'Remote'), ...EXTRA_CITIES])];
const CITY_ALIAS: Record<string, string> = { bangalore: 'Bengaluru', gurgaon: 'Gurugram', mysore: 'Mysuru', mangalore: 'Mangaluru', trivandrum: 'Thiruvananthapuram' };
const CITY_RE = new RegExp(`(?:^|[^A-Za-z])(${[...ALL_CITIES].sort((a, b) => b.length - a.length).map((c) => c.replace(/[-\s]/g, '[-\\s]+')).join('|')})(?![A-Za-z])`, 'gi');
/** City names found in a piece of text, canonical spelling, in order. */
export function citiesIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(CITY_RE)) {
    const raw = m[1].replace(/[-\s]+/g, ' ').toLowerCase(); const hit = ALL_CITIES.find((c) => c.replace(/[-\s]+/g, ' ').toLowerCase() === raw); if (!hit) continue;
    const name = CITY_ALIAS[hit.toLowerCase()] ?? hit; if (!out.includes(name)) out.push(name);
  }
  return out.filter((c) => !(c === 'Mumbai' && out.includes('Navi Mumbai')) && !(c === 'Delhi' && out.includes('New Delhi')));
}

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE = `(?:${MONTH}\\.?,?\\s*(?:19|20)\\d{2}|(?:0?[1-9]|1[0-2])[/.](?:19|20)\\d{2}|(?:19|20)\\d{2})`;
const NOW = '(?:present|current(?:ly)?|till\\s+date|to\\s+date|till\\s+now|till\\s+today|now|ongoing|continuing|date)';
const RANGE = new RegExp(`(${DATE})\\s*(?:-|–|—|to|till|until)\\s*(${DATE}|${NOW})\\b(?:\\s*\\([^)]*\\))?`, 'i');
const SINCE = new RegExp(`\\b(?:since|from|w\\.?e\\.?f\\.?)\\s*:?\\s*${DATE}(?!\\s*(?:-|–|—|to|till|until)\\s*(?:${DATE}))(?:\\s*\\([^)]*\\))?`, 'i');
const NOW_RE = new RegExp(`^${NOW}$`, 'i');

const DESIG = /\b(?:chief|ceo|cfo|cto|coo|cmo|chro|cio|cxo|president|vice[\s-]+president|vp|avp|svp|evp|director|managing\s+director|md|partner|founder|co-?founder|owner|head|general\s+manager|gm|dgm|agm|manager|associate|assistant|lead|principal|architect|engineer|developer|analyst|consultant|specialist|executive|officer|controller|supervisor|coordinator|strategist|advis[eo]r|administrator|accountant|auditor|scientist|professor|lecturer|trainee|intern|recruiter|programmer|designer|planner|buyer|superintendent|in-?charge|representative|secretary|vice|sr\.?|jr\.?)\b/i;
const COMPANY = /\b(?:ltd|limited|pvt|private|inc|incorporated|llc|llp|plc|gmbh|corp|corporation|company|co\.|technologies|technology|solutions|industries|industry|group|bank|holdings|enterprises|services|systems|consultants|consulting|associates|foods|motors|labs|laboratories|pharma|pharmaceuticals|logistics|retail|capital|finance|financial|insurance|airlines|steel|cement|power|energy|infra|infrastructure|engineering|textiles|chemicals|telecom|software|networks|partners|university|institute|hospital|fintech|payments|trading|projects|constructions?|developers|realty|media|communications|electricals?|electronics|automotive|ventures|international|global|worldwide)\b/i;
const CORP_FORM = /\b(?:ltd|limited|pvt|private|inc|incorporated|llc|llp|plc|gmbh|corp|corporation|co\.)\b/i;
/** A department that qualifies a designation ("Senior Manager - Finance & Accounts"), not a company. */
const DEPT = /\b(?:finance|financial|accounts?|accounting|operations|sales|marketing|hr|human\s+resources|it|technology|engineering|procurement|sourcing|supply\s+chain|plant|manufacturing|quality|production|logistics|strategy|business\s+development|commercial|legal|audit|risk|treasury|r&d|research|product|design|admin(?:istration)?|customer\s+(?:success|service)|digital|data|analytics|payments|retail|banking|credit|communications|corporate\s+affairs)\b/i;
const PLACES = /^(?:india|uae|u\.a\.e\.?|united arab emirates|usa|u\.s\.a\.?|united states|uk|u\.k\.?|united kingdom|singapore|qatar|oman|kuwait|bahrain|saudi arabia|maharashtra|tamil nadu|karnataka|delhi ncr|ncr|haryana|gujarat|telangana|andhra pradesh|kerala|west bengal|rajasthan|uttar pradesh|madhya pradesh|punjab|odisha|bihar|jharkhand|chhattisgarh|assam|uttarakhand|goa)$/i;
const HEADER = /^(?:resume|r[eé]sum[eé]|curriculum\s+vitae|cv|bio-?data|profile|personal\s+(?:details|information|profile|data)|contact(?:\s+(?:details|information|info|me|no\.?))?|address|e-?mail(?:\s+id)?|phone|mobile|summary|professional\s+summary|career\s+(?:objective|summary|profile|history)|objective|experience|work\s+experience|professional\s+experience|work\s+history|employment(?:\s+(?:history|details))?|education(?:al)?(?:\s+(?:qualifications?|background))?|academic(?:\s+(?:qualifications?|background))?|qualifications?|skills|top\s+skills|key\s+skills|technical\s+skills|core\s+competenc(?:y|ies)|languages?|certifications?|licen[cs]es?|declaration|references?|interests|hobbies|achievements|projects|about(?:\s+me)?|page\s*\d+(?:\s+of\s+\d+)?)\s*:?$/i;
const EXPERIENCE_HEADER = /^(?:(?:work|professional|employment|career)\s+)?(?:experience|history|background)|employment(?:\s+(?:history|details))?|career\s+(?:history|summary)|work\s+history\s*:?$/i;
const STOP_SECTION = /^(?:education(?:al)?(?:\s+(?:qualifications?|background))?|academic(?:\s+(?:qualifications?|background))?|qualifications?|skills|technical\s+skills|key\s+skills|certifications?|projects|personal\s+(?:details|information)|declaration|references?|languages?|interests|hobbies|achievements)\s*:?$/i;
const SKILLISH = /^(?:top\s+skills|skills|key\s+skills|technical\s+skills|core\s+competenc(?:y|ies)|languages?|certifications?|interests|hobbies|achievements)\s*:?$/i;
const SKILL_WORD = /\b(?:management|strategy|strategic|negotiation|sourcing|procurement|leadership|communication|excel|analytics|planning|operations|marketing|sales|finance|accounting|budgeting|forecasting|supply|chain|category|stakeholder|compliance|audit|taxation|recruitment|engineering|technology|automation|python|java|sql|cloud)\b/i;

// ------------------------------------------------------------------------------------------------ small helpers
const cleanLine = (s: string) => s.replace(/[•▪●◦➢✓✔·▪●•◦➢✓]/g, '-').replace(/\t+| {3,}/g, ' | ').replace(/(?:\s*\|\s*){2,}/g, ' | ').replace(/\s+/g, ' ').trim();
const trimEdge = (s: string) => s.replace(/^[\s,;:.|\-–—@/]+|[\s,;:.|\-–—@/]+$/g, '').replace(/\s+/g, ' ');
const wordsOf = (s: string) => s.split(/\s+/).filter(Boolean);
const titleCase = (s: string) => s.replace(/\p{L}[\p{L}'’.-]*/gu, (w) => (w.length > 1 && w === w.toUpperCase() ? w.charAt(0) + w.slice(1).toLowerCase() : w));
/** "sunita rao" / "SUNITA RAO" → "Sunita Rao" (for names rebuilt from an e-mail address or file name, which have no capitals of their own) */
const capitalise = (s: string) => s.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());
const hasDate = (s: string) => RANGE.test(s) || SINCE.test(s);

interface Range { text: string; current: boolean }
function dateIn(line: string): Range | null {
  const r = line.match(RANGE); if (r) return { text: r[0], current: NOW_RE.test(r[2].trim()) };
  const s = line.match(SINCE); if (s) return { text: s[0], current: true };
  return null;
}
const stripDate = (line: string): string => trimEdge(line.replace(RANGE, ' ').replace(SINCE, ' ').replace(/\(\s*\d+\s*(?:years?|yrs?)(?:\s*\d+\s*(?:months?|mos?))?\s*\)/gi, ' ').replace(/[([]\s*[)\]]/g, ' '));

export type Kind = 'D' | 'C' | 'c' | 'L' | 'O'; // designation · company (suffix) · company (weak guess) · location · other
/** What does this piece of a line look like? */
function kindOf(seg: string): Kind {
  const t = trimEdge(seg); const w = wordsOf(t);
  if (!t || w.length > 9 || /[@]|https?:|www\./i.test(t) || /^-/.test(seg.trim()) || /[.!]$/.test(t) && w.length > 4) return 'O';
  if (HEADER.test(t) || hasDate(t)) return 'O';
  if (PLACES.test(t)) return 'L';
  if (citiesIn(t).length && w.length <= 3 && !DESIG.test(t) && !COMPANY.test(t)) return 'L';
  if (COMPANY.test(t) && !(DESIG.test(t) && !/\b(?:ltd|limited|pvt|private|inc|llc|llp)\b/i.test(t))) return 'C';
  if (DESIG.test(t)) return 'D';
  if (/\d/.test(t) || SKILL_WORD.test(t) && w.length > 3) return 'O';
  if (/^[A-Z0-9][\w&'’.-]*(?:\s+[A-Z0-9&][\w&'’.-]*){0,4}$/.test(t) && !/^(?:and|the|of|in|at)$/i.test(t)) return 'c';
  return 'O';
}
export interface Seg { text: string; kind: Kind; sep: string }
/** Splits "Head of Sales, Vedanta Foods Pvt Ltd, Gurugram" or "Chief Financial Officer - Emirates Logistics LLC" into typed pieces. A designation keeps a short trailing qualifier ("Vice President - Operations"). */
export function segments(line: string): Seg[] {
  const parts: { text: string; sep: string }[] = []; const re = /\s+[-–—|@:]\s+|\s+at\s+|\s*\|\s*|,\s+|\t+| {3,}/gi; let last = 0;
  for (const m of line.matchAll(re)) { parts.push({ text: line.slice(last, m.index), sep: m[0].trim() || ' ' }); last = (m.index ?? 0) + m[0].length; }
  parts.push({ text: line.slice(last), sep: '' });
  const typed: Seg[] = parts.map((p) => ({ text: trimEdge(p.text), kind: kindOf(p.text), sep: p.sep })).filter((p) => p.text);
  // glue "Vice President" + "Operations" (an unlabelled short tail after a designation) back into one designation
  const out: Seg[] = [];
  for (let i = 0; i < typed.length; i++) {
    const cur = typed[i]; const nxt = typed[i + 1];
    if (cur.kind === 'D' && nxt && (nxt.kind === 'O' || nxt.kind === 'c' || (nxt.kind === 'C' && DEPT.test(nxt.text) && !CORP_FORM.test(nxt.text))) && wordsOf(nxt.text).length <= 4 && /^[-–—,/&]$/.test(cur.sep) && !hasDate(nxt.text) && !/[@\d]/.test(nxt.text) && !(nxt.kind === 'c' && typed[i + 2]?.kind === 'L')) {
      out.push({ text: `${cur.text} ${cur.sep === ',' ? ',' : cur.sep} ${nxt.text}`.replace(/\s+,/g, ','), kind: 'D', sep: nxt.sep }); i++;
    } else out.push(cur);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ e-mail and phone
const EMAIL_FIND = /[A-Za-z0-9][A-Za-z0-9._%+'-]*@[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z]{2,}/g;
const PHONE_FIND = /(?:\+|00)?\(?\d[\d\s().-]{6,17}\d/g;
const PHONE_LABEL = /\b(?:mobile|mob|cell|phone|ph|tel|telephone|contact(?:\s+no)?|whats\s?app|call|m|p|t)\b\s*(?:no\.?|number|#)?\s*[:.\-–]?\s*$/i;
const NOT_PHONE_BEFORE = /(?:aadh?aar|pan|passport|dob|d\.o\.b|date\s+of\s+birth|ctc|salary|lpa|emp(?:loyee)?\s*(?:id|code|no)|pin\s*code|pincode|pin|uan|esic|dl|voter)\W*(?:no\.?|number|card|#)?\W*$/i;

interface Found { value: string; line: number; pos: number; score: number }
function findEmails(lines: string[], stopAt: number): Found[] {
  const out: Found[] = [];
  lines.forEach((l, i) => { if (i >= stopAt) return; for (const m of l.matchAll(EMAIL_FIND)) { const v = m[0].replace(/[.,;]+$/, ''); if (EMAIL_RE.test(v)) out.push({ value: v.toLowerCase(), line: i, pos: m.index ?? 0, score: 0 }); } });
  const seen = new Set<string>(); return out.filter((e) => (seen.has(e.value) ? false : (seen.add(e.value), true)));
}
function findPhones(lines: string[], stopAt: number): Found[] {
  const out: Found[] = [];
  lines.forEach((l, i) => {
    if (i >= stopAt) return;
    for (const m of l.matchAll(PHONE_FIND)) {
      const idx = m.index ?? 0; const raw = m[0].replace(/[\s.()-]+$/, '').replace(/^[\s.]+/, ''); const prev = l.slice(0, idx);
      if (/[\w@]$/.test(prev) || /^[\w@]/.test(l.slice(idx + m[0].length))) continue; // inside a word / e-mail / url
      const digits = digitsOf(raw);
      if (digits.length < 8 || digits.length > 15) continue;
      if (/^(?:19|20)\d{2}\D+(?:19|20)\d{2}$/.test(raw) || /^\d{1,2}[-./\s]\d{1,2}[-./\s](?:19|20)?\d{2}$/.test(raw)) continue; // a date range or a date
      if (/^(\d)\1+$/.test(digits)) continue;
      if (NOT_PHONE_BEFORE.test(prev.slice(-26))) continue;
      const plus = /^(?:\+|00)/.test(raw); const labelled = PHONE_LABEL.test(prev.slice(-22)) || /\b(?:mobile|phone|contact|cell|tel)\b/i.test(l);
      const looks = plus || labelled || (digits.length >= 10 && digits.length <= 13 && (/^0/.test(digits) || /^(?:91)?[6-9]/.test(digits) || /^[2-5]/.test(digits)));
      if (!looks) continue;
      const mobile = /^(?:\+?91|0)?[6-9]\d{9}$/.test(digits) || (plus && !/^\+?91/.test(digits) && !/^0[1-5]/.test(digits)); // an Indian mobile starts 6–9; 0 + 1–5… is a landline with an area code
      out.push({ value: raw, line: i, pos: idx, score: (plus ? 2 : 0) + (labelled ? 2 : 0) + (mobile ? 2 : 0) + (/\b(?:mobile|mob|cell|whats\s?app)\b/i.test(l) ? 1 : 0) + (i < 15 ? 1 : 0) });
    }
  });
  const kept: Found[] = []; for (const p of out) if (!kept.some((k) => samePhone(k.value, p.value))) kept.push(p);
  return kept;
}

// ------------------------------------------------------------------------------------------------ the parser
const LABELS: { key: keyof CvFields; re: RegExp }[] = [
  { key: 'name', re: /^(?:candidate\s+|full\s+)?name\s*[:\-–]\s*(.+)$/i },
  { key: 'designation', re: /^(?:current\s+|present\s+)?(?:designation|position|job\s+title|role|title)\s*[:\-–]\s*(.+)$/i },
  { key: 'current_company', re: /^(?:current\s+|present\s+)?(?:company|organi[sz]ation|employer|firm)(?:\s+name)?\s*[:\-–]\s*(.+)$/i },
  { key: 'current_location', re: /^(?:current\s+|present\s+)?(?:location|city|place|based\s+(?:in|at)|residing\s+(?:in|at))\s*[:\-–]\s*(.+)$/i },
];

export function parseCv(rawText: string, opts: { fileName?: string } = {}): CvResult {
  const lines = rawText.split(/\n+/).map(cleanLine).filter((l) => l && !/^[|\-–—\s]+$/.test(l));
  const f: Partial<CvFields> = {}; const inferred = new Set<string>(); const ambiguous: Record<string, string> = {};
  const refAt = lines.findIndex((l, i) => i > 4 && /^(?:references?|referees?)\s*:?$/i.test(l)); const stop = refAt === -1 ? lines.length : refAt;

  // ---- e-mail and phone
  const emails = findEmails(lines, stop); const phones = findPhones(lines, stop);
  if (emails[0]) f.email = emails[0].value; if (emails[1]) f.email2 = emails[1].value;
  if (emails.length > 2) ambiguous.email = `${emails.length} e-mail addresses were found; the first two were used.`;
  if (phones.length) {
    const best = [...phones].sort((a, b) => b.score - a.score || a.line - b.line || a.pos - b.pos)[0];
    f.phone = best.value; const second = phones.filter((p) => p !== best).sort((a, b) => a.line - b.line || a.pos - b.pos)[0]; if (second) f.phone2 = second.value;
    if (phones.length > 2) ambiguous.phone = `${phones.length} phone numbers were found; two were used.`;
  }

  // ---- labelled lines ("Name: …", "Current Designation: …") win over everything else
  for (const l of lines.slice(0, stop)) for (const { key, re } of LABELS) { const m = l.match(re); if (m && !f[key]) { const v = trimEdge(m[1]); if (v && v.length <= 80 && !/@/.test(v)) (f as Record<string, string>)[key] = key === 'name' ? titleCase(v) : v; } }
  if (f.current_location) { const c = citiesIn(f.current_location)[0]; f.current_location = c ?? trimEdge(f.current_location.split(/[,|(]/)[0]); }

  // ---- name
  if (!f.name) {
    const local = (f.email ?? '').split('@')[0].toLowerCase().split(/[._\-+\d]+/).filter((t) => t.length >= 2);
    let best: { v: string; score: number } | null = null;
    lines.slice(0, 14).forEach((l, i) => {
      const prevWindow = lines.slice(Math.max(0, i - 5), i);
      for (const seg of l.split(/\s+[|–—-]\s+|\s{3,}|\t+/)) {
        const t0 = trimEdge(seg).replace(/^(?:mr|mrs|ms|miss|dr|prof|shri|smt|sri)\.?\s+/i, '').replace(/[,(]\s*(?:mba|cfa|ca|cs|pmp|phd|b\.?tech|m\.?tech|b\.?e|llb|cma|icwa)\b.*$/i, '');
        const tk = wordsOf(t0); if (tk.length < 2 || tk.length > 5 || t0.length > 45) continue;
        if (!tk.every((w) => /^[\p{L}][\p{L}.'’-]*$/u.test(w)) || !tk.every((w) => /^(?:\p{Lu}[\p{L}.'’-]*|(?:de|van|von|bin|bint|al|el|di|da|dos|der|ter|la|le)|\p{Lu}\.?)$/u.test(w))) continue;
        if (HEADER.test(t0) || DESIG.test(t0) || COMPANY.test(t0) || citiesIn(t0).length) continue;
        let s = 1 + (tk.length <= 3 ? 1 : 0) + (i <= 2 ? 2 : i <= 6 ? 1 : 0);
        if (tk.every((w) => w === w.toUpperCase()) && i <= 4) s += 2;
        const lower = tk.map((w) => w.toLowerCase().replace(/[^a-z]/g, ''));
        if (local.length && lower.some((w) => w.length >= 3 && local.some((p) => p === w || (p.length >= 3 && (w.startsWith(p) || p.startsWith(w)))))) s += 4;
        const next = lines[i + 1]; if (next && (DESIG.test(next) || /\s(?:at|@)\s/i.test(next)) && !hasDate(next)) s += 3;
        if (prevWindow.some((p) => SKILLISH.test(p))) s -= 4; if (lower.some((w) => SKILL_WORD.test(w))) s -= 3;
        if (tk.length > 4) s -= 2; if (tk.some((w) => w.replace('.', '').length < 2 && !w.endsWith('.'))) s -= 1;
        if (!best || s > best.score) best = { v: titleCase(t0), score: s };
      }
    });
    if (best && (best as { score: number }).score >= 3) f.name = (best as { v: string }).v;
    else {
      const fromMail = (f.email ?? '').split('@')[0].split(/[._\-+]+/).filter((t) => /^[a-z]{2,}$/i.test(t));
      const fromFile = (opts.fileName ?? '').replace(/\.[a-z0-9]+$/i, '').replace(/[_\-.]+/g, ' ').replace(/\b(?:cv|resume|r[eé]sum[eé]|curriculum|vitae|updated|latest|final|new|profile|naukri|linkedin|\d+)\b/gi, ' ').trim().split(/\s+/).filter((t) => /^[A-Za-z]{2,}$/.test(t));
      if (fromMail.length >= 2 && fromMail.length <= 4) { f.name = capitalise(fromMail.join(' ')); inferred.add('name'); ambiguous.name = 'No name line was found at the top of the CV; this was made from the e-mail address.'; }
      else if (fromFile.length >= 2 && fromFile.length <= 4) { f.name = capitalise(fromFile.join(' ')); inferred.add('name'); ambiguous.name = 'No name line was found in the CV; this was made from the file name.'; }
    }
  }
  const nameLine = f.name ? lines.findIndex((l) => l.toLowerCase().includes(f.name!.toLowerCase().split(' ')[0]) && l.toLowerCase().includes(f.name!.toLowerCase().split(' ').slice(-1)[0])) : -1;

  // ---- current role: designation and company
  const expHeader = lines.findIndex((l, i) => i > 0 && EXPERIENCE_HEADER.test(l.replace(/\s*:$/, '')) && wordsOf(l).length <= 4);
  let role: { d?: Seg; c?: Seg; current: boolean; at: number } | null = null;
  const scanFrom = expHeader >= 0 ? expHeader + 1 : Math.max(1, nameLine + 1);
  const entries: { i: number; current: boolean }[] = [];
  for (let i = scanFrom; i < stop && i < scanFrom + 70; i++) {
    if (STOP_SECTION.test(lines[i].replace(/\s*:$/, ''))) break;
    const d = dateIn(lines[i]); if (d) entries.push({ i, current: d.current });
  }
  const pick = entries.find((e) => e.current) ?? entries[0];
  if (pick) {
    const i = pick.i; const pool: { s: Seg; dist: number }[] = [];
    // the date line itself (date removed), then the lines around it; a neighbour that has its own date belongs to another job
    const add = (idx: number, dist: number) => { const l = lines[idx]; if (l === undefined) return; const text = idx === i ? stripDate(l) : hasDate(l) ? '' : l; for (const s of segments(text)) pool.push({ s, dist }); };
    // How does this CV lay a job out? If the date line also names the company or role ("ABC Ltd, Mumbai | Jan 2019 - Present", "Since Aug 2021 : Head of Sales, …"),
    // the rest of the job is just below it. If the date stands alone, the role and company are the lines ABOVE it — the lines below belong to the next (older) job.
    add(i, 0);
    const inline = segments(stripDate(lines[i])).some((s) => s.kind === 'C' || s.kind === 'D' || s.kind === 'c');
    if (inline) { add(i + 1, 1); add(i + 2, 2); add(i - 1, 1); add(i - 2, 2); }
    else { add(i - 1, 1); add(i - 2, 2); add(i - 3, 3); if (!pool.some((p) => p.s.kind === 'D' || p.s.kind === 'C')) { add(i + 1, 1); add(i + 2, 2); } }
    const near = (k: Kind[]) => pool.filter((p) => k.includes(p.s.kind)).sort((a, b) => a.dist - b.dist)[0]?.s;
    const d = near(['D']); const c = near(['C']) ?? near(['c']);
    if (d || c) role = { d, c, current: pick.current, at: i };
  }
  // headline fallback: "VP Sourcing at Godrej" / "Chief Financial Officer | Dubai, UAE" near the top
  let headline: { d?: Seg; c?: Seg } | null = null;
  for (let i = Math.max(0, nameLine); i < Math.min(lines.length, Math.max(nameLine, 0) + 7); i++) {
    if (i === nameLine || hasDate(lines[i]) || HEADER.test(lines[i]) || /@/.test(lines[i]) || PHONE_FIND.test(lines[i])) { PHONE_FIND.lastIndex = 0; continue; } PHONE_FIND.lastIndex = 0;
    const sg = segments(lines[i]); const d = sg.find((s) => s.kind === 'D'); if (!d || wordsOf(lines[i]).length > 14) continue;
    const idx = sg.indexOf(d); const c = sg.slice(idx + 1).find((s) => s.kind === 'C' || (s.kind === 'c' && /^(?:at|@)$/i.test(sg[idx].sep))); headline = { d, c }; break;
  }
  if (!f.designation || !f.current_company) {
    if (role && role.current) {
      if (!f.designation && role.d) f.designation = role.d.text; if (!f.current_company && role.c) { f.current_company = role.c.text; if (role.c.kind === 'c') inferred.add('current_company'); }
    } else if (headline && (headline.d || headline.c)) {
      if (!f.designation && headline.d) f.designation = headline.d.text; if (!f.current_company && headline.c) f.current_company = headline.c.text;
      if (role) { if (!f.designation && role.d) { f.designation = role.d.text; inferred.add('designation'); } if (!f.current_company && role.c) { f.current_company = role.c.text; inferred.add('current_company'); } }
    } else if (role) {
      if (!f.designation && role.d) { f.designation = role.d.text; inferred.add('designation'); }
      if (!f.current_company && role.c) { f.current_company = role.c.text; inferred.add('current_company'); }
      ambiguous.designation = 'No job is marked Present / Till date, so the most recent one listed was used. Please check.';
    }
  }

  // ---- location: labelled → header area of the CV → the current job's line
  if (!f.current_location) {
    const headEnd = expHeader >= 0 ? expHeader : Math.min(lines.length, 14);
    // only short, label-like lines: "Pune", "Mumbai, Maharashtra, India", "Flat 4, Sector 21, Gurgaon - 122001" — never a sentence ("Previously at Deloitte in London, now …")
    // prose has plain lowercase words; an address is capitalised words and numbers
    const sentence = (l: string) => wordsOf(l).length > 16 || wordsOf(l).filter((t) => /^[a-z]{3,}[,.]?$/.test(t)).length >= 4 || /[a-z]\.$/.test(l);
    for (const l of lines.slice(0, headEnd)) { if (sentence(l)) continue; const c = citiesIn(l.replace(EMAIL_FIND, ' ').replace(/\b(?:linkedin|https?:)\S*/gi, ' '))[0]; if (c) { f.current_location = c; break; } }
    if (!f.current_location && role) { const c = citiesIn(stripDate(lines[role.at]))[0]; if (c) { f.current_location = c; inferred.add('current_location'); } }
  }

  const fields: Partial<CvFields> = {}; for (const k of FIELDS) if (f[k]) fields[k] = f[k];
  return { fields, inferred: [...inferred].filter((k) => k in fields), ambiguous, missing: WANTED.filter((k) => !fields[k]), unused: [], source: 'cv' };
}
