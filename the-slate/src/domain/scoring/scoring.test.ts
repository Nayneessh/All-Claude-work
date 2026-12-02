import { describe, expect, it } from 'vitest';
import { analyseCv, readRanges } from './cv';
import { CV_CFO_GOOD, CV_CFO_PARTIAL, CV_CFO_STRONG, CV_DEV, CV_HR, JD_CFO, JD_DEV, JD_HR, JD_THIN } from './fixtures';
import { functionsOf, lakhsOf, scoreFit, screeningSheet, ENGINE, type FitInput } from './fit';
import { levelOf, levelOfLabel } from './jd';
import { writeFileSync } from 'node:fs';

const NOW = new Date('2026-12-01T00:00:00Z');
const cfo = (cvText: string, candidate: FitInput['candidate'] = {}, extra: Partial<FitInput['mandate']> = {}): FitInput => ({ jdText: JD_CFO, cvText, now: NOW, candidate, mandate: { title: 'Chief Financial Officer', location: 'Mumbai', level: 'CXO / C-suite', budget: '2.5 crore', ...extra } });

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
});
