// Supabase Edge Function: slate-ai
// The AI reader of THE SLATE: diagnoses a job description, reads a CV against it, and prepares the recruiter's first call. It holds the keys
// (secrets OPENROUTER_API_KEY and/or ANTHROPIC_API_KEY — never in the browser), builds fixed, recruitment-only instructions itself (the screen cannot send
// its own), removes identifiers before anything leaves, checks the answer against the documents, and returns a result. It stores nothing and logs no
// document text. Without a key it answers 503 and the app shows the existing engine only. Only a signed-in user may call it.
//
// Secrets (all optional except one key):
//   OPENROUTER_API_KEY            free models through OpenRouter (https://openrouter.ai/keys)
//   ANTHROPIC_API_KEY             Claude (the same secret the chat box uses)
//   SLATE_AI_PROVIDER             auto (default: OpenRouter if its key is set, else Claude) | openrouter | anthropic
//   SLATE_AI_MODELS               comma-separated OpenRouter model ids to use instead of the automatic free list (first three are used)
//   SLATE_AI_DATA_COLLECTION      allow (default) | deny — "deny" only uses providers that do not store or train on prompts; few free models qualify
//   SLATE_AI_CLAUDE_MODEL         default claude-haiku-5-5
import Anthropic from 'npm:@anthropic-ai/sdk@1.19.0';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { checkRequest, runTask, type Deps, type Env, type Msg } from './run.ts';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const hits = new Map<string, number[]>(); // best-effort per-user limit (resets with the isolate): 10 a minute, 150 an hour

const userClient = (req: Request) => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? '', { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });

/** OpenRouter's own count of today's free requests (a free account gets 50 a day). Asked at most once a minute; a failure just means no number is shown. */
let allowanceCache: { at: number; v: { used: number; limit: number } | null } | null = null;
async function allowance(key?: string): Promise<{ used: number; limit: number } | null> {
  if (!key) return null; if (allowanceCache && Date.now() - allowanceCache.at < 60_000) return allowanceCache.v;
  let v: { used: number; limit: number } | null = null;
  try {
    const r = await fetch('https://openrouter.ai/api/v1/auth/key', { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(4000) });
    if (r.ok) { const f = (await r.json())?.data?.free_model_daily_requests; if (f && Number.isFinite(f.used) && Number.isFinite(f.limit)) v = { used: Number(f.used), limit: Number(f.limit) }; }
  } catch { /* no number shown */ }
  allowanceCache = { at: Date.now(), v }; return v;
}

function config(): { env: Env; claudeModel: string; anthropicKey?: string } | null {
  const or = Deno.env.get('OPENROUTER_API_KEY') || undefined; const an = Deno.env.get('ANTHROPIC_API_KEY') || undefined; const pref = (Deno.env.get('SLATE_AI_PROVIDER') || 'auto').toLowerCase();
  const provider = pref === 'openrouter' ? (or ? 'openrouter' : null) : pref === 'anthropic' ? (an ? 'anthropic' : null) : or ? 'openrouter' : an ? 'anthropic' : null;
  if (!provider) return null;
  const models = (Deno.env.get('SLATE_AI_MODELS') || '').split(',').map((m) => m.trim()).filter(Boolean);
  return { env: { provider, openrouterKey: or, models, dataCollection: (Deno.env.get('SLATE_AI_DATA_COLLECTION') || 'allow').toLowerCase() === 'deny' ? 'deny' : 'allow' }, claudeModel: Deno.env.get('SLATE_AI_CLAUDE_MODEL') || 'claude-haiku-5-5', anthropicKey: an };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const cfg = config();
  if (req.method === 'GET') { // health: no secrets. A signed-in user also sees how many of the day's free requests are left (a count, nothing else).
    let allow: { used: number; limit: number } | null = null;
    if (cfg?.env.provider === 'openrouter' && req.headers.get('Authorization')) { try { const { data: hu } = await userClient(req).auth.getUser(); if (hu?.user) allow = await allowance(cfg.env.openrouterKey); } catch { /* the health answer is still given, without the count */ } }
    return json({ ai: !!cfg, provider: cfg?.env.provider ?? null, model: cfg ? (cfg.env.provider === 'anthropic' ? cfg.claudeModel : cfg.env.models?.length ? cfg.env.models.slice(0, 3) : 'automatic free list') : null, allowance: allow });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const { data: u } = await userClient(req).auth.getUser(); if (!u?.user) return json({ error: 'unauthorized' }, 401);
  if (!cfg) return json({ error: 'no_key', message: 'The AI reader is not switched on yet. The built-in screening still works.' }, 503);
  const now = Date.now(); const h = (hits.get(u.user.id) ?? []).filter((t) => now - t < 3_600_000);
  if (h.filter((t) => now - t < 60_000).length >= 10 || h.length >= 150) return json({ error: 'rate', message: 'Too many AI requests in a short time — wait a minute.' }, 429);
  hits.set(u.user.id, [...h, now]);

  let body: unknown; try { body = await req.json(); } catch { return json({ error: 'bad_json' }, 400); }
  const v = checkRequest(body); if (!v.ok) return json({ error: v.error, message: 'The request could not be used (' + v.error.replace(/_/g, ' ') + ').' }, 400);

  const deps: Deps = { fetch };
  if (cfg.anthropicKey) {
    const client = new Anthropic({ apiKey: cfg.anthropicKey, maxRetries: 1, timeout: 100_000 });
    deps.anthropic = async (system: string, messages: Msg[], maxTokens: number) => {
      const r = await client.beta.messages.create({ model: cfg.claudeModel, max_tokens: maxTokens + 4000 /* thinking counts toward the cap */, output_config: { effort: 'medium' }, system, messages } as never) as { content: { type: string; text?: string }[]; model: string; usage?: unknown };
      return { text: r.content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('\n'), model: r.model, usage: r.usage };
    };
  }
  const out = await runTask(cfg.env, deps, v.task, v.payload);
  if (!out.ok) { console.error('slate-ai', v.task, out.code); return json({ error: out.code, message: out.message }, out.http); }
  return json({ task: out.task, result: out.result, meta: out.meta });
});
