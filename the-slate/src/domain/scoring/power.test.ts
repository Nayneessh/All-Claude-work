import { describe, it, expect } from 'vitest';
import { scoreFit } from './fit';
import { analyseJd } from './jd';
import { CV_HEAD_AVIONICS, CV_HEAD_PE, CV_IC_PE, CV_MECH_POWERTRAIN, CV_SR_MGR_INVERTER, JD_POWER } from './fixtures.power';

const NOW = new Date('2026-12-01');
const run = (cvText: string, designation: string) => scoreFit({ jdText: JD_POWER, cvText, now: NOW, mandate: { title: 'Engineering Head - Data Centre', company: 'Voltaris', location: 'Bengaluru' }, candidate: { designation, current_location: 'Bengaluru' } });

describe('an engineering job description is read for what it is about', () => {
  const jd = analyseJd(JD_POWER, 'Engineering Head - Data Centre', { company: 'Voltaris' });
  const labels = jd.skills.map((t) => t.label.toLowerCase());
  it('picks out the technical concepts, with the field in the title first', () => {
    expect(labels[0]).toBe('power electronics');
    for (const want of ['data centre', 'ups', 'rectifier', 'pfc', 'magnetics', 'wide bandgap', 'emc', 'iec 62368', 'cispr']) expect(labels.some((l) => l.includes(want)), want).toBe(true);
  });
  it('never offers the hiring company, generic words or fragments as skills', () => {
    for (const bad of ['voltaris', 'approach', 'validation', 'power', 'architecture', 'marketing', 'whatsapp']) expect(labels).not.toContain(bad);
    expect(labels.every((l) => l.split(' ').length <= 4)).toBe(true);
  });
  it('reads "Required qualifications", "Key responsibilities" and "About the role" as the sections they are', () => {
    const must = jd.skills.filter((t) => t.must).map((t) => t.label.toLowerCase()); for (const want of ['ups', 'pfc', 'magnetics']) expect(must.some((l) => l.includes(want)), want).toBe(true); expect(jd.skills.find((t) => /battery energy/i.test(t.label))?.must).toBe(false); expect(jd.skills.find((t) => /^ups$/i.test(t.label))?.must).toBe(true);
  });
});

describe('screening an engineering role: field, level and leading a team decide, not the count of words', () => {
  const head = run(CV_HEAD_PE, 'Head Power Electronics'); const srMgr = run(CV_SR_MGR_INVERTER, 'Senior Manager - Head of Inverter Engineering'); const avionics = run(CV_HEAD_AVIONICS, 'Head - Projects and Technology');
  const mech = run(CV_MECH_POWERTRAIN, 'Head - Electric Powertrain Mechanical Systems'); const ic = run(CV_IC_PE, 'Senior Principal Engineer, Power Electronics');
  it('a head of power electronics who led a team of 14 ranks first', () => { const all = [head, srMgr, avionics, mech, ic].map((r) => r.score); expect(head.score).toBe(Math.max(...all)); });
  it('a hands-on senior manager with no team led ranks below the head, however many of the right words he uses', () => { expect(srMgr.score).toBeLessThan(head.score); expect(srMgr.components.find((c) => c.key === 'seniority')!.detail).toMatch(/Senior Manager|lower|team/i); });
  it('an individual contributor (no team) is held back by seniority and leadership', () => { expect(ic.score).toBeLessThan(head.score - 8); });
  it('a head of a neighbouring (mechanical) field is clearly lower', () => { expect(mech.score).toBeLessThan(head.score - 20); expect(mech.score).toBeLessThan(avionics.score); });
  it('the engine reads "Head Power Electronics" as the same field and level as the role', () => {
    expect(head.components.find((c) => c.key === 'role')!.ratio).toBe(1); expect(head.components.find((c) => c.key === 'seniority')!.ratio).toBe(1);
    expect(srMgr.components.find((c) => c.key === 'seniority')!.ratio!).toBeLessThan(0.5);
  });
  it('counts the years spent in the field, not only the length of the career', () => { const exp = head.components.find((c) => c.key === 'experience')!; expect(exp.ratio!).toBeGreaterThanOrEqual(0.9); expect(head.facts.cvYears!).toBeGreaterThanOrEqual(17); });
  it('prints for a look', () => { void [head, srMgr, avionics, mech, ic]; });
});
