import { describe, it, expect } from 'vitest';
import { agencyOfSource, canonicalAgency } from './agencyName';

const names = ['Aon Hewitt', 'Heidrick & Struggles', 'Korn Ferry'];
describe('the agency that submitted a candidate', () => {
  it('a typed name takes the spelling of your Agencies list', () => { expect(canonicalAgency('  aon   hewitt ', names)).toBe('Aon Hewitt'); expect(canonicalAgency('heidrick and struggles', names)).toBe('heidrick and struggles'); expect(canonicalAgency('Heidrick & Struggles', names)).toBe('Heidrick & Struggles'); });
  it('a name that is not in the list is kept as typed (single spaces); nothing typed gives nothing', () => { expect(canonicalAgency('  Zed  Search ', names)).toBe('Zed Search'); expect(canonicalAgency('   ', names)).toBe(''); });
  it('a stored source that is an agency\'s name is recognised; an ordinary source is not', () => { expect(agencyOfSource('korn ferry', names)).toBe('Korn Ferry'); expect(agencyOfSource('LinkedIn', names)).toBeNull(); expect(agencyOfSource(null, names)).toBeNull(); expect(agencyOfSource('Agency', names)).toBeNull(); });
});
