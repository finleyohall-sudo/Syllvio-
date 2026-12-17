create extension if not exists pgcrypto;

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  status text not null default 'inactive',
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.cards (
  id text primary key,
  subject_id text not null,
  topic text not null,
  question text not null,
  answer jsonb not null check (jsonb_typeof(answer) = 'array'),
  hint text not null default '',
  source_url text,
  library_rank integer not null check (library_rank > 30),
  created_at timestamptz not null default now()
);
create index if not exists cards_subject_topic_idx on public.cards(subject_id, topic, library_rank);

create table if not exists public.exam_questions (
  id text primary key,
  subject_id text not null,
  topic text not null,
  marks integer not null check (marks between 1 and 12),
  question text not null,
  marking_points jsonb not null check (jsonb_typeof(marking_points) = 'array'),
  source_url text,
  created_at timestamptz not null default now()
);
create index if not exists exam_questions_subject_topic_idx on public.exam_questions(subject_id, topic);

create table if not exists public.card_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id text not null,
  topic text not null,
  exam_board text not null,
  focus text not null,
  requested_count integer not null check (requested_count between 5 and 30),
  notes text not null default '',
  generated_cards jsonb not null default '[]'::jsonb check (jsonb_typeof(generated_cards) = 'array'),
  created_at timestamptz not null default now()
);
create index if not exists card_requests_user_created_idx on public.card_requests(user_id, created_at desc);

create table if not exists public.stripe_webhook_events (
  event_id text primary key,
  received_at timestamptz not null default now()
);

create table if not exists public.ai_usage_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('generate', 'mark')),
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_user_kind_created_idx on public.ai_usage_events(user_id, kind, created_at desc);

create or replace function public.consume_ai_quota(p_user_id uuid, p_kind text, p_daily_limit integer)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare used_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_kind, 0));
  select count(*) into used_count from public.ai_usage_events
    where user_id = p_user_id and kind = p_kind and created_at > now() - interval '24 hours';
  if used_count >= p_daily_limit then return false; end if;
  insert into public.ai_usage_events(user_id, kind) values (p_user_id, p_kind);
  return true;
end;
$$;
revoke all on function public.consume_ai_quota(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, text, integer) to service_role;

create or replace function public.has_active_subscription()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.subscriptions s
    where s.user_id = auth.uid()
      and s.status = 'active'
      and (s.current_period_end is null or s.current_period_end > now())
  );
$$;
revoke all on function public.has_active_subscription() from public;
grant execute on function public.has_active_subscription() to authenticated;

alter table public.subscriptions enable row level security;
alter table public.cards enable row level security;
alter table public.exam_questions enable row level security;
alter table public.card_requests enable row level security;
alter table public.stripe_webhook_events enable row level security;
alter table public.ai_usage_events enable row level security;

revoke all on public.subscriptions, public.cards, public.exam_questions, public.card_requests, public.stripe_webhook_events, public.ai_usage_events from anon, authenticated;
grant select on public.subscriptions, public.cards, public.exam_questions, public.card_requests to authenticated;
grant delete on public.card_requests to authenticated;

create policy "Users can read their own subscription" on public.subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Subscribers can read premium cards" on public.cards
  for select to authenticated using ((select public.has_active_subscription()));
create policy "Subscribers can read exam practice" on public.exam_questions
  for select to authenticated using ((select public.has_active_subscription()));
create policy "Users can read their own requests" on public.card_requests
  for select to authenticated using (user_id = (select auth.uid()) and (select public.has_active_subscription()));
create policy "Users can remove their own requests" on public.card_requests
  for delete to authenticated using (user_id = (select auth.uid()));

comment on table public.cards is 'Premium cards only. The first 30 cards per subject remain in the free static app.';
comment on table public.exam_questions is 'Original GCSE-style questions and guidance; visible only to active subscribers.';
comment on table public.card_requests is 'Subscriber requests and generated personal drafts. Do not enter names, school details or other personal information.';
