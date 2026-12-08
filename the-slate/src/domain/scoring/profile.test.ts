import { describe, expect, it } from 'vitest';
import { analyseCv } from './cv';
import { scoreFit, screeningSheet } from './fit';
import { CV_CFO_GOOD, CV_CFO_PARTIAL, CV_CFO_STRONG, CV_DEV, CV_HR, JD_CFO } from './fixtures';
import { readProfile, readTenure } from './profile';

const NOW = new Date('2026-12-01T00:00:00Z');
const cvWith = (jobs: string[], head = 'Priya Nair\nSenior Manager – Finance') => `${head}\n\nExperience\n${jobs.join('\n')}\n\nSkills: budgeting, audit, treasury, financial reporting. ${'Led month-end close and reporting with measurable savings. '.repeat(12)}`;
/** Stints from the newest backwards: the lengths in months, with the newest first running to the present. */
const hopper = cvWith([
  'Senior Manager – Finance, Alpha Ltd, Mumbai — Mar 2026 – Present',
  'Manager – Finance, Beta Ltd — Aug 2025 – Feb 2026', 'Manager – Accounts, Gamma Ltd — Feb 2024 – Apr 2025', 'Assistant Manager, Delta Ltd — Mar 2023 – Dec 2023',
  'Executive – Accounts, Epsilon Ltd — Jun 2021 – Feb 2023', 'Executive, Zeta Ltd — Jan 2019 – May 2021']);

describe('job changes: short stints are highlighted', () => {
  it('flags a run of short stints as frequent job changes, names them and says what to ask', () => {
    const t = readTenure(analyseCv(hopper, NOW), NOW);
    expect(t.flag).toBe('high'); expect(t.shortStints.length).toBeGreaterThanOrEqual(3); expect(t.shortStints[0]).toMatchObject({ from: 'Aug 2025', to: 'Feb 2026', months: 7 });
    expect(t.summary).toMatch(/under a year and a half/); expect(t.summary).toContain('Aug 2025 – Feb 2026 (7 months)'); expect(t.ask).toMatch(/promotions inside one employer/);
  });
  it('flags two short stints as a watch-point, not an alarm', () => {
    const cv = cvWith(['Head – Finance, Alpha Ltd — Mar 2025 – Present', 'Manager, Beta Ltd — Nov 2023 – Jan 2025', 'Manager, Gamma Ltd — Jul 2022 – Oct 2023', 'Manager, Delta Ltd — Jan 2012 – Jun 2022']);
    const t = readTenure(analyseCv(cv, NOW), NOW); expect(t.shortStints).toHaveLength(2); expect(t.flag).toBe('watch');
  });
  it('does not flag one short stint in a long steady career, nor the job a person is in right now', () => {
    const cv = cvWith(['Head – Finance, Alpha Ltd — Jul 2026 – Present', 'Director, Beta Ltd — Jan 2018 – Jun 2026', 'Manager, Gamma Ltd — Mar 2016 – Dec 2016', 'Manager, Delta Ltd — Jan 2008 – Feb 2016']);
    expect(readTenure(analyseCv(cv, NOW), NOW).flag).toBe('none');
  });
  it('counts the same period written twice once', () => {
    const cv = cvWith(['Head – Finance, Alpha Ltd — Jan 2020 – Present', 'Summary: Jan 2020 – Present at Alpha', 'Manager, Beta Ltd — Jan 2012 – Dec 2019']);
    expect(readTenure(analyseCv(cv, NOW), NOW).jobs).toBe(2);
  });
  it('says plainly when there are no dates to judge by', () => {
    const t = readTenure(analyseCv('Priya Nair\nFinance professional with wide experience in audit and treasury.', NOW), NOW);
    expect(t).toMatchObject({ dated: false, flag: 'none' }); expect(t.summary).toMatch(/cannot be judged/);
  });
  it('the real fixture CVs are steady', () => { for (const cv of [CV_CFO_STRONG, CV_CFO_GOOD, CV_CFO_PARTIAL, CV_DEV, CV_HR]) expect(readTenure(analyseCv(cv, NOW), NOW).flag).toBe('none'); });
});

