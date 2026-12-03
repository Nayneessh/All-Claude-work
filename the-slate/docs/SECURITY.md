# Security model

| Area | Implementation | Verified by |
|---|---|---|
| **Authentication** | Supabase Auth (email + password, or e-mail link). Sign-ups are blocked unless the e-mail is in `allowed_emails` (trigger on `auth.users`). Password reset flow. Optional sign-out after N idle minutes (Settings). | E2E: wrong password refused with a clear message |
| **Sessions** | Short-lived JWT, silent refresh, local sign-out clears session storage | — |
| **Authorisation** | Row Level Security on **every** table (owner = `user_id`); history/audit/activity tables are read-only for users (insert by trigger only) | DB tests: other user sees 0 rows in all tables; cannot update/delete; cannot write history tables |
| **Secrets** | VAPID private key + cron secret live in `push_config` (no privileges for `anon`/`authenticated`). Service-role key only inside edge functions. AI key only in function secrets. Nothing secret in Git. | Production smoke: signed-in stranger cannot read `push_config` |
| **API exposure** | `anon` can call only `slate_health` / `slate_health_detail`; trigger and seeding functions are not executable by API roles; API roles have no TRUNCATE/TRIGGER/REFERENCES | DB + production smoke tests |
| **Server-side validation** | CHECK constraints, FKs, unique indexes, guard triggers; multi-row saves are single-transaction RPCs; every AI answer is re-validated (types, enums, quoted evidence) | DB tests (55+) and `parse-validate` tests |
| **Injection / XSS** | Only parameterised PostgREST/RPC calls (no SQL strings in the client); React escapes all output; no `dangerouslySetInnerHTML`; SOP text is rendered as plain text | code review; CSP |
| **Browser hardening** | `Content-Security-Policy` (`script-src 'self'`, no inline scripts), HSTS, `X-Frame-Options: DENY`, `nosniff`, strict referrer, locked permissions policy | verified on the deployed preview |
| **Files** | Private buckets; PDF/Word only, ≤ 10 MB (checked in the browser **and** by the bucket and a table CHECK); links are signed, 5-minute, per request; JDs are versioned (no client delete) | E2E: upload, replace, `.exe` refused |
| **Candidate data** | Optional "hide phone, email and pay" mode (masks until Reveal, and disables Call / WhatsApp / SMS / Email until then) for screen-sharing | E2E |
| **CV reading** | Done **in the browser**: the PDF engine and its worker are served from our own origin (CSP unchanged — no `unsafe-eval`, no third-party script); the text of a CV is never sent to a server or an AI service to be read. Call / SMS / WhatsApp links are built from digits only (nothing typed can inject into a link) and WhatsApp links open with `rel=noopener` | unit + E2E |
| **Deleting** | Seven atomic security-definer functions (`slate_delete_*`, `slate_unlink_candidate`): explicit `auth.uid()` ownership checks, pinned `search_path`, not executable by `anon`; every deleted row is kept in the audit log; the `jds` bucket gained an owner-only delete policy (`docs/DELETE.md`) | DB tests (98), 5 E2E tests |
| **Fit scores** | Three new tables (`candidate_scores`, `candidate_file_text`, `mandate_document_text`): owner-only RLS, no `anon` access, guard triggers so a row can only point at the user's own candidate / mandate / file; CV and JD text is read and scored **in the browser** and never sent to any AI or third-party service; kept out of the audit log by living in their own tables (`docs/SCORING.md`) | DB tests (6); E2E records every network host during an upload and scoring |
| **Findings and extra criteria** | Two more tables (`screening_findings`, `mandate_criteria`): owner-only RLS, no `anon` access, the same guard trigger (a finding can only point at the user's own candidate *and* mandate; a criterion at the user's own mandate), length/enum checks in the database, criteria saved by an owner-checked function (`slate_save_mandate_criteria`); typed text is only ever rendered as text; included in the audit log and the backup | DB tests, isolation smoke (both tables), 2 E2E tests |
| **Audit** | Every insert/update/delete on business tables is recorded with a field-level diff (Settings → Data & security → Audit log) | DB test |
| **Backups** | Verified nightly backup + restore tool (`docs/BACKUP_AND_RECOVERY.md`) | DB round-trip test |

## Known gaps / decisions for the owner
1. **Leaked-password protection is disabled** (Supabase dashboard-only setting: Auth → Providers → Email). Turn it on.
2. **Single-owner model.** Cross-user foreign keys are not re-validated by triggers; with the sign-up whitelist this is fine. Before inviting a second user add ownership-checking triggers or composite foreign keys.
3. Edge functions use `verify_jwt=false` and authenticate themselves (needed for the cron secret). `slate-parse` rate-limits 20 requests/min/user (best effort).
4. The Supabase advisor lists three intentional `SECURITY DEFINER` functions callable by signed-in users (`slate_ensure_defaults`, `slate_vapid_public_key`, `slate_health*`); each only acts for the caller or returns public data.
5. No e-mail/SMS channel for reminders (needs a provider key); push + in-app only.
6. Rotating keys: regenerate the publishable key in Supabase, update `.env.production`/env vars and redeploy; regenerate VAPID keys and have devices re-enable push.
