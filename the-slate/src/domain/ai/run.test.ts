import { describe, it, expect, beforeEach } from 'vitest';
import { chainFor, checkRequest, freeModels, resetDiscovery, runTask, type Deps, type Env } from '../../../supabase/functions/slate-ai/run';

// invented documents only
const CV = 'Head of Plant Operations, Acme Steel Ltd (2019 - Present). Led a 450-person plant producing 1.2 million tonnes a year and cut unplanned downtime by 31% in two years. Owned the Rs 180 crore opex budget and the union relationship across three sites. rohan.verma@example.com +91 98765 43210';
const JD = 'We need a Plant Head to run a 1 million tonne integrated steel plant. Must have 15+ years, P&L ownership and union handling. Reporting to the CEO. Pay band to be discussed.';
const rubric = [{ criterion: 'Runs a plant of 1 million tonnes or more', importance: 'must' as const }, { criterion: 'Owns a budget', importance: 'must' as const }, { criterion: 'Union handling', importance: 'important' as const }, { criterion: 'Reports to the CEO', importance: 'nice' as const }];
const fitJson = (over: Record<string, unknown> = {}) => JSON.stringify({ verdict: 'good', holistic_score: 80, confidence: 'medium', summary: 'Right scale, evidence is solid.',
  criteria: [{ criterion: rubric[0].criterion, importance: 'must', verdict: 'meets', evidence: 'Led a 450-person plant producing 1.2 million tonnes a year', note: '' }, { criterion: rubric[1].criterion, importance: 'must', verdict: 'meets', evidence: 'Owned the Rs 180 crore opex budget', note: '' },
    { criterion: rubric[2].criterion, importance: 'important', verdict: 'meets', evidence: 'the union relationship across three sites', note: '' }, { criterion: rubric[3].criterion, importance: 'nice', verdict: 'unclear', evidence: '', note: 'not stated' }],
  hidden_strengths: [], risks: [], gaps_not_in_cv: ['Safety record'], career_pattern: { tenure: '', progression: '', scope: '' }, motivation_hypotheses: [], ...over });

