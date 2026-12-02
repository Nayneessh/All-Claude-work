-- Candidate fit scores: how well a candidate's CV matches a mandate's job description.
--
-- Everything here is NEW tables; no existing table or row changes.
--   * candidate_file_text / mandate_document_text — the plain text of a stored CV / JD, read ON THE USER'S DEVICE at upload time and saved so the
--     score can be recomputed later without downloading and re-reading the file. Kept in their own tables (not columns) so the audit log,
--     which copies whole rows, never carries CV text. They disappear with their file (cascade).
--   * candidate_scores — one score per candidate per mandate: the number, the band, and the full explanation (components, five reasons,
--     approach, questions, probes) as JSON. Derived data: it can always be recomputed from the two texts.
-- The scoring itself runs in the browser (src/domain/scoring); no CV or JD text is sent to any model or outside service.

create table public.candidate_file_text (
  file_id uuid primary key references public.candidate_files(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (char_length(body) <= 200000),
  created_at timestamptz not null default now()
);
create table public.mandate_document_text (
  doc_id uuid primary key references public.mandate_documents(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null check (char_length(body) <= 200000),
  created_at timestamptz not null default now()
);
create index candidate_file_text_user_idx on public.candidate_file_text (user_id);
create index mandate_document_text_user_idx on public.mandate_document_text (user_id);

create table public.candidate_scores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  candidate_id uuid not null references public.candidates(id) on delete cascade,
  mandate_id uuid not null references public.mandates(id) on delete cascade,
  score smallint not null check (score between 0 and 100),
  band text not null check (band in ('strong', 'good', 'possible', 'weak')),
  result jsonb not null,
  engine text not null,
  /** what the score was computed from: if any of these changes, the score is out of date */
  cv_file_id uuid references public.candidate_files(id) on delete set null,
  jd_doc_id uuid references public.mandate_documents(id) on delete set null,
  inputs_key text,
  computed_at timestamptz not null default now(),
  unique (candidate_id, mandate_id)
);
create index candidate_scores_mandate_idx on public.candidate_scores (mandate_id, score desc);
create index candidate_scores_user_idx on public.candidate_scores (user_id);

do $$ declare t text; begin
  foreach t in array array['candidate_file_text', 'mandate_document_text', 'candidate_scores'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_owner', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate, references, trigger on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- A row may only point at the user's OWN candidate, mandate and files (foreign keys alone are checked without regard to ownership).
create or replace function public.slate_fit_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'candidate_scores' then
    if not exists (select 1 from public.candidates where id = new.candidate_id and user_id = new.user_id)
       or not exists (select 1 from public.mandates where id = new.mandate_id and user_id = new.user_id) then raise exception 'Not your candidate or mandate' using errcode = '42501'; end if;
  elsif tg_table_name = 'candidate_file_text' then
    if not exists (select 1 from public.candidate_files where id = new.file_id and user_id = new.user_id) then raise exception 'Not your file' using errcode = '42501'; end if;
  else
    if not exists (select 1 from public.mandate_documents where id = new.doc_id and user_id = new.user_id) then raise exception 'Not your file' using errcode = '42501'; end if;
  end if;
  return new;
end $$;
revoke all on function public.slate_fit_guard() from public, anon, authenticated;
create trigger candidate_scores_guard before insert or update of candidate_id, mandate_id, user_id on public.candidate_scores for each row execute function public.slate_fit_guard();
create trigger candidate_file_text_guard before insert or update of file_id, user_id on public.candidate_file_text for each row execute function public.slate_fit_guard();
create trigger mandate_document_text_guard before insert or update of doc_id, user_id on public.mandate_document_text for each row execute function public.slate_fit_guard();
