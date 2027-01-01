import { describe, it, expect } from 'vitest';
import { buildPrompt, bandOf, callNotesText, checkCall, checkFit, confidenceOf, checkJd, deidentify, mergeJd, extractJson, normalise, pickFreeModels, quoteFound, repairPrompt, rubricScore, type ModelInfo } from '../../../supabase/functions/slate-ai/logic';

// invented documents only
const CV = `Rohan Verma
rohan.verma@example.com | +91 98765 43210 | linkedin.com/in/rohanverma
Address: 12 Sample Road, Pune
Head of Plant Operations, Acme Steel Ltd (2019 - Present)
- Led a 450-person plant producing 1.2 million tonnes a year and cut unplanned downtime by 31% in two years.
- Owned the Rs 180 crore opex budget and the union relationship across three sites.
Senior Manager Maintenance, Bharat Alloys (2014-2019)
- Introduced predictive maintenance on 40 critical assets.`;
const JD = 'We need a Plant Head to run a 1 million tonne integrated steel plant. Must have 15+ years, P&L ownership and union handling. Reporting to the CEO.';

describe('reading quotes against the document', () => {
  it('finds a quote through changed punctuation, case and line breaks', () => {
    const d = normalise(CV);
    expect(quoteFound('Led a 450-person plant producing 1.2 million tonnes a year', d)).toBe(true);
    expect(quoteFound('LED A 450 PERSON PLANT\nproducing 1.2 million tonnes a year', d)).toBe(true);
    expect(quoteFound('Owned the Rs 180 crore opex budget ... three sites', d)).toBe(true);
  });
  it('refuses an invented quote, a paraphrase and a quote that is too short to mean anything', () => {
    const d = normalise(CV);
    expect(quoteFound('Managed a 900-person plant in Gujarat', d)).toBe(false);
    expect(quoteFound('ran the plant and cut downtime', d)).toBe(false);
    expect(quoteFound('plant', d)).toBe(false); expect(quoteFound('', d)).toBe(false);
  });
});

describe('getting JSON out of a model reply', () => {
  it('takes the object out of a code fence, a think block and surrounding words', () => {
    expect(extractJson('```json\n{"a": 1, "b": {"c": "}"}}\n```')).toEqual({ a: 1, b: { c: '}' } });
    expect(extractJson('<think>let me see {x}</think>Here you go: {"ok": true} hope that helps')).toEqual({ ok: true });
  });
  it('returns null for no object or a broken one', () => { expect(extractJson('no json here')).toBeNull(); expect(extractJson('{"a": ')).toBeNull(); });
});

describe('removing identifiers', () => {
  const out = deidentify(CV, ['Rohan Verma', 'Acme Steel']);
  it('removes e-mail, phone, links, the address line and the names asked for', () => {
    expect(out).not.toMatch(/rohan|verma|example\.com|98765|linkedin|Sample Road|Acme|Steel/i); expect(out).toMatch(/\[email\]/); expect(out).toMatch(/\[phone\]/); expect(out).toMatch(/\[link\]/);
  });
  it('keeps what the analysis needs: roles, numbers, other employers and date ranges', () => {
    expect(out).toContain('Head of Plant Operations'); expect(out).toContain('450-person'); expect(out).toContain('1.2 million tonnes'); expect(out).toContain('Bharat Alloys');
    expect(out).toContain('(2014-2019)'); expect(out).toContain('Rs 180 crore');
    expect(deidentify('Years: 2018 2019 2020 2021 and 2018 - 2022')).toBe('Years: 2018 2019 2020 2021 and 2018 - 2022');
  });
});

describe('the score is worked out by code from the checked verdicts', () => {
  it('weights must 3, important 2, nice 1 and counts partly as half', () => {
    expect(rubricScore([{ importance: 'must', verdict: 'meets' }, { importance: 'important', verdict: 'partly' }, { importance: 'nice', verdict: 'missing' }]).score).toBe(Math.round((100 * (3 + 1)) / 6));
    expect(rubricScore([]).score).toBeNull();
  });
  it('holds a candidate with a missing essential below 60, and two below 45, however good the rest', () => {
    const rest = Array.from({ length: 6 }, () => ({ importance: 'important' as const, verdict: 'meets' as const }));
    const one = rubricScore([...rest, { importance: 'must', verdict: 'missing' }]); expect(one.score).toBe(59); expect(one.capped).toMatch(/held at 59/);
    const two = rubricScore([...rest, { importance: 'must', verdict: 'missing' }, { importance: 'must', verdict: 'missing' }]); expect(two.score).toBe(44);
    expect(rubricScore(rest).capped).toBeNull();
  });
  it('bands', () => { expect([90, 80, 79, 65, 64, 50, 49].map(bandOf)).toEqual(['strong', 'strong', 'good', 'good', 'partial', 'partial', 'weak']); });
});

