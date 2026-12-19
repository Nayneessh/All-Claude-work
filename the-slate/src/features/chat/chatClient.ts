import { supabase } from '../../lib/supabase';

/** The chat box's connection to Claude: the `slate-chat` edge function. The API key lives only in Supabase secrets; the browser never sees it. */
export type Block = { type: string; [k: string]: unknown };
export interface ModelReply { content: Block[]; stop_reason: string | null }
export class ChatError extends Error { constructor(public code: string, message: string) { super(message); } }

let health: Promise<boolean> | null = null;
/** Is a Claude key set up on the server? (reveals nothing else). Asked once per page load. */
export function claudeAvailable(refresh = false): Promise<boolean> {
  if (!health || refresh) health = (async () => { try { const { data, error } = await supabase.functions.invoke('slate-chat', { method: 'GET' } as never); return !error && !!(data as { ai?: boolean } | null)?.ai; } catch { return false; } })();
  return health;
}

/** One model turn. `messages` are sent as they are: text, and — inside one question's look-up loop — the assistant's own blocks and our tool results. */
export async function askModel(messages: unknown[], today: string, signal?: AbortSignal): Promise<ModelReply> {
  let res: { data: unknown; error: unknown };
  try { res = await supabase.functions.invoke('slate-chat', { body: { messages, today }, signal } as never); }
  catch (e) { if ((e as Error)?.name === 'AbortError') throw new ChatError('timeout', 'Claude took too long to answer.'); throw new ChatError('network', 'Could not reach Claude — check your connection.'); }
  if (res.error) {
    let body: { error?: string; message?: string } | null = null; try { body = await (res.error as { context?: Response }).context?.json(); } catch { /* no body */ }
    throw new ChatError(body?.error ?? 'upstream', body?.message ?? 'Claude did not answer. Try again.');
  }
  const d = res.data as { content?: unknown; stop_reason?: string | null; error?: string; message?: string } | null;
  if (!d || d.error || !Array.isArray(d.content)) throw new ChatError(d?.error ?? 'upstream', d?.message ?? 'Claude did not answer. Try again.');
  return { content: d.content as Block[], stop_reason: d.stop_reason ?? null };
}
