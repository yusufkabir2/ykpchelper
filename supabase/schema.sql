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

-- ---------- Usernames (added 13 Dec 2026) ----------
-- Public-facing name, unique (case-insensitive), 3-20 lowercase letters, numbers or underscores.
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  username   text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "read own profile"   on public.profiles;
drop policy if exists "insert own profile" on public.profiles;
drop policy if exists "update own profile" on public.profiles;
create policy "read own profile"   on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "insert own profile" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "update own profile" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.user_data to authenticated;

-- Create the profile from the username given at sign-up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.raw_user_meta_data ? 'username' then
    insert into public.profiles (id, username) values (new.id, lower(new.raw_user_meta_data ->> 'username'));
  end if;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Lets the sign-up form say "that username is taken" before submitting.
create or replace function public.username_available(name text)
returns boolean language sql security definer set search_path = '' stable as $$
  select not exists (select 1 from public.profiles where username = lower(name));
$$;
grant execute on function public.username_available(text) to anon, authenticated;
