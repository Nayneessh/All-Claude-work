# Deleting — mandates, candidates, documents, comments, tasks, agencies

Everything can be deleted, one at a time or in bulk. A delete is **permanent** (it does not go to a bin), so every one asks first, says exactly what goes and what stays, and the bigger ones make you type **DELETE**.

## Where
| What | How | What goes | What stays |
|---|---|---|---|
| **A mandate** | Mandate page → **Delete** | The mandate and its history, its JD files (also removed from storage), checklist steps and reminders, comments on the mandate, consultant links, **its extra criteria, and the fit scores and findings on it**, each candidate's link to it and their status history *there* | The **candidates** (they stay in the Talent Pool with CVs and notes). Tick *Also delete the candidates who are only on this mandate* to remove them too — people also on another mandate always stay. A company left with no mandate is tidied away |
| **A candidate** | Profile → **Delete** | The person, every mandate link and status history, CV files (also from storage), comments about them, checklist steps and reminders, **fit scores and your screening findings about them** | The mandates, and every other candidate |
| **One candidate from one mandate** | Profile → *Remove from this mandate*, or the bin icon on the mandate's candidate table | Only the link, the status history there, its checklist steps, and the fit score and findings for that mandate | The person, their CV, and their other mandates |
| **A CV** / **a JD file** | Profile → Documents → bin icon · Mandate page → JD → **Delete** | The file (and its stored text and the fit scores based on it become "out of date") | Deleting the *current* JD makes the newest earlier version current again |
| **A comment** | *Delete* under it (profile timeline or mandate comments) | That comment | — |
| **A task** | Task editor → **Delete** (next to *Archive*) | The task, its sub-tasks, their completion history and per-day moves | **Archive** hides a task but keeps its history — use that if you may want it back |
| **An agency / consultant**, **a company** | Settings → Agencies & companies → bin icon | The agency and its links to mandates · an unused company's name | Mandates. A company still used by a mandate cannot be deleted (the button is disabled) |
| **Many at once** | Mandates or Talent Pool → **Select** → tick cards (or *Select all*) → **Delete N** | As above, for each | Everything not ticked. Progress is shown; one that fails is reported and can be retried |

## The safety net
- **Cancel changes nothing.**
- **Download a copy first** (single mandate / candidate): a JSON file with everything stored about it (the CV/JD files themselves are not inside; their names are).
- Every deleted row is written to the **audit log** with its full old values (Settings → Data & security → Audit log) — so even a mistaken delete leaves a record of exactly what was lost.
- **Nightly backups keep 30 days** (`docs/BACKUP_AND_RECOVERY.md`); the restore tool can bring a record back. Fit scores are derived data and are not backed up — they are recalculated from the CV and JD. Your **screening findings and extra criteria are your own input**, so they *are* in the backup.
- There is no *undo* and no recycle bin. If you want one (deleted items kept 30 days and restorable from a screen), say so — it is a follow-up, not part of this release.

## How it works (for developers)
- One **atomic, security-definer function per kind** in `supabase/migrations/20261202000001_delete_everywhere.sql`: `slate_delete_preview`, `slate_delete_candidate`, `slate_delete_mandate(id, with_candidates)`, `slate_unlink_candidate`, `slate_delete_document`, `slate_delete_task`, `slate_delete_agency`. Each checks `auth.uid()` ownership explicitly, pins `search_path`, is not executable by `anon`, and removes the record **and everything that depends on it in a safe order** in one transaction. History tables are read-only for users, so they go through these functions (or the foreign-key cascade).
- SQL cannot touch Storage, so the functions **return the file paths**; `src/data/api.ts` then removes the files (`FileStore.remove`) and reports any it could not remove. A leftover file is no longer linked to anything.
- Storage delete rights: CVs already had a delete policy; `20261202000002_jds_delete_own.sql` adds the same owner-only rule for the `jds` bucket (without it a JD file could never be removed).
- UI: `src/ui/DeleteDialog.tsx` (what goes / stays, typed confirmation, copy, progress), `src/ui/Selection.tsx` (select mode and the bulk bar). Tests: `supabase/tests/rpc.test.ts` ("delete: …") and five `delete:` end-to-end tests.
