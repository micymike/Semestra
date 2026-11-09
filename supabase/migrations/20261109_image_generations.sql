-- Coursework visuals: user-private generated-image history (bytes live on R2).
create table if not exists public.image_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  prompt text not null,
  image_url text not null,
  size text not null default '1024x1024',
  created_at timestamptz not null default now()
);
create index if not exists idx_image_generations_user on public.image_generations(user_id, created_at desc);

alter table public.image_generations enable row level security;

drop policy if exists "image_gen_own_select" on public.image_generations;
create policy "image_gen_own_select" on public.image_generations
  for select using (auth.uid() = user_id);
drop policy if exists "image_gen_own_write" on public.image_generations;
create policy "image_gen_own_write" on public.image_generations
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
