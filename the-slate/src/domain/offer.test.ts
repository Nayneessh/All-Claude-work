import { describe, expect, it } from 'vitest';
import { asksForOffer, computeOffer, readOfferBrief } from './offer';

const MSG = `I want you to prepare an offer proposal. Details below.
1. The company has a rule of 75% fixed CTC and 25% variable CTC
2. Only 60% of the fixed CTC is given in ESOPs vested over 3 years eaqually
3. The candidate is currently drawing 1.78 Crore slipt as 1.43 Crore fixed and 34 Lac variale.
4. Our budget is 1.80 Crore (fixed + variable) ESOPs over and above.
5. Think and create a lucrative offer out of this information.`;

describe('reading an offer brief typed in plain words', () => {
  it('reads the whole brief, typos and all', () => {
    const r = readOfferBrief(MSG); expect(r.missing).toEqual([]);
    expect(r.brief).toEqual({ budget: 180, fixedPct: 75, variablePct: 25, esopPct: 60, esopYears: 3, current: { total: 178, fixed: 143, variable: 34 } });
  });
  it('knows an offer request from a question about offers, and from the stage "offered"', () => {
    expect(asksForOffer(MSG)).toBe(true); expect(asksForOffer('Prepare an offer proposal')).toBe(true); expect(asksForOffer('draft the offer letter for Asha')).toBe(true); expect(asksForOffer('CTC structure: budget 90 Lac, 70/30')).toBe(true);
    for (const q of ['list candidates who are offered', 'who has an offer pending', 'how do I handle a counter-offer?', 'what should an offer structure look like?', 'move Asha to Offer', 'show offers']) expect(asksForOffer(q), q).toBe(false);
  });
  it('says what is missing instead of guessing', () => {
    expect(readOfferBrief('prepare an offer proposal').missing).toHaveLength(2); expect(readOfferBrief('prepare an offer, budget 90 Lac').missing).toEqual([expect.stringMatching(/split/)]);
    expect(readOfferBrief('offer proposal: 75/25 fixed variable').missing).toEqual([expect.stringMatching(/budget/)]);
  });
  it('lakhs, lacs, LPA and crore all mean what they say; a split given as 70/30 or only the variable share works', () => {
    expect(readOfferBrief('offer proposal. budget 95 LPA, 70/30 fixed variable').brief).toMatchObject({ budget: 95, fixedPct: 70 });
    expect(readOfferBrief('offer proposal. our budget is 2 Cr and 30% variable').brief).toMatchObject({ budget: 200, variablePct: 30 });
    expect(readOfferBrief('offer proposal. budget 1,25 crore, 80% fixed').brief.budget).toBe(125);
  });
  it('shares that do not add up are flagged', () => { expect(readOfferBrief('offer proposal budget 1 Cr, 70% fixed and 20% variable').notes[0]).toMatch(/do not add up/); });
});

describe('the offer, worked out by code', () => {
  const calc = computeOffer(readOfferBrief(MSG).brief)!;
  it('the company rule: 75 / 25 of the budget, ESOPs 60% of the fixed over 3 years, over and above', () => {
    expect(calc.rule).toMatchObject({ fixed: 135, variable: 45, cash: 180, esopGrant: 81, esopPerYear: 27, perYear: 207, overYears: 621, fixedPctOfCash: 75 });
  });
  it('against what the candidate draws now: the fixed pay is LOWER — the problem to solve', () => {
    expect(calc.now).toMatchObject({ fixed: 143, variable: 34, cash: 177, statedTotal: 178, totalDiffers: true });
    expect(calc.vs.fixed).toEqual({ lac: -8, pct: -5.59 }); expect(calc.vs.variable).toEqual({ lac: 11, pct: 32.35 }); expect(calc.vs.cash).toEqual({ lac: 3, pct: 1.69 }); expect(calc.vs.perYear).toEqual({ lac: 30, pct: 16.95 });
    expect(calc.fixedGap).toBe(8);
  });
  it('the alternative that keeps the fixed pay: same cash cost, outside the 75 / 25 rule', () => {
    expect(calc.parity).toMatchObject({ fixed: 143, variable: 37, cash: 180, esopGrant: 85.8, esopPerYear: 28.6, perYear: 208.6, fixedPctOfCash: 79.44, variablePctOfCash: 20.56 });
  });
  it('no alternative when the rule already pays at least the current fixed; nothing without a budget', () => {
    expect(computeOffer({ budget: 200, fixedPct: 75, current: { fixed: 120, variable: 30 } })!.parity).toBeNull(); expect(computeOffer({ budget: 200, fixedPct: 75, current: { fixed: 120, variable: 30 } })!.fixedGap).toBe(0);
    expect(computeOffer({ fixedPct: 75, current: {} })).toBeNull(); expect(computeOffer({ budget: 100, current: {} })).toBeNull();
  });
  it('without ESOP figures there is no ESOP; without current pay there is no comparison', () => {
    const c = computeOffer({ budget: 100, fixedPct: 80, current: {} })!; expect(c.rule).toMatchObject({ fixed: 80, variable: 20, esopGrant: 0, esopPerYear: 0, perYear: 100 }); expect(c.vs.cash).toBeNull(); expect(c.parity).toBeNull();
  });
});
