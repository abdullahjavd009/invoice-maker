create extension if not exists pg_cron;

create table public.recurring_invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  frequency text not null check (frequency in ('weekly','monthly','quarterly','yearly')),
  next_run date not null,
  end_date date,
  active boolean not null default true,
  runs integer not null default 0,
  client_name text not null default '',
  currency text not null default 'USD',
  total numeric not null default 0,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index recurring_user_idx on public.recurring_invoices (user_id);
create index recurring_due_idx on public.recurring_invoices (next_run) where active;
alter table public.recurring_invoices enable row level security;
create policy "select own recurring" on public.recurring_invoices for select to authenticated using ((select auth.uid()) = user_id);
create policy "insert own recurring" on public.recurring_invoices for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "update own recurring" on public.recurring_invoices for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own recurring" on public.recurring_invoices for delete to authenticated using ((select auth.uid()) = user_id);

-- Creates one draft invoice per due schedule (catches up at most 12 missed periods each).
create or replace function public.generate_recurring_invoices()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.recurring_invoices%rowtype;
  step interval;
  made integer := 0;
  n integer;
  gap integer;
  issue date;
  new_no text;
begin
  for r in select * from public.recurring_invoices where active and next_run <= current_date for update skip locked loop
    step := case r.frequency when 'weekly' then interval '1 week' when 'monthly' then interval '1 month'
                             when 'quarterly' then interval '3 months' else interval '1 year' end;
    n := 0;
    while r.active and r.next_run <= current_date and n < 12 loop
      if r.end_date is not null and r.next_run > r.end_date then r.active := false; exit; end if;
      issue := r.next_run;
      begin
        gap := greatest(0, ((r.data->>'dueDate')::date - (r.data->>'issueDate')::date));
      exception when others then gap := 14;
      end;
      r.runs := r.runs + 1;
      new_no := coalesce(nullif(r.data->>'number',''), 'INV') || '-R' || r.runs;
      insert into public.invoices (user_id, number, client_name, currency, status, total, data)
      values (r.user_id, new_no, r.client_name, r.currency, 'draft', r.total,
        jsonb_set(jsonb_set(jsonb_set(r.data, '{number}', to_jsonb(new_no)), '{issueDate}', to_jsonb(issue::text)),
                  '{dueDate}', to_jsonb((issue + gap)::text)));
      r.next_run := (issue + step)::date;
      made := made + 1; n := n + 1;
    end loop;
    if r.end_date is not null and r.next_run > r.end_date then r.active := false; end if;
    update public.recurring_invoices set next_run = r.next_run, runs = r.runs, active = r.active where id = r.id;
  end loop;
  return made;
end $$;

revoke all on function public.generate_recurring_invoices() from public, anon, authenticated;

select cron.schedule('generate-recurring-invoices', '15 0 * * *', 'select public.generate_recurring_invoices();');
