-- What the assistant has learned about a recruiter: standing preferences, facts about how the firm works, and corrections ("always write offers at 75/25", "our notice buy-out limit is 60 days").
-- ADDITIVE: one new table. Each person has their OWN notes (the owner and a limited-access profile do not read each other's). The assistant is handed them with every request so it follows them;
-- the person can read, add and delete every note (Settings for the owner; the chat for anyone). At most 100 notes each, so the list stays something a person can read.
create table if not exists public.ai_memory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null default 'preference' check (kind in ('preference', 'fact', 'correction')),
  text text not null check (char_length(btrim(text)) between 3 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists ai_memory_user_idx on public.ai_memory (user_id, created_at desc);
alter table public.ai_memory enable row level security;
revoke all on public.ai_memory from anon, authenticated;
grant select, insert, delete on public.ai_memory to authenticated;
grant all on public.ai_memory to service_role;
drop policy if exists ai_memory_select on public.ai_memory;
create policy ai_memory_select on public.ai_memory for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists ai_memory_insert on public.ai_memory;
create policy ai_memory_insert on public.ai_memory for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists ai_memory_delete on public.ai_memory;
create policy ai_memory_delete on public.ai_memory for delete to authenticated using (user_id = (select auth.uid()));

create or replace function public.ai_memory_cap() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.ai_memory m where m.user_id = new.user_id) >= 100 then raise exception 'The assistant can keep 100 notes about you. Delete one first.'; end if;
  new.text := btrim(new.text); return new;
end $$;
drop trigger if exists ai_memory_cap on public.ai_memory;
create trigger ai_memory_cap before insert on public.ai_memory for each row execute function public.ai_memory_cap();
