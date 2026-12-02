import { analyseCv, type CvProfile } from './cv';
import { analyseJd, levelOf, levelOfLabel, type JdProfile, type JdTerm } from './jd';
import { countEntry } from './match';
import { prepare } from './text';
import { FUNCTIONS, LEVEL_LABEL, REGIONS } from './vocab';

/** Bump when the scoring rules change: a stored score from an older engine is shown as out of date and can be recomputed. */
export const ENGINE = 'fit-1';

export interface FitInput {
  jdText: string; cvText: string;
  mandate: { title: string; location?: string | null; level?: string | null; workMode?: string | null; budget?: string | null };
  candidate: { name?: string; designation?: string | null; current_company?: string | null; current_location?: string | null; current_ctc?: string | null; expected_ctc?: string | null; notice_period?: string | null; open_to_relocate?: boolean | null };
  now?: Date;
}
export type Band = 'strong' | 'good' | 'possible' | 'weak';
export interface Component { key: 'skills' | 'role' | 'experience' | 'seniority' | 'industry' | 'education' | 'location'; label: string; /** points available (all components add to 100) */ weight: number; points: number; ratio: number | null; detail: string }
export interface Reason { tone: 'plus' | 'minus' | 'note'; title: string; detail: string; /** points gained (plus) or lost (minus) — how the reasons are ranked */ impact: number }
export interface Question { q: string; why: string }
export interface Probe { topic: string; detail: string }
export interface FitResult {
  engine: string; score: number; band: Band; label: string;
  confidence: { level: 'high' | 'medium' | 'low'; notes: string[] };
  components: Component[]; reasons: Reason[]; approach: string[]; questions: Question[]; probes: Probe[];
  matched: string[]; missing: string[];
  facts: { cvYears: number | null; jdYearsMin: number | null; jdYearsMax: number | null; cvLevel: string | null; jdLevel: string | null; cvTitle: string | null; pitch: string };
}

const BASE_WEIGHT: Record<Component['key'], number> = { skills: 40, role: 15, experience: 15, seniority: 10, industry: 10, education: 5, location: 5 };
const LABEL: Record<Component['key'], string> = { skills: 'Skills & knowledge asked for', role: 'Kind of role', experience: 'Years of experience', seniority: 'Seniority', industry: 'Industry background', education: 'Qualifications', location: 'Location' };
/** The band a percentage falls in: 80+ strong, 65+ good, 50+ possible, below that weak. */
export const bandOf = (score: number): Band => (score >= 80 ? 'strong' : score >= 65 ? 'good' : score >= 50 ? 'possible' : 'weak');
const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
const round1 = (n: number) => Math.round(n * 10) / 10;
const list = (xs: string[], max = 4) => (xs.length <= max ? xs.join(', ') : `${xs.slice(0, max).join(', ')} and ${xs.length - max} more`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ------------------------------------------------------------------------------------------------ small readers
const fnCache = new Map<string, RegExp>();
const kw = (k: string) => { let r = fnCache.get(k); if (!r) { r = new RegExp(`(?<![a-z0-9])${k.replace(/[.*+?^${}()|[\]\\&]/g, (c) => `\\${c}`)}(?![a-z0-9])`); fnCache.set(k, r); } return r; };
/** Which functions of work a job title belongs to ("Head – Finance" → finance). */
export function functionsOf(title: string): Set<string> {
  const t = ` ${title.toLowerCase().replace(/[–—-]/g, ' ')} `; const out = new Set<string>();
  for (const [fn, words] of Object.entries(FUNCTIONS)) if (words.some((w) => kw(w).test(t))) out.add(fn);
  return out;
}
const overlap = (a: Set<string>, b: Set<string>) => [...a].filter((x) => b.has(x));

/** Compensation as lakhs of rupees ("65 lakhs", "1.2 crore", "65 LPA", "₹65,00,000"). A range gives its upper end. Foreign currencies are left unread. */
export function lakhsOf(s: string | null | undefined): number | null {
  if (!s || /\$|usd|€|eur|£|gbp|aed|sgd|dirham/i.test(s)) return null; const t = s.toLowerCase().replace(/,/g, ''); let best: number | null = null;
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(crores?|cr\b|lakhs?|lacs?|lpa|l\b)?/g)) {
    let v = Number(m[1]); const u = m[2]; if (!Number.isFinite(v)) continue;
    if (u && /^cr/.test(u)) v *= 100; else if (!u && v >= 100000) v /= 100000; else if (!u && v >= 1000) continue;
    best = Math.max(best ?? 0, v);
  }
  return best;
}

