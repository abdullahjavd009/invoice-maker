create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  number text not null default '',
  client_name text not null default '',
  currency text not null default 'USD',
  status text not null default 'draft' check (status in ('draft','sent','paid')),
  total numeric(14,2) not null default 0,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index invoices_user_id_updated_idx on public.invoices (user_id, updated_at desc);

create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger invoices_set_updated_at before update on public.invoices
for each row execute function public.set_updated_at();

alter table public.invoices enable row level security;
create policy "select own invoices" on public.invoices for select to authenticated using ((select auth.uid()) = user_id);
create policy "insert own invoices" on public.invoices for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "update own invoices" on public.invoices for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own invoices" on public.invoices for delete to authenticated using ((select auth.uid()) = user_id);
