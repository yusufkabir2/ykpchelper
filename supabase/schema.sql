-- YKpchelper accounts. Paste this whole file into Supabase: SQL Editor -> New query -> Run.
-- One row per user holding their saved builds and wishlist. Row Level Security means
-- each signed-in user can only ever read or change their own row.

create table if not exists public.user_data (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  saved      jsonb not null default '[]'::jsonb,
  wish       jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  constraint user_data_size check (pg_column_size(saved) + pg_column_size(wish) < 1000000)
);

alter table public.user_data enable row level security;

drop policy if exists "read own data"   on public.user_data;
drop policy if exists "insert own data" on public.user_data;
drop policy if exists "update own data" on public.user_data;
drop policy if exists "delete own data" on public.user_data;
create policy "read own data"   on public.user_data for select to authenticated using (user_id = (select auth.uid()));
create policy "insert own data" on public.user_data for insert to authenticated with check (user_id = (select auth.uid()));
create policy "update own data" on public.user_data for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete own data" on public.user_data for delete to authenticated using (user_id = (select auth.uid()));

-- Lets a signed-in user delete their own account (and, through the cascade, their data).
create or replace function public.delete_my_account()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
