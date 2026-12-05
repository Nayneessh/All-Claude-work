-- The mandate form changes (5 Dec 2026): "Hiring manager level" is no longer asked for (the level at which you hire is in the mandate title) and an
-- experience range is added — "5 to 10 years". Additive only: two new empty columns, nothing existing is touched.
--   * mandates.exp_min / exp_max — years of experience wanted (either may be empty: "8+" or "up to 10"); the fit score uses them instead of guessing from the JD.
--   * v_mandate_overview — now also returns them (columns are appended, so nothing that reads the view changes).
--   * slate_save_mandate — saves them. A key that is NOT in the payload is left as it is: editing a mandate no longer blanks the old `level` value
--     (the column and its values stay; the form just stops asking), nor an experience range set elsewhere.
alter table public.mandates add column if not exists exp_min smallint, add column if not exists exp_max smallint;
alter table public.mandates add constraint mandates_exp_range check (
  (exp_min is null or exp_min between 0 and 60) and (exp_max is null or exp_max between 0 and 60) and (exp_min is null or exp_max is null or exp_max >= exp_min));

create or replace view public.v_mandate_overview with (security_invoker = true) as
select
  m.id, m.user_id, m.title, m.company_id, coalesce(co.name, m.company) as company_name, m.stakeholder, m.level, m.positions, m.location,
  m.work_mode, m.reporting_to, m.span, m.budget, m.urgency, m.confidential, m.status, m.received_on, m.started_on, m.target_close,
  m.notes, m.status_note, m.waiting_on, m.waiting_since, m.created_at, m.updated_at, m.closed_at, m.close_outcome, m.close_note, m.last_activity_at,
  coalesce(cs.total, 0)::int as candidate_total, coalesce(cs.live, 0)::int as candidate_live,
  coalesce(cs.selected, 0)::int as selected_count, coalesce(cs.offered, 0)::int as offered_count, coalesce(cs.joined, 0)::int as joined_count,
  coalesce(cs.rejected, 0)::int as rejected_count, coalesce(cs.dropped, 0)::int as dropped_count,
  coalesce(ag.names, '{}'::text[]) as consultants, coalesce(ag.shared_count, 0)::int as shared_count,
  (coalesce(st.waiting_steps, 0) + coalesce(cs.hmfb, 0) + case when m.waiting_on is not null and btrim(m.waiting_on) <> '' then 1 else 0 end)::int as waiting_count,
  coalesce(st.open_steps, 0)::int as open_steps, coalesce(st.done_steps, 0)::int as done_steps, coalesce(st.overdue_steps, 0)::int as overdue_steps,
  jd.id as jd_id, jd.file_name as jd_file_name,
  m.exp_min, m.exp_max
from public.mandates m
left join public.companies co on co.id = m.company_id
left join lateral (
  select count(*) total,
    count(*) filter (where cm.status in ('active', 'on_hold', 'selected', 'offered')) live,
    count(*) filter (where cm.status = 'selected') selected, count(*) filter (where cm.status = 'offered') offered,
    count(*) filter (where cm.status = 'joined') joined, count(*) filter (where cm.status = 'rejected') rejected,
    count(*) filter (where cm.status = 'dropped') dropped, count(*) filter (where cm.stage = 'hmfb' and cm.status = 'active') hmfb
  from public.candidate_mandates cm where cm.mandate_id = m.id) cs on true
left join lateral (
  select array_agg(a.name order by a.name) names, count(*) filter (where ma.shared_at is not null) shared_count
  from public.mandate_agencies ma join public.agencies a on a.id = ma.agency_id where ma.mandate_id = m.id) ag on true
left join lateral (
  select count(*) filter (where s.status in ('todo', 'waiting')) open_steps, count(*) filter (where s.status = 'done') done_steps,
    count(*) filter (where s.status = 'waiting') waiting_steps,
    count(*) filter (where s.status in ('todo', 'waiting') and s.due_date < (now() at time zone 'Asia/Kolkata')::date) overdue_steps
  from public.steps s where s.mandate_id = m.id) st on true
left join lateral (
  select d.id, d.file_name from public.mandate_documents d where d.mandate_id = m.id and d.kind = 'jd' and d.is_current limit 1) jd on true;

