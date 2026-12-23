// Supabase Edge Function: slate-chat
// The chat box's connection to Claude. It holds the Anthropic key (the secret ANTHROPIC_API_KEY — never in the browser), the instructions and the list of look-up tools,
// and makes ONE model call per request. It reads and writes no recruitment data: the app runs the look-ups itself, on the user's screen, over the data it already loaded.
// Without the key it answers 503 and the app falls back to its built-in quick answers. Only a signed-in user may call it.
import Anthropic from 'npm:@anthropic-ai/sdk@1.19.0';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { askClaude, DEFAULT_MODEL, upstreamProblem, validateRequest, type ClaudeClient } from './logic.ts';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
// Claude Haiku 5.5 (the cheapest) unless SLATE_CHAT_MODEL names another (claude-sonnet-5-5 or claude-opus-5-5 for more capable and dearer)
const MODEL = Deno.env.get('SLATE_CHAT_MODEL') || DEFAULT_MODEL;
const hits = new Map<string, number[]>(); // best-effort per-user limit (resets with the isolate): 40 model calls a minute, 600 an hour

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (req.method === 'GET') return json({ ai: !!key, model: key ? MODEL : null }); // health: reveals only whether a key is configured
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? '', { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: 'unauthorized' }, 401);
  if (!key) return json({ error: 'no_key', message: 'Claude is not switched on yet — quick answers still work.' }, 503);
  const now = Date.now(); const h = (hits.get(u.user.id) ?? []).filter((t) => now - t < 3_600_000);
  if (h.filter((t) => now - t < 60_000).length >= 40 || h.length >= 600) return json({ error: 'rate', message: 'Too many questions in a short time — wait a minute.' }, 429);
  hits.set(u.user.id, [...h, now]);

  let body: unknown; try { body = await req.json(); } catch { return json({ error: 'bad_json' }, 400); }
  const v = validateRequest(body); if (!v.ok) return json({ error: v.error }, 400);

  const client = new Anthropic({ apiKey: key, maxRetries: 1, timeout: 80_000 }) as unknown as ClaudeClient;
  try {
    const r = await askClaude(client, MODEL, v.messages, v.today);
    return json({ content: r.content, stop_reason: r.stop_reason, model: r.model, usage: r.usage ?? null });
  } catch (e) {
    const status = (e as { status?: number })?.status; const p = upstreamProblem(status);
    console.error('anthropic', status, String((e as Error)?.message ?? e).slice(0, 300));
    return json({ error: p.code, message: p.message }, p.http);
  }
});
