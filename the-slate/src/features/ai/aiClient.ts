import { supabase } from '../../lib/supabase';
import type { Payload, Task } from '../../../supabase/functions/slate-ai/logic';

/** The AI reader: the `slate-ai` edge function. The keys live only in Supabase secrets; the browser never sees them and cannot send its own instructions. */
/** What a failure says to the recruiter: plain words by kind, never the name of a service or a model (the server's own wording is not shown). */
const SAY: Record<string, string> = {
  no_key: 'The AI reader is not switched on yet. The built-in screening still works.', bad_key: 'The AI service could not be reached with the key on the server. Please tell the administrator.', no_credit: 'The AI service is out of balance. Please tell the administrator.',
  no_endpoint: 'No AI is available under the current privacy setting. Please tell the administrator.', quota: 'Today\'s AI allowance is used up. It renews tomorrow.', busy: 'The AI is busy just now. Try again in a minute.', timeout: 'The AI took too long. Try again.',
  rate: 'Too many AI requests in a short time — wait a minute.', bad_answer: 'The AI\'s answer could not be used. Try again in a minute.', too_long: 'This is longer than the AI can read in one go. Shorten it a little or split it.', upstream: 'The AI did not answer. Try again in a minute.', network: 'Could not reach the AI — check your connection.',
};
const PROVIDER_WORDS = /[a-z0-9._-]+\/[a-z0-9][\w.-]*(?::free)?|\b(?:open\s?router|nvidia|nemotron|anthropic|claude|openai|gpt[-\w.]*|gemma[-\w.]*|llama[-\w.]*|mistral[-\w.]*|qwen[-\w.]*|deepseek[-\w.]*|glm[-\w.]*)\b/gi;
export const neutral = (code: string, message?: string): string => SAY[code] ?? (message ? message.replace(PROVIDER_WORDS, 'the AI').replace(/\s+/g, ' ').trim() : SAY.upstream);
export class AiError extends Error { constructor(public code: string, message: string) { super(message); } }
export interface AiMeta { provider: string; model: string; unverified: number; repaired: boolean; usage?: unknown }
export interface AiHealth { ai: boolean; provider: string | null; /** today's free requests on the server's OpenRouter key (a free account gets 50 a day); absent when not known */ allowance?: { used: number; limit: number } | null }

/** Is an AI key set up on the server? (reveals nothing else) */
export async function aiHealth(): Promise<AiHealth> {
  try {
    const { data, error } = await supabase.functions.invoke('slate-ai', { method: 'GET' } as never); const d = data as { ai?: boolean; provider?: string | null; allowance?: { used?: number; limit?: number } | null } | null; if (error || !d) return { ai: false, provider: null };
    const a = d.allowance; return { ai: !!d.ai, provider: d.provider ?? null, allowance: a && Number.isFinite(a.used) && Number.isFinite(a.limit) ? { used: Number(a.used), limit: Number(a.limit) } : null };
  }
  catch { return { ai: false, provider: null }; }
}

/** One AI task. Free models can take a minute: the wait is allowed, and a failure says why in plain words. */
export async function runAi<T>(task: Task, payload: Payload): Promise<{ result: T; meta: AiMeta }> {
  let res: { data: unknown; error: unknown };
  try { res = await supabase.functions.invoke('slate-ai', { body: { task, payload } } as never); }
  catch { throw new AiError('network', SAY.network); }
  if (res.error) {
    let body: { error?: string; message?: string } | null = null; try { body = await (res.error as { context?: Response }).context?.json(); } catch { /* no body */ }
    { const code = body?.error ?? 'upstream'; throw new AiError(code, neutral(code, body?.message)); }
  }
  const d = res.data as { result?: T; meta?: AiMeta; error?: string; message?: string } | null;
  if (!d || d.error || !d.result || !d.meta) { const code = d?.error ?? 'upstream'; throw new AiError(code, neutral(code, d?.message)); }
  return { result: d.result, meta: d.meta };
}
