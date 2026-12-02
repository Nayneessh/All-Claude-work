import { levelOf } from './jd';
import { lines, prepare, type Prepared } from './text';

export interface Range { from: number; to: number; present: boolean }
export interface CvProfile {
  prepared: Prepared; words: number;
  /** total working years: from the dated jobs, or the CV's own statement, whichever is larger */
  years: number | null; yearsFromDates: number | null; yearsStated: number | null;
  ranges: Range[]; gaps: { from: string; to: string; months: number }[]; shortStints: number; stints: number; avgTenureYears: number | null;
  titles: string[]; numbers: number; hasTeamSize: boolean; hasBudget: boolean; hasReporting: boolean; hasDates: boolean;
}

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const NOW_WORD = '(present|current(?:ly)?|till date|to date|till now|ongoing|now|today|date)';
const R_MONTH = new RegExp(`${MON}\\.?,?\\s*['’]?(\\d{2,4})\\s*(?:-|to|until|till|–)\\s*(?:${MON}\\.?,?\\s*['’]?(\\d{2,4})|${NOW_WORD})`, 'gi');
const R_NUM = new RegExp(`(?<![\\d/])(\\d{1,2})\\s*[/.]\\s*((?:19|20)\\d{2})\\s*(?:-|to|until|–)\\s*(?:(\\d{1,2})\\s*[/.]\\s*((?:19|20)\\d{2})|${NOW_WORD})`, 'gi');
const R_YEAR = new RegExp(`(?<![\\d/.])((?:19|20)\\d{2})\\s*(?:-|to|until|–)\\s*(?:((?:19|20)\\d{2})(?![\\d/])|${NOW_WORD}|(\\d{2})(?![\\d/]))`, 'gi');
const EDU_LINE = /\b(b\.?tech|btech|b\.?e\b|m\.?tech|mba|pgdm|b\.?com|m\.?com|b\.?sc|m\.?sc|bachelor|master of|diploma|graduat|university|college|school|class x|hsc|ssc|10th|12th|cbse|icse|ph\.?d|degree|certification|certified|course)\b/i;
const EDU_HEAD = /^(education|academic|academics|qualifications?|scholastic|certifications?|courses|training|educational)\b/i;
const WORK_HEAD = /^(experience|employment|work|professional|career|summary|profile|skills|achievements|awards|personal|references|projects|key|responsibilit|technical)\b/i;

const yy = (s: string, nowYear: number): number => { const n = Number(s); if (s.length === 4) return n; return n <= (nowYear % 100) + 1 ? 2000 + n : 1900 + n; };
const idx = (year: number, month: number) => year * 12 + month; // months since year 0
const fmt = (i: number) => `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][i % 12]} ${Math.floor(i / 12)}`;

/** Employment date ranges in a CV text ("Jan 2015 – Present", "03/2014 – 05/2019", "2012–2018"), skipping the education section. */
export function readRanges(text: string, now: Date): Range[] {
  const nowIdx = idx(now.getFullYear(), now.getMonth()); const out: Range[] = []; let inEdu = false;
  for (const raw of lines(text)) {
    const head = raw.replace(/[:：]\s*$/, '').trim();
    if (head.length <= 40 && EDU_HEAD.test(head)) { inEdu = true; continue; }
    if (head.length <= 40 && WORK_HEAD.test(head)) { inEdu = false; continue; }
    if (inEdu) continue;
    const l = raw.replace(/[–—−]/g, '-'); if (EDU_LINE.test(l) && !/\b(manager|head|director|lead|vp|officer|executive|analyst|engineer)\b/i.test(l)) continue;
    const used: [number, number][] = []; const free = (a: number, b: number) => used.every(([x, y]) => b <= x || a >= y);
    const push = (a: number, b: number, present: boolean, m: RegExpMatchArray) => { if (b < a || a < idx(1970, 0) || b - a > 45 * 12) return; if (!free(m.index ?? 0, (m.index ?? 0) + m[0].length)) return; used.push([m.index ?? 0, (m.index ?? 0) + m[0].length]); out.push({ from: a, to: Math.min(b, nowIdx), present }); };
    for (const m of l.matchAll(R_MONTH)) {
      const a = idx(yy(m[2], now.getFullYear()), MONTHS[m[1].slice(0, 3).toLowerCase()]);
      if (m[5]) push(a, nowIdx, true, m); else push(a, idx(yy(m[4], now.getFullYear()), MONTHS[m[3].slice(0, 3).toLowerCase()]), false, m);
    }
    for (const m of l.matchAll(R_NUM)) {
      const a = idx(Number(m[2]), Math.min(11, Math.max(0, Number(m[1]) - 1)));
      if (m[5]) push(a, nowIdx, true, m); else push(a, idx(Number(m[4]), Math.min(11, Math.max(0, Number(m[3]) - 1))), false, m);
    }
    for (const m of l.matchAll(R_YEAR)) {
      const a = idx(Number(m[1]), 0);
      if (m[3]) push(a, nowIdx, true, m); else if (m[2]) push(a, idx(Number(m[2]), 11), false, m); else if (m[4]) push(a, idx(yy(m[4], now.getFullYear()), 11), false, m);
    }
  }
  return out;
}

