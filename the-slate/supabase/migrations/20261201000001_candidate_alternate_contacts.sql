-- Candidate: an optional second phone number and second email address; a CV can be kept before a mandate is chosen;
-- phone search that ignores spaces, dashes and country-code formatting.
--
-- Safe on live data: two NEW nullable columns (existing rows simply have no second contact), one constraint relaxed
-- (NOT NULL dropped), and two functions replaced with the same signature (so every existing grant stays in force).

alter table public.candidates
  add column if not exists phone2 text,
  add column if not exists email2 text;

-- A talent-pool-only candidate (not linked to any mandate yet) can now have a CV on file.
alter table public.candidate_files alter column mandate_id drop not null;

-- ---------------------------------------------------------------------------------------------------
-- Save (create or update) one candidate. Same as before, plus phone2 / email2.
-- ---------------------------------------------------------------------------------------------------
create or replace function public.slate_save_candidate(p jsonb) returns uuid language plpgsql set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_id uuid := nullif(p->>'id', '')::uuid; v_mandate uuid := nullif(p->>'mandate_id', '')::uuid;
        v_name text := btrim(coalesce(p->>'name', ''));
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if v_name = '' then raise exception 'Candidate name is required' using errcode = '23514'; end if;
  if v_id is null then
    insert into public.candidates (user_id, name, current_company, designation, phone, phone2, email, email2, source, current_ctc, expected_ctc, additional_benefits, notice_period,
                                   current_location, open_to_relocate, notes)
    values (v_uid, v_name, nullif(btrim(p->>'current_company'), ''), nullif(btrim(p->>'designation'), ''), nullif(btrim(p->>'phone'), ''), nullif(btrim(p->>'phone2'), ''),
            nullif(btrim(p->>'email'), ''), nullif(btrim(p->>'email2'), ''),
            nullif(btrim(p->>'source'), ''), nullif(btrim(p->>'current_ctc'), ''), nullif(btrim(p->>'expected_ctc'), ''), nullif(btrim(p->>'additional_benefits'), ''),
            nullif(btrim(p->>'notice_period'), ''), nullif(btrim(p->>'current_location'), ''), nullif(p->>'open_to_relocate', '')::boolean, nullif(btrim(p->>'notes'), ''))
    returning id into v_id;
  else
    update public.candidates set name = v_name, current_company = nullif(btrim(p->>'current_company'), ''), designation = nullif(btrim(p->>'designation'), ''),
      phone = nullif(btrim(p->>'phone'), ''), phone2 = nullif(btrim(p->>'phone2'), ''), email = nullif(btrim(p->>'email'), ''), email2 = nullif(btrim(p->>'email2'), ''),
      source = nullif(btrim(p->>'source'), ''), current_ctc = nullif(btrim(p->>'current_ctc'), ''),
      expected_ctc = nullif(btrim(p->>'expected_ctc'), ''), additional_benefits = nullif(btrim(p->>'additional_benefits'), ''), notice_period = nullif(btrim(p->>'notice_period'), ''),
      current_location = nullif(btrim(p->>'current_location'), ''), open_to_relocate = nullif(p->>'open_to_relocate', '')::boolean, notes = nullif(btrim(p->>'notes'), '')
    where id = v_id;
    if not found then raise exception 'Candidate not found' using errcode = 'P0002'; end if;
  end if;
  if v_mandate is not null then
    insert into public.candidate_mandates (user_id, candidate_id, mandate_id) values (v_uid, v_id, v_mandate) on conflict (candidate_id, mandate_id) do nothing;
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------------------------------
-- Talent-pool search. Same as before, plus:
--   * the second phone and second email are searched too;
--   * a typed number (5+ digits, any formatting) matches a stored number in any formatting — "98200 12345", "+91-9820012345" and
--     "9820012345" all find the same person. The two numbers are compared separately, never glued together.
-- ---------------------------------------------------------------------------------------------------
create or replace function public.slate_search_candidates(
  p_q text default null, p_mandate uuid default null, p_status text default null, p_stage text default null,
  p_source text default null, p_location text default null, p_limit integer default 24, p_offset integer default 0)
returns table (total bigint, candidate jsonb) language sql stable set search_path = '' as $$
  with toks as (
    select lower(btrim(t)) as t from unnest(regexp_split_to_array(coalesce(p_q, ''), '\s+')) t where btrim(t) <> ''
  ), base as (
    select c.*,
      (select coalesce(jsonb_agg(jsonb_build_object('association_id', cm.id, 'mandate_id', m.id, 'mandate_title', m.title,
          'mandate_company', coalesce(co.name, m.company), 'stage', cm.stage, 'status', cm.status, 'joining_date', cm.joining_date)
          order by cm.updated_at desc), '[]'::jsonb)
         from public.candidate_mandates cm join public.mandates m on m.id = cm.mandate_id left join public.companies co on co.id = m.company_id
        where cm.candidate_id = c.id) as assocs,
      (select lower(string_agg(coalesce(m.title, '') || ' ' || coalesce(co.name, m.company, '') || ' ' || coalesce(m.location, ''), ' '))
         from public.candidate_mandates cm join public.mandates m on m.id = cm.mandate_id left join public.companies co on co.id = m.company_id
        where cm.candidate_id = c.id) as mdoc
    from public.candidates c
  ), filtered as (
    select b.* from base b
    where not exists (
        select 1 from toks
        where position(toks.t in (b.search_doc || ' ' || lower(coalesce(b.phone2, '')) || ' ' || lower(coalesce(b.email2, '')) || ' ' || coalesce(b.mdoc, ''))) = 0
          and not (toks.t ~ '^[+0-9().-]+$' and length(regexp_replace(toks.t, '\D', '', 'g')) >= 5
                   and (position(regexp_replace(toks.t, '\D', '', 'g') in regexp_replace(coalesce(b.phone, ''), '\D', '', 'g')) > 0
                     or position(regexp_replace(toks.t, '\D', '', 'g') in regexp_replace(coalesce(b.phone2, ''), '\D', '', 'g')) > 0)))
      and (p_source is null or p_source = '' or lower(b.source) = lower(p_source))
      and (p_location is null or p_location = '' or lower(coalesce(b.current_location, '')) like '%' || lower(p_location) || '%')
      and (p_mandate is null or exists (select 1 from public.candidate_mandates x where x.candidate_id = b.id and x.mandate_id = p_mandate))
      and (p_status is null or p_status = '' or exists (select 1 from public.candidate_mandates x where x.candidate_id = b.id and x.status = p_status))
      and (p_stage is null or p_stage = '' or exists (select 1 from public.candidate_mandates x where x.candidate_id = b.id and x.stage = p_stage))
  )
  select count(*) over () as total,
    to_jsonb(f) - 'search_doc' - 'mdoc' - 'user_id' - 'status_log' - 'rounds' as candidate
  from filtered f
  order by f.created_at desc
  limit greatest(least(coalesce(p_limit, 24), 200), 1) offset greatest(coalesce(p_offset, 0), 0);
$$;