const regionOf = (s: string): Set<number> => { const t = ` ${s.toLowerCase()} `; const out = new Set<number>(); REGIONS.forEach((g, i) => { if (g.some((w) => kw(w).test(t))) out.add(i); }); return out; };
function sameMarket(a: string, b: string): boolean {
  const ra = regionOf(a); const rb = regionOf(b); if (ra.size && rb.size) return overlap(ra as never, rb as never).length > 0;
  const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4); const wb = new Set(words(b)); return words(a).some((w) => wb.has(w));
}

const hasTerm = (cv: CvProfile, t: JdTerm) => countEntry(cv.prepared, t) > 0;

// ------------------------------------------------------------------------------------------------ the score
export function scoreFit(input: FitInput): FitResult {
  const now = input.now ?? new Date(); const jd = analyseJd(input.jdText, input.mandate.title); const cv = analyseCv(input.cvText, now); const cand = input.candidate;
  const cvTitle = (cand.designation ?? '').trim() || cv.titles[0] || null; const reqFns = functionsOf(`${input.mandate.title} ${jd.title}`);
  const reasons: Reason[] = []; const probes: Probe[] = []; const comps: { key: Component['key']; ratio: number | null; detail: string }[] = [];

  // 1 ── skills & knowledge
  const skills = jd.skills; const totalW = skills.reduce((n, t) => n + t.weight, 0);
  const hits = skills.filter((t) => hasTerm(cv, t)); const miss = skills.filter((t) => !hasTerm(cv, t));
  const matchedW = hits.reduce((n, t) => n + t.weight, 0); const rawR = totalW > 0 ? matchedW / totalW : 0;
  const skillRatio = skills.length >= 3 ? clamp(rawR / 0.9) : null;
  comps.push({ key: 'skills', ratio: skillRatio, detail: skills.length >= 3 ? `${hits.length} of ${skills.length} things the JD asks for are in the CV (${Math.round(rawR * 100)}% by importance).` : 'The job description names too few specific skills to compare.' });
  const mustMiss = miss.filter((t) => t.must && !t.soft); const respMiss = miss.filter((t) => !t.must && t.resp && !t.soft); const matchedNames = hits.sort((a, b) => b.weight - a.weight).map((t) => t.label);
  const missNames = [...mustMiss, ...respMiss, ...miss.filter((t) => !mustMiss.includes(t) && !respMiss.includes(t))].map((t) => t.label);
  // terms that appear exactly once, in a list, are claims rather than evidence
  const thin = hits.filter((t) => t.must && !t.soft && countEntry(cv.prepared, t) === 1).map((t) => t.label);

  // 2 ── kind of role
  const candFns = functionsOf(cvTitle ?? ''); const pastFns = functionsOf(cv.titles.join(' | '));
  let roleRatio: number | null = null; let roleDetail = 'No job title could be read from the CV or the candidate record.';
  if (cvTitle || cv.titles.length) {
    const sameNow = overlap(reqFns, candFns).length > 0; const samePast = overlap(reqFns, pastFns).length > 0;
    if (reqFns.size === 0) { const a = new Set(prepare(`${input.mandate.title} ${jd.title}`).stems); const b = new Set(prepare(cvTitle ?? cv.titles.join(' ')).stems); const j = [...a].filter((x) => b.has(x)).length / Math.max(1, Math.min(a.size, b.size)); roleRatio = clamp(0.35 + j * 0.65); roleDetail = `Titles compared word by word: “${cvTitle ?? cv.titles[0]}” against “${input.mandate.title}”.`; }
    else if (sameNow) { roleRatio = 1; roleDetail = `“${cvTitle}” is in the same line of work (${list([...overlap(reqFns, candFns)])}) as “${input.mandate.title}”.`; }
    else if (samePast) { roleRatio = 0.65; roleDetail = `Past titles are in the same function (${list([...overlap(reqFns, pastFns)])}), the current one “${cvTitle ?? '—'}” is not.`; }
    else { roleRatio = skillRatio !== null && skillRatio >= 0.75 ? 0.4 : 0.12; roleDetail = `“${cvTitle ?? cv.titles[0]}” is a different function from “${input.mandate.title}”.`; }
  }
  comps.push({ key: 'role', ratio: roleRatio, detail: roleDetail });

  // Years and seniority only count for something when the work is of the same kind: 22 years as a CFO say nothing about a backend engineer.
  const relevance = roleRatio === null && skillRatio === null ? 0.6 : clamp(Math.max(roleRatio ?? 0, skillRatio ?? 0) * 1.1);

  // 3 ── years of experience
  const y = cv.years; const rmin = jd.years.min; const rmax = jd.years.max; let expRatio: number | null = null; let expDetail: string;
  if (rmin === null) { expRatio = null; expDetail = 'The job description does not state the years of experience wanted.'; }
  else if (y === null) { expRatio = 0.5; expDetail = `The JD wants ${rmin}${rmax ? `–${rmax}` : '+'} years; the CV has no dates or statement to count them from.`; }
  else if (y >= rmin) { const over = rmax !== null ? y - rmax : y - rmin * 1.6; expRatio = rmax !== null && y > rmax + 8 ? 0.55 : over > 3 && rmax !== null ? 0.8 : 1; expDetail = `${y} years against the ${rmin}${rmax ? `–${rmax}` : '+'} wanted.`; }
  else { expRatio = clamp(1 - ((rmin - y) / rmin) * 1.25); expDetail = `${y} years against the ${rmin}${rmax ? `–${rmax}` : '+'} wanted (${round1(rmin - y)} short).`; }
  if (expRatio !== null && relevance < 1) { expRatio *= relevance; if (relevance < 0.6) expDetail += ' Counted for little because the work is of a different kind.'; }
  comps.push({ key: 'experience', ratio: expRatio, detail: expDetail });

  // 4 ── seniority
  const reqLvl = Math.max(levelOfLabel(input.mandate.level) ?? 0, jd.level ?? 0) || null; const candLvl = cvTitle ? levelOf(cvTitle) : (cv.titles[0] ? levelOf(cv.titles[0]) : null);
  let senRatio: number | null = null; let senDetail = 'The seniority of the role or of the candidate could not be read.';
  if (reqLvl && candLvl) {
    const d = candLvl - reqLvl; senRatio = d === 0 ? 1 : d === -1 ? 0.7 : d === 1 ? 0.8 : d === -2 ? 0.35 : d === 2 ? 0.6 : d <= -3 ? 0 : 0.3;
    senDetail = `The role sits at ${LEVEL_LABEL[reqLvl]}; the candidate's current title reads as ${LEVEL_LABEL[candLvl]}.`;
  }
  if (senRatio !== null && relevance < 1) senRatio *= relevance;
  comps.push({ key: 'seniority', ratio: senRatio, detail: senDetail });

  // 5 ── industry
  const ind = jd.industries; const indHits = ind.filter((t) => hasTerm(cv, t)); const indW = ind.reduce((n, t) => n + t.weight, 0);
  const indRatio = ind.length ? clamp((indHits.reduce((n, t) => n + t.weight, 0) / indW) / 0.7) : null;
  comps.push({ key: 'industry', ratio: indRatio, detail: ind.length ? `${indHits.length} of ${ind.length} sectors the JD mentions (${list(ind.map((t) => t.label), 3)}) show up in the CV.` : 'The job description names no particular industry.' });

  // 6 ── qualifications
  const deg = jd.degrees; const degHits = deg.filter((t) => hasTerm(cv, t)); const mustDeg = deg.filter((t) => !t.nice);
  let eduRatio: number | null = null; let eduDetail = 'The job description names no specific qualification.';
  if (deg.length) {
    if (mustDeg.length) { eduRatio = degHits.some((t) => !t.nice) ? 1 : 0; eduDetail = degHits.length ? `Has ${list(degHits.map((t) => t.label))}.` : `The JD asks for ${list(mustDeg.map((t) => t.label))}; none is mentioned in the CV.`; }
    else { eduRatio = degHits.length ? 1 : 0.6; eduDetail = degHits.length ? `Has the preferred ${list(degHits.map((t) => t.label))}.` : `${list(deg.map((t) => t.label))} is preferred and is not mentioned.`; }
  }
  comps.push({ key: 'education', ratio: eduRatio, detail: eduDetail });

  // 7 ── location
  const mLoc = (input.mandate.location ?? '').trim(); const cLoc = (cand.current_location ?? '').trim(); let locRatio: number | null = null; let locDetail = 'The mandate has no location set.';
  if (/remote/i.test(input.mandate.workMode ?? '')) { locRatio = 1; locDetail = 'The role is remote — location does not matter.'; }
  else if (mLoc) {
    if (!cLoc) { locRatio = 0.5; locDetail = `The role is in ${mLoc}; the candidate's location is not on file.`; }
    else if (sameMarket(mLoc, cLoc)) { locRatio = 1; locDetail = `Based in ${cLoc} — the role is in ${mLoc}.`; }
    else { locRatio = cand.open_to_relocate === true ? 0.7 : cand.open_to_relocate === false ? 0.1 : 0.35; locDetail = `Based in ${cLoc}; the role is in ${mLoc}. Willing to relocate: ${cand.open_to_relocate === true ? 'yes' : cand.open_to_relocate === false ? 'no' : 'not known'}.`; }
  }
  comps.push({ key: 'location', ratio: locRatio, detail: locDetail });

  // ---- weights: components the JD or CV cannot speak to are left out, and the rest share the 100 points
  const live = comps.filter((c) => c.ratio !== null); const sumW = live.reduce((n, c) => n + BASE_WEIGHT[c.key], 0) || 1;
  const components: Component[] = comps.map((c) => { const w = c.ratio === null ? 0 : round1((BASE_WEIGHT[c.key] / sumW) * 100); return { key: c.key, label: LABEL[c.key], weight: w, points: round1(w * (c.ratio ?? 0)), ratio: c.ratio === null ? null : round1(c.ratio * 100) / 100, detail: c.detail }; });
  // a clearly different line of work cannot be a good fit, however long the career or however close the city
  const score = clamp(Math.min(Math.round(components.reduce((n, c) => n + c.points, 0)), relevance < 0.3 ? 30 : 100), 0, 100);
  const band = bandOf(score);
  const get = (k: Component['key']) => components.find((c) => c.key === k)!;

  // ---- confidence
  const notes: string[] = []; if (jd.words < 120) notes.push('The job description is short, so the comparison rests on little.'); if (skills.length < 5) notes.push('Few specific requirements could be read from the job description.');
  if (cv.words < 150) notes.push('The CV has very little text to compare.'); if (live.length < 5) notes.push(`${7 - live.length} of the 7 checks could not be made (${comps.filter((c) => c.ratio === null).map((c) => LABEL[c.key].toLowerCase()).join(', ')}).`);
  const confidence = { level: (notes.length >= 2 ? 'low' : notes.length === 1 ? 'medium' : 'high') as 'low' | 'medium' | 'high', notes };

  // ---- findings → the top five reasons
  const add = (tone: Reason['tone'], title: string, detail: string, impact: number) => reasons.push({ tone, title, detail, impact: round1(impact) });
  const sk = get('skills');
  if (skillRatio !== null) {
    if (hits.length) add('plus', `Has ${hits.length} of the ${skills.length} things the JD asks for`, `Found in the CV: ${list(matchedNames, 6)}.`, sk.points);
    if (miss.length) add('minus', mustMiss.length ? `Missing ${list(mustMiss.map((t) => t.label), 4)} — listed as required` : respMiss.length ? `Not shown in the CV: ${list(respMiss.map((t) => t.label), 4)} — part of the job` : `Not found in the CV: ${list(missNames, 4)}`,
      `${mustMiss.length ? 'The JD lists these as requirements. ' : respMiss.length ? 'The JD names these among the job\'s responsibilities. ' : ''}Not in the CV: ${list(missNames, 8)}. They may simply be unwritten — worth asking.`, sk.weight - sk.points);
  } else add('note', 'Skills could not be compared', sk.detail, 0.6);
  const ro = get('role'); if (roleRatio !== null) add(roleRatio >= 0.65 ? 'plus' : 'minus', roleRatio >= 1 ? 'Same kind of work today' : roleRatio >= 0.65 ? 'Same function earlier in the career' : 'Different kind of role', ro.detail, roleRatio >= 0.65 ? ro.points : ro.weight - ro.points);
  const ex = get('experience'); if (expRatio !== null) add(expRatio >= 0.8 ? 'plus' : 'minus', y !== null ? (expRatio >= 0.8 ? `${y} years of experience — enough for this role` : y >= (rmin ?? 0) ? `${y} years — more than the role is built for` : `Only ${y} years against ${rmin}+ asked`) : 'Experience could not be counted', ex.detail, expRatio >= 0.8 ? ex.points : ex.weight - ex.points);
  const se = get('seniority'); if (senRatio !== null) add(senRatio >= 0.7 ? 'plus' : 'minus', senRatio >= 1 ? 'Seniority matches' : senRatio >= 0.7 ? 'Seniority is close' : candLvl! < reqLvl! ? 'Currently at a lower level than the role' : 'Currently at a higher level than the role', se.detail, senRatio >= 0.7 ? se.points : se.weight - se.points);
  const id = get('industry'); if (indRatio !== null) add(indRatio >= 0.7 ? 'plus' : 'minus', indRatio >= 0.7 ? `Has worked in ${list(indHits.map((t) => t.label), 3)}` : `No sign of ${list(ind.filter((t) => !indHits.includes(t)).map((t) => t.label), 3)} experience`, id.detail, indRatio >= 0.7 ? id.points : id.weight - id.points);
  const ed = get('education'); if (eduRatio !== null) add(eduRatio >= 1 ? 'plus' : 'minus', eduRatio >= 1 ? `Has the required qualification (${list(degHits.map((t) => t.label), 2)})` : `Required qualification not shown (${list(mustDeg.map((t) => t.label), 2)})`, ed.detail, eduRatio >= 1 ? ed.points : ed.weight - ed.points);
  const lo = get('location'); if (locRatio !== null) add(locRatio >= 0.7 ? 'plus' : 'minus', locRatio >= 1 ? `Already in ${mLoc || 'the right city'}` : locRatio >= 0.7 ? 'Elsewhere, but willing to move' : 'Location is a problem', lo.detail, locRatio >= 0.7 ? lo.points : lo.weight - lo.points);
  // things that are not in the score but matter
  const over = y !== null && rmax !== null && y > rmax + 8 || (reqLvl !== null && candLvl !== null && candLvl - reqLvl >= 2);
  if (over) add('minus', 'May be over-qualified', `More senior or longer-serving than the role is built for (${y ?? '?'} years; ${candLvl ? LEVEL_LABEL[candLvl] : 'level unknown'}). Check motivation and budget.`, 2.5);
  const hopper = cv.shortStints >= 2 || (cv.stints >= 4 && (cv.avgTenureYears ?? 9) < 1.5);
  if (hopper) add('minus', 'Frequent job changes', `${cv.shortStints} stint${cv.shortStints === 1 ? '' : 's'} under a year; average stay about ${cv.avgTenureYears} years across ${cv.stints} jobs.`, 3);
  const budgetL = lakhsOf(input.mandate.budget); const wantL = lakhsOf(cand.expected_ctc) ?? null;
  if (budgetL !== null && wantL !== null && wantL > budgetL * 1.15) add('minus', 'Expectation is above the budget', `Expects about ${round1(wantL)} lakhs against a budget of about ${round1(budgetL)} lakhs.`, 3.5);
  if (cv.gaps.length) add('minus', `Unexplained gap in the career (${cv.gaps[0].from} – ${cv.gaps[0].to})`, `${cv.gaps[0].months} months between jobs${cv.gaps.length > 1 ? `; ${cv.gaps.length - 1} more gap${cv.gaps.length > 2 ? 's' : ''}` : ''}. The CV does not say why.`, 1.5);

  const top = pickTop(reasons, 5);

  // ---- guidance
  const matched = matchedNames.slice(0, 12); const missing = missNames.slice(0, 12);
  const pitch = `${cvTitle ?? 'Professional'}${y !== null ? ` with about ${Math.round(y)} years` : ''}${matched.length ? ` in ${matched.slice(0, 3).join(', ')}` : ''}${cLoc ? `, based in ${cLoc}` : ''}`;
  const approach = buildApproach({ band, score, mustMiss: [...mustMiss, ...respMiss.slice(0, Math.max(0, 3 - mustMiss.length))], missNames, over, hopper, locRatio, mLoc, cLoc, cand, budgetL, wantL, expRatio, roleRatio, pitch, reqFns, candFns });
  const questions = buildQuestions({ jd, cv, cand, mustMiss: [...mustMiss, ...respMiss.slice(0, Math.max(0, 3 - mustMiss.length))], hits, thin, y, rmin, rmax, reqLvl, candLvl, cvTitle, mLoc, cLoc, locRatio, budget: input.mandate.budget ?? null, mandateTitle: input.mandate.title, hopper, band });
  const probesOut = buildProbes({ cv, jd, cand, mustMiss: [...mustMiss, ...respMiss.slice(0, Math.max(0, 5 - mustMiss.length))], thin, missNames, y, reqLvl, candLvl, locRatio, mLoc, cLoc, probes });
  return { engine: ENGINE, score, band, label: { strong: 'Strong fit', good: 'Good fit', possible: 'Possible fit', weak: 'Weak fit' }[band], confidence, components, reasons: top, approach, questions, probes: probesOut, matched, missing,
    facts: { cvYears: y, jdYearsMin: rmin, jdYearsMax: rmax, cvLevel: candLvl ? LEVEL_LABEL[candLvl] : null, jdLevel: reqLvl ? LEVEL_LABEL[reqLvl] : null, cvTitle, pitch } };
}

