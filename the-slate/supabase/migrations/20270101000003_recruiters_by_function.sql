-- The owner's own recruiters are listed by a function, not by a table policy: the app decides "is this a limited-access profile?" by reading slate_members with no filter,
-- so a policy that lets the owner see those rows makes an owner with one recruiter look like that recruiter. Back to: a profile sees only its own row, nobody else sees the table.
drop policy if exists slate_members_owner_read on public.slate_members;
create or replace function public.slate_my_recruiters() returns table (user_id uuid, username text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, m.username from public.slate_members m where m.owner_id = (select auth.uid()) order by m.username;
$$;
revoke all on function public.slate_my_recruiters() from public, anon;
grant execute on function public.slate_my_recruiters() to authenticated, service_role;
