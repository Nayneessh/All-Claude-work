import { supabase } from '../../lib/supabase';
import type { Payload, Task } from '../../../supabase/functions/slate-ai/logic';

/** The AI reader: the `slate-ai` edge function. The keys live only in Supabase secrets; the browser never sees them and cannot send its own instructions. */
export class AiError extends Error { constructor(public code: string, message: string) { super(message); } }
export interface AiMeta { provider: string; model: string; unverified: number; repaired: boolean; usage?: unknown }
export interface AiHealth { ai: boolean; provider: string | null }

/** Is an AI key set up on the server? (reveals nothing else) */
export async function aiHealth(): Promise<AiHealth> {
  try { const { data, error } = await supabase.functions.invoke('slate-ai', { method: 'GET' } as never); const d = data as { ai?: boolean; provider?: string | null } | null; return !error && d ? { ai: !!d.ai, provider: d.provider ?? null } : { ai: false, provider: null }; }
  catch { return { ai: false, provider: null }; }
}

/** One AI task. Free models can take a minute: the wait is allowed, and a failure says why in plain words. */
export async function runAi<T>(task: Task, payload: Payload): Promise<{ result: T; meta: AiMeta }> {
  let res: { data: unknown; error: unknown };
  try { res = await supabase.functions.invoke('slate-ai', { body: { task, payload } } as never); }
  catch { throw new AiError('network', 'Could not reach the AI reader — check your connection.'); }
  if (res.error) {
    let body: { error?: string; message?: string } | null = null; try { body = await (res.error as { context?: Response }).context?.json(); } catch { /* no body */ }
    throw new AiError(body?.error ?? 'upstream', body?.message ?? 'The AI reader did not answer. Try again.');
  }
  const d = res.data as { result?: T; meta?: AiMeta; error?: string; message?: string } | null;
  if (!d || d.error || !d.result || !d.meta) throw new AiError(d?.error ?? 'upstream', d?.message ?? 'The AI reader did not answer. Try again.');
  return { result: d.result, meta: d.meta };
}