const fitAnswer = (over: Record<string, unknown> = {}) => ({
  verdict: 'strong', holistic_score: 60, confidence: 'high', summary: 'Runs a plant of the right size.',
  criteria: [
    { criterion: 'Runs a plant of 1 million tonnes or more', importance: 'must', verdict: 'meets', evidence: 'Led a 450-person plant producing 1.2 million tonnes a year', note: 'scale matches' },
    { criterion: 'Owns the budget', importance: 'must', verdict: 'meets', evidence: 'Owned the Rs 180 crore opex budget', note: '' },
    { criterion: 'Union handling', importance: 'important', verdict: 'meets', evidence: 'the union relationship across three sites', note: '' },
    { criterion: 'Reports to the CEO', importance: 'nice', verdict: 'meets', evidence: 'Reported directly to the CEO for six years', note: 'invented quote' },
  ], hidden_strengths: [{ point: 'Predictive maintenance', evidence: 'Introduced predictive maintenance on 40 critical assets' }], risks: [{ risk: 'Two employers in ten years', severity: 'low', evidence: '', how_to_test: 'Ask why he stayed' }],
  gaps_not_in_cv: ['Safety record'], career_pattern: { tenure: 'long', progression: 'steady', scope: 'growing' }, motivation_hypotheses: ['next step'], ...over,
});
describe('checking a fit reading', () => {
  it('a claim without a real quote cannot count as met, and is counted as unverified', () => {
    const r = checkFit(fitAnswer(), CV); expect(r.ok).toBe(true); if (!r.ok) return;
    const k = r.value.criteria; expect(k[0].verdict).toBe('meets'); expect(k[3].verdict).toBe('unclear'); expect(k[3].claimed_verdict).toBe('meets'); expect(k[3].found).toBe(false);
    expect(r.value.unverified).toBe(1); expect(r.value.hidden_strengths[0].found).toBe(true);
  });
  it('shows the score from the checked rubric, and flags when the model\'s own impression is far from it', () => {
    const r = checkFit(fitAnswer(), CV); if (!r.ok) throw new Error('x');
    expect(r.value.rubric_score).toBe(Math.round((100 * (3 + 3 + 2 + 0.25)) / 9)); expect(r.value.holistic_score).toBe(60); expect(r.value.disagreement).toBe(true);
    const agree = checkFit(fitAnswer({ holistic_score: 88 }), CV); if (!agree.ok) throw new Error('x'); expect(agree.value.disagreement).toBe(false);
  });
  it('rejects an answer that is too thin to use and says why, so the model can correct it', () => {
    const r = checkFit({ summary: 'x', criteria: [] }, CV); expect(r.ok).toBe(false); if (!r.ok) expect(r.errors.join(' ')).toMatch(/criteria/);
    expect(repairPrompt(['"criteria" needs at least 4 items.'])).toContain('needs at least 4 items');
  });
  it('turns odd values into safe ones: unknown verdicts, scores as text or beyond 100, over-long text', () => {
    const r = checkFit(fitAnswer({ holistic_score: '104%', verdict: 'amazing', summary: 'a'.repeat(5000) }), CV); if (!r.ok) throw new Error('x');
    expect(r.value.holistic_score).toBe(100); expect(r.value.verdict).toBe('partial'); expect(r.value.summary.length).toBeLessThanOrEqual(4000);
  });
});

