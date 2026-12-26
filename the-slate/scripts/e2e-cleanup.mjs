// Deletes every row owned by the dedicated E2E test account, through the normal API (RLS limits it to that account's own rows).
// Usage: NODE_USE_ENV_PROXY=1 E2E_EMAIL=… E2E_PASSWORD=… VITE_SUPABASE_URL=… VITE_SUPABASE_PUBLISHABLE_KEY=… node scripts/e2e-cleanup.mjs
import { createClient } from '@supabase/supabase-js';
const { E2E_EMAIL, E2E_PASSWORD, VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY } = process.env;
if (!E2E_EMAIL || !E2E_PASSWORD || !VITE_SUPABASE_URL || !VITE_SUPABASE_PUBLISHABLE_KEY) { console.error('Missing environment variables'); process.exit(2); }
const c = createClient(VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
// the test limited-access profile keeps its own tasks and reminders (everything else it touches belongs to the account below)
const { E2E_MEMBER_USER, E2E_MEMBER_PASSWORD } = process.env;
if (E2E_MEMBER_USER && E2E_MEMBER_PASSWORD) {
  const m = createClient(VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const { error: me } = await m.auth.signInWithPassword({ email: `${E2E_MEMBER_USER.toLowerCase()}@slate-members.example.com`, password: E2E_MEMBER_PASSWORD });
  if (me) console.log('ERR member sign-in', me.message);
  else for (const [t, k] of [['slate_overrides', 'id'], ['slate_done', 'id'], ['slate_tasks', 'id'], ['reminders', 'id'], ['notifications', 'id'], ['push_subscriptions', 'id']]) {
    const { data, error: e } = await m.from(t).delete().not(k, 'is', null).select(k); console.log(`${e ? 'ERR ' : 'ok  '}member ${t.padEnd(16)} ${e ? e.message : (data?.length ?? 0) + ' deleted'}`);
  }
}
const { data: s, error } = await c.auth.signInWithPassword({ email: E2E_EMAIL, password: E2E_PASSWORD }); if (error) throw error;
const order = [['ai_reviews', 'id'], ['slate_overrides', 'id'], ['slate_done', 'id'], ['slate_tasks', 'id'], ['reminders', 'id'], ['steps', 'id'], ['comments', 'id'], ['screening_findings', 'id'], ['mandate_criteria', 'id'], ['candidate_scores', 'id'], ['candidate_file_text', 'file_id'], ['mandate_document_text', 'doc_id'], ['candidate_files', 'id'], ['candidate_mandates', 'id'], ['mandate_documents', 'id'],
  ['mandate_agencies', 'id'], ['candidates', 'id'], ['mandates', 'id'], ['agencies', 'id'], ['companies', 'id'], ['sop_documents', 'id'], ['notifications', 'id'], ['push_subscriptions', 'id'], ['config_options', 'id'], ['app_settings', 'user_id']];
for (const [t, k] of order) {
  const { data, error: e } = await c.from(t).delete().not(k, 'is', null).select(k);
  console.log(`${e ? 'ERR ' : 'ok  '}${t.padEnd(22)} ${e ? e.message : (data?.length ?? 0) + ' deleted'}`);
}
console.log('account', s.user.email, 'is now empty');