create or replace function public.slate_save_mandate(p jsonb) returns uuid language plpgsql set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid()); v_id uuid := nullif(p->>'id', '')::uuid; v_company uuid; v_name text; v_agency uuid; v_keep uuid[] := '{}';
  v_title text := btrim(coalesce(p->>'title', ''));
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if v_title = '' then raise exception 'Mandate title is required' using errcode = '23514'; end if;
  v_company := public.slate_upsert_company(p->>'company');

  if v_id is null then
    insert into public.mandates (user_id, title, company, company_id, stakeholder, level, exp_min, exp_max, positions, location, work_mode, reporting_to, span, budget, urgency, confidential,
                                 received_on, started_on, target_close, notes, waiting_on, waiting_since)
    values (v_uid, v_title, nullif(btrim(p->>'company'), ''), v_company, nullif(btrim(p->>'stakeholder'), ''), nullif(btrim(p->>'level'), ''), nullif(p->>'exp_min', '')::smallint, nullif(p->>'exp_max', '')::smallint,
            coalesce(nullif(p->>'positions', '')::int, 1), nullif(btrim(p->>'location'), ''), nullif(p->>'work_mode', ''), nullif(btrim(p->>'reporting_to'), ''),
            nullif(btrim(p->>'span'), ''), nullif(btrim(p->>'budget'), ''), coalesce(nullif(p->>'urgency', ''), 'Medium'), coalesce((p->>'confidential')::boolean, false),
            nullif(p->>'received_on', '')::date, nullif(p->>'started_on', '')::date, nullif(p->>'target_close', '')::date, nullif(btrim(p->>'notes'), ''),
            nullif(btrim(p->>'waiting_on'), ''), case when nullif(btrim(p->>'waiting_on'), '') is not null then current_date end)
    returning id into v_id;
  else
    update public.mandates set
      title = v_title, company = nullif(btrim(p->>'company'), ''), company_id = v_company, stakeholder = nullif(btrim(p->>'stakeholder'), ''),
      level = case when p ? 'level' then nullif(btrim(p->>'level'), '') else level end,
      exp_min = case when p ? 'exp_min' then nullif(p->>'exp_min', '')::smallint else exp_min end, exp_max = case when p ? 'exp_max' then nullif(p->>'exp_max', '')::smallint else exp_max end,
      positions = coalesce(nullif(p->>'positions', '')::int, 1), location = nullif(btrim(p->>'location'), ''),
      work_mode = nullif(p->>'work_mode', ''), reporting_to = nullif(btrim(p->>'reporting_to'), ''), span = nullif(btrim(p->>'span'), ''),
      budget = nullif(btrim(p->>'budget'), ''), urgency = coalesce(nullif(p->>'urgency', ''), 'Medium'), confidential = coalesce((p->>'confidential')::boolean, false),
      received_on = nullif(p->>'received_on', '')::date, started_on = nullif(p->>'started_on', '')::date, target_close = nullif(p->>'target_close', '')::date,
      notes = nullif(btrim(p->>'notes'), ''), waiting_on = nullif(btrim(p->>'waiting_on'), ''),
      waiting_since = case when nullif(btrim(p->>'waiting_on'), '') is null then null when waiting_on is distinct from nullif(btrim(p->>'waiting_on'), '') then current_date else waiting_since end
    where id = v_id;
    if not found then raise exception 'Mandate not found' using errcode = 'P0002'; end if;
  end if;

  if p ? 'consultants' and jsonb_typeof(p->'consultants') = 'array' then
    for v_name in select btrim(x) from jsonb_array_elements_text(p->'consultants') x where btrim(x) <> '' loop
      v_agency := public.slate_upsert_agency(v_name, 'consultant');
      insert into public.mandate_agencies (user_id, mandate_id, agency_id, shared_at) values (v_uid, v_id, v_agency, now())
      on conflict (mandate_id, agency_id) do nothing;
      v_keep := v_keep || v_agency;
    end loop;
    delete from public.mandate_agencies where mandate_id = v_id and not (agency_id = any (v_keep));
  end if;
  return v_id;
end $$;
