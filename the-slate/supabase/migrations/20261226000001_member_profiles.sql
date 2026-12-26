-- Limited-access profiles ("members"), e.g. SUBJECT_01.
--
-- A member signs in with their own account but works inside the OWNER's workspace: they read the owner's data and may change only what the rules
-- below allow. Nothing here changes what the owner can do: every existing policy and function stays as it was, the owner's rows are still found
-- by `user_id = auth.uid()`. Members are added by NEW, additive policies; the things a member must never do are blocked by RESTRICTIVE policies
-- whose condition is always true for the owner.
--
--   dashboard / mandates ........ read only (mandates, JD files, criteria, agencies, settings, stage names are the owner's)
--   talent pool ................. read + add + edit (candidates, their mandates and stages, scores, findings, CV files, checklist steps,
--                                 comments on a candidate); no deleting of candidates, CVs, comments or links
--   the slate ................... the member's OWN tasks, completions, reminders (nothing of the owner's is visible, nothing of theirs is shared)
--   settings / SOP / audit log .. nothing
create table if not exists public.slate_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9._-]{3,40}$'),
  created_at timestamptz not null default now(),
  constraint slate_members_not_self check (user_id <> owner_id)
);
create unique index if not exists slate_members_username_key on public.slate_members (lower(username));
alter table public.slate_members enable row level security;
revoke all on public.slate_members from anon, authenticated;
grant select on public.slate_members to authenticated;
drop policy if exists slate_members_self on public.slate_members;
create policy slate_members_self on public.slate_members for select to authenticated using (user_id = (select auth.uid()));
comment on table public.slate_members is 'Limited-access profiles. user_id = the member''s account, owner_id = the account whose data they work in. Created by the owner through SQL only.';

-- Who is the caller? ---------------------------------------------------------------------------------------------------------------------------
create or replace function public.slate_member_owner() returns uuid language sql stable security definer set search_path = '' as
$$ select m.owner_id from public.slate_members m where m.user_id = (select auth.uid()) $$;
create or replace function public.slate_is_member() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.slate_members m where m.user_id = (select auth.uid())) $$;
/** The account whose data the caller works in: the owner's id for a member, the caller's own id for everyone else. */
create or replace function public.slate_data_uid() returns uuid language sql stable security definer set search_path = '' as
$$ select coalesce((select m.owner_id from public.slate_members m where m.user_id = (select auth.uid())), (select auth.uid())) $$;
revoke execute on function public.slate_member_owner(), public.slate_is_member(), public.slate_data_uid() from public, anon;
grant execute on function public.slate_member_owner(), public.slate_is_member(), public.slate_data_uid() to authenticated, service_role;

-- Rows a member adds belong to the owner's workspace (the column default would otherwise stamp the member's own id) ------------------------------
create or replace function public.slate_member_row_owner() returns trigger language plpgsql set search_path = '' as
$$ declare o uuid := public.slate_member_owner(); begin if o is not null then new.user_id := o; end if; return new; end $$;

do $$
declare t text;
  read_only text[] := array['mandates', 'mandate_criteria', 'mandate_documents', 'mandate_document_text', 'mandate_agencies', 'companies', 'agencies', 'config_options', 'app_settings'];
  shared_rw text[] := array['candidates', 'candidate_mandates', 'candidate_scores', 'screening_findings', 'candidate_files', 'candidate_file_text'];
begin
  -- members may READ the owner's rows in every shared table
  foreach t in array read_only || shared_rw || array['comments', 'steps'] loop
    execute format('drop policy if exists %I on public.%I', t || '_member_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select public.slate_member_owner()))', t || '_member_read', t);
  end loop;
  -- ... and the two history tables, which already have read-only owner policies
  foreach t in array array['recruitment_activities', 'candidate_status_history'] loop
    execute format('drop policy if exists %I on public.%I', t || '_member_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select public.slate_member_owner()))', t || '_member_read', t);
  end loop;

  -- read-only for a member: every kind of write is refused
  foreach t in array read_only loop
    execute format('drop policy if exists %I on public.%I', t || '_member_no_insert', t);
    execute format('create policy %I on public.%I as restrictive for insert to authenticated with check (not (select public.slate_is_member()))', t || '_member_no_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_member_no_update', t);
    execute format('create policy %I on public.%I as restrictive for update to authenticated using (not (select public.slate_is_member())) with check (not (select public.slate_is_member()))', t || '_member_no_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_member_no_delete', t);
    execute format('create policy %I on public.%I as restrictive for delete to authenticated using (not (select public.slate_is_member()))', t || '_member_no_delete', t);
  end loop;

  -- read + add + edit for a member, always inside the owner's workspace
  foreach t in array shared_rw loop
    execute format('drop policy if exists %I on public.%I', t || '_member_insert', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select public.slate_member_owner()))', t || '_member_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_member_update', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select public.slate_member_owner())) with check (user_id = (select public.slate_member_owner()))', t || '_member_update', t);
    execute format('drop trigger if exists aa_member_row_owner on public.%I', t);
    execute format('create trigger aa_member_row_owner before insert on public.%I for each row execute function public.slate_member_row_owner()', t);
  end loop;
  -- findings the member recorded may be removed again (a finding is an answer from a call, not a record)
  drop policy if exists screening_findings_member_delete on public.screening_findings;
  create policy screening_findings_member_delete on public.screening_findings for delete to authenticated using (user_id = (select public.slate_member_owner()));

  -- a member can never move a row out of the owner's workspace or create one in their own, and cannot delete what they may not delete
  foreach t in array shared_rw || array['comments', 'steps'] loop
    execute format('drop policy if exists %I on public.%I', t || '_member_scope_insert', t);
    execute format('create policy %I on public.%I as restrictive for insert to authenticated with check (user_id = (select public.slate_data_uid()))', t || '_member_scope_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_member_scope_update', t);
    execute format('create policy %I on public.%I as restrictive for update to authenticated using (user_id = (select public.slate_data_uid())) with check (user_id = (select public.slate_data_uid()))', t || '_member_scope_update', t);
  end loop;
  foreach t in array array['candidates', 'candidate_mandates', 'candidate_scores', 'candidate_files', 'candidate_file_text', 'comments'] loop
    execute format('drop policy if exists %I on public.%I', t || '_member_no_delete', t);
    execute format('create policy %I on public.%I as restrictive for delete to authenticated using (not (select public.slate_is_member()))', t || '_member_no_delete', t);
  end loop;
