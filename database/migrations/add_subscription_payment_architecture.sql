-- Semestra subscription/payment architecture.
-- The backend owns all pricing and feature decisions; these tables record state
-- and provider events without storing payment-card data or unnecessary PII.

create table if not exists public.subscription_plans (
  id text primary key,
  label text not null,
  description text not null,
  monthly_price_kes integer not null default 0 check (monthly_price_kes >= 0),
  semester_price_kes integer not null default 0 check (semester_price_kes >= 0),
  features jsonb not null default '[]'::jsonb,
  ai_daily_limits jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.subscription_plans (id, label, description, monthly_price_kes, semester_price_kes, features, ai_daily_limits)
values
  (
    'free',
    'Free',
    'Device-first studying with limited AI support.',
    0,
    0,
    '["local_notes","browse_public_notes","partner_chat","quiz_generator","flashcards"]'::jsonb,
    '{"quiz_generator":1,"flashcards":2,"ai_chat":0,"ai_transcription":0}'::jsonb
  ),
  (
    'pro',
    'Pro',
    'Cloud study workflow for active learners and study partners.',
    250,
    800,
    '["local_notes","browse_public_notes","partner_chat","cloud_sync","note_sharing","quiz_generator","flashcards","ai_transcription","pomodoro","card_view","bookmark_tags","google_meet_sessions","ai_chat"]'::jsonb,
    '{"quiz_generator":-1,"flashcards":-1,"ai_chat":100,"ai_transcription":20}'::jsonb
  ),
  (
    'premium',
    'Premium',
    'Exam-focused AI, deeper analytics, and live study tools.',
    300,
    950,
    '["local_notes","browse_public_notes","partner_chat","cloud_sync","note_sharing","quiz_generator","flashcards","ai_transcription","pomodoro","card_view","bookmark_tags","google_meet_sessions","ai_chat","mock_exam_generator","jkuat_exam_generator","ai_exam_predictor","ai_marks_written_answers","weak_topic_analysis","personalized_revision_plans","blackboard_tools","live_study_support","priority_ai_processing"]'::jsonb,
    '{"quiz_generator":-1,"flashcards":-1,"ai_chat":-1,"ai_transcription":-1}'::jsonb
  )
on conflict (id) do update set
  label = excluded.label,
  description = excluded.description,
  monthly_price_kes = excluded.monthly_price_kes,
  semester_price_kes = excluded.semester_price_kes,
  features = excluded.features,
  ai_daily_limits = excluded.ai_daily_limits,
  updated_at = now();

create table if not exists public.user_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  plan_id text not null references public.subscription_plans(id),
  billing_period text null check (billing_period in ('monthly', 'semester')),
  status text not null check (status in ('free', 'trialing', 'active', 'past_due', 'cancelled', 'expired')),
  source text not null default 'system' check (source in ('system', 'trial', 'pesapal', 'admin')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz null,
  payment_transaction_id uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_subscriptions_user_active
  on public.user_subscriptions (user_id, status, ends_at desc);

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  provider text not null default 'pesapal',
  merchant_reference text not null unique,
  order_tracking_id text null unique,
  amount_kes integer not null check (amount_kes >= 0),
  currency text not null default 'KES',
  plan_id text not null references public.subscription_plans(id),
  billing_period text not null check (billing_period in ('monthly', 'semester')),
  status text not null default 'pending' check (status in ('pending', 'completed', 'failed', 'cancelled')),
  provider_status text null,
  checkout_url text null,
  raw_callback_json jsonb null,
  processed_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payment_transactions_user_created
  on public.payment_transactions (user_id, created_at desc);

create index if not exists idx_payment_transactions_tracking
  on public.payment_transactions (order_tracking_id);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'user_subscriptions_payment_transaction_fkey'
  ) then
    alter table public.user_subscriptions
      add constraint user_subscriptions_payment_transaction_fkey
      foreign key (payment_transaction_id) references public.payment_transactions(id);
  end if;
end $$;

create unique index if not exists idx_user_subscriptions_payment_once
  on public.user_subscriptions (payment_transaction_id)
  where payment_transaction_id is not null;

create table if not exists public.trial_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  ip_hash text null,
  device_hash text null,
  user_agent_hash text null,
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  status text not null default 'active' check (status in ('active', 'expired', 'abuse_flagged')),
  abuse_flagged boolean not null default false,
  abuse_reason text null,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_trial_usage_user_once
  on public.trial_usage (user_id);

create index if not exists idx_trial_usage_fingerprints
  on public.trial_usage (device_hash, ip_hash, user_agent_hash);

create table if not exists public.feature_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  feature_key text not null,
  usage_date date not null default current_date,
  count integer not null default 0 check (count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, feature_key, usage_date)
);

create index if not exists idx_feature_usage_user_feature_date
  on public.feature_usage (user_id, feature_key, usage_date desc);

