-- Delete, everywhere. One atomic function per kind of record: it removes the record AND everything that depends on it, in a safe order,
-- and returns the storage file paths so the app can remove the actual files afterwards (SQL cannot touch Storage).
--
-- Every function runs as its caller's own data only (explicit owner checks, search_path pinned), is not callable by anon, and leaves a trail:
-- the generic audit trigger records every deleted row (with its full old values) in the audit log.
-- Nothing here changes existing data: these are new functions only.

-- ---------------------------------------------------------------------------------------------------
-- What would be deleted? (for the confirmation dialog). Read-only.
-- ---------------------------------------------------------------------------------------------------
create or replace function public.slate_delete_preview(p_kind text, p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_name text; v_ids uuid[];
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_kind = 'candidate' then
    select name into v_name from public.candidates where id = p_id and user_id = v_uid;
    if not found then raise exception 'Candidate not found' using errcode = 'P0002'; end if;
    return jsonb_build_object('name', v_name,
      'mandates', (select count(*) from public.candidate_mandates where candidate_id = p_id and user_id = v_uid),
      'files', (select count(*) from public.candidate_files where candidate_id = p_id and user_id = v_uid),
      'comments', (select count(*) from public.comments where candidate_id = p_id and user_id = v_uid),
      'steps', (select count(*) from public.steps where candidate_id = p_id and user_id = v_uid),
      'history', (select count(*) from public.candidate_status_history where candidate_id = p_id and user_id = v_uid));
  elsif p_kind = 'mandate' then
    select title into v_name from public.mandates where id = p_id and user_id = v_uid;
    if not found then raise exception 'Mandate not found' using errcode = 'P0002'; end if;
    return jsonb_build_object('name', v_name,
      'candidates', (select count(*) from public.candidate_mandates where mandate_id = p_id and user_id = v_uid),
      'exclusive_candidates', (select count(*) from public.candidate_mandates cm where cm.mandate_id = p_id and cm.user_id = v_uid
                                and not exists (select 1 from public.candidate_mandates o where o.candidate_id = cm.candidate_id and o.mandate_id <> p_id)),
      'documents', (select count(*) from public.mandate_documents where mandate_id = p_id and user_id = v_uid),
      'comments', (select count(*) from public.comments where mandate_id = p_id and candidate_id is null and user_id = v_uid),
      'steps', (select count(*) from public.steps where mandate_id = p_id and user_id = v_uid),
      'agencies', (select count(*) from public.mandate_agencies where mandate_id = p_id and user_id = v_uid));
  elsif p_kind = 'task' then
    select title into v_name from public.slate_tasks where id = p_id and user_id = v_uid;
    if not found then raise exception 'Task not found' using errcode = 'P0002'; end if;
    with recursive d as (select id from public.slate_tasks where id = p_id union all select t.id from public.slate_tasks t join d on t.parent_id = d.id)
    select array_agg(id) into v_ids from d;
    return jsonb_build_object('name', v_name, 'subtasks', cardinality(v_ids) - 1, 'completions', (select count(*) from public.slate_done where task_id = any(v_ids)));
  elsif p_kind = 'agency' then
    select name into v_name from public.agencies where id = p_id and user_id = v_uid;
    if not found then raise exception 'Agency not found' using errcode = 'P0002'; end if;
    return jsonb_build_object('name', v_name, 'mandates', (select count(*) from public.mandate_agencies where agency_id = p_id and user_id = v_uid));
  end if;
  raise exception 'Unknown kind %', p_kind using errcode = '22023';
end $$;

-- ---------------------------------------------------------------------------------------------------
-- Candidate: the person, their pipeline links, status history, CVs, comments, checklist steps and reminders.
-- ---------------------------------------------------------------------------------------------------
create or replace function public.slate_delete_candidate(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_name text; v_paths text[];
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select name into v_name from public.candidates where id = p_id and user_id = v_uid;
  if not found then raise exception 'Candidate not found' using errcode = 'P0002'; end if;
  select coalesce(array_agg(path), '{}') into v_paths from public.candidate_files where candidate_id = p_id and user_id = v_uid;
  delete from public.reminders where user_id = v_uid and (candidate_id = p_id or step_id in (select id from public.steps where candidate_id = p_id and user_id = v_uid));
  delete from public.steps where candidate_id = p_id and user_id = v_uid;
  delete from public.comments where candidate_id = p_id and user_id = v_uid;
  delete from public.candidate_files where candidate_id = p_id and user_id = v_uid;
  delete from public.recruitment_activities where candidate_id = p_id and user_id = v_uid;
  delete from public.candidates where id = p_id and user_id = v_uid; -- pipeline links and status history go with it
  return jsonb_build_object('name', v_name, 'cv_paths', to_jsonb(v_paths)); -- CV files live in the cvs bucket
end $$;

-- ---------------------------------------------------------------------------------------------------
-- Mandate: the mandate, its job-description files, checklist, agency links and activity.
-- The CANDIDATES are people: by default they stay in the talent pool (just no longer linked); p_with_candidates also deletes the ones who are
-- linked to no other mandate. Their CVs and their own comments stay with them. A company that has no mandate left is removed too.
-- ---------------------------------------------------------------------------------------------------
create or replace function public.slate_delete_mandate(p_id uuid, p_with_candidates boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_title text; v_company uuid; v_paths text[]; v_cv text[] := '{}'; v_res jsonb; v_n integer := 0; r record;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select title, company_id into v_title, v_company from public.mandates where id = p_id and user_id = v_uid;
  if not found then raise exception 'Mandate not found' using errcode = 'P0002'; end if;
  select coalesce(array_agg(path), '{}') into v_paths from public.mandate_documents where mandate_id = p_id and user_id = v_uid;
  if p_with_candidates then
    for r in select cm.candidate_id from public.candidate_mandates cm where cm.mandate_id = p_id and cm.user_id = v_uid
             and not exists (select 1 from public.candidate_mandates o where o.candidate_id = cm.candidate_id and o.mandate_id <> p_id) loop
      v_res := public.slate_delete_candidate(r.candidate_id);
      v_cv := v_cv || array(select jsonb_array_elements_text(v_res->'cv_paths')); v_n := v_n + 1;
    end loop;
  end if;
  update public.candidates set mandate_id = null where mandate_id = p_id and user_id = v_uid; -- the old single-mandate link
  update public.candidate_files set mandate_id = null where mandate_id = p_id and user_id = v_uid; -- a CV belongs to the person
  update public.comments set mandate_id = null where mandate_id = p_id and candidate_id is not null and user_id = v_uid; -- so does a note about them
  delete from public.comments where mandate_id = p_id and user_id = v_uid;
  delete from public.reminders where user_id = v_uid and (mandate_id = p_id or step_id in (select id from public.steps where mandate_id = p_id and user_id = v_uid));
  delete from public.steps where mandate_id = p_id and user_id = v_uid;
  delete from public.mandates where id = p_id and user_id = v_uid; -- links, status history for it, JD records, agency links, activity go with it
  if v_company is not null and not exists (select 1 from public.mandates where company_id = v_company) then delete from public.companies where id = v_company and user_id = v_uid; end if;
  return jsonb_build_object('name', v_title, 'jd_paths', to_jsonb(v_paths), 'cv_paths', to_jsonb(v_cv), 'candidates_deleted', v_n); -- JD files: jds bucket · CV files: cvs bucket
end $$;

-- ---------------------------------------------------------------------------------------------------
-- Take a candidate out of ONE mandate (the person and their other mandates stay).
-- ---------------------------------------------------------------------------------------------------
create or replace function public.slate_unlink_candidate(p_candidate uuid, p_mandate uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.candidate_mandates where candidate_id = p_candidate and mandate_id = p_mandate and user_id = v_uid) then raise exception 'Not linked' using errcode = 'P0002'; end if;
  delete from public.reminders where user_id = v_uid and step_id in (select id from public.steps where candidate_id = p_candidate and mandate_id = p_mandate and user_id = v_uid);
  delete from public.steps where candidate_id = p_candidate and mandate_id = p_mandate and user_id = v_uid;
  delete from public.candidate_mandates where candidate_id = p_candidate and mandate_id = p_mandate and user_id = v_uid;
end $$;

-- ---------------------------------------------------------------------------------------------------
-- A document: a CV (candidate_files) or a job-description version (mandate_documents). Returns the storage path.
-- Deleting the CURRENT job description makes the newest remaining one current again.
-- ---------------------------------------------------------------------------------------------------
create or replace function public.slate_delete_document(p_kind text, p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_path text; v_mandate uuid; v_was_current boolean; v_kind text;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_kind = 'cv' then
    delete from public.candidate_files where id = p_id and user_id = v_uid returning path into v_path;
  elsif p_kind = 'jd' then
    delete from public.mandate_documents where id = p_id and user_id = v_uid returning path, mandate_id, is_current, kind into v_path, v_mandate, v_was_current, v_kind;
    if v_path is not null and v_was_current then
      update public.mandate_documents set is_current = true, replaced_at = null
      where id = (select id from public.mandate_documents where mandate_id = v_mandate and kind = v_kind and user_id = v_uid order by created_at desc limit 1);
    end if;
  else raise exception 'Unknown kind %', p_kind using errcode = '22023'; end if;
  if v_path is null then raise exception 'Document not found' using errcode = 'P0002'; end if;
  return v_path;
end $$;

-- ---------------------------------------------------------------------------------------------------
-- A task: the task, its sub-tasks (any depth), their completion history and per-occurrence moves.
-- (Archiving, which keeps the history, is still available in the task editor.)
-- ---------------------------------------------------------------------------------------------------
create or replace function public.slate_delete_task(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_ids uuid[]; v_done integer;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  with recursive d as (select id from public.slate_tasks where id = p_id and user_id = v_uid union all select t.id from public.slate_tasks t join d on t.parent_id = d.id where t.user_id = v_uid)
  select array_agg(id) into v_ids from d;
  if v_ids is null then raise exception 'Task not found' using errcode = 'P0002'; end if;
  delete from public.slate_done where task_id = any(v_ids) and user_id = v_uid; get diagnostics v_done = row_count;
  delete from public.slate_tasks where id = any(v_ids) and user_id = v_uid; -- per-occurrence moves go with them
  return jsonb_build_object('tasks', cardinality(v_ids), 'completions', v_done);
end $$;

-- ---------------------------------------------------------------------------------------------------
-- An agency / consultant: unlinks it from every mandate, then removes it.
-- ---------------------------------------------------------------------------------------------------
create or replace function public.slate_delete_agency(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_name text; v_n integer;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select name into v_name from public.agencies where id = p_id and user_id = v_uid;
  if not found then raise exception 'Agency not found' using errcode = 'P0002'; end if;
  delete from public.mandate_agencies where agency_id = p_id and user_id = v_uid; get diagnostics v_n = row_count;
  delete from public.agencies where id = p_id and user_id = v_uid;
  return jsonb_build_object('name', v_name, 'mandates', v_n);
end $$;

-- Only signed-in users may call these (never anonymous callers).
do $$ declare f text; begin
  foreach f in array array['slate_delete_preview(text,uuid)', 'slate_delete_candidate(uuid)', 'slate_delete_mandate(uuid,boolean)', 'slate_unlink_candidate(uuid,uuid)',
                           'slate_delete_document(text,uuid)', 'slate_delete_task(uuid)', 'slate_delete_agency(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