describe('profile read: functional / technical / techno-functional, and specialist / manager / leader / head', () => {
  it('a CFO is a functional head, with the evidence behind it', () => {
    const p = readProfile(CV_CFO_STRONG, NOW); expect(p.label).toBe('Functional head'); expect(p.nature).toBe('functional'); expect(p.stature).toBe('head');
    expect(p.opinion[0]).toMatch(/Chief Financial Officer/); expect(p.opinion.join(' ')).toMatch(/owns the function/); expect(p.evidence.join(' ')).toMatch(/team of 72/); expect(p.stability).toMatch(/Steady/);
  });
  it('a head of HR is a functional head; a senior finance manager a functional leader', () => { expect(readProfile(CV_HR, NOW).label).toBe('Functional head'); expect(readProfile(CV_CFO_PARTIAL, NOW).label).toBe('Functional leader'); });
  it('a software engineer is a technical specialist', () => { const p = readProfile(CV_DEV, NOW); expect(p.label).toBe('Technical specialist'); expect(p.opinion.join(' ')).toMatch(/hands-on individual contributor/); });
  it('business and systems together are techno-functional', () => {
    const cv = `Arun Rao\nSAP Functional Consultant – Finance\nExperience\nSAP Functional Consultant, Alpha Ltd — Jan 2016 – Present\nBusiness Analyst, Beta Ltd — Jan 2010 – Dec 2015\nERP implementation for finance, accounts and treasury processes; configured SAP FI, wrote ABAP enhancements and Python scripts, built SQL reports and Power BI dashboards for the audit and budgeting teams. ${'Worked with finance stakeholders and the technology team on process design. '.repeat(8)}`;
    expect(readProfile(cv, NOW)).toMatchObject({ nature: 'techno-functional' });
  });
  it('says how much a technical head or leader is — by title and team', () => {
    const cv = `Meera Iyer\nChief Technology Officer\nExperience\nChief Technology Officer, Alpha — Jan 2018 – Present\nVP Engineering, Beta — Jan 2012 – Dec 2017\nLed a team of 120 engineers across cloud infrastructure, Kubernetes, AWS, Python, microservices and data engineering. Reports to the CEO. ${'Owned the architecture and the engineering budget. '.repeat(10)}`;
    const p = readProfile(cv, NOW); expect(p).toMatchObject({ nature: 'technical', stature: 'head', label: 'Technical head' }); expect(p.opinion.join(' ')).toMatch(/technology agenda/);
  });
  it('puts the job-change finding into the read, and the read stays tentative when the CV is thin', () => {
    const p = readProfile(hopper, NOW); expect(p.tenure.flag).toBe('high'); expect(p.stability).toMatch(/Frequent job changes\./);
    const thin = readProfile('Priya Nair\nManager – Finance', NOW); expect(thin.confidence).toBe('low'); expect(thin.opinion.join(' ')).toMatch(/tentative/);
  });
  it('does not guess from nothing', () => { const p = readProfile('Hello.', NOW); expect(p.nature).toBeNull(); expect(p.stature).toBeNull(); expect(p.label).toMatch(/Not enough/); });
});

describe('what the engine does with it — and what it must not do', () => {
  const score = (cv: string) => scoreFit({ jdText: JD_CFO, cvText: cv, now: NOW, mandate: { title: 'Chief Financial Officer', location: 'Mumbai' }, candidate: {} });
  it('adds a reason, a question and a probe for frequent job changes — and the number is exactly what the parts add up to', () => {
    const r = score(hopper);
    const sum = r.components.reduce((n, c) => n + c.points, 0); expect(Math.abs(sum - r.score), 'the score is the parts, nothing else').toBeLessThan(1);
    expect(r.questions.map((q) => q.key)).toContain('q:short-stays'); expect(r.questions.find((q) => q.key === 'q:short-stays')!.why).toMatch(/under a year and a half/);
    expect(r.probes.map((p) => p.topic)).toContain('Short stays'); expect(r.approach.join(' ')).toMatch(/reason behind each short stay/);
  });
  it('a steady CV gets none of them, and the score of the fixture CVs is what it was', () => {
    const r = score(CV_CFO_STRONG); expect(r.questions.map((q) => q.key)).not.toContain('q:short-stays'); expect(r.probes.map((p) => p.topic)).not.toContain('Short stays');
    expect(r.reasons.map((x) => x.title).join('|')).not.toMatch(/job changes|short stints/i);
  });
  it('the copied screening sheet carries the profile read when it is given one', () => {
    const r = score(CV_CFO_STRONG); const p = readProfile(CV_CFO_STRONG, NOW); const sheet = screeningSheet(r, { name: 'Rajiv', mandate: 'CFO' }, { label: p.label, opinion: [...p.opinion, p.stability] });
    expect(sheet).toMatch(/Steady: 3 jobs/);
    expect(sheet).toContain('Profile read — Functional head'); expect(sheet.indexOf('Profile read')).toBeLessThan(sheet.indexOf('Why this score')); expect(screeningSheet(r, { name: 'Rajiv', mandate: 'CFO' })).not.toContain('Profile read');
  });
});
