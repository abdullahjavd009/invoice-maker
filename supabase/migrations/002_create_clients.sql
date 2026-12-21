create table public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null default '',
  email text not null default '',
  phone text not null default '',
  address text not null default '',
  created_at timestamptz not null default now()
);
create index clients_user_id_idx on public.clients (user_id, name);
alter table public.clients enable row level security;
create policy "select own clients" on public.clients for select to authenticated using ((select auth.uid()) = user_id);
create policy "insert own clients" on public.clients for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "update own clients" on public.clients for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own clients" on public.clients for delete to authenticated using ((select auth.uid()) = user_id);
