import { describe, expect, it } from 'vitest';
import { analyseCv, readRanges } from './cv';
import { CV_CFO_GOOD, CV_CFO_PARTIAL, CV_CFO_STRONG, CV_DEV, CV_HR, JD_CFO, JD_DEV, JD_HR, JD_THIN } from './fixtures';
import { functionsOf, lakhsOf, scoreFit, screeningSheet, ENGINE, type FitInput } from './fit';
import { levelOf, levelOfLabel } from './jd';
import { LEVEL_LABEL } from './vocab';
import { writeFileSync } from 'node:fs';

const NOW = new Date('2026-12-01T00:00:00Z');
const cfo = (cvText: string, candidate: FitInput['candidate'] = {}, extra: Partial<FitInput['mandate']> = {}): FitInput => ({ jdText: JD_CFO, cvText, now: NOW, candidate, mandate: { title: 'Chief Financial Officer', location: 'Mumbai', budget: '2.5 crore', ...extra } });

describe('reading a job title', () => {
  it('ranks specific wordings before plain ones', () => {
    expect(levelOf('Chief Financial Officer')).toBe(9); expect(levelOf('Senior Vice President - Sales')).toBe(8); expect(levelOf('Vice President - Finance')).toBe(7); expect(levelOf('Assistant Vice President')).toBe(6);
    expect(levelOf('Deputy General Manager')).toBe(6); expect(levelOf('Assistant General Manager')).toBe(5); expect(levelOf('General Manager - Operations')).toBe(7); expect(levelOf('Senior Manager – Finance')).toBe(5);
    expect(levelOf('Assistant Manager')).toBe(3); expect(levelOf('Manager - Accounts')).toBe(4); expect(levelOf('Head – Human Resources')).toBe(7); expect(levelOf('Executive - Accounts')).toBe(2); expect(levelOf('Management Trainee')).toBe(1);
    expect(levelOf('Landscape gardener')).toBeNull();
  });
  it('reads the mandate level field', () => { expect(levelOfLabel('CXO / C-suite')).toBe(9); expect(levelOfLabel('President / MD / BU Head')).toBe(9); expect(levelOfLabel('Director')).toBe(7); expect(levelOfLabel(null)).toBeNull(); });
  it('knows which function a title is in', () => {
    expect([...functionsOf('Head – Human Resources')]).toContain('hr'); expect([...functionsOf('Chief Financial Officer')]).toContain('finance'); expect([...functionsOf('Senior Backend Engineer')]).toContain('technology');
    expect(functionsOf('Chief Financial Officer').has('hr')).toBe(false);
  });
});

describe('money', () => {
  it('reads lakhs, crores and plain rupees; a range gives its upper end', () => {
    expect(lakhsOf('65 lakhs')).toBe(65); expect(lakhsOf('1.2 crore')).toBe(120); expect(lakhsOf('65 LPA')).toBe(65); expect(lakhsOf('₹ 65,00,000')).toBe(65); expect(lakhsOf('80-100 lakhs')).toBe(100); expect(lakhsOf('2 Cr')).toBe(200);
    expect(lakhsOf('$120k')).toBeNull(); expect(lakhsOf(null)).toBeNull(); expect(lakhsOf('negotiable')).toBeNull();
  });
});