end $$;

-- comments: only on a candidate (a note on a mandate is the owner's, it feeds the mandate's search keywords)
drop policy if exists comments_member_insert on public.comments;
create policy comments_member_insert on public.comments for insert to authenticated with check (user_id = (select public.slate_member_owner()) and candidate_id is not null);
drop policy if exists comments_member_update on public.comments;
create policy comments_member_update on public.comments for update to authenticated using (user_id = (select public.slate_member_owner()) and candidate_id is not null) with check (user_id = (select public.slate_member_owner()) and candidate_id is not null);
drop trigger if exists aa_member_row_owner on public.comments;
create trigger aa_member_row_owner before insert on public.comments for each row execute function public.slate_member_row_owner();

-- checklist steps: only those of a candidate (a mandate's workflow is the owner's)
drop policy if exists steps_member_insert on public.steps;
create policy steps_member_insert on public.steps for insert to authenticated with check (user_id = (select public.slate_member_owner()) and scope = 'candidate');
drop policy if exists steps_member_update on public.steps;
create policy steps_member_update on public.steps for update to authenticated using (user_id = (select public.slate_member_owner()) and scope = 'candidate') with check (user_id = (select public.slate_member_owner()) and scope = 'candidate');
drop policy if exists steps_member_delete on public.steps;
create policy steps_member_delete on public.steps for delete to authenticated using (user_id = (select public.slate_member_owner()) and scope = 'candidate');
drop trigger if exists aa_member_row_owner on public.steps;
create trigger aa_member_row_owner before insert on public.steps for each row execute function public.slate_member_row_owner();

-- Two functions that find the owner's rows through auth.uid() must follow the workspace ------------------------------------------------------
create or replace function public.slate_funnel(p_mandate uuid default null)
returns table(stage_key text, label text, sort_order integer, reached bigint, current_count bigint)
language sql stable set search_path = '' as $$
  with ord as (
    select key, label, sort_order from public.config_options
    where kind = 'pipeline_stage' and active and coalesce((meta->>'funnel')::boolean, false) and user_id = (select public.slate_data_uid())
  ), seen as (
    select h.candidate_id, h.mandate_id, h.to_stage as stage from public.candidate_status_history h where p_mandate is null or h.mandate_id = p_mandate
    union
    select cm.candidate_id, cm.mandate_id, cm.stage from public.candidate_mandates cm where p_mandate is null or cm.mandate_id = p_mandate
  ), best as (
    select s.candidate_id, s.mandate_id, max(o.sort_order) as mx from seen s join ord o on o.key = s.stage group by 1, 2
  )
  select o.key, o.label, o.sort_order,
    (select count(*) from best b where b.mx >= o.sort_order),
    (select count(*) from public.candidate_mandates cm where cm.stage = o.key and (p_mandate is null or cm.mandate_id = p_mandate))
  from ord o order by o.sort_order;
$$;

-- a member uses the owner's stage names, sources and so on: nothing is seeded for them
create or replace function public.slate_ensure_defaults() returns void language plpgsql security definer set search_path = '' as
$$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if (select public.slate_is_member()) then return; end if;
  perform public.slate_seed_defaults((select auth.uid()));
end $$;

-- Files: a member reads the owner's JDs and CVs and may add CVs; nothing else ---------------------------------------------------------------------
drop policy if exists "cvs member read" on storage.objects;
create policy "cvs member read" on storage.objects for select to authenticated
  using (bucket_id = 'cvs' and (storage.foldername(name))[1] = (select public.slate_member_owner())::text);
drop policy if exists "cvs member insert" on storage.objects;
create policy "cvs member insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'cvs' and (storage.foldername(name))[1] = (select public.slate_member_owner())::text);
drop policy if exists "jds member read" on storage.objects;
create policy "jds member read" on storage.objects for select to authenticated
  using (bucket_id = 'jds' and (storage.foldername(name))[1] = (select public.slate_member_owner())::text);
