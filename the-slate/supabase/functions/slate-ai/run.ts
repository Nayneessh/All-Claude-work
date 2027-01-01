// The AI reader's engine: validates a request, asks the chosen provider (a free model through OpenRouter, or Claude), CHECKS the answer against the
// documents, lets the model correct itself once, and returns a result the app can trust. All network access goes through `deps`, so every path is
// unit-tested with stand-ins (src/domain/ai/run.test.ts). No secrets are read here: the caller passes them in.
import { checkChat, MAX_FACTS, MAX_QUESTION, MAX_TURN, type ChatPlan } from './chat.ts';
import { buildPrompt, callNotesText, checkCall, checkExtract, checkFit, checkJd, EXTRACT_KEYS, extractJson, MAX_DOC_CHARS, MAX_NOTES_CHARS, mergeJd, pickFreeModels, pickVisionModels, repairPrompt, seen, TASKS, type Importance, type JdReading, type ModelInfo, type Payload, type Result, type Task, type Extraction, type SeenText, type WebAnswer } from './logic.ts';

export interface Env { provider: 'openrouter' | 'anthropic'; openrouterKey?: string; models?: string[]; dataCollection: 'allow' | 'deny'; origin?: string }
export interface Msg { role: 'user' | 'assistant'; content: string }
export interface Deps {
  fetch: typeof fetch;
  /** One Claude call (the SDK lives in index.ts). */
  anthropic?: (system: string, messages: Msg[], maxTokens: number) => Promise<{ text: string; model: string; usage?: unknown }>;
  now?: () => number;
  /** waits between retries (a stand-in in tests) */
  sleep?: (ms: number) => Promise<void>;
}
export type RunOk = { ok: true; task: Task; result: Result; meta: { provider: string; model: string; unverified: number; repaired: boolean; /** why the first answer could not be used, when it had to be corrected */ repair_errors?: string[]; usage?: unknown } };
export type RunErr = { ok: false; code: string; message: string; http: number };
/** `retryable`: another attempt (usually on other models) may succeed; `blame`: the first model of the chain is the one that is dead; `model`: the model that gave the bad answer, left out for an hour. */
export class AiError extends Error { constructor(public code: string, message: string, public http = 502, public opts: { retryable?: boolean; retryAfterMs?: number; blame?: boolean; model?: string } = {}) { super(message); } }
/** The whole request has to finish inside the edge function's wall-clock limit (150 s on the free plan). */
export const BUDGET_MS = 125_000;

