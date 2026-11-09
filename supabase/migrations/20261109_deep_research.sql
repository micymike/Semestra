-- Deep Research reports: user-private saved research reports.
create table if not exists public.deep_research_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  topic text not null,
  depth text not null default 'standard',
  report_md text not null,
  sources jsonb not null default '[]'::jsonb,
  sub_questions text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists idx_deep_research_user on public.deep_research_reports(user_id, created_at desc);

alter table public.deep_research_reports enable row level security;

drop policy if exists "deep_research_own_select" on public.deep_research_reports;
create policy "deep_research_own_select" on public.deep_research_reports
  for select using (auth.uid() = user_id);
drop policy if exists "deep_research_own_write" on public.deep_research_reports;
create policy "deep_research_own_write" on public.deep_research_reports
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