describe('career dates in a CV', () => {
  it('counts a year once when jobs overlap, and stops at the present', () => {
    const t = 'Experience\nManager\nJan 2015 - Dec 2018\nSenior Manager\nJul 2018 - Present\n';
    const c = analyseCv(t, NOW); expect(c.ranges).toHaveLength(2); expect(c.yearsFromDates).toBeGreaterThan(11); expect(c.yearsFromDates).toBeLessThan(12.2); // Jan 2015 → Nov 2026 once
  });
  it('reads month/year, numeric and year-only ranges, and ignores the education section', () => {
    const r = readRanges('Experience\nAnalyst  03/2010 - 05/2013\nManager 2013 – 2017\nEducation\nB.Tech 2006 - 2010\nMBA 2008 - 2010\n', NOW);
    expect(r).toHaveLength(2);
  });
  it('finds gaps between jobs', () => {
    const c = analyseCv('Experience\nExecutive\nJan 2010 - Dec 2012\nManager\nOct 2013 - Present\n', NOW); expect(c.gaps).toHaveLength(1); expect(c.gaps[0].months).toBe(9);
  });
  it('counts short stints and uses the CV\'s own statement when it is larger', () => {
    const c = analyseCv('15+ years of experience in finance\nExperience\nAnalyst\nJan 2020 - Jun 2020\nAnalyst\nJul 2020 - Dec 2020\nManager\nJan 2021 - Present\n', NOW);
    expect(c.shortStints).toBe(2); expect(c.years).toBe(15);
  });
});

