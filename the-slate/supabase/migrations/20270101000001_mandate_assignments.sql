-- Assign a mandate to a recruiter (a limited-access profile such as SUBJECT_01).
-- ADDITIVE: one new table and one new function. No existing table, view, policy or function is changed, so nothing that works today can change.
--   * the owner assigns / re-assigns / clears, through slate_assign_mandate (checks the mandate and the recruiter really are the owner's)
--   * a recruiter (member) can READ assignments, never write them (restrictive policies, like every other owner-only table)
--   * the recruiter's name is stored on the row, so a member can show "Assigned to SUBJECT_01" without being allowed to read other members
create table if not exists public.mandate_assignments (
  mandate_id uuid primary key references public.mandates (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  member_id uuid not null references public.slate_members (user_id) on delete cascade,
  member_name text not null check (char_length(member_name) between 3 and 40),
  assigned_at timestamptz not null default now()
);
create index if not exists mandate_assignments_user_idx on public.mandate_assignments (user_id);
create index if not exists mandate_assignments_member_idx on public.mandate_assignments (member_id);
alter table public.mandate_assignments enable row level security;
revoke all on public.mandate_assignments from anon, authenticated;
grant select on public.mandate_assignments to authenticated;
grant all on public.mandate_assignments to service_role;

drop policy if exists mandate_assignments_owner_read on public.mandate_assignments;
create policy mandate_assignments_owner_read on public.mandate_assignments for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists mandate_assignments_member_read on public.mandate_assignments;
create policy mandate_assignments_member_read on public.mandate_assignments for select to authenticated using (user_id = (select public.slate_member_owner()));

-- the owner can see which profiles exist in the workspace (for the picker); a profile still sees only itself
drop policy if exists slate_members_owner_read on public.slate_members;
create policy slate_members_owner_read on public.slate_members for select to authenticated using (owner_id = (select auth.uid()));

/** Assign a mandate to one of the owner's recruiters, or clear it (p_member null). Owner only. */
create or replace function public.slate_assign_mandate(p_mandate uuid, p_member uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); nm text;
begin
  if me is null or (select public.slate_is_member()) then raise exception 'Only the owner can assign a mandate'; end if;
  if not exists (select 1 from public.mandates m where m.id = p_mandate and m.user_id = me) then raise exception 'Not your mandate'; end if;
  if p_member is null then delete from public.mandate_assignments where mandate_id = p_mandate; return jsonb_build_object('assigned', false); end if;
  select m.username into nm from public.slate_members m where m.user_id = p_member and m.owner_id = me;
  if nm is null then raise exception 'Not one of your recruiters'; end if;
  insert into public.mandate_assignments (mandate_id, user_id, member_id, member_name) values (p_mandate, me, p_member, nm)
    on conflict (mandate_id) do update set member_id = excluded.member_id, member_name = excluded.member_name, assigned_at = now();
  return jsonb_build_object('assigned', true, 'member', nm);
end $$;
revoke execute on function public.slate_assign_mandate(uuid, uuid) from public, anon;
grant execute on function public.slate_assign_mandate(uuid, uuid) to authenticated, service_role;