create table if not exists public.subscription_audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  event_type text not null,
  old_plan_id text null,
  new_plan_id text null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.consume_feature_usage_credit(
  p_user_id uuid,
  p_feature_key text,
  p_limit integer
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if p_limit < 0 then
    return jsonb_build_object('allowed', true, 'limit', p_limit, 'used', null, 'remaining', null);
  end if;

  insert into public.feature_usage (user_id, feature_key, usage_date, count)
  values (p_user_id, p_feature_key, current_date, 0)
  on conflict (user_id, feature_key, usage_date) do nothing;

  select count into v_count
  from public.feature_usage
  where user_id = p_user_id and feature_key = p_feature_key and usage_date = current_date
  for update;

  if v_count >= p_limit then
    return jsonb_build_object('allowed', false, 'limit', p_limit, 'used', v_count, 'remaining', 0);
  end if;

  update public.feature_usage
  set count = count + 1, updated_at = now()
  where user_id = p_user_id and feature_key = p_feature_key and usage_date = current_date
  returning count into v_count;

  return jsonb_build_object('allowed', true, 'limit', p_limit, 'used', v_count, 'remaining', greatest(p_limit - v_count, 0));
end;
$$;

create or replace function public.start_premium_trial_if_eligible(
  p_user_id uuid,
  p_ip_hash text,
  p_user_agent_hash text,
  p_device_hash text,
  p_trial_days integer default 3
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.trial_usage%rowtype;
  v_abuse_count integer;
  v_ends_at timestamptz := now() + make_interval(days => p_trial_days);
begin
  select * into v_existing from public.trial_usage where user_id = p_user_id for update;
  if found then
    return jsonb_build_object('started', false, 'reason', 'trial_already_used', 'abuse_flagged', v_existing.abuse_flagged);
  end if;

  select count(*) into v_abuse_count
  from public.trial_usage
  where (p_device_hash is not null and device_hash = p_device_hash)
     or (p_ip_hash is not null and ip_hash = p_ip_hash and p_user_agent_hash is not null and user_agent_hash = p_user_agent_hash);

  insert into public.trial_usage (
    user_id,
    ip_hash,
    device_hash,
    user_agent_hash,
    ends_at,
    status,
    abuse_flagged,
    abuse_reason
  ) values (
    p_user_id,
    p_ip_hash,
    p_device_hash,
    p_user_agent_hash,
    v_ends_at,
    case when v_abuse_count > 0 then 'abuse_flagged' else 'active' end,
    v_abuse_count > 0,
    case when v_abuse_count > 0 then 'matching_trial_fingerprint' else null end
  );

  insert into public.user_subscriptions (user_id, plan_id, billing_period, status, source, starts_at, ends_at)
  values (p_user_id, 'premium', null, 'trialing', 'trial', now(), v_ends_at);

  insert into public.subscription_audit_logs (user_id, event_type, old_plan_id, new_plan_id, metadata)
  values (
    p_user_id,
    case when v_abuse_count > 0 then 'trial_started_abuse_flagged' else 'trial_started' end,
    'free',
    'premium',
    jsonb_build_object('ends_at', v_ends_at, 'abuse_flagged', v_abuse_count > 0)
  );

  return jsonb_build_object('started', true, 'plan_id', 'premium', 'ends_at', v_ends_at, 'abuse_flagged', v_abuse_count > 0);
end;
$$;

create or replace function public.activate_subscription_from_payment(
  p_user_id uuid,
  p_plan_id text,
  p_billing_period text,
  p_payment_transaction_id uuid,
  p_provider_transaction_id text,
  p_starts_at timestamptz,
  p_ends_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old_plan text;
begin
  if p_plan_id not in ('pro', 'premium') then
    raise exception 'Invalid paid plan %', p_plan_id;
  end if;

  select plan_id into v_old_plan
  from public.user_subscriptions
  where user_id = p_user_id and status in ('active', 'trialing') and (ends_at is null or ends_at > now())
  order by created_at desc
  limit 1
  for update;

  update public.user_subscriptions
  set status = case when status = 'trialing' then 'expired' else 'cancelled' end,
      updated_at = now()
  where user_id = p_user_id and status in ('active', 'trialing');

  insert into public.user_subscriptions (
    user_id,
    plan_id,
    billing_period,
    status,
    source,
    starts_at,
    ends_at,
    payment_transaction_id
  ) values (
    p_user_id,
    p_plan_id,
    p_billing_period,
    'active',
    'pesapal',
    p_starts_at,
    p_ends_at,
    p_payment_transaction_id
  );

  insert into public.subscription_audit_logs (user_id, event_type, old_plan_id, new_plan_id, metadata)
  values (
    p_user_id,
    'subscription_activated',
    coalesce(v_old_plan, 'free'),
    p_plan_id,
    jsonb_build_object(
      'billing_period', p_billing_period,
      'payment_transaction_id', p_payment_transaction_id,
      'provider_transaction_id', p_provider_transaction_id,
      'starts_at', p_starts_at,
      'ends_at', p_ends_at
    )
  );

  return jsonb_build_object('activated', true, 'plan_id', p_plan_id, 'ends_at', p_ends_at);
end;
$$;

create or replace function public.expire_subscription_trials()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.user_subscriptions
  set status = 'expired', updated_at = now()
  where status = 'trialing' and ends_at is not null and ends_at <= now();

  get diagnostics v_count = row_count;

  update public.trial_usage
  set status = 'expired'
  where status = 'active' and ends_at <= now();

  return v_count;
end;
$$;
