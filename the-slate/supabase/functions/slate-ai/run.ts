// The AI reader's engine: validates a request, asks the chosen provider (a free model through OpenRouter, or Claude), CHECKS the answer against the
// documents, lets the model correct itself once, and returns a result the app can trust. All network access goes through `deps`, so every path is
// unit-tested with stand-ins (src/domain/ai/run.test.ts). No secrets are read here: the caller passes them in.
import { buildPrompt, checkCall, checkFit, checkJd, extractJson, MAX_DOC_CHARS, MAX_NOTES_CHARS, pickFreeModels, repairPrompt, seen, TASKS, type Importance, type ModelInfo, type Payload, type Result, type Task } from './logic.ts';

export interface Env { provider: 'openrouter' | 'anthropic'; openrouterKey?: string; models?: string[]; dataCollection: 'allow' | 'deny'; origin?: string }
export interface Msg { role: 'user' | 'assistant'; content: string }
export interface Deps {
  fetch: typeof fetch;
  /** One Claude call (the SDK lives in index.ts). */
  anthropic?: (system: string, messages: Msg[], maxTokens: number) => Promise<{ text: string; model: string; usage?: unknown }>;
  now?: () => number;
}
export type RunOk = { ok: true; task: Task; result: Result; meta: { provider: string; model: string; unverified: number; repaired: boolean; usage?: unknown } };
export type RunErr = { ok: false; code: string; message: string; http: number };
export class AiError extends Error { constructor(public code: string, message: string, public http = 502) { super(message); } }

// ---------------------------------------------------------------- the request
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max: number): string | undefined => (typeof v === 'string' ? v.slice(0, max) : undefined);
const IMPORTANCE = ['must', 'important', 'nice'];
export function checkRequest(body: unknown): { ok: true; task: Task; payload: Payload } | { ok: false; error: string } {
  if (!isObj(body) || !TASKS.includes(body.task as Task) || !isObj(body.payload)) return { ok: false, error: 'bad_request' };
  const task = body.task as Task; const b = body.payload;
  const list = <T>(v: unknown, n: number, f: (x: Record<string, unknown>) => T | null): T[] => (Array.isArray(v) ? v.slice(0, n).filter(isObj).map(f).filter((x): x is T => x !== null) : []);
  const p: Payload = {
    title: text(b.title, 200), company: text(b.company, 200), location: text(b.location, 200), level: text(b.level, 80), exp: text(b.exp, 80), candidateFacts: text(b.candidateFacts, 800),
    jdText: text(b.jdText, MAX_DOC_CHARS * 2), cvText: text(b.cvText, MAX_DOC_CHARS * 2),
    criteria: list(b.criteria, 12, (x) => (typeof x.text === 'string' && x.text.trim() ? { text: x.text.slice(0, 300), importance: IMPORTANCE.includes(String(x.importance)) ? String(x.importance) : 'important' } : null)),
    comments: Array.isArray(b.comments) ? b.comments.filter((c): c is string => typeof c === 'string').slice(0, 20).map((c) => c.slice(0, 600)) : [],
    findings: list(b.findings, 20, (x) => (typeof x.answer === 'string' && x.answer.trim() ? { topic: String(x.topic ?? '').slice(0, 120), answer: x.answer.slice(0, 400) } : null)),
    rubric: list(b.rubric, 16, (x) => (typeof x.criterion === 'string' && x.criterion.trim() ? { criterion: x.criterion.slice(0, 240), importance: (IMPORTANCE.includes(String(x.importance)) ? x.importance : 'important') as Importance } : null)),
    fit: isObj(b.fit) ? b.fit : undefined, mask: Array.isArray(b.mask) ? b.mask.filter((m): m is string => typeof m === 'string' && m.trim().length >= 3).slice(0, 12).map((m) => m.slice(0, 120)) : [],
  };
  if (task === 'jd' && (p.jdText ?? '').trim().length < 80) return { ok: false, error: 'jd_too_short' };
  if (task === 'fit' && ((p.jdText ?? '').trim().length < 80 || (p.cvText ?? '').trim().length < 80)) return { ok: false, error: 'text_too_short' };
  if (task === 'fit' && !(p.rubric?.length)) return { ok: false, error: 'rubric_missing' };
  if (task === 'call' && ((p.cvText ?? '').trim().length < 80 || !p.fit)) return { ok: false, error: 'fit_missing' };
  if ((p.comments ?? []).join('').length > MAX_NOTES_CHARS * 2) p.comments = (p.comments ?? []).slice(0, 8);
  return { ok: true, task, payload: p };
}

