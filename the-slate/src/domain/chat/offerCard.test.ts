import { describe, expect, it } from 'vitest';
import { readOfferBrief } from '../offer';
import { money, offerResult } from './offerCard';

const MSG = `I want you to prepare an offer proposal. Details below.
1. The company has a rule of 75% fixed CTC and 25% variable CTC
2. Only 60% of the fixed CTC is given in ESOPs vested over 3 years eaqually
3. The candidate is currently drawing 1.78 Crore slipt as 1.43 Crore fixed and 34 Lac variale.
4. Our budget is 1.80 Crore (fixed + variable) ESOPs over and above.
5. Think and create a lucrative offer out of this information.`;
const text = (r: ReturnType<typeof offerResult>) => JSON.stringify([r.summary, r.tiles, r.table, r.sections]);

describe('the offer proposal card', () => {
  const r = offerResult(readOfferBrief(MSG), { first: 'Chetan', role: 'Chief Financial Officer' });
  it('money is written the way recruiters say it', () => { expect([money(135), money(45), money(207), money(85.8), money(100), money(99.5)]).toEqual(['1.35 Cr', '45 Lac', '2.07 Cr', '85.8 Lac', '1.00 Cr', '99.5 Lac']); });
  it('the headline and the tiles carry the worked-out figures', () => {
    expect(r.ok).toBe(true); expect(r.summary).toBe('Offer proposal worked out: fixed 1.35 Cr, variable 45 Lac, ESOPs 27 Lac a year — 2.07 Cr a year in all. The fixed pay is 8 Lac below what they draw now — see how to fix that.');
    expect(r.tiles!.map((t) => `${t.label} ${t.value}`)).toEqual(['Fixed 1.35 Cr', 'Variable 45 Lac', 'ESOPs a year 27 Lac', 'Total a year 2.07 Cr']); expect(r.tiles![0].tone).toBe('warn');
  });
  it('the table sets the offer against what they draw now, row by row', () => {
    const rows = r.table!.rows.map((x) => x.cells); expect(rows[0]).toEqual({ item: 'Fixed', offer: '1.35 Cr', now: '1.43 Cr', change: '−8 Lac (−5.59%)' });
    expect(rows[1]).toEqual({ item: 'Variable', offer: '45 Lac', now: '34 Lac', change: '+11 Lac (+32.35%)' }); expect(rows[2]).toMatchObject({ item: 'Cash CTC (fixed + variable)', offer: '1.80 Cr', now: '1.77 Cr', change: '+3 Lac (+1.69%)' });
    expect(rows.find((x) => x.item === 'ESOP grant (60% of fixed, over 3 yrs)')).toMatchObject({ offer: '81 Lac' }); expect(rows.at(-1)).toMatchObject({ item: 'Total a year (cash + ESOPs)', offer: '2.07 Cr', change: '+30 Lac (+16.95%)' });
  });
  it('it names the problem (a lower fixed pay) and the three ways out, with their figures', () => {
    const t = text(r); expect(t).toContain('The problem to fix before you send it'); expect(t).toContain('1.43 Cr fixed, 37 Lac variable (79.44 / 20.56)'); expect(t).toContain('ESOPs become 85.8 Lac (28.6 Lac a year), total 2.09 Cr a year');
    expect(t).toContain('one-time joining bonus of 8 Lac'); expect(t).toContain('guarantee the first-year variable (45 Lac)');
  });
  it('the draft message uses the first name and the role, never the current pay; the checks say what was assumed and flag the 177 / 178 mismatch', () => {
    const draft = r.sections!.find((s) => s.title === 'Draft message to the candidate')!.copy!; expect(draft).toMatch(/^Hi Chetan,/); expect(draft).toContain('for the Chief Financial Officer position'); expect(draft).toContain('Fixed pay: 1.35 Cr'); expect(draft).toContain('27 Lac a year'); expect(draft).not.toMatch(/1\.43|1\.77|1\.78|34 Lac/);
    const check = JSON.stringify(r.sections!.find((s) => s.title === 'Check before you send')); expect(check).toContain('1.78 Cr as what they draw now'); expect(check).toContain('add up to 1.77 Cr'); expect(check).toMatch(/over and above the 1\.80 Cr budget/);
  });
  it('with no candidate page open the draft keeps [Name] and [role]', () => { expect(JSON.stringify(offerResult(readOfferBrief(MSG), { first: null, role: null }).sections)).toContain('Hi [Name],'); });
  it('a brief with nothing in it asks for the details and shows an example; a rule that already pays the fixed pay shows no problem', () => {
    const none = offerResult(readOfferBrief('prepare an offer proposal'), { first: null, role: null }); expect(none.ok).toBe(false); expect(none.summary).toMatch(/I still need the budget/); expect(none.sections![0].copy).toContain('Budget 1.80 Crore');
    const fine = offerResult(readOfferBrief('offer proposal: budget 2 Cr, 75% fixed, current 1.2 Cr fixed and 30 Lac variable'), { first: null, role: null }); expect(fine.ok).toBe(true); expect(text(fine)).not.toContain('The problem to fix');
  });
});