type Call = { url: string; init: RequestInit & { body?: string } };
function fake(replies: Array<{ status?: number; body: unknown } | (() => never)>) {
  const calls: Call[] = []; let i = 0;
  const fetch = (async (url: string, init: RequestInit & { body?: string }) => {
    calls.push({ url: String(url), init });
    if (String(url).endsWith('/models')) return new Response(JSON.stringify({ data: [{ id: 'nvidia/nemotron-3-ultra:free', context_length: 1_000_000, pricing: { prompt: '0', completion: '0' }, supported_parameters: ['response_format'] }, { id: 'openai/gpt-oss-120b:free', context_length: 131_000, pricing: { prompt: '0', completion: '0' } }, { id: 'paid/x', context_length: 200_000, pricing: { prompt: '1', completion: '1' } }] }), { status: 200 });
    const r = replies[Math.min(i++, replies.length - 1)]; if (typeof r === 'function') r();
    const x = r as { status?: number; body: unknown }; return new Response(typeof x.body === 'string' ? x.body : JSON.stringify(x.body), { status: x.status ?? 200 });
  }) as unknown as typeof globalThis.fetch;
  return { deps: { fetch } as Deps, calls, chatCalls: () => calls.filter((c) => c.url.endsWith('/chat/completions')) };
}
const reply = (content: string, model = 'nvidia/nemotron-3-ultra:free') => ({ body: { choices: [{ message: { content } }], model, usage: { total_tokens: 4000 } } });
const env: Env = { provider: 'openrouter', openrouterKey: 'sk-or-test', dataCollection: 'allow' };
const noWait = async () => {};
/** answers each chat call from what was asked (the JD is asked in two halves at once) */
function fakeBy(answer: (body: { models: string[]; messages: { content: string }[]; system: string }, n: number) => { status?: number; body: unknown }) {
  const calls: Call[] = []; let n = 0;
  const fetch = (async (url: string, init: RequestInit & { body?: string }) => {
    calls.push({ url: String(url), init }); if (String(url).endsWith('/models')) return new Response(JSON.stringify({ data: [{ id: 'nvidia/nemotron-3.5-super-vl:free', context_length: 1_000_000, pricing: { prompt: '0', completion: '0' } }, { id: 'z-ai/glm-5.3:free', context_length: 1_000_000, pricing: { prompt: '0', completion: '0' } }, { id: 'google/gemma-4-31b-it:free', context_length: 262_000, pricing: { prompt: '0', completion: '0' } }] }), { status: 200 });
    const b = JSON.parse(init.body as string); const r = answer({ ...b, system: b.messages[0].content }, n++); return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as unknown as typeof globalThis.fetch;
  return { deps: { fetch, sleep: noWait } as Deps, calls, chat: () => calls.filter((c) => c.url.endsWith('/chat/completions')) };
}
beforeEach(() => resetDiscovery());

describe('a fit reading through OpenRouter', () => {
  it('asks a ranked free model chain, sends no identifier, and returns a checked result with the score worked out by code', async () => {
    const f = fake([reply('```json\n' + fitJson() + '\n```')]);
    const r = await runTask(env, f.deps, 'fit', { title: 'Plant Head', jdText: JD, cvText: CV, rubric, mask: ['Rohan Verma', 'Acme Steel'] });
    expect(r.ok).toBe(true); if (!r.ok || r.task !== 'fit') return;
    const sent = JSON.parse(f.chatCalls()[0].init.body as string);
    expect(sent.models).toEqual(['nvidia/nemotron-3-ultra:free', 'openai/gpt-oss-120b:free', 'openrouter/free']); expect(sent.reasoning).toEqual({ max_tokens: 1000, exclude: true }); expect(sent.response_format).toEqual({ type: 'json_object' }); expect(sent.provider).toEqual({ allow_fallbacks: true, data_collection: 'allow' });
    expect(JSON.stringify(sent.messages)).not.toMatch(/rohan|verma|98765|example\.com|Acme/i);
    expect((f.chatCalls()[0].init.headers as Record<string, string>).Authorization).toBe('Bearer sk-or-test');
    const v = r.result as { rubric_score: number; unverified: number }; expect(v.rubric_score).toBe(Math.round((100 * (3 + 3 + 2 + 0.25)) / 9)); expect(v.unverified).toBe(0); expect(r.meta).toMatchObject({ provider: 'openrouter', model: 'nvidia/nemotron-3-ultra:free', repaired: false });
  });
  it('lets the model correct an unusable answer once, then uses the corrected one', async () => {
    const f = fake([reply('{"summary": "thin", "criteria": []}'), reply(fitJson())]);
    const r = await runTask(env, f.deps, 'fit', { jdText: JD, cvText: CV, rubric }); expect(r.ok).toBe(true); if (r.ok) expect(r.meta.repaired).toBe(true);
    expect(f.chatCalls()).toHaveLength(2); const second = JSON.parse(f.chatCalls()[1].init.body as string).messages; expect(second.at(-1).content).toMatch(/could not be used/); expect(second.at(-2).role).toBe('assistant');
  });
  it('gives up with a clear message after one correction and never loops', async () => {
    const f = fake([reply('not json at all')]); const r = await runTask(env, f.deps, 'fit', { jdText: JD, cvText: CV, rubric });
    expect(r).toMatchObject({ ok: false, code: 'bad_answer', http: 502 }); expect(f.chatCalls()).toHaveLength(4); // asked, corrected, then once more from scratch with its correction
    if (!r.ok) expect(r.message).not.toMatch(/nvidia|nemotron|openrouter|:free|the model was/i); // the model is never named
  });
  it('uses the owner\'s own model list when one is set, and the privacy setting when it is strict', async () => {
    const f = fake([reply(fitJson())]); await runTask({ ...env, models: ['a/one:free', 'b/two:free', 'c/three:free', 'd/four:free'], dataCollection: 'deny' }, f.deps, 'fit', { jdText: JD, cvText: CV, rubric });
    const sent = JSON.parse(f.chatCalls()[0].init.body as string); expect(sent.models).toEqual(['a/one:free', 'b/two:free', 'c/three:free']); expect(sent.provider.data_collection).toBe('deny'); expect(f.calls.some((c) => c.url.endsWith('/models'))).toBe(false);
  });
});

describe('model discovery', () => {
  it('asks the model list once and remembers it for six hours', async () => {
    const f = fake([reply(fitJson())]); let t = 1_000; const deps = { ...f.deps, now: () => t };
    await freeModels(env, deps); await freeModels(env, deps); expect(f.calls.filter((c) => c.url.endsWith('/models'))).toHaveLength(1);
    t += 7 * 3_600_000; await freeModels(env, deps); expect(f.calls.filter((c) => c.url.endsWith('/models'))).toHaveLength(2);
  });
  it('falls back to OpenRouter\'s own free router when the list cannot be read', async () => {
    const deps = { fetch: (async () => { throw new Error('offline'); }) as unknown as typeof fetch, sleep: noWait } as Deps; expect(await freeModels(env, deps)).toEqual(['openrouter/free']);
  });
});

describe('when the service says no', () => {
  const cases: [number, string, number][] = [[401, 'bad_key', 502], [402, 'no_credit', 502], [429, 'busy', 429], [504, 'timeout', 504], [500, 'upstream', 502]];
  for (const [status, code, http] of cases) it(`${status} becomes "${code}" with words a person can act on`, async () => {
    const f = fake([{ status, body: { error: { message: 'x' } } }]); f.deps.sleep = noWait; const r = await runTask(env, f.deps, 'fit', { jdText: JD, cvText: CV, rubric });
    expect(r).toMatchObject({ ok: false, code, http }); if (!r.ok) expect(r.message.length).toBeGreaterThan(20);
  });
  it('a strict privacy setting with no matching free model is explained, not hidden', async () => {
    const f = fake([{ status: 404, body: { error: { message: 'No endpoints found matching your data policy' } } }]); const r = await runTask(env, f.deps, 'fit', { jdText: JD, cvText: CV, rubric });
    expect(r).toMatchObject({ ok: false, code: 'no_endpoint' }); if (!r.ok) expect(r.message).toMatch(/SLATE_AI_DATA_COLLECTION/);
  });
  it('an error inside a 200 reply is read as well', async () => {
    const f = fake([{ status: 200, body: { error: { code: 429, message: 'rate' } } }]); f.deps.sleep = noWait; expect(await runTask(env, f.deps, 'fit', { jdText: JD, cvText: CV, rubric })).toMatchObject({ ok: false, code: 'busy' });
  });
});

describe('what the real free models taught us', () => {
  const fitOk = reply(fitJson());
  it('a model that says "not found" is skipped at once and left out for an hour', async () => {
    const f = fakeBy((_b, n) => (n === 0 ? { status: 404, body: { error: { message: 'Provider returned error', code: 404, metadata: { raw: 'Function not found for account', provider_name: 'Nvidia' } } } } : fitOk));
    const r = await runTask(env, f.deps, 'fit', { jdText: JD, cvText: CV, rubric }); expect(r.ok).toBe(true);
    const [first, second] = f.chat().map((c) => JSON.parse(c.init.body as string).models as string[]); expect(first[0]).toBe('nvidia/nemotron-3.5-super-vl:free'); expect(second).not.toContain('nvidia/nemotron-3.5-super-vl:free'); expect(second[0]).toBe('z-ai/glm-5.3:free');
    const again = fakeBy(() => fitOk); again.deps.now = () => Date.now(); await runTask(env, again.deps, 'fit', { jdText: JD, cvText: CV, rubric }); expect(JSON.parse(again.chat()[0].init.body as string).models).not.toContain('nvidia/nemotron-3.5-super-vl:free');
  });
  it('a reasoning model that spends its whole budget thinking and answers nothing is dropped for an hour, and the next attempt uses others', async () => {
    const f = fakeBy((_b, n) => (n === 0 ? { body: { choices: [{ message: { content: null, reasoning: 'thinking…' }, finish_reason: 'length' }], model: 'prime-intellect/intellect-4:free' } } : fitOk));
    const r = await runTask({ ...env, models: undefined }, f.deps, 'fit', { jdText: JD, cvText: CV, rubric }); expect(r.ok).toBe(true); expect(f.chat()).toHaveLength(2);
  });
  it('an answer that arrives in the thinking field is still used', async () => {
    const f = fakeBy(() => ({ body: { choices: [{ message: { content: null, reasoning: 'My answer: ' + fitJson() }, finish_reason: 'stop' }], model: 'x/y:free' } })); expect((await runTask(env, f.deps, 'fit', { jdText: JD, cvText: CV, rubric })).ok).toBe(true);
  });
  it('an overloaded pool is retried after the wait the service asks for, on other models; the daily allowance running out is told apart and not retried', async () => {
    const waits: number[] = []; const f = fakeBy((_b, n) => (n === 0 ? { status: 429, body: { error: { message: 'Provider returned error', metadata: { raw: 'z-ai/glm-5.3:free is temporarily rate-limited upstream' } } } } : fitOk)); f.deps.sleep = async (ms) => { waits.push(ms); };
    expect((await runTask(env, f.deps, 'fit', { jdText: JD, cvText: CV, rubric })).ok).toBe(true); expect(waits).toHaveLength(1);
    resetDiscovery(); const q = fakeBy(() => ({ status: 429, body: { error: { message: 'Rate limit exceeded: free-models-per-day' } } })); const r = await runTask(env, q.deps, 'fit', { jdText: JD, cvText: CV, rubric });
    expect(r).toMatchObject({ ok: false, code: 'quota', http: 429 }); expect(q.chat()).toHaveLength(1); if (!r.ok) expect(r.message).toMatch(/allowance is used up/);
  });
  it('never starts another attempt when the time is nearly up', async () => {
    let t = 0; const f = fakeBy(() => ({ status: 429, body: { error: { message: 'busy' } } })); f.deps.now = () => t; f.deps.sleep = async () => { t += 60_000; };
    const r = await runTask(env, f.deps, 'fit', { jdText: JD, cvText: CV, rubric }); expect(r.ok).toBe(false); expect(f.chat().length).toBeLessThanOrEqual(2);
  });
  it('a model whose answer cannot be used even after a correction is left out for ten minutes, and the question is asked again from scratch', async () => {
    const weak = reply('{"summary": "thin", "criteria": []}', 'nvidia/nemotron-3.5-super-vl:free');
    const f = fakeBy((_b, n) => (n < 2 ? weak : fitOk)); const r = await runTask(env, f.deps, 'fit', { jdText: JD, cvText: CV, rubric });
    expect(r.ok).toBe(true); expect(f.chat()).toHaveLength(3); if (r.ok) expect(r.meta.repaired).toBe(true);
    const next = fakeBy(() => fitOk); await runTask(env, next.deps, 'fit', { jdText: JD, cvText: CV, rubric }); expect(JSON.parse(next.chat()[0].init.body as string).models).not.toContain('nvidia/nemotron-3.5-super-vl:free');
  });
  it('the job description is read in two halves at the same time and joined', async () => {
    const half = (sys: string) => (sys.includes('YOUR PART: where the right people') ? JSON.stringify({ talent_pools: [{ kind: 'company', value: 'STT GDC', why: 'same scale' }], keywords: { titles: ['Head - DC Operations'], must_skills: ['Tier III'], adjacent_skills: [], tools_and_standards: [], target_companies: ['Yotta'], exclude: [] }, boolean_strings: ['"DC Operations" AND "Tier III"'] })
      : JSON.stringify({ headline: 'A live-campus operator', role_in_plain_words: 'Runs the site.', seniority_read: { level: 'Head', evidence: 'run a 1 million tonne', note: '' }, must_haves: [{ item: '15+ years', why: 'scale', quote: 'Must have 15+ years' }, { item: 'Union handling', why: 'site', quote: 'union handling' }], nice_to_haves: [], hidden_requirements: [], red_flags: [{ issue: 'No pay band', detail: 'x', quote: '' }], screening_rubric: Array.from({ length: 5 }, (_, i) => ({ criterion: `criterion ${i}`, importance: 'must', how_to_verify: 'ask' })), questions_for_hiring_manager: ['Pay band?'] }));
    const f = fakeBy((b) => reply(half(b.system)));
    const r = await runTask(env, f.deps, 'jd', { jdText: JD }); expect(r.ok).toBe(true); if (!r.ok) return; const v = r.result as { headline: string; keywords: { titles: string[] }; screening_rubric: unknown[]; boolean_strings: string[] };
    expect(f.chat()).toHaveLength(2); expect(v.headline).toBe('A live-campus operator'); expect(v.keywords.titles).toEqual(['Head - DC Operations']); expect(v.screening_rubric).toHaveLength(5); expect(v.boolean_strings).toHaveLength(1);
  });
  it('if one half comes back unusable it is corrected on its own; the reason is kept for the footer', async () => {
    let badGiven = false; const good = (sys: string) => (sys.includes('YOUR PART: where the right people') ? JSON.stringify({ talent_pools: [], keywords: { titles: ['Head'], must_skills: [], adjacent_skills: [], tools_and_standards: [], target_companies: [], exclude: [] }, boolean_strings: [] }) : JSON.stringify({ headline: 'h', role_in_plain_words: 'r', seniority_read: { level: 'l', evidence: '', note: '' }, must_haves: [{ item: 'a', why: '', quote: '' }, { item: 'b', why: '', quote: '' }], nice_to_haves: [], hidden_requirements: [], red_flags: [], screening_rubric: Array.from({ length: 4 }, (_, i) => ({ criterion: `c${i}`, importance: 'must', how_to_verify: '' })), questions_for_hiring_manager: [] }));
    const f = fakeBy((b) => { if (b.system.includes('YOUR PART: where the right people') && !badGiven) { badGiven = true; return reply('{"keywords": {}}'); } return reply(good(b.system)); });
    const r = await runTask(env, f.deps, 'jd', { jdText: JD }); expect(r.ok).toBe(true); if (r.ok) { expect(r.meta.repaired).toBe(true); expect(r.meta.repair_errors?.join(' ')).toMatch(/keywords/); } expect(f.chat()).toHaveLength(3);
  });
});

describe('Claude as the provider', () => {
  it('goes through the injected Claude call and is checked in exactly the same way', async () => {
    const seenArgs: unknown[] = []; const deps = { fetch: (async () => { throw new Error('no network expected'); }) as unknown as typeof fetch, anthropic: async (system: string, messages: unknown[], max: number) => { seenArgs.push([system.length > 100, messages.length, max]); return { text: fitJson(), model: 'claude-haiku-5-5' }; } } as Deps;
    const r = await runTask({ provider: 'anthropic', dataCollection: 'allow' }, deps, 'fit', { jdText: JD, cvText: CV, rubric }); expect(r.ok).toBe(true); if (r.ok) expect(r.meta).toMatchObject({ provider: 'anthropic', model: 'claude-haiku-5-5' });
    expect(seenArgs).toEqual([[true, 1, 4200]]);
  });
});

describe('the request itself', () => {
  it('accepts well-formed requests and limits what it keeps', () => {
    const r = checkRequest({ task: 'fit', payload: { jdText: JD, cvText: CV, rubric, mask: ['Rohan Verma', 'ab'], criteria: [{ text: 'Needs safety record', importance: 'weird' }] } });
    expect(r.ok).toBe(true); if (r.ok) { expect(r.payload.mask).toEqual(['Rohan Verma']); expect(r.payload.criteria).toEqual([{ text: 'Needs safety record', importance: 'important' }]); }
  });
  it('refuses what cannot work, with a reason', () => {
    expect(checkRequest({ task: 'nonsense', payload: {} })).toEqual({ ok: false, error: 'bad_request' }); expect(checkRequest({ task: 'chat', payload: {} })).toEqual({ ok: false, error: 'question_missing' }); expect(checkRequest(null)).toEqual({ ok: false, error: 'bad_request' });
    expect(checkRequest({ task: 'jd', payload: { jdText: 'short' } })).toEqual({ ok: false, error: 'jd_too_short' });
    expect(checkRequest({ task: 'fit', payload: { jdText: JD, cvText: CV } })).toEqual({ ok: false, error: 'rubric_missing' });
    expect(checkRequest({ task: 'call', payload: { cvText: CV } })).toEqual({ ok: false, error: 'fit_missing' });
  });
});

describe('a long call transcript and the recruiter\'s comments reach the model', () => {
  it('keeps up to 6,000 characters of each finding and the free-text comments (they used to be cut at 400)', () => {
    const long = 'He said he leads US tech hiring. '.repeat(100);
    const r = checkRequest({ task: 'fit', payload: { jdText: JD, cvText: CV, rubric: [{ criterion: 'US hiring', importance: 'must' }], findings: [{ topic: 'Call 1', answer: long }], callNotes: ['Transcript: confirmed W-2 and C2C hiring', '   ', 42] } });
    if (!r.ok) throw new Error('x'); expect(r.payload.findings![0].answer.length).toBe(long.length); expect(r.payload.callNotes).toEqual(['Transcript: confirmed W-2 and C2C hiring']);
  });
});

describe('long documents are read in full, by a model whose window holds them', () => {
  const big = (n: number) => `Led a plant of 450 people and ran the blast furnace. `.repeat(Math.ceil(n / 52)).slice(0, n);
  it('a request with a 100,000-character CV and 60,000 characters of call notes goes out whole', () => {
    const r = checkRequest({ task: 'fit', payload: { jdText: JD, cvText: big(100_000), rubric: [{ criterion: 'Ran a plant', importance: 'must' }], callNotes: [big(60_000)], comments: [big(40_000)], findings: [{ topic: 'Notice', answer: big(30_000) }] } });
    expect(r.ok).toBe(true); if (!r.ok) return; expect(r.payload.cvText!.length).toBe(100_000); expect(r.payload.callNotes![0].length).toBe(60_000); expect(r.payload.comments![0].length).toBe(40_000); expect(r.payload.findings![0].answer.length).toBe(30_000);
  });
  it('the model is chosen by the size of the request: a small window is skipped for a long text, and when none fits the answer is "too long" — never a silent cut', async () => {
    resetDiscovery(); const list = { data: [{ id: 'acme/small:free', context_length: 32_768, pricing: { prompt: '0', completion: '0' } }, { id: 'nvidia/nemotron-3.5-super-vl:free', context_length: 262_144, pricing: { prompt: '0', completion: '0' } }] };
    const f = { deps: { fetch: (async (url: string) => (String(url).endsWith('/models') ? new Response(JSON.stringify(list)) : new Response('{}', { status: 500 }))) as unknown as typeof fetch, sleep: noWait } as Deps };
    expect(await chainFor(env, f.deps, 0, 5_000)).toEqual(expect.arrayContaining(['openrouter/free'])); // a short request may use any, with the router as the last resort
    const long = await chainFor(env, f.deps, 0, 60_000); expect(long).toEqual(['nvidia/nemotron-3.5-super-vl:free']); // only the one that holds 60,000 tokens; no catch-all router
    await expect(chainFor(env, f.deps, 0, 400_000)).rejects.toMatchObject({ code: 'too_long' });
  });
  it('the whole long request reaches the model, and the answer is not shortened on the way', async () => {
    resetDiscovery(); const f = fakeBy(() => reply(fitJson())); const cv = big(120_000);
    const r = await runTask(env, f.deps, 'fit', { jdText: JD, cvText: cv, rubric, callNotes: [big(50_000)] }); expect(r.ok).toBe(true);
    const sent = JSON.parse(f.chat()[0].init.body as string); const user = String(sent.messages.at(-1).content); expect(user.length).toBeGreaterThan(160_000); expect(sent.models).not.toContain('openrouter/free');
  });
});

describe('the web task: a live search when it can be made, an honest plain answer when it cannot', () => {
  const ok = (content: string, annotations?: unknown[]) => ({ body: { choices: [{ message: { content, ...(annotations ? { annotations } : {}) } }], model: 'nvidia/nemotron-3.5-super-vl:free', usage: { total_tokens: 900 } } });
  it('asks with the search plugin and no JSON mode, sends only the question (identifiers removed), and returns the sources the service cited', async () => {
    const f = fakeBy(() => ok('The repo rate is 5.25% [RBI].', [{ type: 'url_citation', url_citation: { url: 'https://rbi.org.in/x', title: 'RBI policy statement' } }, { type: 'other' }]));
    const r = await runTask(env, f.deps, 'web', { question: 'What is the latest RBI repo rate? Call me on +91 98765 43210 or a@b.com' });
    expect(r.ok).toBe(true); if (!r.ok) return; expect(r.result).toMatchObject({ reply: 'The repo rate is 5.25% [RBI].', searched: true, sources: [{ title: 'RBI policy statement', url: 'https://rbi.org.in/x' }] });
    const sent = JSON.parse(f.chat()[0].init.body as string); expect(sent.plugins).toEqual([{ id: 'web', max_results: 4 }]); expect(sent.response_format).toBeUndefined(); expect(JSON.stringify(sent.messages)).not.toMatch(/98765|a@b\.com/); expect(sent.messages).toHaveLength(2);
  });
  it('when the search is refused (no balance), it answers once more without it and says it did not search', async () => {
    const f = fakeBy((b) => (b.messages.length && JSON.stringify(b).includes('"plugins"') ? { status: 402, body: { error: { message: 'insufficient credits' } } } : ok('From general knowledge: Vienna.')));
    const r = await runTask(env, f.deps, 'web', { question: 'What is the capital of Austria?' });
    expect(r.ok).toBe(true); if (r.ok) expect(r.result).toMatchObject({ reply: 'From general knowledge: Vienna.', searched: false, sources: [] }); expect(f.chat()).toHaveLength(2); expect(JSON.parse(f.chat()[1].init.body as string).plugins).toBeUndefined();
  });
  it('needs a question', () => { expect(checkRequest({ task: 'web', payload: {} })).toEqual({ ok: false, error: 'question_missing' }); });
});

describe('the extract task: only facts whose quote is really in the text, only for fields that were empty, never a guess', () => {
  const notes = 'Recruiter: what is your notice? Candidate: I serve a 60 day notice period here. Recruiter: and pay? Candidate: I am at 48 lakhs fixed and expect around 60 lakhs. I am based in Pune and would not relocate. The role pays 55 lakhs.';
  it('keeps verified facts, drops a quote that is not in the text, a field that was not asked for, and a duplicate', async () => {
    const good = JSON.stringify({ fields: [{ key: 'notice_period', value: '60 days', quote: 'I serve a 60 day notice period' }, { key: 'expected_ctc', value: '60 lakhs', quote: 'expect around 60 lakhs' }, { key: 'current_ctc', value: '48 lakhs', quote: 'I am at 48 lakhs fixed' },
      { key: 'current_location', value: 'Mumbai', quote: 'I am based in Mumbai' }, { key: 'open_to_relocate', value: 'no', quote: 'would not relocate' }, { key: 'designation', value: 'Head', quote: 'I am the head of operations' }, { key: 'notice_period', value: '90 days', quote: 'I serve a 60 day notice period' }] });
    const f = fakeBy(() => ({ body: { choices: [{ message: { content: good } }], model: 'nvidia/nemotron-3.5-super-vl:free' } }));
    const r = await runTask(env, f.deps, 'extract', { callNotes: [notes], want: ['notice_period', 'expected_ctc', 'current_ctc', 'current_location', 'open_to_relocate'] });
    expect(r.ok).toBe(true); if (!r.ok) return; const res = r.result as { fields: { key: string; value: string }[]; dropped: number };
    expect(res.fields.map((x) => `${x.key}=${x.value}`)).toEqual(['notice_period=60 days', 'expected_ctc=60 lakhs', 'current_ctc=48 lakhs', 'open_to_relocate=no']); expect(res.dropped).toBe(3); // the invented Mumbai, the unasked designation, the duplicate
    expect(JSON.parse(f.chat()[0].init.body as string).messages.at(-1).content).toMatch(/CALL_TEXT/);
  });
  it('needs some text and at least one field to look for', () => { expect(checkRequest({ task: 'extract', payload: { callNotes: ['short'], want: ['notice_period'] } })).toEqual({ ok: false, error: 'text_too_short' }); expect(checkRequest({ task: 'extract', payload: { callNotes: [notes], want: [] } })).toEqual({ ok: false, error: 'text_too_short' }); });
});

describe('the see task: pictures in, text out — only by a model that can look, never guessed', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const models = { data: [{ id: 'meta/text-only:free', context_length: 100_000, pricing: { prompt: '0', completion: '0' }, architecture: { input_modalities: ['text'], output_modalities: ['text'] } }, { id: 'nvidia/nemotron-3.5-super-vl:free', context_length: 128_000, pricing: { prompt: '0', completion: '0' }, architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] } }, { id: 'paid/vision', context_length: 100_000, pricing: { prompt: '0.001', completion: '0.002' }, architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] } }] };
  const mk = (answer: string) => { const calls: Call[] = []; const fetch = (async (url: string, init: RequestInit & { body?: string }) => { calls.push({ url: String(url), init }); if (String(url).endsWith('/models')) return new Response(JSON.stringify(models)); return new Response(JSON.stringify({ choices: [{ message: { content: answer } }], model: 'nvidia/nemotron-3.5-super-vl:free' })); }) as unknown as typeof globalThis.fetch; return { deps: { fetch, sleep: noWait } as Deps, calls, chat: () => calls.filter((c) => c.url.endsWith('/chat/completions')) }; };
  it('asks only a free model that can see, with the pictures as image parts, and returns the text as written', async () => {
    const f = mk('Asha Rao\nHead of Operations, Acme Steel\n2019 - Present'); const r = await runTask(env, f.deps, 'see', { images: [PNG, PNG], purpose: 'cv' });
    expect(r.ok).toBe(true); if (!r.ok) return; expect(r.result).toEqual({ text: 'Asha Rao\nHead of Operations, Acme Steel\n2019 - Present', unreadable: false, pages: 2 });
    const sent = JSON.parse(f.chat()[0].init.body as string); expect(sent.models).toEqual(['nvidia/nemotron-3.5-super-vl:free']); expect(sent.response_format).toBeUndefined();
    const parts = sent.messages[1].content as { type: string; image_url?: { url: string } }[]; expect(parts.map((p) => p.type)).toEqual(['text', 'image_url', 'image_url']); expect(parts[1].image_url!.url).toBe(PNG); expect(sent.messages[0].content).toMatch(/Transcribe|transcriber/i);
  });
  it('a page with nothing legible comes back as unreadable, with no text for anything to build on', async () => {
    const r = await runTask(env, mk('UNREADABLE').deps, 'see', { images: [PNG] }); expect(r.ok && r.result).toEqual({ text: '', unreadable: true, pages: 1 });
    const r2 = await runTask(env, mk('[illegible] [illegible]').deps, 'see', { images: [PNG] }); expect(r2.ok && (r2.result as { unreadable: boolean }).unreadable).toBe(true);
  });
  it('with no model that can see it says so instead of asking a text model to invent the page; Claude as provider is refused plainly', async () => {
    const none = { deps: { fetch: (async () => new Response(JSON.stringify({ data: [models.data[0]] }))) as unknown as typeof globalThis.fetch, sleep: noWait } as Deps };
    const r = await runTask(env, none.deps, 'see', { images: [PNG] }); expect(r).toMatchObject({ ok: false, code: 'no_vision' });
    const c = await runTask({ provider: 'anthropic', dataCollection: 'allow' }, { fetch: (async () => new Response('{}')) as unknown as typeof globalThis.fetch }, 'see', { images: [PNG] }); expect(c).toMatchObject({ ok: false, code: 'no_vision' });
  });
  it('the request is checked: pictures needed, at most four, real image data URLs only, and not enormous', () => {
    expect(checkRequest({ task: 'see', payload: {} })).toEqual({ ok: false, error: 'image_missing' });
    expect(checkRequest({ task: 'see', payload: { images: [PNG, PNG, PNG, PNG, PNG] } })).toEqual({ ok: false, error: 'too_many_images' });
    expect(checkRequest({ task: 'see', payload: { images: ['https://evil.example/x.png'] } })).toEqual({ ok: false, error: 'image_invalid' });
    expect(checkRequest({ task: 'see', payload: { images: ['data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='] } })).toEqual({ ok: false, error: 'image_invalid' });
    expect(checkRequest({ task: 'see', payload: { images: ['data:image/png;base64,' + 'A'.repeat(2_700_000)] } })).toEqual({ ok: false, error: 'image_invalid' });
    expect(checkRequest({ task: 'see', payload: { images: [PNG], purpose: 'notes' } })).toMatchObject({ ok: true, payload: { purpose: 'notes' } });
  });
  it('a busy or failing model is tried again (up to three times), and the last reason is said when all fail', async () => {
    const calls: number[] = []; let n = 0; const fetch = (async (url: string) => { if (String(url).endsWith('/models')) return new Response(JSON.stringify(models)); calls.push(++n); if (n < 3) return new Response(JSON.stringify({ error: { message: 'Provider returned error: no capacity' } }), { status: 503 }); return new Response(JSON.stringify({ choices: [{ message: { content: 'Asha Rao\nHead of Operations, Acme Steel' } }], model: 'nvidia/nemotron-3.5-super-vl:free' })); }) as unknown as typeof globalThis.fetch;
    const r = await runTask(env, { fetch, sleep: noWait }, 'see', { images: [PNG] }); expect(r.ok && (r.result as { text: string }).text).toMatch(/Head of Operations/); expect(calls).toHaveLength(3);
    resetDiscovery(); const always = (async (url: string) => (String(url).endsWith('/models') ? new Response(JSON.stringify(models)) : new Response(JSON.stringify({ error: { message: 'Provider returned error: no capacity' } }), { status: 503 }))) as unknown as typeof globalThis.fetch;
    const bad = await runTask(env, { fetch: always, sleep: noWait }, 'see', { images: [PNG] }); expect(bad).toMatchObject({ ok: false, code: 'upstream' }); expect(!bad.ok && bad.message).toMatch(/503: Provider returned error: no capacity/);
  });
});
