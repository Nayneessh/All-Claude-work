import { describe, it, expect } from 'vitest';
import { aiKey, callPayload, candidateFacts, compareScores, fitPayload, jdPayload, maskNames, mergeRubric, slimFit } from './payload';
import type { FitReading } from '../../../supabase/functions/slate-ai/logic';

const m = { title: 'Plant Head', company_name: 'Acme Steel', location: 'Pune', exp_min: 15, exp_max: null, confidential: false };
describe('what a stored result was made from', () => {
  it('changes when any input changes, and only then', () => { expect(aiKey('a', 'b')).toBe(aiKey('a', 'b')); expect(aiKey('a', 'b')).not.toBe(aiKey('a', 'c')); expect(aiKey('ab', 'c')).not.toBe(aiKey('a', 'bc')); expect(aiKey(null, 'x')).toBe(aiKey('', 'x')); });
});
describe('names that must not leave', () => {
  it('always the candidate, the client only when the mandate is confidential', () => {
    expect(maskNames('Rohan Verma', 'Acme Steel', false)).toEqual(['Rohan Verma']); expect(maskNames('Rohan Verma', 'Acme Steel', true)).toEqual(['Rohan Verma', 'Acme Steel']); expect(maskNames(null, 'Acme', true)).toEqual(['Acme']); expect(maskNames('Al', null)).toEqual([]);
  });
  it('a confidential mandate sends no company name at all, and the masks cover it', () => {
    const p = jdPayload({ ...m, confidential: true }, 'text', [], []); expect(p.company).toBeUndefined(); expect(p.mask).toContain('Acme Steel');
    expect(jdPayload(m, 'text', [], []).company).toBe('Acme Steel'); expect(p.exp).toBe('15+ years');
  });
});
describe('the rubric', () => {
  const jd = { screening_rubric: [{ criterion: 'Runs a 1 MT plant', importance: 'must' as const, how_to_verify: '' }, { criterion: 'Union handling', importance: 'nice' as const, how_to_verify: '' }] };
  it('keeps the JD reading and adds the hiring manager\'s criteria, never weaker than he said', () => {
    const r = mergeRubric(jd, [{ text: 'union handling', importance: 'must' }, { text: 'Middle East experience', importance: 'important' }]);
    expect(r).toEqual([{ criterion: 'Runs a 1 MT plant', importance: 'must' }, { criterion: 'Union handling', importance: 'must' }, { criterion: 'Middle East experience', importance: 'important' }]);
  });
  it('works with no JD reading, and is limited to 16', () => { expect(mergeRubric(null, [{ text: 'x criterion', importance: 'weird' }])).toEqual([{ criterion: 'x criterion', importance: 'important' }]); expect(mergeRubric(null, Array.from({ length: 30 }, (_, i) => ({ text: `c${i}`, importance: 'nice' })))).toHaveLength(16); });
});
describe('requests', () => {
  const c = { name: 'Rohan Verma', current_ctc: '90 lakhs', expected_ctc: '1.2 crore', notice_period: '60 days', open_to_relocate: true, current_location: 'Pune', designation: 'Head Ops' };
  it('facts about the candidate carry pay and notice but never a name', () => { const f = candidateFacts(c); expect(f).toContain('current CTC 90 lakhs'); expect(f).toContain('open to relocate'); expect(f).not.toMatch(/rohan|verma/i); });
  it('a fit request carries the rubric, the findings and the masks', () => {
    const p = fitPayload(m, c, 'jd text', 'cv text', mergeRubric(null, [{ text: 'Safety record', importance: 'must' }]), [], [{ topic: 'Safety', answer: 'Zero LTI for 3 years' }]);
    expect(p.rubric).toHaveLength(1); expect(p.findings).toHaveLength(1); expect(p.mask).toEqual(['Rohan Verma']); expect(p.cvText).toBe('cv text');
  });
  it('the call request carries only what the guide needs from the fit reading', () => {
    const fit = { summary: 's', confidence: 'high', rubric_score: 71, criteria: [{ criterion: 'a', importance: 'must', verdict: 'meets', claimed_verdict: 'meets', evidence: 'quote', found: true, note: 'n' }], risks: [{ risk: 'r', severity: 'low', evidence: 'e', found: true, how_to_test: 't' }], gaps_not_in_cv: ['g'], hidden_strengths: [{ point: 'p', evidence: 'e', found: true }], motivation_hypotheses: ['m'], career_pattern: { tenure: '', progression: '', scope: '' } } as unknown as FitReading;
    const s = slimFit(fit) as { criteria: Record<string, unknown>[]; hidden_strengths: string[] }; expect(s.criteria[0]).not.toHaveProperty('evidence'); expect(s.hidden_strengths).toEqual(['p']);
    expect(callPayload(m, c, 'jd', 'cv', fit).fit).toEqual(s);
  });
});
describe('built-in score against the AI\'s', () => {
  it('agrees within 15 points, flags more', () => { expect(compareScores(74, 70)).toEqual({ gap: 4, agree: true }); expect(compareScores(74, 52)).toEqual({ gap: 22, agree: false }); expect(compareScores(null, 50)).toBeNull(); });
});