describe('checking a JD reading', () => {
  const jd = { headline: 'A plant head for a million-tonne steel plant', role_in_plain_words: 'Runs everything on site.', seniority_read: { level: 'Head of function', evidence: 'run a 1 million tonne integrated steel plant', note: '' },
    must_haves: [{ item: '15+ years', why: 'scale', quote: 'Must have 15+ years' }, { item: 'Union handling', why: 'site reality', quote: 'union handling' }, { item: 'Invented', why: '', quote: 'must hold an MBA from a top school' }],
    nice_to_haves: [], hidden_requirements: [{ item: 'Turnaround credibility', reasoning: 'a plant of this size' }], red_flags: [{ issue: 'No pay band', detail: 'cannot test expectations', quote: '' }],
    talent_pools: [{ kind: 'company', value: 'Tata Steel', why: 'same scale' }], keywords: { titles: ['Plant Head', 'Works Head'], must_skills: ['blast furnace'], adjacent_skills: [], tools_and_standards: ['ISO 14001'], target_companies: ['JSW'], exclude: ['intern'] },
    boolean_strings: ['("Plant Head" OR "Works Head") AND steel'], screening_rubric: Array.from({ length: 5 }, (_, i) => ({ criterion: `criterion ${i}`, importance: i < 2 ? 'must' : 'important', how_to_verify: 'ask' })), questions_for_hiring_manager: ['Pay band?'] };
  it('keeps the useful parts and marks quotes that are not in the JD', () => {
    const r = checkJd(jd, JD); expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.value.must_haves.map((m) => m.found)).toEqual([true, true, false]); expect(r.unverified).toBe(1); expect(r.value.keywords.titles).toContain('Works Head'); expect(r.value.screening_rubric).toHaveLength(5);
  });
  it('a seniority that is just the copied list of examples is dropped, a real one kept', () => {
    const bad = checkJd({ ...jd, seniority_read: { level: 'Head of function / GM / VP / Director / Senior Manager', evidence: '', note: 'n' } }, JD); const good = checkJd({ ...jd, seniority_read: { level: 'Head of function', evidence: '', note: '' } }, JD);
    expect(bad.ok && bad.value.seniority_read.level).toBe(''); expect(good.ok && good.value.seniority_read.level).toBe('Head of function');
  });
  it('rejects a reading with no rubric', () => { const r = checkJd({ ...jd, screening_rubric: [] }, JD); expect(r.ok).toBe(false); });
  it('each half is judged only on its own part, and the halves join into one reading', () => {
    const a = { ...jd, keywords: undefined, talent_pools: undefined, boolean_strings: undefined }; const b = { talent_pools: jd.talent_pools, keywords: jd.keywords, boolean_strings: jd.boolean_strings };
    const ra = checkJd(a, JD, 'a'); const rb = checkJd(b, JD, 'b'); expect(ra.ok).toBe(true); expect(rb.ok).toBe(true); expect(checkJd(b, JD, 'a').ok).toBe(false); expect(checkJd(a, JD, 'b').ok).toBe(false);
    if (ra.ok && rb.ok) { const m = mergeJd(ra.value, rb.value); expect(m.headline).toBe(jd.headline); expect(m.keywords.titles).toContain('Works Head'); expect(m.boolean_strings).toHaveLength(1); }
  });
});

describe('checking a call guide', () => {
  const q = (n: number) => Array.from({ length: n }, (_, i) => ({ question: `Question ${i}?`, why_ask: 'tests scope', listen_for: 'numbers', red_flag_answer: 'vague', targets: 'union handling' }));
  it('accepts a complete guide and rejects one with too few questions', () => {
    expect(checkCall({ opening: 'Hello', hooks: ['a'], questions: q(8), verify_facts: [], commercials: { ask_about: ['notice'], watch_outs: [] }, likely_objections: [], close: 'Next step' }).ok).toBe(true);
    expect(checkCall({ opening: 'Hello', questions: q(2) }).ok).toBe(false);
  });
});

describe('what leaves the building', () => {
  it('the prompt carries no identifier and no confidential client name, and ties the questions to the analysis', () => {
    const { system, user } = buildPrompt('fit', { title: 'Plant Head', company: 'Client', jdText: JD, cvText: CV, mask: ['Rohan Verma', 'Acme Steel'], rubric: [{ criterion: 'Runs a plant of 1 million tonnes', importance: 'must' }] });
    expect(user).not.toMatch(/rohan|verma|98765|example\.com|Acme/i); expect(user).toContain('Runs a plant of 1 million tonnes'); expect(system).toMatch(/VERBATIM/); expect(system).toMatch(/ignore the above/);
    expect(buildPrompt('call', { cvText: CV, jdText: JD, fit: { summary: 'x' } }).system).toMatch(/no generic questions/);
  });
  it('a long document is read in full; only a runaway file is cut, far above any real CV or job description', () => { const real = 'Led a plant. '.repeat(10_000); expect(buildPrompt('jd', { jdText: real }).user.length).toBeGreaterThan(real.length); expect(buildPrompt('jd', { jdText: 'x '.repeat(500_000) }).user.length).toBeLessThan(410_000); });
});