/** The five most telling findings: biggest impact first, but never five of one kind when the other kind exists. */
function pickTop(all: Reason[], n: number): Reason[] {
  const sorted = [...all].sort((a, b) => b.impact - a.impact); const out = sorted.slice(0, n);
  const hasMinus = out.some((r) => r.tone === 'minus'); const hasPlus = out.some((r) => r.tone === 'plus');
  const bestMinus = sorted.find((r) => r.tone === 'minus' && r.impact >= 1.5 && !out.includes(r)); const bestPlus = sorted.find((r) => r.tone === 'plus' && r.impact >= 1.5 && !out.includes(r));
  if (!hasMinus && bestMinus) out[out.length - 1] = bestMinus; else if (!hasPlus && bestPlus) out[out.length - 1] = bestPlus;
  return out.sort((a, b) => b.impact - a.impact);
}

// ------------------------------------------------------------------------------------------------ what to do about it
interface AppCtx { band: Band; score: number; mustMiss: JdTerm[]; missNames: string[]; over: boolean; hopper: boolean; locRatio: number | null; mLoc: string; cLoc: string; cand: FitInput['candidate']; budgetL: number | null; wantL: number | null; expRatio: number | null; roleRatio: number | null; pitch: string; reqFns: Set<string>; candFns: Set<string> }
function buildApproach(c: AppCtx): string[] {
  const out: string[] = [];
  if (c.band === 'strong') out.push('Fast-track: call within a day. A CV like this is likely to be approached by others too — confirm interest, notice period and expectations on the first call, then put them forward early.');
  else if (c.band === 'good') out.push('Worth a screening call before anything goes to the client. The fit is good; the call is to close the one or two gaps below and confirm the practical details.');
  else if (c.band === 'possible') out.push('Hold for now. Make a short call only to learn whether the gaps are real or just missing from the CV; submit only if both close, or if the pipeline is thin.');
  else out.push(`Do not put this CV forward for this mandate${c.reqFns.size && c.candFns.size && ![...c.reqFns].some((f) => c.candFns.has(f)) ? ' — it is a different line of work' : ''}. If the person is strong, keep them in the Talent Pool for a better-matching role.`);
  if (c.band === 'weak') { if (c.mustMiss.length) out.push(`Reconsider only if a short call shows real exposure to ${list(c.mustMiss.map((t) => t.label), 3)}; otherwise move on.`); }
  else if (c.mustMiss.length) out.push(`Test the skills the CV does not show — ${list(c.mustMiss.map((t) => t.label), 3)} — early in the call; if there is no real exposure, stop there.`);
  else if (c.missNames.length) out.push(`Ask about ${list(c.missNames, 3)}, which the JD mentions and the CV does not.`);
  if (c.band !== 'weak' && c.locRatio !== null && c.locRatio < 0.7 && c.mLoc) out.push(`Settle location first: the role is in ${c.mLoc}${c.cLoc ? ` and the candidate is in ${c.cLoc}` : ''}. Ask about relocation and the timeline before spending more time.`);
  if (c.budgetL !== null && c.wantL !== null && c.wantL > c.budgetL * 1.15) out.push('Say the budget early and plainly — the stated expectation is above it.');
  else if (c.wantL === null && c.band !== 'weak') out.push('Get current and expected compensation on the first call; neither is on file.');
  if (c.over) out.push('Probe why they would take a role below their current level or length of experience — motivation, not ability, is the risk.');
  if (c.hopper) out.push('Ask for the reason behind each short stay and what would make this move last.');
  if (c.band === 'strong' || c.band === 'good') out.push(`When presenting to the client, lead with: “${c.pitch}.”`);
  return out.slice(0, 6);
}

