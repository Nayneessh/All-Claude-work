import { describe, expect, it } from 'vitest';
import { protectDetails, restoreDetails, tidyQuestion } from './tidy';

describe('tidying a note without losing a contact detail', () => {
  const note = 'spoke to meera, her number is +91 98765 43210 and mail meera.n@example.com. linkedin https://www.linkedin.com/in/meera-n. notice 60 days, 2019-2022 at acme';
  it('phones, e-mail addresses and links are swapped for markers; years, notice and plain numbers stay', () => {
    const { safe, tokens } = protectDetails(note);
    expect(tokens).toHaveLength(3); expect(tokens).toContain('meera.n@example.com'); expect(tokens.some((t) => t.includes('98765 43210'))).toBe(true);
    expect(safe).not.toMatch(/98765|example\.com|linkedin\.com/); expect(safe).toMatch(/\[\[c1\]\]/); expect(safe).toMatch(/notice 60 days/); expect(safe).toMatch(/2019-2022/);
  });
  it('the round trip is exact when the AI keeps every marker', () => {
    const { safe, tokens } = protectDetails(note); const tidied = safe.replace('spoke to meera,', 'Spoke to Meera.'); expect(restoreDetails(tidied, tokens)).toBe(note.replace('spoke to meera,', 'Spoke to Meera.'));
  });
  it('a result that drops, repeats wrongly or invents a marker is refused — never applied', () => {
    const { safe, tokens } = protectDetails(note);
    expect(restoreDetails(safe.replace(/\[\[c2\]\]/, ''), tokens)).toBeNull(); expect(restoreDetails(`${safe} [[c9]]`, tokens)).toBeNull(); expect(restoreDetails('A rewritten note with no details at all.', tokens)).toBeNull();
  });
  it('a note with no details has nothing to protect, and any text is fine', () => { const { tokens } = protectDetails('Strong on treasury; wants a bigger team.'); expect(tokens).toEqual([]); expect(restoreDetails('Strong on treasury. Wants a bigger team.', tokens)).toBe('Strong on treasury. Wants a bigger team.'); });
  it('the instruction forbids adding or guessing, and asks for the note only', () => { const q = tidyQuestion('x'); expect(q).toMatch(/add nothing, guess nothing/); expect(q).toMatch(/ONLY the rewritten note/); expect(q).toMatch(/\[\[c1\]\]/); });
});
