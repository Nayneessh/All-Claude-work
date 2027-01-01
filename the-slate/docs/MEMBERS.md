# Limited-access profiles (SUBJECT_01)

A **limited-access profile** is a second login for a colleague. It works inside **your** workspace — it reads your data and changes only part of it — and it can never see Settings. The first one is **SUBJECT_01** (made 26 Dec 2026).

## What a profile can and cannot do

| Area | A limited-access profile |
|---|---|
| Dashboard | sees the same numbers and charts as you; nothing on it can be edited |
| Mandates | sees every mandate and all its details (status, priority, JD file, extra criteria, consultants, workflow, activity, candidates). **Cannot** add, edit, change the status or priority of, or delete a mandate; cannot upload a JD or edit what else to look for; cannot add a comment on a mandate; the workflow tick-boxes are read-only |
| Talent Pool | **full working access**: add a candidate (form, CV upload, bulk CVs), edit a profile, move a stage or status, add a candidate to a mandate, upload a CV, read and re-run the fit score, record what was found on a call, add a checklist step, add a comment on a candidate, run the AI reader. **Cannot delete** a candidate, a CV, a comment or a link between a candidate and a mandate (the buttons are not shown and the database refuses) |
| The Slate | their **own** tasks, sub-tasks, reminders, calendar and dashboard — they add, edit, complete and delete them just as you do. Your tasks are invisible to them and theirs to you |
| Settings, SOP | **no access**: not in the menu, and typing the address leads back to the dashboard |
| Chat box | available; it only answers from what the profile can already see |
| Audit log, backups | none |

Everything a profile adds (a candidate, a comment, a fit score, a CV) is stored as **yours**, in your workspace, and shows up for you at once. The audit log in Settings → Data records **who** did it: the entry's *actor* is the profile, the owner of the row is you.

## Signing in

On the login page the first box reads **Email or profile name**. The profile types `SUBJECT_01` (capitals do not matter) and the password. There is no e-mail address and no "forgot password" link for a profile — a forgotten password is reset by you (below). Behind the scenes the name is turned into a private address, `subject_01@slate-members.example.com`; that address cannot receive mail.

## How it is enforced (so it does not depend on the screens)

* Table `slate_members` links the profile's account to yours. Every rule is in the database (`supabase/migrations/20261226000001_member_profiles.sql`): **additive** policies let a profile read your rows and write the ones listed above, and **restrictive** policies refuse the rest. Your own access did not change — every existing policy and function is as it was.
* Anything a profile inserts is stamped with **your** id by a trigger, and a profile cannot move a row to its own id or write for another account.
* Files: a profile reads your JD and CV files and may add CVs; it cannot delete or replace files.
* 19 database tests (`supabase/tests/members.test.ts`) and one browser test (`e2e/members.spec.ts`) prove each line of the table above, including that the database refuses a direct attempt that bypasses the screens.

## Looking after profiles (you, in the Supabase SQL editor)

Create — pick a name (3–40 letters, digits, `.`, `_`, `-`) and a strong password; replace the three values:

```sql
do $$
declare uid uuid := gen_random_uuid(); nm text := 'SUBJECT_02'; pw text := 'a-long-random-password';
        em text := lower(nm) || '@slate-members.example.com';
begin
  insert into public.allowed_emails (email) values (em) on conflict do nothing;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, reauthentication_token, phone_change, phone_change_token, is_sso_user, is_anonymous)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em, extensions.crypt(pw, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('profile_name', nm), now(), now(), '', '', '', '', '', '', '', '', false, false);
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, 'email', jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true, 'phone_verified', false), now(), now(), now());
  insert into public.slate_members (user_id, owner_id, username) values (uid, (select id from auth.users where email = 'YOUR-OWN-EMAIL'), nm);
end $$;
```

New password: `update auth.users set encrypted_password = extensions.crypt('new-password', extensions.gen_salt('bf')) where email = 'subject_01@slate-members.example.com';`

Remove (their own tasks go with them; what they added to the Talent Pool stays, as it is yours): `delete from auth.users where email = 'subject_01@slate-members.example.com';`

## Choices made for you (each one is a single line to change)

1. **No deleting** — a profile cannot delete candidates, CVs, comments or links. You said "all the access like adding and editing"; deleting is the one thing that cannot be undone, so it stayed with you.
2. **No comments on a mandate** — only on candidates. Mandate comments feed that mandate's search keywords, so they count as editing the mandate.
3. **No SOP** — it was not in your list.
4. **The chat box is on** for a profile (it reads only what they can see). It can be hidden in `Shell.tsx` if you prefer.
5. Adding a candidate **to** a mandate's pipeline is allowed — it is Talent Pool work, not a change to the mandate.

## 1 Jan 2027 — who the owner's recruiters are
The owner lists their recruiters with `slate_my_recruiters()` (security definer; a profile or another account gets nothing). The table `slate_members` itself is readable only by the profile it describes — never by the owner — because the app tells an owner from a profile by reading that table.