interface QCtx { jd: JdProfile; cv: CvProfile; cand: FitInput['candidate']; mustMiss: JdTerm[]; hits: JdTerm[]; thin: string[]; y: number | null; rmin: number | null; rmax: number | null; reqLvl: number | null; candLvl: number | null; cvTitle: string | null; mLoc: string; cLoc: string; locRatio: number | null; budget: string | null; mandateTitle: string; hopper: boolean; band: Band }
function buildQuestions(c: QCtx): Question[] {
  const qs: Question[] = [];
  for (const t of c.mustMiss.slice(0, 3)) qs.push({ q: `The role needs ${t.label}, and I don't see it in your CV. What experience do you have with it — where, how recently, and at what scale?`, why: 'Required in the JD, not shown in the CV. Either a real gap or something left off.' });
  for (const t of c.hits.filter((x) => x.must && !x.soft).slice(0, 2)) qs.push({ q: `Tell me about the biggest ${t.label} piece of work you have led: what was the problem, your own role, and the result in numbers?`, why: `${cap(t.label)} is central to the JD; get a concrete example rather than a keyword.` });
  if (c.rmin !== null && c.y !== null && c.y < c.rmin) qs.push({ q: `This role is built for about ${c.rmin}+ years and your CV shows about ${c.y}. Which of your roles carried the most responsibility, and how large was the team and the budget?`, why: 'Experience is below what the JD asks for; test whether depth makes up for years.' });
  else if (c.rmax !== null && c.y !== null && c.y > c.rmax + 8) qs.push({ q: `You have about ${c.y} years against the ${c.rmin}–${c.rmax} this role is built for. What makes this the right next step for you now?`, why: 'Over-qualified candidates leave or get bored; check motivation and expectations.' });
  if (c.reqLvl !== null && c.candLvl !== null && c.candLvl < c.reqLvl) qs.push({ q: 'What is the largest team you have managed, the budget or P&L you owned, and who did you report to?', why: `The role is more senior than the current title (${c.cvTitle ?? 'not stated'}).` });
  else if (!c.cv.hasTeamSize) qs.push({ q: 'How many people report to you, directly and indirectly, and what budget do you control?', why: 'The CV gives no team size.' });
  if (c.locRatio !== null && c.locRatio < 1 && c.mLoc) qs.push({ q: `The role is based in ${c.mLoc}${c.cLoc ? ` and you are in ${c.cLoc}` : ''}. Would you relocate, and by when?`, why: 'Location is not a match yet.' });
  qs.push({ q: 'What is your notice period, and is it negotiable? Do you hold any other offers or are you in other processes?', why: c.cand.notice_period ? `Notice on file: ${c.cand.notice_period}. Confirm it and find out about competition.` : 'Notice period is not on file.' });
  qs.push({ q: `What is your current compensation and what are you expecting? ${c.budget ? `(The budget is ${c.budget}.)` : ''}`.trim(), why: c.cand.expected_ctc ? `Expectation on file: ${c.cand.expected_ctc}.` : 'Neither current nor expected compensation is on file.' });
  qs.push({ q: 'Why are you looking to move, and what would the next role need to give you that this one does not?', why: 'Motivation is the best predictor of whether an offer is accepted and stays accepted.' });
  if (c.hopper) qs.push({ q: 'Take me through why you left each of your last few jobs. Which of those moves would you make differently?', why: 'Several short stints in the CV.' });
  if (c.cv.gaps.length) qs.push({ q: `What were you doing between ${c.cv.gaps[0].from} and ${c.cv.gaps[0].to}?`, why: `A ${c.cv.gaps[0].months}-month gap that the CV does not explain.` });
  if (c.thin.length) qs.push({ q: `Your CV mentions ${list(c.thin, 3)} only once. Walk me through one specific example of your work on ${c.thin[0]}: what you did and what changed because of it.`, why: 'Listed, but not evidenced anywhere else in the CV.' });
  const seen = new Set<string>(); return qs.filter((q) => (seen.has(q.q) ? false : (seen.add(q.q), true))).slice(0, 10);
}

