-- Two things the recruiter adds to the fit score (see docs/SCORING.md):
--   * screening_findings — after speaking to a candidate: the answer to a gap or a question the score raised, and what it means
--     (a skill confirmed / partly / not there; or a general judgement worth a few points up or down). One per candidate, mandate and question.
--   * mandate_criteria — extra things to look for in the CVs beyond the job description, learned from the hiring manager
--     ("Middle East experience — must-have"). A short list per mandate.
-- Both are the recruiter's own words, so unlike the derived scores they are audited and belong in backups.
-- New tables and one function only: nothing existing changes.

create table public.screening_findings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  candidate_id uuid not null references public.candidates(id) on delete cascade,
  mandate_id uuid not null references public.mandates(id) on delete cascade,
  key text not null check (char_length(key) between 1 and 160),
  topic text not null check (char_length(btrim(topic)) between 1 and 200),
  kind text not null check (kind in ('skill', 'general')),
  verdict text not null check (verdict in ('confirmed', 'partial', 'not', 'better', 'neutral', 'worse')),
  magnitude smallint not null default 0 check (magnitude between 0 and 10),
  answer text not null default '' check (char_length(answer) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (candidate_id, mandate_id, key),
  check ((kind = 'skill' and verdict in ('confirmed', 'partial', 'not')) or (kind = 'general' and verdict in ('better', 'neutral', 'worse')))
);
create index screening_findings_mandate_idx on public.screening_findings (mandate_id, candidate_id);
create index screening_findings_user_idx on public.screening_findings (user_id);

create table public.mandate_criteria (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mandate_id uuid not null references public.mandates(id) on delete cascade,
  text text not null check (char_length(btrim(text)) between 2 and 300),
  importance text not null default 'important' check (importance in ('must', 'important', 'nice')),
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index mandate_criteria_mandate_idx on public.mandate_criteria (mandate_id, position);
create index mandate_criteria_user_idx on public.mandate_criteria (user_id);

create trigger screening_findings_updated before update on public.screening_findings for each row execute function public.set_updated_at();

do $$ declare t text; begin
  foreach t in array array['screening_findings', 'mandate_criteria'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_owner', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate, references, trigger on public.%I from anon, authenticated', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.slate_audit()', 'audit_' || t, t);
  end loop;
end $$;

-- A row may only point at the user's OWN candidate / mandate / files (foreign keys alone are checked without regard to ownership). Now covers the two new tables too.
create or replace function public.slate_fit_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name in ('candidate_scores', 'screening_findings') then
    if not exists (select 1 from public.candidates where id = new.candidate_id and user_id = new.user_id)
       or not exists (select 1 from public.mandates where id = new.mandate_id and user_id = new.user_id) then raise exception 'Not your candidate or mandate' using errcode = '42501'; end if;
  elsif tg_table_name = 'mandate_criteria' then
    if not exists (select 1 from public.mandates where id = new.mandate_id and user_id = new.user_id) then raise exception 'Not your mandate' using errcode = '42501'; end if;
  elsif tg_table_name = 'candidate_file_text' then
    if not exists (select 1 from public.candidate_files where id = new.file_id and user_id = new.user_id) then raise exception 'Not your file' using errcode = '42501'; end if;
  else
    if not exists (select 1 from public.mandate_documents where id = new.doc_id and user_id = new.user_id) then raise exception 'Not your file' using errcode = '42501'; end if;
  end if;
  return new;
end $$;
revoke all on function public.slate_fit_guard() from public, anon, authenticated;
create trigger screening_findings_guard before insert or update of candidate_id, mandate_id, user_id on public.screening_findings for each row execute function public.slate_fit_guard();
create trigger mandate_criteria_guard before insert or update of mandate_id, user_id on public.mandate_criteria for each row execute function public.slate_fit_guard();

-- Replace a mandate's whole list of extra criteria in one step (the dialog saves the list as it stands). Up to 30; blank lines are ignored; runs as the caller, so RLS applies.
create or replace function public.slate_save_mandate_criteria(p_mandate uuid, p jsonb) returns integer language plpgsql set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_n integer := 0; r record;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.mandates where id = p_mandate and user_id = v_uid) then raise exception 'Mandate not found' using errcode = 'P0002'; end if;
  if p is null or jsonb_typeof(p) <> 'array' then raise exception 'Expected a list of criteria' using errcode = '22023'; end if;
  if jsonb_array_length(p) > 30 then raise exception 'At most 30 extra criteria per mandate' using errcode = '23514'; end if;
  delete from public.mandate_criteria where mandate_id = p_mandate and user_id = v_uid;
  for r in select btrim(x->>'text') as t, coalesce(nullif(x->>'importance', ''), 'important') as i from jsonb_array_elements(p) x loop
    if r.t is null or r.t = '' then continue; end if;
    insert into public.mandate_criteria (mandate_id, text, importance, position) values (p_mandate, r.t, r.i, v_n); v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public.slate_save_mandate_criteria(uuid, jsonb) from public, anon;
grant execute on function public.slate_save_mandate_criteria(uuid, jsonb) to authenticated;