const TITLE_WORD = /\b(manager|head|director|vp|vice president|chief|officer|lead|analyst|engineer|executive|consultant|specialist|associate|president|partner|controller|accountant|architect|developer|coordinator|supervisor|general manager|gm|founder|auditor|scientist|administrator|assistant)\b/i;
const SENTENCE_START = /^(managed|led|handled|responsible|worked|working|developed|implemented|drove|driving|owned|ensured|ensuring|supported|assisted|reporting|reported|looking|seeking|having|with|a |an |the |i |my )/i;

export function analyseCv(text: string, now: Date = new Date()): CvProfile {
  const prepared = prepare(text); const ranges = readRanges(text, now);
  // ---- merge overlapping jobs so a year is counted once
  const sorted = [...ranges].sort((a, b) => a.from - b.from); const merged: { from: number; to: number }[] = [];
  for (const r of sorted) { const last = merged[merged.length - 1]; if (last && r.from <= last.to + 1) last.to = Math.max(last.to, r.to); else merged.push({ from: r.from, to: r.to }); }
  const months = merged.reduce((n, r) => n + (r.to - r.from + 1), 0); const yearsFromDates = ranges.length ? Math.round((months / 12) * 10) / 10 : null;
  const gaps: CvProfile['gaps'] = []; const nowIdx = idx(now.getFullYear(), now.getMonth());
  for (let i = 1; i < merged.length; i++) { const g = merged[i].from - merged[i - 1].to - 1; if (g > 6 && nowIdx - merged[i].from < 15 * 12) gaps.push({ from: fmt(merged[i - 1].to + 1), to: fmt(merged[i].from - 1), months: g }); }
  const stintMonths = ranges.map((r) => r.to - r.from + 1); const stints = ranges.length; const shortStints = ranges.filter((r) => !r.present && r.to - r.from + 1 < 12).length;
  const avgTenureYears = stints ? Math.round((stintMonths.reduce((a, b) => a + b, 0) / stints / 12) * 10) / 10 : null;

  // ---- years the CV states about itself ("15+ years of experience")
  let stated: number | null = null;
  for (const m of text.toLowerCase().matchAll(/(\d{1,2})(?:\.\d)?\s*\+?\s*(?:years?|yrs?)\b[^.\n]{0,40}\bexperience|\bexperience\b[^.\n]{0,25}?(\d{1,2})(?:\.\d)?\s*\+?\s*(?:years?|yrs?)/g)) { const n = Number(m[1] ?? m[2]); if (n > 0 && n < 50) stated = Math.max(stated ?? 0, n); }
  const years = yearsFromDates === null && stated === null ? null : Math.max(yearsFromDates ?? 0, stated ?? 0);

  // ---- job titles written in the CV (short lines that look like a title, not a sentence)
  const titles: string[] = [];
  for (const l of lines(text).slice(0, 220)) { if (l.length > 90 || l.split(/\s+/).length > 10 || /[.!?]$/.test(l) || SENTENCE_START.test(l)) continue; if (TITLE_WORD.test(l) && levelOf(l) !== null && !titles.includes(l)) titles.push(l); if (titles.length >= 8) break; }

  const low = text.toLowerCase();
  const numbers = (text.match(/(?:₹|rs\.?\s?|inr\s?|usd\s?|\$|€|£)\s?\d|\d+(?:\.\d+)?\s?(?:%|crores?|cr\b|lakhs?|lacs?|million|mn\b|billion|bn\b)|\b\d{2,}\s*(?:members|people|reports|employees|fte|stores|plants|clients|accounts|countries|locations|branches|outlets|dealers|distributors)\b/gi) ?? []).length;
  return { prepared, words: prepared.words, years, yearsFromDates, yearsStated: stated, ranges, gaps, shortStints, stints, avgTenureYears, titles,
    numbers, hasTeamSize: /team of \d+|\b\d+\s*(?:direct\s+)?reports|managed (?:a )?(?:team|staff|people|workforce) of|\b\d+\s*(?:member|people|fte|employees)\b|span of control/.test(low),
    hasBudget: /\bp&l\b|budget|revenue|turnover|profit and loss|top line|bottom line/.test(low), hasReporting: /report(?:ing|s)? to|reported to|reporting line/.test(low), hasDates: ranges.length > 0 };
}
