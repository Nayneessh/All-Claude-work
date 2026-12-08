import { analyseCv, type CvProfile } from './cv';
import { levelOf } from './jd';
import { FUNCTIONS } from './vocab';

/**
 * What stands out about the PERSON in a CV, apart from the score: how steady the career is (job changes with short stints) and what kind
 * of profile it is — functional, technical or techno-functional, and specialist, manager, leader or head — with a short opinion in plain
 * words. Pure and rule-based, read from the CV text only; it does not change the fit score.
 */
const NOW_IDX = (d: Date) => d.getFullYear() * 12 + d.getMonth();
const MONTH_NAME = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const label = (i: number) => `${MONTH_NAME[i % 12]} ${Math.floor(i / 12)}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const round1 = (n: number) => Math.round(n * 10) / 10;
const months = (m: number) => (m < 24 ? plural(m, 'month') : `${round1(m / 12)} years`);

// ------------------------------------------------------------------------------------------------ job changes
export interface Stint { from: string; to: string; months: number }
export interface TenureRead {
  /** were dated jobs found at all? Without dates nothing can be said about stability */ dated: boolean;
  jobs: number; /** jobs that ended in, or are running in, the last ten years */ recentJobs: number; avgYears: number | null;
  /** completed stints under 18 months in the last ten years, newest first */ shortStints: Stint[]; /** of all time, under a year */ veryShort: number;
  flag: 'none' | 'watch' | 'high'; /** one sentence: what was seen */ summary: string; /** what to do about it */ ask: string;
}
const SHORT = 18; const VERY_SHORT = 12; const WINDOW = 120;

export function readTenure(cv: CvProfile, now: Date = new Date()): TenureRead {
  const nowIdx = NOW_IDX(now);
  // the same period written twice (a summary line and the job entry) counts once
  const jobs = [...cv.ranges].sort((a, b) => a.from - b.from || a.to - b.to).filter((r, i, all) => !all.slice(0, i).some((q) => Math.abs(q.from - r.from) <= 1 && Math.abs(q.to - r.to) <= 1));
  if (!jobs.length) return { dated: false, jobs: 0, recentJobs: 0, avgYears: null, shortStints: [], veryShort: 0, flag: 'none', summary: 'No employment dates could be read, so job stability cannot be judged.', ask: 'Ask for a dated career summary.' };
  const len = (r: { from: number; to: number }) => r.to - r.from + 1;
  const recent = jobs.filter((r) => r.to >= nowIdx - WINDOW);
  const done = recent.filter((r) => !r.present); const short = done.filter((r) => len(r) < SHORT).sort((a, b) => b.to - a.to);
  const veryShortAll = jobs.filter((r) => !r.present && len(r) < VERY_SHORT).length; const veryShortRecent = done.filter((r) => len(r) < VERY_SHORT).length;
  const avgMonths = recent.reduce((n, r) => n + len(r), 0) / Math.max(1, recent.length); const recentAvg = recent.length ? round1(avgMonths / 12) : null; const avgYears = round1(jobs.reduce((n, r) => n + len(r), 0) / jobs.length / 12);
  const high = short.length >= 3 || veryShortRecent >= 2 || (recent.length >= 4 && avgMonths < 18);
  const watch = short.length === 2 || veryShortAll >= 2 || (recent.length >= 4 && avgMonths < 30);
  const flag: TenureRead['flag'] = high ? 'high' : watch ? 'watch' : 'none';
  const stints: Stint[] = short.map((r) => ({ from: label(r.from), to: label(r.to), months: len(r) }));
  const list = stints.slice(0, 4).map((s) => `${s.from} – ${s.to} (${months(s.months)})`).join('; ') + (stints.length > 4 ? `; and ${stints.length - 4} more` : '');
  const base = `${plural(recent.length, 'job')} in the last ten years (average stay ${recentAvg} years)`;
  const summary = flag === 'none' ? `Steady: ${plural(jobs.length, 'job')}, about ${avgYears} years each.`
    : stints.length ? `${base}; ${stints.length === 1 ? 'one stint was' : `${stints.length} stints were`} under a year and a half — ${list}.`
      : `${base}${veryShortAll >= 2 ? `; ${veryShortAll} jobs in all lasted under a year` : ''}.`;
  const ask = flag === 'none' ? '' : 'Ask why each of these moves happened and what would make the next one last. First check whether any are promotions inside one employer, contracts or an acquisition — dates alone cannot tell.';
  return { dated: true, jobs: jobs.length, recentJobs: recent.length, avgYears, shortStints: stints, veryShort: veryShortAll, flag, summary, ask };
}

// ------------------------------------------------------------------------------------------------ the kind of profile
export type Nature = 'functional' | 'technical' | 'techno-functional';
export type Stature = 'specialist' | 'manager' | 'leader' | 'head';
export interface ProfileRead {
  nature: Nature | null; stature: Stature | null;
  /** e.g. "Functional head" */ label: string;
  /** the plain-words read: who this looks like and what it suggests */ opinion: string[];
  /** how steady the career is, in one or two sentences (for a flagged career it names the short stints and what to ask) */ stability: string;
  /** what the read rests on, so you can judge it */ evidence: string[];
  /** "ok", or "low" when the CV gives too little to go on */ confidence: 'ok' | 'low';
  tenure: TenureRead;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (low: string, w: string) => new RegExp(`(?<![a-z0-9])${esc(w)}(?![a-z0-9])`).test(low);
/** Tools, stacks and engineering disciplines: hands-on technical work. (Using SAP or Excel as a business user does not count.) */
const TECH = ['python', 'java', 'javascript', 'typescript', 'c++', 'c#', '.net', 'golang', 'sql', 'nosql', 'mongodb', 'postgresql', 'mysql', 'aws', 'azure', 'gcp', 'kubernetes', 'docker', 'terraform', 'devops', 'ci/cd', 'microservices', 'react', 'angular', 'node.js', 'spark', 'hadoop', 'kafka', 'airflow', 'etl', 'data warehouse', 'data lake', 'machine learning', 'deep learning', 'data science', 'data engineering', 'power bi', 'tableau', 'linux', 'networking', 'cybersecurity', 'firmware', 'embedded', 'plc', 'scada', 'autocad', 'solidworks', 'matlab', 'power electronics', 'hvac', 'abap', 'sap basis', 'software development', 'system design', 'architecture', 'automation testing', 'selenium', 'git', 'api', 'cloud infrastructure', 'data platform', 'mechanical design', 'electrical design', 'structural design', 'instrumentation', 'cad'];
const TECH_TITLE = /\b(engineer|developer|architect|programmer|scientist|devops|sre|technologist|cto|cio|software|firmware)\b/i;
const FUNCTIONAL_SKIP = new Set(['technology', 'product']);
const FUNC = [...new Set(Object.entries(FUNCTIONS).filter(([k]) => !FUNCTIONAL_SKIP.has(k)).flatMap(([, ws]) => ws).filter((w) => w.length >= 5 || w.includes(' ')).concat(['p&l', 'budgeting', 'stakeholder management', 'compliance', 'hiring', 'payroll', 'sales', 'branding']))];
const BRIDGE = /\b(functional consultant|techno[- ]?functional|business analyst|product (?:manager|owner)|solutions? (?:architect|consultant)|erp (?:lead|consultant|implementation)|sap (?:functional|consultant|implementation)|digital transformation|finance transformation|it business partner|business technology|analytics (?:head|lead|manager))\b/i;

const TEAM = [/team of (\d{1,4})/g, /(\d{1,4})\+?\s*(?:direct\s+)?reports\b/g, /(?:managed|led|leading|managing|headed|heading|manages|leads|heads)\s+(?:a\s+|an\s+)?(?:\w+\s+){0,3}?(?:team|staff|people|workforce|organisation|organization)\s+of\s+(?:about\s+|around\s+|over\s+)?(\d{1,4})/g, /(\d{1,4})\+?\s*(?:team members|members|people|fte|employees)\b/g];
const teamSize = (low: string): number | null => { let best: number | null = null; for (const re of TEAM) for (const m of low.matchAll(re)) { const n = Number(m[1]); if (n >= 2 && n < 5000 && (best === null || n > best)) best = n; } return best; };
const REPORTS_TOP = /report(?:ing|s|ed)?\s+(?:directly\s+)?to\s+(?:the\s+)?(?:group\s+)?(?:ceo|cfo|coo|cto|cio|chro|cmo|md|managing director|chairman|chairperson|president|board|promoter|founder)/;

const NATURE_WORD: Record<Nature, string> = { functional: 'Functional', technical: 'Technical', 'techno-functional': 'Techno-functional' };
const STATURE_WORD: Record<Stature, string> = { specialist: 'specialist', manager: 'manager', leader: 'leader', head: 'head' };
const NATURE_PLAIN: Record<Nature, string> = { functional: 'a functional profile (the business function itself)', technical: 'a technical profile (hands-on tools and engineering)', 'techno-functional': 'a techno-functional profile (the business and the systems together)' };

export function readProfile(cvText: string, now: Date = new Date(), cv: CvProfile = analyseCv(cvText, now)): ProfileRead {
  const low = cvText.toLowerCase(); const tenure = readTenure(cv, now); const evidence: string[] = [];
  // ---- nature
  const techHits = TECH.filter((t) => hasWord(low, t)); const funcHits = FUNC.filter((w) => hasWord(low, w));
  const titles = cv.titles.filter((t) => !/\b(?:19|20)\d{2}\b/.test(t) && !/\b(?:icai|icwa|cfa|mba|pgdm|b\.?tech|m\.?tech|degree)\b/i.test(t)); const titleText = titles.join(' | ');
  const techTitle = TECH_TITLE.test(titleText); const bridge = BRIDGE.test(titleText) || BRIDGE.test(low);
  const tech = Math.min(techHits.length, 12) + (techTitle ? 2 : 0); const func = Math.min(funcHits.length, 12) + (titles.length && !techTitle ? 2 : 0);
  let nature: Nature | null = null;
  if (tech + func >= 3) {
    if (bridge && tech >= 2 && func >= 2) nature = 'techno-functional';
    else if (tech >= 3 && func >= 3 && Math.min(tech, func) / Math.max(tech, func) >= 0.45) nature = 'techno-functional';
    else if (tech >= func + 2 || (tech >= 3 && func <= 2)) nature = 'technical';
    else if (func >= tech + 2 || (func >= 3 && tech <= 2)) nature = 'functional';
    else nature = techTitle ? 'technical' : 'functional';
  }
  if (techHits.length) evidence.push(`Technical terms in the CV: ${techHits.slice(0, 7).join(', ')}${techHits.length > 7 ? ` and ${techHits.length - 7} more` : ''}.`);
  if (funcHits.length) evidence.push(`Business-function terms: ${funcHits.slice(0, 7).join(', ')}${funcHits.length > 7 ? ` and ${funcHits.length - 7} more` : ''}.`);

  // ---- stature
  const levels = titles.map((t) => levelOf(t)).filter((n): n is number => n !== null); const peak = levels.length ? Math.max(...levels) : null; const team = teamSize(low);
  const reportsTop = REPORTS_TOP.test(low); const board = /\bboard\b|\bexco\b|executive committee|leadership team/.test(low); const techLead = /\b(principal|staff|architect|tech(?:nical)? lead|team lead|lead)\b/i.test(titleText);
  let stature: Stature | null = null;
  if (peak !== null) {
    if (peak >= 7) stature = 'head';
    else if (peak >= 5) stature = cv.hasBudget && (reportsTop || board) ? 'head' : 'leader';
    else if (peak === 4) stature = team !== null && team >= 10 ? 'leader' : 'manager';
    else if (peak === 3) stature = team !== null && team >= 3 ? 'manager' : 'specialist';
    else stature = techLead && team !== null && team >= 3 ? 'leader' : 'specialist';
  } else if (techLead) stature = team !== null && team >= 3 ? 'leader' : 'specialist';
  else if (team !== null && team >= 10) stature = 'leader';
  if (titles.length) evidence.push(`Titles read: ${titles.slice(0, 4).map((t) => `“${t}”`).join(', ')}${peak !== null ? ` (highest level ${peak} of 9)` : ''}.`);
  if (team !== null) evidence.push(`People: the CV mentions a team of ${team}.`);
  if (cv.hasBudget) evidence.push('Revenue, budget or P&L is mentioned.');
  if (reportsTop) evidence.push('It says they report to the top of the organisation.');

  const confidence: ProfileRead['confidence'] = cv.words < 150 || nature === null || stature === null ? 'low' : 'ok';
  const lab = nature && stature ? `${NATURE_WORD[nature]} ${STATURE_WORD[stature]}` : nature ? `${NATURE_WORD[nature]} profile` : stature ? `${STATURE_WORD[stature][0].toUpperCase()}${STATURE_WORD[stature].slice(1)}` : 'Not enough in the CV to classify';

  // ---- what it adds up to, in plain words
  const opinion: string[] = [];
  const years = cv.years !== null ? `about ${Math.round(cv.years)} years` : null;
  const who = [titles[0] ? `latest title “${titles[0]}”` : null, years, team !== null ? `a team of ${team}` : null, cv.hasBudget ? 'revenue, budget or P&L in the CV' : null].filter(Boolean).join('; ');
  if (nature || stature) opinion.push(`${lab}${nature ? ` — ${NATURE_PLAIN[nature]}` : ''}${who ? `: ${who}` : ''}.`);
  if (stature === 'head') opinion.push(nature === 'technical' ? 'Reads as the owner of the technology agenda — direction, architecture and teams. Check they are still close enough to the detail for a hands-on organisation.'
    : nature === 'techno-functional' ? 'Reads as someone who owns both the business outcome and the systems behind it — a natural fit for transformation and digital-heavy seats. Probe which side is the stronger.'
      : 'Reads as someone who owns the function: expect strategy, stakeholders and a team to run rather than hands-on delivery. A fit for a seat that reports to the top; check how much they still do themselves.');
  else if (stature === 'leader') opinion.push('Builds and runs teams below the top seat — a fit for senior-manager and director roles. Check how many levels they have led and whether they have owned a budget.');
  else if (stature === 'manager') opinion.push('Runs a small team or a process. Check readiness for a larger remit before putting them forward for a leadership role.');
  else if (stature === 'specialist') opinion.push(nature === 'technical' ? 'A hands-on individual contributor — judged on the quality of their own work. Right for build-and-deliver roles; check appetite and evidence for leading people if the role needs it.'
    : 'A deep individual contributor in the function — judged on their own output. Right where the role is hands-on; check appetite and evidence for leading people if the role needs it.');
  if (nature === 'techno-functional' && stature !== 'head') opinion.push('The mix of business and systems experience is the strength: useful where the work sits between the two. Probe the depth on each side.');
  const stability = !tenure.dated ? tenure.summary : tenure.flag === 'none' ? `${tenure.summary} A settled career.` : `${tenure.flag === 'high' ? 'Frequent job changes.' : 'Several short stints.'} ${tenure.summary} ${tenure.ask}`;
  if (confidence === 'low') opinion.push(cv.words < 150 ? 'The CV is very thin, so treat this read as tentative.' : 'The CV gives little to go on for part of this read — treat it as tentative.');
  evidence.push(tenure.dated ? `Dates: ${plural(tenure.jobs, 'job')} read from the CV, average stay about ${tenure.avgYears} years.` : 'No employment dates were found.');
  return { nature, stature, label: lab, opinion, stability, evidence, confidence, tenure };
}