describe('the fit score', () => {
  const strong = scoreFit(cfo(CV_CFO_STRONG, { designation: 'Chief Financial Officer', current_location: 'Mumbai', expected_ctc: '2.2 crore', notice_period: '90 days', open_to_relocate: null }));
  const good = scoreFit(cfo(CV_CFO_GOOD, { designation: 'Vice President – Finance', current_location: 'Thane', expected_ctc: '1.8 crore' }));
  const partial = scoreFit(cfo(CV_CFO_PARTIAL, { designation: 'Senior Manager – Finance', current_location: 'Pune', open_to_relocate: false }));
  const dev = scoreFit(cfo(CV_DEV, { designation: 'Senior Software Engineer', current_location: 'Bengaluru' }));
  const hr = scoreFit(cfo(CV_HR, { designation: 'Head – Human Resources', current_location: 'Pune' }));
  it('writes a readable report for review', () => {
    const out = [['strong', strong], ['good', good], ['partial', partial], ['dev', dev], ['hr', hr]].map(([k, r]) => `${String(k).toUpperCase()} ${(r as typeof strong).score}%  ${(r as typeof strong).label}\n` + (r as typeof strong).components.map((c) => `  ${c.label.padEnd(30)} ${String(c.points).padStart(5)} / ${String(c.weight).padStart(5)}  ${c.detail}`).join('\n') + '\n' + (r as typeof strong).reasons.map((x, i) => `  ${i + 1}. [${x.tone}] ${x.title}`).join('\n')).join('\n\n');
    writeFileSync(process.env.SCORING_REPORT ?? '/tmp/scoring-report.txt', out + '\n\n' + [good, partial].map((r) => screeningSheet(r, { name: 'X', mandate: 'CFO' })).join('\n\n=====\n\n')); expect(out.length).toBeGreaterThan(100);
  });
  it('ranks a strong, a good, a partial and two unrelated CVs in that order', () => {
    expect(strong.score).toBeGreaterThan(good.score); expect(good.score).toBeGreaterThan(partial.score); expect(partial.score).toBeGreaterThan(dev.score); expect(partial.score).toBeGreaterThan(hr.score);
  });
  it('puts each in a sensible band', () => {
    expect(strong.score).toBeGreaterThanOrEqual(80); expect(strong.band).toBe('strong'); expect(good.score).toBeGreaterThanOrEqual(60); expect(good.score).toBeLessThan(88); expect(partial.score).toBeLessThan(60); expect(partial.score).toBeGreaterThanOrEqual(25);
    expect(dev.score).toBeLessThan(35); expect(dev.band).toBe('weak'); expect(hr.score).toBeLessThan(35);
  });
  it('is a whole number out of 100 and the breakdown adds up to it', () => {
    for (const r of [strong, good, partial, dev, hr]) {
      expect(Number.isInteger(r.score)).toBe(true); expect(r.score).toBeGreaterThanOrEqual(0); expect(r.score).toBeLessThanOrEqual(100);
      expect(r.components.reduce((n, c) => n + c.weight, 0)).toBeGreaterThan(99.5); expect(r.components.reduce((n, c) => n + c.weight, 0)).toBeLessThan(100.5);
      expect(Math.abs(r.components.reduce((n, c) => n + c.points, 0) - r.score)).toBeLessThanOrEqual(1);
    }
  });
  it('gives exactly five reasons, each with a title and an explanation, and both kinds when both exist', () => {
    for (const r of [strong, good, partial, dev, hr]) { expect(r.reasons).toHaveLength(5); for (const x of r.reasons) { expect(x.title.length).toBeGreaterThan(5); expect(x.detail.length).toBeGreaterThan(5); expect(`${x.title}${x.detail}`).not.toMatch(/undefined|NaN|null/); } }
    expect(good.reasons.some((x) => x.tone === 'minus')).toBe(true); expect(good.reasons.some((x) => x.tone === 'plus')).toBe(true); expect(dev.reasons.some((x) => x.tone === 'minus')).toBe(true);
    const sorted = [...strong.reasons].sort((a, b) => b.impact - a.impact); expect(strong.reasons.map((x) => x.impact)).toEqual(sorted.map((x) => x.impact));
  });
  it('finds what matches and what is missing', () => {
    expect(strong.matched.join(' ')).toMatch(/Treasury/); expect(strong.matched.join(' ')).toMatch(/IFRS/); expect(strong.matched.join(' ')).toMatch(/Mergers and acquisitions/);
    expect(partial.missing.join(' ')).toMatch(/Mergers and acquisitions|Treasury|IFRS/); expect(dev.missing.length).toBeGreaterThan(3);
  });
  it('reads years, level, qualification and location', () => {
    expect(strong.facts.cvYears).toBeGreaterThanOrEqual(22); expect(strong.facts.jdYearsMin).toBe(18); expect(strong.facts.jdLevel).toMatch(/C-suite/); expect(strong.facts.cvLevel).toMatch(/C-suite/);
    expect(strong.components.find((c) => c.key === 'education')!.ratio).toBe(1); expect(partial.components.find((c) => c.key === 'education')!.ratio).toBe(0);
    expect(strong.components.find((c) => c.key === 'location')!.ratio).toBe(1); expect(good.components.find((c) => c.key === 'location')!.ratio).toBe(1); // Thane is Mumbai's market
    expect(partial.components.find((c) => c.key === 'location')!.ratio).toBeLessThanOrEqual(0.1); // Pune, will not relocate
    expect(partial.components.find((c) => c.key === 'experience')!.ratio).toBeLessThan(1); expect(partial.facts.jdYearsMin).toBe(18);
  });
  it('suggests an approach that matches the band and the gaps', () => {
    expect(strong.approach[0]).toMatch(/Fast-track/); expect(good.approach[0]).toMatch(/screening call/); expect(dev.approach[0]).toMatch(/Do not put this CV forward/); expect(dev.approach[0]).toMatch(/different line of work/);
    expect(strong.approach.join(' ')).not.toMatch(/relocat/i); expect(scoreFit(cfo(CV_CFO_GOOD, { designation: 'Vice President – Finance', current_location: 'Pune', open_to_relocate: false })).approach.join(' ')).toMatch(/location/i); expect(strong.approach.join(' ')).toMatch(/Rajiv|Chief Financial Officer/);
  });
  it('writes screening questions and probes, specific to this CV', () => {
    for (const r of [strong, good, partial]) { expect(r.questions.length).toBeGreaterThanOrEqual(5); expect(r.questions.length).toBeLessThanOrEqual(10); for (const q of r.questions) { expect(q.q.endsWith('?') || q.q.endsWith(')') || q.q.endsWith('.')).toBe(true); expect(q.why.length).toBeGreaterThan(5); } }
    expect(partial.questions.map((q) => q.q).join(' ')).toMatch(/relocate/); expect(partial.questions.map((q) => q.q).join(' ')).toMatch(/I don't see it in your CV/);
    expect(good.probes.map((p) => p.topic).join('|')).toMatch(/Required skills not in the CV|Mentioned in the JD/); expect(partial.probes.map((p) => p.topic).join('|')).toMatch(/Required skills|Mentioned in the JD/);
    expect(new Set(strong.questions.map((q) => q.q)).size).toBe(strong.questions.length);
  });
  it('flags a budget problem, over-qualification and unexplained gaps', () => {
    const rich = scoreFit(cfo(CV_CFO_STRONG, { designation: 'Chief Financial Officer', current_location: 'Mumbai', expected_ctc: '3.5 crore' }, { budget: '2 crore' }));
    expect(rich.approach.join(' ')).toMatch(/budget/); const gap = scoreFit(cfo(CV_CFO_STRONG.replace('Jun 2010 – Mar 2016', 'Jun 2010 – Mar 2013'), { designation: 'Chief Financial Officer', current_location: 'Mumbai' }));
    expect(gap.probes.map((p) => p.topic)).toContain('Gap in the career');
  });
  it('says so when it cannot judge', () => {
    const thin = scoreFit({ jdText: JD_THIN, cvText: 'Finance professional. Managed accounts.', now: NOW, mandate: { title: 'Finance Manager', location: 'Delhi' }, candidate: {} });
    expect(thin.confidence.level).toBe('low'); expect(thin.confidence.notes.length).toBeGreaterThanOrEqual(2); expect(thin.score).toBeGreaterThanOrEqual(0); expect(thin.score).toBeLessThanOrEqual(100);
  });
  it('is the same every time, and tolerates empty text', () => {
    expect(scoreFit(cfo(CV_CFO_GOOD, { designation: 'Vice President – Finance' }))).toEqual(scoreFit(cfo(CV_CFO_GOOD, { designation: 'Vice President – Finance' })));
    const empty = scoreFit({ jdText: JD_CFO, cvText: '', now: NOW, mandate: { title: 'CFO' }, candidate: {} }); expect(empty.score).toBeLessThan(40); expect(empty.reasons.length).toBeGreaterThan(0);
    const nojd = scoreFit({ jdText: '', cvText: CV_CFO_STRONG, now: NOW, mandate: { title: 'CFO' }, candidate: {} }); expect(Number.isFinite(nojd.score)).toBe(true);
  });
  it('works for other kinds of role', () => {
    const d = scoreFit({ jdText: JD_DEV, cvText: CV_DEV, now: NOW, mandate: { title: 'Senior Backend Engineer', location: 'Bengaluru' }, candidate: { designation: 'Senior Software Engineer', current_location: 'Bengaluru' } });
    const wrong = scoreFit({ jdText: JD_DEV, cvText: CV_CFO_STRONG, now: NOW, mandate: { title: 'Senior Backend Engineer', location: 'Bengaluru' }, candidate: { designation: 'Chief Financial Officer', current_location: 'Mumbai' } });
    expect(d.score).toBeGreaterThanOrEqual(75); expect(wrong.score).toBeLessThan(30); expect(d.matched.join(' ')).toMatch(/Java/); expect(d.matched.join(' ')).toMatch(/Kafka|AWS/);
    const h = scoreFit({ jdText: JD_HR, cvText: CV_HR, now: NOW, mandate: { title: 'Head – Human Resources', location: 'Pune' }, candidate: { designation: 'Head – Human Resources', current_location: 'Pune' } });
    expect(h.score).toBeGreaterThanOrEqual(75); const hWrong = scoreFit({ jdText: JD_HR, cvText: CV_DEV, now: NOW, mandate: { title: 'Head – Human Resources', location: 'Pune' }, candidate: { designation: 'Senior Software Engineer', current_location: 'Bengaluru' } }); expect(hWrong.score).toBeLessThan(30);
  });
  it('makes a screening sheet that can be pasted anywhere', () => {
    const t = screeningSheet(good, { name: 'Anita Deshpande', mandate: 'CFO — Aroma' }); expect(t).toMatch(/Screening sheet — Anita Deshpande/); expect(t).toMatch(/Why this score/); expect(t).toMatch(/Questions to ask/); expect(t).toMatch(/Probe/); expect(t).not.toMatch(/undefined/);
  });
  it('names the engine so old scores can be told apart', () => { expect(strong.engine).toBe(ENGINE); });

  describe('extra criteria from the hiring manager', () => {
    const who = { designation: 'Chief Financial Officer', current_location: 'Mumbai', expected_ctc: '2 crore' };
    const plain = scoreFit(cfo(CV_CFO_STRONG, who));
    const withCrit = (criteria: NonNullable<FitInput['criteria']>) => scoreFit({ ...cfo(CV_CFO_STRONG, who), criteria });
    it('adds a part to the score only when there are criteria, and the parts still add up to 100', () => {
      expect(plain.components.find((c) => c.key === 'criteria')!.ratio).toBeNull(); expect(plain.criteria).toEqual([]);
      const r = withCrit([{ text: 'Middle East expansion', importance: 'must' }]); const c = r.components.find((x) => x.key === 'criteria')!;
      expect(c.weight).toBeGreaterThan(5); expect(r.components.reduce((n, x) => n + x.weight, 0)).toBeGreaterThan(99.5); expect(r.components.reduce((n, x) => n + x.weight, 0)).toBeLessThan(100.5);
    });
    it('a met criterion keeps the score; a missing must-have lowers it, and says so in the reasons, the questions and the probes', () => {
      const met = withCrit([{ text: 'IFRS, US GAAP', importance: 'must' }, { text: 'treasury', importance: 'important' }]); expect(met.criteria.every((c) => c.met === 'yes')).toBe(true); expect(met.score).toBeGreaterThanOrEqual(plain.score - 2);
      const miss = withCrit([{ text: 'Middle East expansion', importance: 'must' }, { text: 'IFRS', importance: 'must' }]);
      expect(miss.score).toBeLessThan(plain.score - 4); expect(miss.criteria.map((c) => `${c.text}:${c.met}`)).toEqual(['Middle East expansion:no', 'IFRS:yes']);
      expect(miss.reasons.some((r) => /Missing what you asked for: Middle East expansion/.test(r.title))).toBe(true);
      expect(miss.questions.find((q) => q.key === 'skill:middle east expansion')!.q).toMatch(/hiring manager also wants Middle East expansion/);
      expect(miss.probes.map((p) => p.topic)).toContain('Your extra criteria not in the CV'); expect(miss.approach.join(' ')).toMatch(/Check what you added/);
    });
    it('a nice-to-have costs less than a must-have, and never asks a question', () => {
      const must = withCrit([{ text: 'Middle East expansion', importance: 'must' }]); const nice = withCrit([{ text: 'Middle East expansion', importance: 'nice' }]);
      expect(nice.score).toBeGreaterThanOrEqual(must.score); expect(nice.questions.some((q) => q.key === 'skill:middle east expansion')).toBe(false);
    });
    it('understands alternatives, plurals and the built-in skill list', () => {
      const r = withCrit([{ text: 'GCC or Middle East', importance: 'important' }, { text: 'raising debt from banks', importance: 'important' }, { text: 'merger integrations', importance: 'important' }]);
      expect(r.criteria.map((c) => c.met)).toEqual(['no', 'yes', 'yes']); // "raised INR 650 crore of debt from 11 banks"; "post-merger integration"
    });
    it('ignores blanks and meaningless text', () => { expect(withCrit([{ text: ' ', importance: 'must' }, { text: 'the', importance: 'must' }]).criteria).toEqual([]); });
  });

  describe('the mandate form: an experience range, and no separate hiring level', () => {
    const who = { designation: 'Chief Financial Officer', current_location: 'Mumbai' };
    const exp = (r: ReturnType<typeof scoreFit>) => r.components.find((c) => c.key === 'experience')!;
    it('the years typed on the mandate are what the CV is compared with — the JD is only the fallback', () => {
      const jdOnly = scoreFit(cfo(CV_CFO_STRONG, who)); const typed = scoreFit(cfo(CV_CFO_STRONG, who, { expMin: 45, expMax: 50 }));
      expect(exp(typed).detail).toMatch(/against the 45–50 wanted on the mandate/); expect(exp(typed).detail).toMatch(/short/); expect(exp(typed).ratio!).toBeLessThan(exp(jdOnly).ratio!);
      expect(exp(scoreFit(cfo(CV_CFO_STRONG, who, { expMin: 5 }))).detail).toMatch(/against the 5\+ wanted on the mandate/);
      expect(exp(jdOnly).detail).not.toMatch(/on the mandate/);
    });
    it('a range that fits the CV scores the experience part in full; far above the range still does, and only adds a note (more experience is never counted against)', () => {
      const y = scoreFit(cfo(CV_CFO_STRONG, who)).facts.cvYears!; expect(y).toBeGreaterThan(15);
      expect(exp(scoreFit(cfo(CV_CFO_STRONG, who, { expMin: y - 3, expMax: y + 3 }))).ratio).toBe(1);
      const over = scoreFit(cfo(CV_CFO_STRONG, who, { expMin: 2, expMax: 4 })); expect(exp(over).ratio).toBe(1); expect(over.reasons.map((r) => r.title).join('|')).not.toMatch(/over-qualified/i);
    });
    it('the level being hired for is read from the mandate title (there is no hiring-level field to contradict it)', () => {
      expect(scoreFit(cfo(CV_CFO_STRONG, who)).facts.jdLevel).toBe(LEVEL_LABEL[9]);
      expect(scoreFit(cfo(CV_CFO_STRONG, who, { title: 'Manager - Accounts' })).facts.jdLevel).toBe(LEVEL_LABEL[4]);
    });
    it('with no range typed in, scores are exactly what they were before (the JD is read as ever)', () => {
      const a = scoreFit(cfo(CV_CFO_GOOD, who)); const b = scoreFit(cfo(CV_CFO_GOOD, who, { expMin: null, expMax: null })); expect(b).toEqual(a);
    });
  });

  describe('findings from the screening call — the words are read; nobody types a score', () => {
    const who = { designation: 'Senior Manager – Finance', current_location: 'Pune', open_to_relocate: false };
    const base = scoreFit(cfo(CV_CFO_PARTIAL, who)); const gap = base.questions.find((q) => q.kind === 'skill')!; const gapName = gap.key.slice(6);
    const run = (findings: NonNullable<FitInput['findings']>, cv = CV_CFO_PARTIAL, cand: FitInput['candidate'] = who) => scoreFit({ ...cfo(cv, cand), findings });
    const note = (answer: string, key = 'custom:a', topic = 'Call notes') => ({ key, topic, answer });
    it('every question and probe has a stable key, and a gap is a "skill" question', () => {
      for (const q of base.questions) { expect(q.key).toMatch(/^(skill|q):/); expect(q.kind === 'skill' ? q.key.startsWith('skill:') : true).toBe(true); } for (const p of base.probes) expect(p.key).toMatch(/^p:/);
      expect(new Set(base.questions.map((q) => q.key)).size).toBe(base.questions.length); expect(gap).toBeTruthy();
    });
    it('what the candidate said about a gap is read: the score is worked out again, the gap closes, and the question stays so the answer can be edited', () => {
      const r = run([note('Ran treasury at a previous firm', gap.key, gapName)]);
      expect(r.score).toBeGreaterThan(base.score); expect(r.baseScore).toBe(base.score); expect(r.adjustments).toHaveLength(1); expect(r.adjustments[0].delta).toBe(r.score - base.score);
      expect(r.adjustments[0].read).toMatch(/counts as having/i);
      expect(r.questions.some((q) => q.key === gap.key)).toBe(true); expect(r.missing.map((m) => m.toLowerCase())).not.toContain(gapName); expect(r.matched.map((m) => m.toLowerCase())).toContain(gapName);
    });
    it('an answer that never repeats the skill still counts, because it is written under that question — "yes", "limited exposure", "no" read differently', () => {
      const yes = run([note('Yes, four years', gap.key, gapName)]); const half = run([note('Only limited exposure, mostly supervised', gap.key, gapName)]); const none = run([note('No, never done it', gap.key, gapName)]);
      expect(yes.score).toBeGreaterThan(base.score); expect(half.score).toBeGreaterThan(base.score); expect(half.score).toBeLessThan(yes.score); expect(none.score).toBe(base.score);
    });
    it('a "no" in the notes lowers a skill the CV only claimed', () => {
      const cand = { designation: 'Chief Financial Officer', current_location: 'Mumbai' }; const strong = scoreFit(cfo(CV_CFO_STRONG, cand)); const t = strong.matched.find((m) => /IFRS/i.test(m))!;
      const r = run([note(`Does not have ${t} — only watched the audit team do it`, `skill:${t.toLowerCase()}`, t)], CV_CFO_STRONG, cand);
      expect(r.score).toBeLessThan(strong.score); expect(r.adjustments[0].delta).toBeLessThan(0); expect(r.adjustments[0].read).toMatch(/not there/i);
    });
    it('a remark that names nothing the job asks for changes nothing — there are no points to give', () => {
      for (const text of ['Can join in 30 days', 'Vague about why he is leaving, seemed unsure', 'Very keen, wants this badly', 'Salary expectation is on the higher side']) {
        const r = run([note(text)]); expect(r.score).toBe(base.score); expect(r.adjustments[0].delta).toBe(0); expect(r.adjustments[0].read).toMatch(/does not change the score/);
      }
    });
    it('things the candidate mentions that the job description asks for are counted, even when written as a general note', () => {
      expect(run([note(`Also ran ${gapName} at ABC and reported to the board`)]).score).toBeGreaterThan(base.score);
      expect(run([note(`Never worked on ${gapName}`)]).score).toBe(base.score);
    });
    it('an unsure or unchecked remark gives no evidence either way', () => {
      expect(run([note(`Need to check whether he did ${gapName}`)]).score).toBe(base.score); expect(run([note('Not sure', gap.key, gapName)]).score).toBe(base.score);
    });
    it('willingness to relocate, as the notes put it, replaces what the profile says', () => {
      const up = run([note('Happy to relocate to Mumbai within two months')]); expect(up.score).toBeGreaterThan(base.score); expect(up.components.find((c) => c.key === 'location')!.detail).toMatch(/from your call notes/);
      const open = { ...who, open_to_relocate: true }; const was = run([], CV_CFO_PARTIAL, open); const down = run([note('Not willing to relocate, family is in Pune')], CV_CFO_PARTIAL, open); expect(down.score).toBeLessThan(was.score);
    });
    it('the mandate\'s extra criteria are checked against the notes too', () => {
      const withCrit = (findings: ReturnType<typeof note>[]) => scoreFit({ ...cfo(CV_CFO_PARTIAL, who), criteria: [{ text: 'Middle East expansion', importance: 'must' }], findings });
      const before = withCrit([]); const after = withCrit([note('Led the Middle East expansion for three years', 'skill:middle east expansion', 'Middle East expansion')]);
      expect(before.criteria[0]).toMatchObject({ met: 'no', via: 'cv' }); expect(after.criteria[0]).toMatchObject({ met: 'yes', via: 'call' }); expect(after.score).toBeGreaterThan(before.score);
    });
    it('the recruiter\'s findings are always among the five reasons, first, with their words and what was read', () => {
      const r = run([note(`Ran ${gapName} and fund raising at ABC`, 'custom:a', 'Other work')]);
      expect(r.reasons).toHaveLength(5); expect(r.reasons[0].source).toBe('call'); expect(r.reasons[0].title).toMatch(/Your call: Other work/); expect(r.reasons[0].detail).toMatch(/Read as: counts as having/); expect(r.reasons[0].detail).toMatch(/fund raising at ABC/);
    });
    it('legacy fields (a typed verdict or points) are ignored', () => {
      const r = run([{ key: 'q:notice', topic: 'Notice', answer: 'Can join in 30 days', kind: 'general', verdict: 'better', magnitude: 6 }]); expect(r.score).toBe(base.score);
    });
    it('cannot lift a clearly different line of work above the cap', () => {
      const r = scoreFit({ ...cfo(CV_DEV, { designation: 'Senior Software Engineer', current_location: 'Mumbai' }), findings: [note('Very keen and enthusiastic, wants to move into finance', 'custom:a', 'Keen'), note('Says he learns fast', 'custom:b', 'Keen 2')] });
      expect(r.score).toBeLessThanOrEqual(30);
    });
    it('is deterministic, empty findings are ignored, and the screening sheet carries the notes, what was read and the criteria', () => {
      const f = [note('Yes, 4 years', gap.key, 'Treasury'), note('   ', 'custom:blank', 'Nothing')];
      expect(run(f)).toEqual(run(f)); expect(run(f).adjustments).toHaveLength(1);
      const t = screeningSheet(scoreFit({ ...cfo(CV_CFO_PARTIAL, who), findings: f, criteria: [{ text: 'Middle East expansion', importance: 'must' }] }), { name: 'V', mandate: 'CFO' });
      expect(t).toMatch(/Findings from the call — score \d+% → \d+%/); expect(t).toMatch(/Yes, 4 years/); expect(t).toMatch(/Read as: counts as having/); expect(t).toMatch(/Your extra criteria for this mandate/); expect(t).toMatch(/\[not shown\] Middle East expansion/);
    });
  });
});

describe('more experience than the job asks for', () => {
  const years = analyseCv(CV_CFO_STRONG, NOW).years as number;
  const ask = (expMin: number, expMax: number | null) => scoreFit(cfo(CV_CFO_STRONG, { designation: 'Chief Financial Officer', current_location: 'Mumbai' }, { expMin, expMax }));
  const expOf = (r: ReturnType<typeof scoreFit>) => r.components.find((c) => c.key === 'experience')!;
  it('gets full marks for years, however far above the range', () => {
    expect(years).toBeGreaterThan(14);
    const near = expOf(ask(years - 6, years + 2)); const above = expOf(ask(Math.floor(years / 3), Math.floor(years / 3) + 2)); const open = expOf(ask(Math.floor(years / 3), null));
    expect(near.ratio).toBe(1); expect(above.ratio).toBe(1); expect(open.ratio).toBe(1); expect(above.points).toBe(above.weight);
    expect(above.detail).toMatch(/above the range/); expect(above.detail).toMatch(/in their favour/);
  });
  it('never scores lower than a candidate who sits inside the range', () => {
    expect(ask(2, 4).score).toBeGreaterThanOrEqual(ask(years - 3, years + 3).score);
  });
  it('is only a note — "over-qualified" no longer takes points off or shows as a minus', () => {
    const r = ask(2, 4); const note = r.reasons.find((x) => /More experience than the role asks for/.test(x.title));
    if (note) { expect(note.tone).toBe('note'); expect(note.detail).toMatch(/not counted against/); }
    expect(r.reasons.some((x) => /over-qualified/i.test(x.title))).toBe(false);
  });
  it('still marks a candidate who is short of the minimum', () => {
    const r = expOf(ask(years + 8, years + 12)); expect(r.ratio).toBeLessThan(1);
  });
  it('is reported as a new engine so older scores show as out of date', () => { expect(ENGINE).toBe('fit-5'); });
});