// ---------------------------------------------------------------- the request
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max: number): string | undefined => (typeof v === 'string' ? v.slice(0, max) : undefined);
const IMPORTANCE = ['must', 'important', 'nice'];
export function checkRequest(body: unknown): { ok: true; task: Task; payload: Payload } | { ok: false; error: string } {
  if (!isObj(body) || !TASKS.includes(body.task as Task) || !isObj(body.payload)) return { ok: false, error: 'bad_request' };
  const task = body.task as Task; const b = body.payload;
  const list = <T>(v: unknown, n: number, f: (x: Record<string, unknown>) => T | null): T[] => (Array.isArray(v) ? v.slice(0, n).filter(isObj).map(f).filter((x): x is T => x !== null) : []);
  const p: Payload = {
    title: text(b.title, 200), company: text(b.company, 200), location: text(b.location, 200), level: text(b.level, 80), exp: text(b.exp, 80), candidateFacts: text(b.candidateFacts, 5000),
    jdText: text(b.jdText, MAX_DOC_CHARS * 2), cvText: text(b.cvText, MAX_DOC_CHARS * 2),
    criteria: list(b.criteria, 40, (x) => (typeof x.text === 'string' && x.text.trim() ? { text: x.text.slice(0, 2000), importance: IMPORTANCE.includes(String(x.importance)) ? String(x.importance) : 'important' } : null)),
    comments: Array.isArray(b.comments) ? b.comments.filter((c): c is string => typeof c === 'string').slice(0, 300).map((c) => c.slice(0, 100_000)) : [],
    findings: list(b.findings, 300, (x) => (typeof x.answer === 'string' && x.answer.trim() ? { topic: String(x.topic ?? '').slice(0, 300), answer: x.answer.slice(0, 200_000) } : null)),
    callNotes: Array.isArray(b.callNotes) ? b.callNotes.filter((c): c is string => typeof c === 'string' && c.trim().length > 0).slice(0, 300).map((c) => c.slice(0, 200_000)) : [],
    rubric: list(b.rubric, 40, (x) => (typeof x.criterion === 'string' && x.criterion.trim() ? { criterion: x.criterion.slice(0, 600), importance: (IMPORTANCE.includes(String(x.importance)) ? x.importance : 'important') as Importance } : null)),
    want: Array.isArray(b.want) ? b.want.filter((k): k is string => typeof k === 'string' && (EXTRACT_KEYS as readonly string[]).includes(k)).slice(0, 10) : [],
    today: typeof b.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.today) ? b.today : undefined, fit: isObj(b.fit) ? b.fit : undefined, mask: Array.isArray(b.mask) ? b.mask.filter((m): m is string => typeof m === 'string' && m.trim().length >= 3).slice(0, 12).map((m) => m.slice(0, 120)) : [],
  };
  if (task === 'chat') {
    const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
    const names = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 30).map((x) => x.trim().slice(0, 60)) : []);
    p.question = clip(b.question, MAX_QUESTION); p.stages = names(b.stages); p.categories = names(b.categories); p.focus = clip(b.focus, 120) || undefined; p.facts = clip(b.facts, MAX_FACTS) || undefined;
    p.history = Array.isArray(b.history) ? b.history.filter(isObj).filter((h) => (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim()).slice(-8).map((h) => ({ role: h.role as 'user' | 'assistant', content: clip(h.content, MAX_TURN) })) : [];
    if (!p.question) return { ok: false, error: 'question_missing' };
  }
  if (task === 'see') {
    const imgs = Array.isArray(b.images) ? b.images.filter((x): x is string => typeof x === 'string') : [];
    if (!imgs.length) return { ok: false, error: 'image_missing' }; if (imgs.length > 4) return { ok: false, error: 'too_many_images' };
    const okImg = (s: string) => /^data:image\/(jpeg|png|webp);base64,/.test(s) && s.length < 2_600_000 && /^[A-Za-z0-9+/]+={0,2}$/.test(s.slice(s.indexOf(',') + 1));
    if (!imgs.every(okImg) || imgs.reduce((n, s) => n + s.length, 0) > 7_000_000) return { ok: false, error: 'image_invalid' };
    p.images = imgs; p.purpose = b.purpose === 'notes' || b.purpose === 'jd' ? b.purpose : 'cv';
  }
  if (task === 'web') { p.question = typeof b.question === 'string' ? b.question.trim().slice(0, 2000) : ''; if (!p.question) return { ok: false, error: 'question_missing' }; }
  if (task === 'extract' && ((p.callNotes ?? []).join('').trim().length < 40 || !(p.want ?? []).length)) return { ok: false, error: 'text_too_short' };
  if (task === 'jd' && (p.jdText ?? '').trim().length < 80) return { ok: false, error: 'jd_too_short' };
  if (task === 'fit' && ((p.jdText ?? '').trim().length < 80 || (p.cvText ?? '').trim().length < 80)) return { ok: false, error: 'text_too_short' };
  if (task === 'fit' && !(p.rubric?.length)) return { ok: false, error: 'rubric_missing' };
  if (task === 'call' && ((p.cvText ?? '').trim().length < 80 || !p.fit)) return { ok: false, error: 'fit_missing' };
  { // the mandate's comments: all of them, unless they are more than the AI can read at all — then the newest ones that fit
    const all = p.comments ?? []; let used = 0; const keep: string[] = []; for (let i = all.length - 1; i >= 0; i--) { used += all[i].length + 3; if (used > MAX_NOTES_CHARS * 2) break; keep.unshift(all[i]); } p.comments = keep;
  }
  return { ok: true, task, payload: p };
}

