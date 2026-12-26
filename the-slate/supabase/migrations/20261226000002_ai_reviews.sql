-- Stored results of the AI reader (edge function `slate-ai`): one per mandate for the job-description diagnosis, and one per candidate and mandate for
-- the deep read of a CV and for the call guide. Keeping them means a result is made once (free models allow only a few requests a day) and the owner and
-- the limited-access profiles see the same thing. They are derived, so they are not audited and may be deleted at any time; they never feed the fit score,
-- the keywords or anything else that already exists. `inputs_key` says what the result was made from, so the screen can tell when it is out of date.
-- New table and one function only: nothing existing changes.
create table public.ai_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('jd', 'fit', 'call')),
  mandate_id uuid not null references public.mandates (id) on delete cascade,
  candidate_id uuid references public.candidates (id) on delete cascade,
  inputs_key text not null check (char_length(inputs_key) between 1 and 80),
  result jsonb not null,
  meta jsonb not null default '{}'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'jd' and candidate_id is null) or (kind in ('fit', 'call') and candidate_id is not null)),
  check (pg_column_size(result) <= 200000)
);
create unique index ai_reviews_one_jd on public.ai_reviews (mandate_id, kind) where candidate_id is null;
create unique index ai_reviews_one_candidate on public.ai_reviews (mandate_id, candidate_id, kind) where candidate_id is not null;
create index ai_reviews_user_idx on public.ai_reviews (user_id);
create index ai_reviews_candidate_idx on public.ai_reviews (candidate_id) where candidate_id is not null;

alter table public.ai_reviews enable row level security;
revoke all on public.ai_reviews from anon;
revoke truncate, references, trigger on public.ai_reviews from anon, authenticated;
create policy ai_reviews_owner on public.ai_reviews for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- a limited-access profile reads and adds results in the owner's workspace; it cannot delete them
create policy ai_reviews_member_read on public.ai_reviews for select to authenticated using (user_id = (select public.slate_member_owner()));
create policy ai_reviews_member_insert on public.ai_reviews for insert to authenticated with check (user_id = (select public.slate_member_owner()));
create policy ai_reviews_member_update on public.ai_reviews for update to authenticated using (user_id = (select public.slate_member_owner())) with check (user_id = (select public.slate_member_owner()));
create policy ai_reviews_member_scope_insert on public.ai_reviews as restrictive for insert to authenticated with check (user_id = (select public.slate_data_uid()));
create policy ai_reviews_member_scope_update on public.ai_reviews as restrictive for update to authenticated using (user_id = (select public.slate_data_uid())) with check (user_id = (select public.slate_data_uid()));
create policy ai_reviews_member_no_delete on public.ai_reviews as restrictive for delete to authenticated using (not (select public.slate_is_member()));
create trigger aa_member_row_owner before insert on public.ai_reviews for each row execute function public.slate_member_row_owner();

-- A result may only point at the account's OWN mandate and candidate (foreign keys alone ignore ownership).
create or replace function public.slate_ai_review_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.mandates where id = new.mandate_id and user_id = new.user_id)
     or (new.candidate_id is not null and not exists (select 1 from public.candidates where id = new.candidate_id and user_id = new.user_id)) then
    raise exception 'Not your candidate or mandate' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.slate_ai_review_guard() from public, anon, authenticated;
create trigger ai_reviews_guard before insert or update of mandate_id, candidate_id, user_id on public.ai_reviews for each row execute function public.slate_ai_review_guard();

-- Save (or replace) the stored result for one place; runs as the caller, so RLS applies.
create or replace function public.slate_save_ai_review(p_kind text, p_mandate uuid, p_candidate uuid, p_key text, p_result jsonb, p_meta jsonb default '{}'::jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_candidate is null then
    insert into public.ai_reviews (kind, mandate_id, candidate_id, inputs_key, result, meta) values (p_kind, p_mandate, null, p_key, p_result, coalesce(p_meta, '{}'::jsonb))
    on conflict (mandate_id, kind) where candidate_id is null
    do update set inputs_key = excluded.inputs_key, result = excluded.result, meta = excluded.meta, created_by = (select auth.uid()), updated_at = now() returning id into v_id;
  else
    insert into public.ai_reviews (kind, mandate_id, candidate_id, inputs_key, result, meta) values (p_kind, p_mandate, p_candidate, p_key, p_result, coalesce(p_meta, '{}'::jsonb))
    on conflict (mandate_id, candidate_id, kind) where candidate_id is not null
    do update set inputs_key = excluded.inputs_key, result = excluded.result, meta = excluded.meta, created_by = (select auth.uid()), updated_at = now() returning id into v_id;
  end if;
  return v_id;
end $$;
revoke execute on function public.slate_save_ai_review(text, uuid, uuid, text, jsonb, jsonb) from public, anon;
grant execute on function public.slate_save_ai_review(text, uuid, uuid, text, jsonb, jsonb) to authenticated, service_role;
