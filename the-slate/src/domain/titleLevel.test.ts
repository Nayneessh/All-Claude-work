import { describe, it, expect } from 'vitest';
import { levelLabel, titleLevel } from './titleLevel';

describe('the level is read from the job title', () => {
  const cases: [string, string | null][] = [
    ['VP - Investor Relations & CSR', 'VP'], ['Vice President - Customer Service', 'VP'], ['AVP/ VP - Procurement', 'VP'], ['CDO/ CIO', 'CXO / MD'], ['Chief Financial Officer', 'CXO / MD'],
    ['Managing Director', 'CXO / MD'], ['Engineering Head - Data Centre', 'Director / Head / GM'], ['Head Business Development - Defense', 'Director / Head / GM'], ['Chief Engineer (R&D)', 'Director / Head / GM'],
    ['General Manager - Plant', 'Director / Head / GM'], ['Director - Supply Chain', 'Director / Head / GM'], ['Associate Director - Finance (Family Office)', 'AVP / DGM / Associate Director'],
    ['Senior Manager - Data Platforms', 'Senior Manager / AGM'], ['Manager/ Senior Manager - Recruitment', 'Senior Manager / AGM'], ['Project Manager - CHRO\'s Office', 'Manager'], ['House Manager', 'Manager'],
    ['Senior Vice President - Sales', 'President / SVP'], ['President - Operations', 'President / SVP'], ['Principal Engineer', 'Senior / Lead'], ['Software Engineer', 'Executive / Engineer'], ['Data Platforms', null], ['', null],
  ];
  for (const [t, want] of cases) it(`"${t}" → ${want ?? 'no level'}`, () => expect(levelLabel(t)).toBe(want));
  it('a role part wins over what comes after the dash; the highest of several named levels wins', () => { expect(titleLevel('Project Manager - CHRO\'s Office')?.rank).toBe(3); expect(titleLevel('AVP/ VP - Procurement')?.rank).toBe(7); });
  it('"Vice President" is not read as "President"; "Associate Director" is not read as "Director"', () => { expect(levelLabel('Vice President Finance')).toBe('VP'); expect(levelLabel('Associate Director HR')).toBe('AVP / DGM / Associate Director'); });
});
