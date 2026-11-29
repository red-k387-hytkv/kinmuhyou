-- Run in the Supabase SQL editor for a new project.
create table public.work_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  work_date date not null,
  status text not null check (status in ('work', 'off')),
  start_time time,
  end_time time,
  break_minutes integer,
  remarks text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, work_date),
  check (
    (status = 'off' and start_time is null and end_time is null and break_minutes is null)
    or
    (status = 'work' and start_time is not null and end_time is not null
      and break_minutes is not null and break_minutes >= 0
      and end_time > start_time
      and extract(second from start_time) = 0 and extract(second from end_time) = 0
      and break_minutes * 60 <= extract(epoch from (end_time - start_time)))
  )
);

create table public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  customer_name text not null default '',
  project_name text not null default '',
  work_location text not null default '',
  worker_name text not null default '',
  default_start_time time not null default '09:00',
  default_end_time time not null default '17:30',
  default_break_minutes integer not null default 60,
  monthly_target_minutes integer not null default 8400,
  updated_at timestamptz not null default now(),
  check (default_end_time > default_start_time
    and extract(second from default_start_time) = 0 and extract(second from default_end_time) = 0
    and default_break_minutes >= 0
    and default_break_minutes * 60 <= extract(epoch from (default_end_time - default_start_time))),
  check (monthly_target_minutes >= 0)
);

create table public.monthly_settings (
  user_id uuid not null references auth.users(id) on delete cascade,
  target_month date not null check (extract(day from target_month) = 1),
  remarks text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, target_month)
);

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger work_records_updated before update on public.work_records
for each row execute function public.set_updated_at();
create trigger user_settings_updated before update on public.user_settings
for each row execute function public.set_updated_at();
create trigger monthly_settings_updated before update on public.monthly_settings
for each row execute function public.set_updated_at();

alter table public.work_records enable row level security;
alter table public.user_settings enable row level security;
alter table public.monthly_settings enable row level security;

create policy "own records" on public.work_records for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own settings" on public.user_settings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own monthly settings" on public.monthly_settings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.work_records, public.user_settings, public.monthly_settings to authenticated;
