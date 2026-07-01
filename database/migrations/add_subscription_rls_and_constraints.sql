-- ============================================================
-- Adds RLS policies, constraints, and hardening for
-- subscription/payment tables.
-- Run after add_subscription_payment_architecture.sql
-- ============================================================

-- 1. Enable RLS on all subscription/payment tables
alter table public.subscription_plans       enable row level security;
alter table public.user_subscriptions       enable row level security;
alter table public.payment_transactions     enable row level security;
alter table public.trial_usage              enable row level security;
alter table public.feature_usage            enable row level security;
alter table public.subscription_audit_logs  enable row level security;

-- 2. Default-deny policies — only service_role (backend) can touch these
create policy "service_role_only_user_subscriptions"
  on public.user_subscriptions for all using (false);

create policy "service_role_only_payment_transactions"
  on public.payment_transactions for all using (false);

create policy "service_role_only_trial_usage"
  on public.trial_usage for all using (false);

create policy "service_role_only_feature_usage"
  on public.feature_usage for all using (false);

create policy "service_role_only_subscription_audit_logs"
  on public.subscription_audit_logs for all using (false);

-- subscription_plans is public metadata — anyone can read
create policy "anyone_can_read_subscription_plans"
  on public.subscription_plans for select using (true);

-- 3. Enforce at most one active subscription per user
create unique index if not exists idx_user_subscriptions_one_active
  on public.user_subscriptions (user_id)
  where status = 'active';

-- 4. Cap trial days in the RPC function (defense-in-depth)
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
  v_ends_at timestamptz;
begin
  if p_trial_days < 1 or p_trial_days > 30 then
    raise exception 'Trial days must be between 1 and 30';
  end if;

  v_ends_at := now() + make_interval(days => p_trial_days);

  select * into v_existing from public.trial_usage where user_id = p_user_id for update;
  if found then
    return jsonb_build_object('started', false, 'reason', 'trial_already_used', 'abuse_flagged', v_existing.abuse_flagged);
  end if;

  select count(*) into v_abuse_count
  from public.trial_usage
  where (p_device_hash is not null and device_hash = p_device_hash)
     or (p_ip_hash is not null and ip_hash = p_ip_hash and p_user_agent_hash is not null and user_agent_hash = p_user_agent_hash);

  insert into public.trial_usage (
    user_id, ip_hash, device_hash, user_agent_hash, ends_at, status, abuse_flagged, abuse_reason
  ) values (
    p_user_id, p_ip_hash, p_device_hash, p_user_agent_hash,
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
    'free', 'premium',
    jsonb_build_object('ends_at', v_ends_at, 'abuse_flagged', v_abuse_count > 0)
  );

  return jsonb_build_object('started', true, 'plan_id', 'premium', 'ends_at', v_ends_at, 'abuse_flagged', v_abuse_count > 0);
end;
$$;
