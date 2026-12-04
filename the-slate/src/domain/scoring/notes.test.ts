import { describe, expect, it } from 'vitest';
import { prepareNotes, relocationStance, stanceForTerm, storedReading, type Stance, type TermLike } from './notes';
import { normalise, stems, tokenize } from './text';

const term = (label: string): TermLike => ({ label, phrases: [stems(tokenize(normalise(label)))], caps: [], window: 2 });
/** `noteKey`: which question the note was typed under (default: a free note). The term is looked up the way the engine does, under `skill:<label>`. */
const read = (text: string, label: string, noteKey = 'custom:x'): Stance | null => stanceForTerm(prepareNotes([{ key: noteKey, answer: text }]), term(label), `skill:${label.toLowerCase()}`);

describe('reading call notes as evidence (words, not scores)', () => {
  it('a plain mention counts as having it', () => {
    expect(read('Has hands-on SAP and Hyperion experience', 'SAP')).toBe('yes'); expect(read('Has hands-on SAP and Hyperion experience', 'Hyperion')).toBe('yes');
    expect(read('Led the treasury team for 4 years at ABC', 'treasury')).toBe('yes'); expect(read('SAP: yes', 'SAP')).toBe('yes');
  });
  it('negations are read — and only where they apply', () => {
    expect(read('No experience in IPO work', 'IPO')).toBe('no'); expect(read('Has never handled IPO', 'IPO')).toBe('no'); expect(read("Doesn't have SAP", 'SAP')).toBe('no'); expect(read('SAP: no', 'SAP')).toBe('no');
    expect(read('Strong in SAP and not exposed to Oracle', 'SAP')).toBe('yes'); expect(read('Strong in SAP and not exposed to Oracle', 'Oracle')).toBe('no');
    expect(read('Not worked on IFRS but has US GAAP', 'IFRS')).toBe('no'); expect(read('Not worked on IFRS but has US GAAP', 'US GAAP')).toBe('yes');
    expect(read('No Oracle, has SAP', 'SAP')).toBe('yes'); expect(read('No Oracle, has SAP', 'Oracle')).toBe('no');
    expect(read('Not a job hopper and handled SAP rollouts', 'SAP')).toBe('yes'); expect(read('No experience in SAP, Hyperion or IPO', 'Hyperion')).toBe('no');
    expect(read('Has not had any exposure to treasury', 'treasury')).toBe('no');
  });
  it('"limited", "only", "basic" and "not directly" count as partly', () => {
    expect(read('Limited exposure to treasury', 'treasury')).toBe('partly'); expect(read('Only theory on IFRS', 'IFRS')).toBe('partly'); expect(read('SAP — basic only', 'SAP')).toBe('partly');
    expect(read('Not directly, his team handled treasury', 'treasury', 'skill:treasury')).toBe('partly');
  });
  it('fixed phrases are not denials', () => { expect(read('No problem with SAP, he has used it for years', 'SAP')).toBe('yes'); expect(read('Not bad at all on treasury', 'treasury')).toBe('yes'); expect(read('A little over 8 years in treasury', 'treasury')).toBe('yes'); });
  it('"will check", "not sure", "asked about it" give no evidence either way', () => {
    expect(read('Need to check SAP', 'SAP')).toBeNull(); expect(read('Not sure about treasury', 'treasury')).toBeNull(); expect(read('Asked about IFRS, will confirm later', 'IFRS')).toBeNull(); expect(read('Nothing on this topic yet', 'IFRS')).toBeNull();
  });
  it('an answer under a skill question counts for that skill even without naming it — the first sentence that says something decides', () => {
    expect(read('Yes, four years', 'Kafka', 'skill:kafka')).toBe('yes'); expect(read('No', 'Kafka', 'skill:kafka')).toBe('no'); expect(read('Only theory, never in production', 'Kafka', 'skill:kafka')).toBe('no');
    expect(read('Yes, 4 years. Not on the latest version.', 'Kafka', 'skill:kafka')).toBe('yes'); expect(read('Will check', 'Kafka', 'skill:kafka')).toBeNull();
    expect(read('Yes, four years', 'Kafka', 'skill:spark')).toBeNull(); // a different question's answer says nothing about Kafka
  });
  it('a long debrief: what you told the candidate, what is still open and a denial limited to elsewhere are not evidence', () => {
    const note = ['His UPS and PDU background fits.', 'First close relocation timing, recency of data center work and expected pay.', 'Data center experience (Delta; five years in Bangalore)', 'Developed server UPS and PDUs.', 'No data center work at other companies; elsewhere he worked on industrial UPS.',
      'What we told him', 'The role leans toward data centers, power electronics and future mass production.', 'Gaps and risks (my assessment)', 'Mass production experience was not probed.', 'Delta dates and recency of data center work were not established.'].join('\n');
    expect(read(note, 'UPS')).toBe('yes'); expect(read(note, 'data center')).toBe('yes'); expect(read(note, 'mass production')).toBeNull(); expect(read(note, 'power electronics')).toBeNull();
    expect(read('Led the Pune plant. Mass production was not probed.', 'mass production')).toBeNull(); expect(read('No IPO work at other companies', 'IPO')).toBeNull(); expect(read('No IPO work yet', 'IPO')).toBe('no');
    expect(read('Pitch: our client needs SAP S/4HANA experience', 'SAP S/4HANA')).toBeNull();
  });
  it('a later sentence corrects an earlier one', () => { expect(read('Says he has SAP. On probing: no hands-on SAP, only reporting.', 'SAP')).toBe('no'); });
  it('silence about a term is silence', () => { expect(read('Keen, can join in 30 days', 'SAP')).toBeNull(); expect(read('', 'SAP')).toBeNull(); });

  it('willingness to relocate', () => {
    const r = (a: string) => relocationStance([{ key: 'k', answer: a }]);
    expect(r('Happy to relocate to Mumbai')).toBe('yes'); expect(r('Open to moving to Mumbai within 2 months')).toBe('yes'); expect(r('No problem with relocation')).toBe('yes');
    expect(r('Not willing to relocate')).toBe('no'); expect(r('Reluctant to move to Mumbai')).toBe('no'); expect(r("Can't relocate, family is in Pune")).toBe('no');
    expect(r('Will relocate only if the package is right')).toBeNull(); expect(r('Will move to the next round')).toBeNull(); expect(r('Notice period 60 days')).toBeNull();
  });
  it('what is stored with a finding is written by the tool from the words (the database keeps a verdict column)', () => {
    expect(storedReading('general', 'anything')).toEqual({ verdict: 'neutral', magnitude: 0 });
    expect(storedReading('skill', 'Yes, 4 years').verdict).toBe('confirmed'); expect(storedReading('skill', 'No').verdict).toBe('not'); expect(storedReading('skill', 'Limited exposure').verdict).toBe('partial'); expect(storedReading('skill', 'Will check').verdict).toBe('partial');
  });
});