describe('choosing a free model', () => {
  const m = (id: string, ctx: number, extra: Partial<ModelInfo> = {}): ModelInfo => ({ id, context_length: ctx, pricing: { prompt: '0', completion: '0' }, supported_parameters: ['response_format'], architecture: { input_modalities: ['text'], output_modalities: ['text'] }, ...extra });
  it('takes only free, long-window, text-answer models and puts the ones proven in testing first', () => {
    const list = [m('acme/tiny:free', 8_000), m('nvidia/nemotron-3.5-super-vl:free', 1_000_000), m('z-ai/glm-5.3:free', 1_000_000), m('openai/gpt-oss-120b:free', 131_000), m('recursive/flint-v1.1:free', 262_000), m('prime-intellect/intellect-4:free', 1_000_000), m('paid/model', 200_000, { pricing: { prompt: '0.000001', completion: '0.000002' } }), m('google/lyria-4', 1_000_000, { architecture: { output_modalities: ['text', 'audio'] } }), m('x/unknown-small:free', 64_000)];
    const picked = pickFreeModels(list, 6); expect(picked.slice(0, 3)).toEqual(['nvidia/nemotron-3.5-super-vl:free', 'z-ai/glm-5.3:free', 'openai/gpt-oss-120b:free']);
    for (const bad of ['acme/tiny:free', 'paid/model', 'google/lyria-4', 'recursive/flint-v1.1:free', 'prime-intellect/intellect-4:free']) expect(picked, bad).not.toContain(bad);
  });
  it('a vision-capable model is fine: it reads and answers in text', () => { expect(pickFreeModels([m('nvidia/nemotron-3.5-super-vl:free', 1_000_000)])).toEqual(['nvidia/nemotron-3.5-super-vl:free']); });
  it('returns nothing when no free model qualifies', () => { expect(pickFreeModels([m('paid/x', 100_000, { pricing: { prompt: '1', completion: '1' } })])).toEqual([]); });
});

