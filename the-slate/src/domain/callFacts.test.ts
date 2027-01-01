import { describe, expect, it } from 'vitest';
import { emptyFields, patchFrom } from './callFacts';

const c = (o: Record<string, unknown> = {}) => ({ notice_period: null, current_ctc: null, expected_ctc: null, current_location: null, open_to_relocate: null, current_company: null, designation: null, additional_benefits: null, ...o }) as never;
describe('what a call can fill in', () => {
  it('only empty fields are looked for: blank text and a missing yes/no count as empty, a value (or a "no") does not', () => {
    expect(emptyFields(c())).toHaveLength(8); expect(emptyFields(c({ notice_period: '  ' }))).toContain('notice_period');
    const some = emptyFields(c({ notice_period: '60 days', current_company: 'Acme', open_to_relocate: false })); expect(some).not.toContain('notice_period'); expect(some).not.toContain('current_company'); expect(some).not.toContain('open_to_relocate'); expect(some).toContain('expected_ctc');
  });
  it('a found fact goes into an empty field; a field that already has a value is never overwritten, even if the call says otherwise', () => {
    const r = patchFrom(c({ notice_period: '30 days' }), [{ key: 'notice_period', value: '90 days' }, { key: 'expected_ctc', value: '60 lakhs' }, { key: 'current_location', value: 'Pune' }]);
    expect(r.patch).toEqual({ expected_ctc: '60 lakhs', current_location: 'Pune' }); expect(r.applied.map((a) => a.key)).toEqual(['expected_ctc', 'current_location']);
  });
  it('open to relocate takes yes / no as a true / false and nothing else; blanks and repeats are ignored', () => {
    expect(patchFrom(c(), [{ key: 'open_to_relocate', value: 'no' }]).patch).toEqual({ open_to_relocate: false }); expect(patchFrom(c(), [{ key: 'open_to_relocate', value: 'maybe' }]).patch).toEqual({});
    expect(patchFrom(c(), [{ key: 'notice_period', value: '  ' }, { key: 'notice_period', value: '60 days' }, { key: 'notice_period', value: '90 days' }]).patch).toEqual({ notice_period: '60 days' }); expect(patchFrom(c(), [{ key: 'unknown_field', value: 'x' }]).patch).toEqual({});
  });
});