// ---------------------------------------------------------------- providers
let discovered: { at: number; ids: string[]; /** each listed model's context window, in tokens */ ctx: Record<string, number> } | null = null;
const dead = new Map<string, number>(); // free models that just failed ("not found", an empty answer, an unusable one): left out for a while
const markDead = (m: string | undefined, until: number) => { if (m && m !== 'openrouter/free') dead.set(m, until); };
export const resetDiscovery = () => { discovered = null; visionFound = null; dead.clear(); };
const sleepDefault = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** The free models in order of preference: the owner's own list if set, otherwise the live free list from OpenRouter, ranked (remembered for 6 hours). */
export async function freeModels(env: Env, deps: Deps): Promise<string[]> {
  if (env.models?.length) return env.models.slice(0, 6);
  const now = (deps.now ?? Date.now)();
  if (discovered && now - discovered.at < 6 * 3_600_000) return discovered.ids;
  let ids: string[] = []; let ctx: Record<string, number> = {};
  try { const r = await deps.fetch('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(8000) }); if (r.ok) { const list = ((await r.json()) as { data?: ModelInfo[] }).data ?? []; ids = pickFreeModels(list, 6); ctx = Object.fromEntries(list.filter((m) => ids.includes(m.id)).map((m) => [m.id, m.context_length ?? 0])); } } catch { /* use the router below */ }
  if (!ids.length) ids = ['openrouter/free']; // the service's own router across whatever free models are up
  discovered = { at: now, ids, ctx }; return ids;
}
/** The models to offer on one attempt. OpenRouter moves on to the next entry when one is busy; it does NOT when one says "not found", so dead ones are left out, and the router is the last resort. */
export async function chainFor(env: Env, deps: Deps, attempt: number, needTokens = 0): Promise<string[]> {
  const now = (deps.now ?? Date.now)(); const all = await freeModels(env, deps);
  if (env.models?.length) return all.slice(0, 3); // the owner chose: only those
  const big = needTokens > 28_000; // a long document: only a model whose window holds it all may be asked, and the catch-all router (which may hand it to a small one) is not used
  const alive = all.filter((m) => (dead.get(m) ?? 0) < now && (!big || (discovered?.ctx[m] ?? 0) >= needTokens * 1.1));
  const pick = alive.slice(0, 2).filter((m) => m !== 'openrouter/free'); // a model that failed has just been left out, so the same call picks the next ones
  if (big) { if (!pick.length) throw new AiError('too_long', 'This is longer than the AI can read in one go.', 400); return pick; }
  return attempt >= 2 || !pick.length ? ['openrouter/free'] : [...pick, 'openrouter/free'];
}

let visionFound: { at: number; ids: string[] } | null = null;
/** The free models that can look at pictures (remembered for 6 hours). The owner's own list is used as given. */
export async function visionModels(env: Env, deps: Deps): Promise<string[]> {
  if (env.models?.length) return env.models.slice(0, 3);
  const now = (deps.now ?? Date.now)(); if (visionFound && now - visionFound.at < 6 * 3_600_000 && visionFound.ids.length) return visionFound.ids.filter((m) => (dead.get(m) ?? 0) < now);
  let ids: string[] = [];
  try { const r = await deps.fetch('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(8000) }); if (r.ok) ids = pickVisionModels(((await r.json()) as { data?: ModelInfo[] }).data ?? [], 3); } catch { /* none found */ }
  visionFound = { at: now, ids }; return ids.filter((m) => (dead.get(m) ?? 0) < now);
}

const asNumber = (v: unknown): number | undefined => (typeof v === 'number' ? v : Number(v) || undefined);
function openrouterProblem(status: number | undefined, detail: string, retryAfterMs?: number): AiError {
  if (status === 401 || status === 403) return new AiError('bad_key', 'The AI key on the server was refused. Check the AI key secret.');
  if (status === 402) return new AiError('no_credit', 'The AI service says the account is out of balance.', 502);
  if (status === 404 && /data policy|privacy|no endpoints/i.test(detail)) return new AiError('no_endpoint', 'No free model is available under the privacy setting in use. See docs/AI.md (SLATE_AI_DATA_COLLECTION).');
  if (status === 404) return new AiError('upstream', 'A free model is not available at the moment.', 502, { retryable: true, blame: true });
  if (status === 429 && /free-models-per-day|per day|daily/i.test(detail)) return new AiError('quota', 'Today\'s AI allowance is used up. Try again tomorrow.', 429);
  if (status === 429) return new AiError('busy', 'The AI is overloaded just now. Try again in a minute.', 429, { retryable: true, retryAfterMs });
  if (status === 408 || status === 504) return new AiError('timeout', 'The model took too long. Try again.', 504, { retryable: true });
  const why = detail.replace(/\s+/g, ' ').trim().slice(0, 140); return new AiError('upstream', `The model service did not answer (${status ?? 'no reply'}${why ? `: ${why}` : ''}). Try again.`, 502, { retryable: true });
}

export interface Cited { title: string; url: string }
async function openrouterOnce(env: Env, deps: Deps, chain: string[], system: string, messages: Msg[], maxTokens: number, timeoutMs: number, opts: { plugins?: unknown[]; json?: boolean } = {}): Promise<{ text: string; model: string; usage?: unknown; cited?: Cited[] }> {
  // Most free models "think" first, and the thinking is paid for out of the same token budget: without a cap it can use all of it and leave an empty answer.
  const body = { models: chain, messages: [{ role: 'system', content: system }, ...messages], temperature: 0.2, max_tokens: maxTokens, reasoning: { max_tokens: 1000, exclude: true }, ...(opts.json === false ? {} : { response_format: { type: 'json_object' } }), ...(opts.plugins ? { plugins: opts.plugins } : {}), provider: { allow_fallbacks: true, data_collection: env.dataCollection } };
  let res: Response;
  try {
    res = await deps.fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', signal: AbortSignal.timeout(timeoutMs),
      headers: { Authorization: `Bearer ${env.openrouterKey}`, 'Content-Type': 'application/json', 'HTTP-Referer': env.origin ?? 'https://the-slate-project-nayneessh6.vercel.app', 'X-Title': 'THE SLATE' }, body: JSON.stringify(body) });
  } catch (e) { throw new AiError((e as Error)?.name === 'TimeoutError' ? 'timeout' : 'upstream', 'The model service could not be reached or took too long. Try again.', 504, { retryable: true }); }
  const raw = await res.text(); let j: { choices?: { message?: { content?: string | null; reasoning?: string | null; annotations?: { type?: string; url_citation?: { url?: string; title?: string } }[] }; finish_reason?: string }[]; model?: string; usage?: unknown; error?: { message?: string; code?: number | string; metadata?: { raw?: unknown } } } = {};
  try { j = JSON.parse(raw); } catch { /* not JSON */ }
  const ra = res.headers.get('retry-after'); const retryAfterMs = ra && Number(ra) > 0 ? Math.min(8000, Number(ra) * 1000) : undefined;
  const detail = `${j.error?.message ?? ''} ${typeof j.error?.metadata?.raw === 'string' ? j.error.metadata.raw : ''}` || raw.slice(0, 200);
  if (!res.ok) throw openrouterProblem(res.status, detail, retryAfterMs);
  if (j.error) throw openrouterProblem(asNumber(j.error.code), detail, retryAfterMs);
  const m = j.choices?.[0]?.message; let out = typeof m?.content === 'string' ? m.content : '';
  if (!out.trim() && typeof m?.reasoning === 'string' && extractJson(m.reasoning)) out = m.reasoning; // some models put the answer where the thinking goes
  if (!out.trim()) throw new AiError('upstream', j.choices?.[0]?.finish_reason === 'length' ? 'The model ran out of room before it gave an answer.' : 'The model sent an empty answer.', 502, { retryable: true, model: j.model });
  const cited = (m?.annotations ?? []).filter((a) => a?.type === 'url_citation' && a.url_citation?.url).map((a) => ({ title: String(a.url_citation!.title ?? a.url_citation!.url).slice(0, 160), url: String(a.url_citation!.url).slice(0, 400) }));
  return { text: out, model: j.model ?? chain[0], usage: j.usage, ...(cited.length ? { cited } : {}) };
}

/** Up to three attempts inside the time budget, each on a different set of models; waits only as long as the service asks (at most 8 s). */
async function openrouterCall(env: Env, deps: Deps, system: string, messages: Msg[], maxTokens: number, deadline: number): Promise<{ text: string; model: string; usage?: unknown }> {
  const now = deps.now ?? Date.now; const sleep = deps.sleep ?? sleepDefault; let last: AiError | null = null;
  const need = Math.ceil((system.length + messages.reduce((n, m) => n + m.content.length, 0)) / 3) + maxTokens + 1500; // tokens the request needs: about 3 characters each, plus the answer and the thinking
  for (let attempt = 0; attempt < 3; attempt++) {
    const left = deadline - now(); if (left < 20_000) break;
    const chain = await chainFor(env, deps, attempt, need);
    try { return await openrouterOnce(env, deps, chain, system, messages, maxTokens, Math.min(110_000, left - 3000)); }
    catch (e) {
      if (!(e instanceof AiError)) throw e; last = e; if (!e.opts.retryable) throw e;
      if (!env.models?.length) { // leave out, for an hour, a model that answered "not found" or spent its whole budget thinking
        markDead(e.opts.model ?? (e.opts.blame ? chain[0] : undefined), now() + 3_600_000);
      }
      await sleep(e.opts.retryAfterMs ?? 1500);
    }
  }
  throw last ?? new AiError('timeout', 'The model took too long. Try again.', 504);
}

// ---------------------------------------------------------------- one task
type Asked = { text: string; model: string; usage?: unknown };
export async function runTask(env: Env, deps: Deps, task: Task, payload: Payload): Promise<RunOk | RunErr> {
  const deadline = (deps.now ?? Date.now)() + BUDGET_MS;
  try {
    const ask = async (messages: Msg[], system: string, maxTokens: number): Promise<Asked> => {
      if (env.provider === 'anthropic') { if (!deps.anthropic) throw new AiError('no_key', 'Claude is not set up.', 503); return deps.anthropic(system, messages, maxTokens); }
      return openrouterCall(env, deps, system, messages, maxTokens, deadline);
    };
    const mask = payload.mask ?? [];
    const now = deps.now ?? Date.now;
    /** One prompt: ask, check, let the model correct itself once; if it still cannot be used, leave that model out for ten minutes and, when there is time, ask again from scratch (the catch-all router can hand a request to a weak model). */
    async function one<T>(part: 'a' | 'b' | undefined, check: (raw: unknown) => { ok: true; value: T; unverified: number } | { ok: false; errors: string[] }) {
      const { system, user, maxTokens } = buildPrompt(task, { ...payload, part }); const messages: Msg[] = [{ role: 'user', content: user }];
      let out: { checked: ReturnType<typeof check>; reply: Asked; repaired: boolean; why: string[] } | null = null; const why: string[] = [];
      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt > 0 && deadline - now() < 50_000) break;
        let reply = await ask(messages, system, maxTokens); let checked = check(extractJson(reply.text)); let repaired = false;
        if (!checked.ok) { repaired = true; why.push(...checked.errors); const first = reply; reply = await ask([...messages, { role: 'assistant', content: first.text.slice(0, 12_000) }, { role: 'user', content: repairPrompt(checked.errors) }], system, maxTokens); checked = check(extractJson(reply.text)); }
        out = { checked, reply, repaired: repaired || attempt > 0, why: [...why] };
        if (checked.ok) return out;
        if (env.provider === 'openrouter' && !env.models?.length) markDead(reply.model, now() + 600_000);
      }
      return out!;
    }
    const fail = (errors: string[], model?: string): RunErr => ({ ok: false, code: 'bad_answer', message: `The AI's answer could not be used (${errors.join(' ')})${model ? '' : ''}. Try again in a minute.`, http: 502 });
    if (task === 'web') { // a live web search through the service's search plugin; when it cannot be made, an honest answer from what the model knows
      const { system, user, maxTokens } = buildPrompt(task, payload); const left = deadline - now(); if (left < 15_000) throw new AiError('timeout', 'The AI took too long. Try again.', 504);
      if (env.provider === 'anthropic') { const r = await ask([{ role: 'user', content: user }], system, maxTokens); return { ok: true, task, result: { reply: r.text.trim().slice(0, 6000), tools: [], sources: [], searched: false } satisfies WebAnswer, meta: { provider: env.provider, model: r.model, unverified: 0, repaired: false } }; }
      const chain = (await chainFor(env, deps, 0, 0)).filter((m) => m !== 'openrouter/free').slice(0, 2); const models = chain.length ? chain : ['openrouter/free'];
      let searched = true; let got: Awaited<ReturnType<typeof openrouterOnce>>;
      try { got = await openrouterOnce(env, deps, models, system, [{ role: 'user', content: user }], maxTokens, Math.min(70_000, left - 3000), { json: false, plugins: [{ id: 'web', max_results: 4 }] }); }
      catch (e) { // no balance for a search, or the plugin refused: answer without it, and say so
        if (e instanceof AiError && (e.code === 'quota' || e.code === 'bad_key')) throw e; searched = false;
        got = await openrouterOnce(env, deps, models, system, [{ role: 'user', content: user }], maxTokens, Math.min(60_000, deadline - now() - 3000), { json: false });
      }
      const text = got.text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().slice(0, 6000); if (!text) throw new AiError('upstream', 'The model sent an empty answer.', 502);
      return { ok: true, task, result: { reply: text, tools: [], sources: searched ? (got.cited ?? []).slice(0, 6) : [], searched: searched && (got.cited?.length ?? 0) > 0 } satisfies WebAnswer, meta: { provider: env.provider, model: got.model, unverified: 0, repaired: false, usage: got.usage } };
    }
    if (task === 'see') { // pictures in, text out: only a model that can see is asked; the text is then used like any typed document (and read by the same checked readers)
      if (env.provider === 'anthropic') throw new AiError('no_vision', 'Reading pictures needs the OpenRouter key on the server.', 503);
      const { system, user, maxTokens } = buildPrompt(task, payload); const left = deadline - now(); if (left < 20_000) throw new AiError('timeout', 'The AI took too long. Try again.', 504);
      const models = await visionModels(env, deps); if (!models.length) throw new AiError('no_vision', 'No free model that can read pictures is available right now. Try again later.', 503);
      const parts = [{ type: 'text', text: user }, ...(payload.images ?? []).map((url) => ({ type: 'image_url', image_url: { url } }))];
      // the free models that can see are few and often busy: up to three tries inside the time budget, each on whichever of them is not marked dead
      const sleep = deps.sleep ?? sleepDefault; let got: Awaited<ReturnType<typeof openrouterOnce>> | null = null; let lastErr: AiError | null = null;
      for (let attempt = 0; attempt < 3 && !got; attempt++) {
        const room = deadline - now(); if (room < 25_000) break; const ms = attempt === 0 ? models : await visionModels(env, deps); if (!ms.length) break;
        try { got = await openrouterOnce(env, deps, ms, system, [{ role: 'user', content: parts as unknown as string }], maxTokens, Math.min(100_000, room - 3000), { json: false }); }
        catch (e) { if (!(e instanceof AiError)) throw e; lastErr = e; if (!e.opts.retryable) throw e; if (e.opts.blame && !env.models?.length) markDead(e.opts.model ?? ms[0], now() + 600_000); await sleep(e.opts.retryAfterMs ?? 2500 * (attempt + 1)); }
      }
      if (!got) throw lastErr ?? new AiError('timeout', 'The AI took too long. Try again.', 504);
      const txt = got.text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().slice(0, 80_000); const unreadable = /^UNREADABLE\.?$/i.test(txt) || txt.replace(/\s|\[illegible\]/gi, '').length < 20;
      return { ok: true, task, result: { text: unreadable ? '' : txt, unreadable, pages: payload.images?.length ?? 0 } satisfies SeenText, meta: { provider: env.provider, model: got.model, unverified: 0, repaired: false, usage: got.usage } };
    }
    if (task === 'extract') {
      const notes = callNotesText(payload); const want = payload.want ?? [];
      const { checked, reply, repaired, why } = await one<Extraction>(undefined, (raw) => checkExtract(raw, notes, want));
      if (!checked.ok) return fail(checked.errors, reply.model);
      return { ok: true, task, result: checked.value, meta: { provider: env.provider, model: reply.model, unverified: checked.unverified, repaired, ...(repaired ? { repair_errors: why.slice(0, 4) } : {}), usage: reply.usage } };
    }
    if (task === 'chat') { // one short planning answer: no document, no quotes to check
      const { checked, reply, repaired, why } = await one<ChatPlan>(undefined, (raw) => checkChat(raw));
      if (!checked.ok) return fail(checked.errors, reply.model);
      return { ok: true, task, result: checked.value, meta: { provider: env.provider, model: reply.model, unverified: 0, repaired, ...(repaired ? { repair_errors: why.slice(0, 4) } : {}), usage: reply.usage } };
    }
    if (task === 'jd') { // the two halves are asked at the same time: a free model writes about 35 words a second, so one long answer would not fit the time limit
      const jdSeen = seen(payload.jdText, mask);
      const [A, B] = await Promise.all([one<JdReading>('a', (raw) => checkJd(raw, jdSeen, 'a')), one<JdReading>('b', (raw) => checkJd(raw, jdSeen, 'b'))]);
      if (!A.checked.ok) return fail(A.checked.errors, A.reply.model); if (!B.checked.ok) return fail(B.checked.errors, B.reply.model);
      const models = [...new Set([A.reply.model, B.reply.model])].join(' + ');
      return { ok: true, task, result: mergeJd(A.checked.value, B.checked.value), meta: { provider: env.provider, model: models, unverified: A.checked.unverified, repaired: A.repaired || B.repaired, ...(A.repaired || B.repaired ? { repair_errors: [...A.why, ...B.why].slice(0, 4) } : {}), usage: A.reply.usage } };
    }
    const cvSeen = seen(payload.cvText, mask);
    const callSeen = callNotesText(payload);
    const { checked, reply, repaired, why } = await one<Result>(undefined, (raw) => (task === 'fit' ? checkFit(raw, cvSeen, callSeen) : checkCall(raw)));
    if (!checked.ok) return fail(checked.errors, reply.model);
    return { ok: true, task, result: checked.value, meta: { provider: env.provider, model: reply.model, unverified: checked.unverified, repaired, ...(repaired ? { repair_errors: why.slice(0, 4) } : {}), usage: reply.usage } };
  } catch (e) {
    if (e instanceof AiError) return { ok: false, code: e.code, message: e.message, http: e.http };
    return { ok: false, code: 'upstream', message: 'The AI did not answer. Try again.', http: 502 };
  }
}
