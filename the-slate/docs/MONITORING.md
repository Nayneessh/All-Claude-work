# Daily infrastructure monitoring (08:00 IST)

## What runs
`.github/workflows/slate-health.yml` — a real scheduler, not a promise that an assistant will "wake up":

- **When**: every day at **08:00 India Standard Time** = **02:30 UTC** (`cron: '30 2 * * *'`; IST has no daylight saving, so this never drifts). Also runnable on demand (Actions → *Slate daily health check* → Run workflow).
- **What**: `the-slate/scripts/health/check.mjs`, **read-only**. Only HTTP GETs plus one anonymous probe (`slate_health_detail`). It cannot redeploy, delete, or change anything, and a failed check triggers **no** automatic remediation. Corrective automation would have to be designed, tested and approved separately.
- **Output**: a Markdown report in the run summary with the check time (UTC and IST) and ✅/⚠️/❌/⏭️ per check.
- **Notification**: on any ❌ the workflow opens (or comments on) a GitHub issue labelled `slate-health` — GitHub e-mails you. When everything is green again the issue is closed. Optional extra channel: set `ALERT_WEBHOOK_URL` (Slack, Discord or ntfy-compatible).

> **Activation:** GitHub only runs scheduled workflows from the repository's *default branch*. The workflow is on branch `claude/kind-carson-0izo71`; it starts running **once that branch is merged to `main`**. Until then you can run the identical script yourself: `node scripts/health/check.mjs` (see `docs/ENVIRONMENT.md` for the variables).

## Scope

| System | Checks |
|---|---|
| **GitHub** | repository reachable · last change to `the-slate/` · latest "Slate …" workflow runs (failures) · open Dependabot / secret-scanning alerts (needs a token with `security_events: read`, otherwise reported as *skipped*) |
| **Vercel** | production URL answers and is THE SLATE · app bundle loads · deep link (SPA fallback) works · latest production deployment state and failed builds in 24 h (needs `VERCEL_TOKEN`) · *runtime errors are not exposed by Vercel's public API; check the Vercel dashboard → Logs* |
| **Supabase** | Auth service · database + API connection (and latency) · **last backup: ok, verified, < 36 h** · reminder job ran < 20 min ago · nightly backup job ran < 36 h ago · Storage service answers · AI function state · platform status and platform backups (needs `SUPABASE_ACCESS_TOKEN`) |

Anything that is not configured is reported as **skipped**, never silently ignored. The daily call also keeps a Free-plan Supabase project from auto-pausing.

## Verified behaviour (automated tests in `supabase/tests/ops.test.ts`)
healthy → all pass · Supabase unreachable → ❌ with the error · stale/unverified backup or stopped reminder job → ❌ · site down / wrong page / failed workflow / failed Vercel deployment → ❌ · the check performs no writes · the report contains no business data (not even row counts — GitHub logs of a public repo are public).

## Reading a report
❌ = needs you today. ⚠️ = degraded or configuration gap (e.g. "AI parser: no ANTHROPIC_API_KEY set"). ⏭️ = a secret is missing for that check.