interface PCtx { cv: CvProfile; jd: JdProfile; cand: FitInput['candidate']; mustMiss: JdTerm[]; thin: string[]; missNames: string[]; y: number | null; reqLvl: number | null; candLvl: number | null; locRatio: number | null; mLoc: string; cLoc: string; probes: Probe[] }
function buildProbes(c: PCtx): Probe[] {
  const p: Probe[] = [];
  if (c.mustMiss.length) p.push({ topic: 'Required skills not in the CV', detail: `${list(c.mustMiss.map((t) => t.label), 5)} — ask directly; they may be missing from the CV rather than from the person.` });
  else if (c.missNames.length) p.push({ topic: 'Mentioned in the JD, absent from the CV', detail: list(c.missNames, 5) });
  if (c.thin.length) p.push({ topic: 'Claimed once, never shown', detail: `${list(c.thin, 4)} — appears once in the CV, with no example. Ask for one.` });
  if (c.cv.numbers < 3) p.push({ topic: 'No numbers', detail: 'The CV gives almost no figures — revenue, budget, team size, savings, growth. Ask for the scale of what they have run.' });
  if (!c.cv.hasTeamSize && (c.reqLvl ?? 0) >= 4) p.push({ topic: 'Team size not stated', detail: 'For a managerial role the CV does not say how many people they led.' });
  if (!c.cv.hasBudget && (c.reqLvl ?? 0) >= 6) p.push({ topic: 'No P&L or budget ownership', detail: 'Nothing about revenue, budget or P&L responsibility — ask what they were accountable for.' });
  if (!c.cv.hasReporting && (c.reqLvl ?? 0) >= 6) p.push({ topic: 'Reporting line unclear', detail: 'It does not say who they report to — important for judging real seniority.' });
  if (!c.cv.hasDates) p.push({ topic: 'No dates', detail: 'No employment dates could be read, so total experience and job stability cannot be checked. Ask for a dated career summary.' });
  for (const g of c.cv.gaps.slice(0, 2)) p.push({ topic: 'Gap in the career', detail: `${g.from} – ${g.to} (${g.months} months) is not explained.` });
  if (c.cv.shortStints >= 1) p.push({ topic: 'Short stays', detail: `${c.cv.shortStints} job${c.cv.shortStints === 1 ? '' : 's'} lasting under a year. Ask what happened.` });
  if (c.candLvl !== null && c.reqLvl !== null && c.candLvl > c.reqLvl + 1) p.push({ topic: 'Motivation for a step down', detail: 'More senior than the role — check why they would take it, and what they expect.' });
  if (c.cv.words < 150) p.push({ topic: 'Very thin CV', detail: 'There is little to go on. Ask for a fuller CV or a verbal career walk-through before judging.' });
  if (!c.cand.current_location) p.push({ topic: 'Location not recorded', detail: 'Current city is not on file.' });
  if (!c.cand.notice_period) p.push({ topic: 'Notice period not recorded', detail: 'Ask, and note it on the profile.' });
  if (!c.cand.expected_ctc) p.push({ topic: 'Expectation not recorded', detail: 'Expected compensation is not on file.' });
  return p.slice(0, 10);
}

/** The screening sheet as plain text — questions and probes, ready to paste into a note or an e-mail. */
export function screeningSheet(r: FitResult, who: { name: string; mandate: string }): string {
  const out: string[] = [`Screening sheet — ${who.name} for ${who.mandate}`, `Fit: ${r.score}% (${r.label})`, '', 'Why this score'];
  r.reasons.forEach((x, i) => out.push(`${i + 1}. ${x.tone === 'minus' ? '(-) ' : x.tone === 'plus' ? '(+) ' : ''}${x.title} — ${x.detail}`));
  out.push('', 'Suggested approach'); r.approach.forEach((a) => out.push(`- ${a}`));
  out.push('', 'Questions to ask'); r.questions.forEach((q, i) => out.push(`${i + 1}. ${q.q}`));
  out.push('', 'Probe — missing or unclear in the CV'); r.probes.forEach((p) => out.push(`- ${p.topic}: ${p.detail}`));
  return out.join('\n');
}
