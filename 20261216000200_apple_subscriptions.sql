create table if not exists public.apple_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'inactive' check (status in ('active', 'inactive')),
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.apple_subscriptions enable row level security;
revoke all on public.apple_subscriptions from anon, authenticated;
grant select on public.apple_subscriptions to authenticated;
create policy "Users can read their Apple subscription" on public.apple_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.has_active_subscription()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.subscriptions s
    where s.user_id = auth.uid() and s.status = 'active'
      and s.current_period_end > now()
  ) or exists (
    select 1 from public.apple_subscriptions a
    where a.user_id = auth.uid() and a.status = 'active' and a.current_period_end > now()
  );
$$;
revoke all on function public.has_active_subscription() from public;
grant execute on function public.has_active_subscription() to authenticated;
