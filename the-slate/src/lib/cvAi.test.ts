import { describe, it, expect } from 'vitest';
import { mergeCv } from './cvAi';
import type { CvResult } from '../domain/cv/cvParser';

const base = (fields: Record<string, string>, inferred: string[] = [], ambiguous: Record<string, string> = {}): CvResult => ({ fields, inferred, ambiguous, missing: ['current_location'].filter((k) => !(k in fields)), unused: [], source: 'rules' } as unknown as CvResult);
describe('merging the rule reader and the optional AI reader', () => {
  it('no AI answer → the rule result is returned untouched', () => { const r = base({ designation: 'Head of Sales' }); expect(mergeCv(r, null)).toBe(r); });
  it('the rules found nothing → the AI value is used and flagged', () => {
    const m = mergeCv(base({ name: 'A' }), { fields: { current_company: 'Tata Motors Ltd', current_location: 'Bangalore' }, inferred: [], ambiguous: {} });
    expect(m.fields.current_company).toBe('Tata Motors Ltd'); expect(m.fields.current_location).toBe('Bengaluru'); expect(m.inferred.sort()).toEqual(['current_company', 'current_location']); expect(m.missing).not.toContain('current_location');
  });
  it('both agree → value kept and an earlier flag is cleared', () => {
    const m = mergeCv(base({ current_company: 'Tata Motors Limited', current_location: 'Pune' }, ['current_company', 'current_location'], { current_company: 'Most recent job' }), { fields: { current_company: 'Tata Motors Ltd', current_location: 'Pune' }, inferred: [], ambiguous: {} });
    expect(m.fields.current_company).toBe('Tata Motors Limited'); expect(m.inferred).toEqual([]); expect(m.ambiguous).toEqual({});
  });
  it('they differ and the rules were confident → rules kept, flagged with the AI reading', () => {
    const m = mergeCv(base({ current_company: 'Ford India Private Limited' }), { fields: { current_company: 'Tata Motors Ltd' }, inferred: [], ambiguous: {} });
    expect(m.fields.current_company).toBe('Ford India Private Limited'); expect(m.inferred).toEqual(['current_company']); expect(m.ambiguous.current_company).toMatch(/AI reader suggests “Tata Motors Ltd”/);
  });
  it('they differ and the rules had flagged it → AI value taken, still flagged, both readings shown', () => {
    const m = mergeCv(base({ designation: 'Platform' }, ['designation']), { fields: { designation: 'Principal Engineer' }, inferred: [], ambiguous: {} });
    expect(m.fields.designation).toBe('Principal Engineer'); expect(m.inferred).toEqual(['designation']); expect(m.ambiguous.designation).toMatch(/Platform/);
  });
  it('an AI place the reader cannot recognise as a place is ignored; an AI blank never erases a place', () => {
    const m = mergeCv(base({ current_location: 'Chennai' }), { fields: { current_location: 'Senior Manager' }, inferred: [], ambiguous: {} });
    expect(m.fields.current_location).toBe('Chennai'); expect(m.inferred).toEqual([]);
    expect(mergeCv(base({ current_location: 'Chennai' }), { fields: {}, inferred: [], ambiguous: {} }).fields.current_location).toBe('Chennai');
  });
});