// ---------------------------------------------------------------- providers
let discovered: { at: number; ids: string[] } | null = null;
export const resetDiscovery = () => { discovered = null; };
/** The free models to try, best first: the owner's own list if set, otherwise the live free list from OpenRouter, ranked (cached for 6 hours). */
export async function freeModels(env: Env, deps: Deps): Promise<string[]> {
  if (env.models?.length) return env.models.slice(0, 3);
  const now = (deps.now ?? Date.now)();
  if (discovered && now - discovered.at < 6 * 3_600_000) return discovered.ids;
  let ids: string[] = [];
  try { const r = await deps.fetch('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(8000) }); if (r.ok) ids = pickFreeModels(((await r.json()) as { data?: ModelInfo[] }).data ?? [], 3); } catch { /* use the router below */ }
  if (!ids.length) ids = ['openrouter/free']; // OpenRouter's own router across whatever free models are up
  discovered = { at: now, ids }; return ids;
}

function openrouterProblem(status: number | undefined, detail: string): AiError {
  if (status === 401 || status === 403) return new AiError('bad_key', 'The OpenRouter key on the server was refused. Check the OPENROUTER_API_KEY secret.');
  if (status === 402) return new AiError('no_credit', 'OpenRouter says the account is out of credit. Free models still need a balance of zero or more.', 502);
  if (status === 404 && /data policy|privacy|no endpoints/i.test(detail)) return new AiError('no_endpoint', 'No free model is available under the privacy setting in use. See docs/AI.md (SLATE_AI_DATA_COLLECTION).');
  if (status === 429) return new AiError('busy', 'The free models are busy or today\'s free allowance is used up (50 requests a day until $10 of credit has ever been bought, then 1,000). Try again later.', 429);
  if (status === 408 || status === 504) return new AiError('timeout', 'The model took too long. Try again.', 504);
  return new AiError('upstream', `The model service did not answer (${status ?? 'no reply'}). Try again.`);
}

async function openrouterCall(env: Env, deps: Deps, system: string, messages: Msg[], maxTokens: number): Promise<{ text: string; model: string; usage?: unknown }> {
  const models = await freeModels(env, deps);
  const body = { models, messages: [{ role: 'system', content: system }, ...messages], temperature: 0.2, max_tokens: maxTokens, response_format: { type: 'json_object' }, provider: { allow_fallbacks: true, data_collection: env.dataCollection } };
  let res: Response;
  try {
    res = await deps.fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', signal: AbortSignal.timeout(110_000),
      headers: { Authorization: `Bearer ${env.openrouterKey}`, 'Content-Type': 'application/json', 'HTTP-Referer': env.origin ?? 'https://the-slate-project-nayneessh6.vercel.app', 'X-Title': 'THE SLATE' }, body: JSON.stringify(body) });
  } catch (e) { throw new AiError((e as Error)?.name === 'TimeoutError' ? 'timeout' : 'upstream', 'The model service could not be reached. Try again.', 504); }
  const raw = await res.text(); let j: { choices?: { message?: { content?: string } }[]; model?: string; usage?: unknown; error?: { message?: string; code?: number | string } } = {};
  try { j = JSON.parse(raw); } catch { /* not JSON */ }
  if (!res.ok) throw openrouterProblem(res.status, j.error?.message ?? raw.slice(0, 200));
  if (j.error) throw openrouterProblem(typeof j.error.code === 'number' ? j.error.code : Number(j.error.code) || undefined, j.error.message ?? '');
  const out = j.choices?.[0]?.message?.content; if (typeof out !== 'string' || !out.trim()) throw new AiError('upstream', 'The model sent an empty answer. Try again.');
  return { text: out, model: j.model ?? models[0], usage: j.usage };
}

// ---------------------------------------------------------------- one task
export async function runTask(env: Env, deps: Deps, task: Task, payload: Payload): Promise<RunOk | RunErr> {
  try {
    const ask = async (messages: Msg[], system: string, maxTokens: number) => {
      if (env.provider === 'anthropic') { if (!deps.anthropic) throw new AiError('no_key', 'Claude is not set up.', 503); return deps.anthropic(system, messages, maxTokens); }
      return openrouterCall(env, deps, system, messages, maxTokens);
    };
    const { system, user, maxTokens } = buildPrompt(task, payload); const mask = payload.mask ?? [];
    const check = (raw: unknown) => (task === 'jd' ? checkJd(raw, seen(payload.jdText, mask)) : task === 'fit' ? checkFit(raw, seen(payload.cvText, mask)) : checkCall(raw));
    const messages: Msg[] = [{ role: 'user', content: user }];
    let reply = await ask(messages, system, maxTokens); let checked = check(extractJson(reply.text)); let repaired = false;
    if (!checked.ok) { // one chance to correct itself, with its own errors in front of it
      repaired = true; const first = reply;
      reply = await ask([...messages, { role: 'assistant', content: first.text.slice(0, 12_000) }, { role: 'user', content: repairPrompt(checked.errors) }], system, maxTokens);
      checked = check(extractJson(reply.text));
    }
    if (!checked.ok) return { ok: false, code: 'bad_answer', message: `The AI's answer could not be used (${checked.errors.join(' ')}). Try again, or use another model.`, http: 502 };
    return { ok: true, task, result: checked.value, meta: { provider: env.provider, model: reply.model, unverified: checked.unverified, repaired, usage: reply.usage } };
  } catch (e) {
    if (e instanceof AiError) return { ok: false, code: e.code, message: e.message, http: e.http };
    return { ok: false, code: 'upstream', message: 'The AI did not answer. Try again.', http: 502 };
  }
}
