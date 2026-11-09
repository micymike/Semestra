-- Per-user storage usage: sums vault file bytes by uploader.
-- Called with the service key from the quota endpoint (no RLS bypass issue).
create or replace function public.user_storage_bytes(p_user_id uuid)
returns bigint
language sql stable
as $$
  select coalesce(sum(file_size), 0)::bigint
  from public.files
  where uploader_id = p_user_id;
$$;

grant execute on function public.user_storage_bytes(uuid) to authenticated, service_role;
