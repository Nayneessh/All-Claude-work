import { describe, it, expect } from 'vitest';
import { aiKey, callNotesOf, callPayload, candidateFacts, compareScores, fitPayload, jdPayload, maskNames, mergeRubric, missingMusts, slimFit, shownConfidence } from './payload';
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
  it('works with no JD reading, and is limited to 40', () => { expect(mergeRubric(null, [{ text: 'x criterion', importance: 'weird' }])).toEqual([{ criterion: 'x criterion', importance: 'important' }]); expect(mergeRubric(null, Array.from({ length: 60 }, (_, i) => ({ text: `c${i}`, importance: 'nice' })))).toHaveLength(40); });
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

describe('the recruiter\'s comments as call notes', () => {
  const cm = (candidate_id: string | null, mandate_id: string | null, body: string, created_at: string) => ({ candidate_id, mandate_id, body, created_at });
  it('takes this candidate\'s comments for this mandate or for no mandate in particular, oldest first, and nothing else', () => {
    const out = callNotesOf([cm('c1', 'm1', 'second call: confirmed US hiring', '2026-12-02'), cm('c1', null, 'first call: notice 30 days', '2026-12-01'), cm('c1', 'm2', 'other mandate', '2026-12-03'), cm('c2', 'm1', 'someone else', '2026-12-01'), cm(null, 'm1', 'a note on the mandate', '2026-12-01'), cm('c1', 'm1', '   ', '2026-12-04')], 'c1', 'm1');
    expect(out).toEqual(['first call: notice 30 days', 'second call: confirmed US hiring']);
  });
  it('keeps the latest 300 (all that anyone has)', () => { expect(callNotesOf(Array.from({ length: 50 }, (_, i) => cm('c1', 'm1', `note ${i}`, `2026-12-${String(10 + (i % 18)).padStart(2, '0')}T${String(i % 24).padStart(2, '0')}:00`)), 'c1', 'm1')).toHaveLength(50); });
  it('a fit request carries them', () => {
    const p = fitPayload({ title: 'T', company_name: 'C', location: null, exp_min: null, exp_max: null, confidential: false }, { name: 'Rohan Verma' }, 'jd', 'cv', [], [], [], '2026-12-28', ['Transcript: ...']);
    expect(p.callNotes).toEqual(['Transcript: ...']);
  });
});
describe('the must-haves behind a gap between the two scores', () => {
  it('lists only the must-haves the AI found missing', () => { expect(missingMusts([{ criterion: '15+ years', importance: 'must', verdict: 'missing' }, { criterion: 'US hiring', importance: 'must', verdict: 'unclear' }, { criterion: 'SAP', importance: 'important', verdict: 'missing' }])).toEqual(['15+ years']); expect(missingMusts(undefined)).toEqual([]); });
});

describe('shownConfidence — a read cannot look surer than the two methods agree', () => {
  it('leaves it alone when they agree or when there is nothing to compare', () => {
    expect(shownConfidence('high', 70, 62)).toEqual({ level: 'high', cappedBy: null });
    expect(shownConfidence('high', null, 20)).toEqual({ level: 'high', cappedBy: null });
    expect(shownConfidence(undefined, 70, 70)).toEqual({ level: 'medium', cappedBy: null });
  });
  it('caps at medium from 15 points apart and at low from 40 (the Divya Wadhiya case: built-in 76, AI rubric 11)', () => {
    expect(shownConfidence('high', 76, 50)).toMatchObject({ level: 'medium' });
    const d = shownConfidence('high', 76, 11); expect(d.level).toBe('low'); expect(d.cappedBy).toMatch(/76.*11.*65 points apart/);
  });
  it('never raises a lower confidence', () => {
    expect(shownConfidence('low', 76, 60)).toEqual({ level: 'low', cappedBy: null });
    expect(shownConfidence('medium', 76, 11)).toMatchObject({ level: 'low' });
    expect(shownConfidence('medium', 76, 55)).toEqual({ level: 'medium', cappedBy: null });
  });
});