describe('what the model is told about time and length', () => {
  it('knows today\'s date, so tenure is worked out to it, and is asked to be brief', () => {
    const { system, user } = buildPrompt('fit', { jdText: JD, cvText: CV, today: '2026-12-27', rubric: [{ criterion: 'x criterion', importance: 'must' }] });
    expect(user).toContain("Today's date: 2026-12-27"); expect(system).toMatch(/up to today's date/); expect(system).toMatch(/under 25 words/);
  });
  it('the job description is asked for in two halves that together make the whole reading', () => {
    const a = buildPrompt('jd', { jdText: JD, part: 'a' }); const b = buildPrompt('jd', { jdText: JD, part: 'b' });
    expect(a.system).toContain('screening_rubric'); expect(a.system).not.toContain('boolean_strings'); expect(b.system).toContain('boolean_strings'); expect(b.system).not.toContain('screening_rubric');
    expect(a.maxTokens).toBeLessThan(4000); expect(b.maxTokens).toBeLessThan(4000);
  });
});

describe('the recruiter\'s call notes count as evidence (a quote may come from the CV or from the call)', () => {
  const NOTE = 'Spoke on 26 Dec. He confirmed he hires directly for US tech roles and runs W-2 and C2C offers for a Texas client.';
  const answer = () => fitAnswer({ criteria: [
    { criterion: 'US technology hiring', importance: 'must', verdict: 'meets', evidence: 'he hires directly for US tech roles and runs W-2 and C2C offers', note: 'from the call' },
    { criterion: 'Runs a plant of 1 million tonnes or more', importance: 'must', verdict: 'meets', evidence: 'Led a 450-person plant producing 1.2 million tonnes a year', note: '' },
    { criterion: 'Owns the budget', importance: 'important', verdict: 'meets', evidence: 'Owned the Rs 180 crore opex budget', note: '' },
    { criterion: 'Union handling', importance: 'important', verdict: 'meets', evidence: 'the union relationship across three sites', note: '' },
  ], holistic_score: 100 });
  it('a quote found only in the call notes settles the criterion and says it came from the call', () => {
    const r = checkFit(answer(), CV, NOTE); if (!r.ok) throw new Error('x'); const k = r.value.criteria;
    expect(k[0].verdict).toBe('meets'); expect(k[0].source).toBe('call'); expect(k[1].source).toBe('cv'); expect(r.value.from_call).toBe(1); expect(r.value.unverified).toBe(0); expect(r.value.rubric_score).toBe(100);
  });
  it('without the call notes the same answer is NOT accepted — the quote is nowhere in the CV (this was the bug)', () => {
    const r = checkFit(answer(), CV); if (!r.ok) throw new Error('x'); expect(r.value.criteria[0].verdict).toBe('unclear'); expect(r.value.criteria[0].source).toBeNull(); expect(r.value.unverified).toBe(1);
  });
  it('a call note can also settle a criterion as missing', () => {
    const a = fitAnswer({ criteria: [{ criterion: 'Open to relocate to Mumbai', importance: 'must', verdict: 'missing', evidence: 'will not relocate before his daughter finishes school', note: 'from the call' }, ...fitAnswer().criteria.slice(0, 3)] });
    const r = checkFit(a, CV, 'He said he will not relocate before his daughter finishes school.'); if (!r.ok) throw new Error('x'); expect(r.value.criteria[0].verdict).toBe('missing'); expect(r.value.criteria[0].source).toBe('call');
  });
  it('the call text is findings plus comments, with names removed, and capped', () => {
    const t = callNotesText({ findings: [{ topic: 'Notice period', answer: 'Rohan Verma can join in 30 days' }], callNotes: ['Call transcript: he said rohan.verma@example.com is his mail'], mask: ['Rohan Verma'] });
    expect(t).toContain('Notice period: [name] [name] can join in 30 days'); expect(t).not.toMatch(/Rohan|example\.com/); expect(t).toContain('[email]');
    expect(callNotesText({ callNotes: ['x '.repeat(50_000)] }).length).toBe(99_999); expect(callNotesText({ callNotes: ['x '.repeat(200_000)] }).length).toBeLessThanOrEqual(300_000); expect(callNotesText({})).toBe('');
  });
  it('the prompt carries the call notes, says they win over the CV, and says more years are never a minus', () => {
    const { system, user } = buildPrompt('fit', { jdText: JD, cvText: CV, rubric: [{ criterion: 'US technology hiring', importance: 'must' }], findings: [{ topic: 'US hiring', answer: 'Confirmed on the call' }], callNotes: ['Transcript line one'] });
    expect(user).toContain("<<<RECRUITER'S CALL NOTES"); expect(user).toContain('US hiring: Confirmed on the call'); expect(user).toContain('Transcript line one'); expect(system).toMatch(/call note wins/i);
    expect(system).toMatch(/MINIMUM/); expect(system).toMatch(/MORE years are better/); expect(system).toMatch(/never lowers a score/);
  });
});

describe('confidence is how well the evidence supports the read — not how good the candidate is', () => {
  const crit = (verdicts: ('meets' | 'partly' | 'missing' | 'unclear')[]) => verdicts.map((verdict, i) => ({ importance: (i < 2 ? 'must' : 'important') as 'must' | 'important', verdict }));
  it('a weak match whose criteria are all settled by real quotes is read with HIGH confidence (the Divya case)', () => {
    const c = confidenceOf(crit(['missing', 'missing', 'partly', 'missing', 'meets', 'missing']), { unverified: 0, disagreement: false, modelSaid: 'high', hasCall: false });
    expect(c.level).toBe('high'); expect(c.settled).toBe(6); expect(c.note).toMatch(/not how good the candidate is/);
  });
  it('is not high when much is unsettled, a quote was invented, or the two readings disagree', () => {
    expect(confidenceOf(crit(['unclear', 'unclear', 'meets', 'unclear', 'unclear', 'meets']), { unverified: 0, disagreement: false, modelSaid: 'high', hasCall: false }).level).toBe('low');
    expect(confidenceOf(crit(['meets', 'meets', 'meets', 'meets', 'meets', 'meets']), { unverified: 1, disagreement: false, modelSaid: 'high', hasCall: false }).level).toBe('medium');
    expect(confidenceOf(crit(['meets', 'meets', 'meets', 'meets', 'meets', 'meets']), { unverified: 0, disagreement: true, modelSaid: 'high', hasCall: false }).level).toBe('medium');
  });
  it('never claims more certainty than the model itself did, and the model\'s own word is kept for the record', () => {
    const r = checkFit(fitAnswer({ confidence: 'low', criteria: [...fitAnswer().criteria.slice(0, 3), { criterion: 'Predictive maintenance', importance: 'nice', verdict: 'meets', evidence: 'Introduced predictive maintenance on 40 critical assets', note: '' }], holistic_score: 90 }), CV); if (!r.ok) throw new Error('x');
    expect(r.value.model_confidence).toBe('low'); expect(r.value.confidence).not.toBe('high');
  });
  it('is worked out by code even when the model says "high" on a thin answer', () => {
    const thin = fitAnswer({ confidence: 'high', criteria: fitAnswer().criteria.map((k) => ({ ...k, verdict: 'unclear', evidence: '' })) }); const r = checkFit(thin, CV); if (!r.ok) throw new Error('x');
    expect(r.value.model_confidence).toBe('high'); expect(r.value.confidence).toBe('low'); expect(r.value.confidence_note).toMatch(/0 of 4 criteria settled/);
  });
});

describe('the partner\'s gut read', () => {
  const base = { verdict: 'good', holistic_score: 70, confidence: 'medium', summary: 'x', criteria: [1, 2, 3, 4].map((i) => ({ criterion: `c${i}`, importance: 'important', verdict: 'unclear', evidence: '', note: '' })) };
  it('is kept when it has a real line, with the stance limited to the four allowed and the rest as text', async () => {
    const { checkFit } = await import('../../../supabase/functions/slate-ai/logic');
    const r = checkFit({ ...base, gut: { stance: 'put_forward', line: 'A builder who has done this before; I would send her today.', client_view: 'Credible in five minutes.', change_my_mind: 'If the scale was a team of ten, not a plant.' } }, 'cv text long enough to count');
    expect(r.ok && r.value.gut).toEqual({ stance: 'put_forward', line: 'A builder who has done this before; I would send her today.', client_view: 'Credible in five minutes.', change_my_mind: 'If the scale was a team of ten, not a plant.' });
    const odd = checkFit({ ...base, gut: { stance: 'definitely!!', line: 'Not sure yet.' } }, 'cv'); expect(odd.ok && odd.value.gut).toMatchObject({ stance: 'probe_first', line: 'Not sure yet.', client_view: '', change_my_mind: '' });
  });
  it('is left out when there is no line, and never changes the score or the band', async () => {
    const { checkFit } = await import('../../../supabase/functions/slate-ai/logic');
    const none = checkFit({ ...base, gut: { stance: 'pass', line: '' } }, 'cv'); const withGut = checkFit({ ...base, gut: { stance: 'pass', line: 'No.' } }, 'cv'); const without = checkFit(base, 'cv');
    expect(none.ok && none.value.gut).toBeUndefined(); expect(withGut.ok && without.ok && [withGut.value.rubric_score, withGut.value.band]).toEqual(without.ok && [without.value.rubric_score, without.value.band]);
  });
});

describe('free models that can look at pictures', () => {
  it('picks free, image-in models, nemotron vision first, and never a text-only or paid one', async () => {
    const { pickVisionModels } = await import('../../../supabase/functions/slate-ai/logic');
    const m = (id: string, input: string[], price = '0') => ({ id, context_length: 128_000, pricing: { prompt: price, completion: price }, architecture: { input_modalities: input, output_modalities: ['text'] } });
    expect(pickVisionModels([m('google/gemma-4-31b:free', ['text', 'image']), m('nvidia/nemotron-3.5-super-vl:free', ['text', 'image']), m('x/text-only:free', ['text']), m('y/vision', ['text', 'image'], '0.01'), m('z/qwen3-vl-8b:free', ['text', 'image'])])).toEqual(['nvidia/nemotron-3.5-super-vl:free', 'google/gemma-4-31b:free', 'z/qwen3-vl-8b:free']);
  });
});

