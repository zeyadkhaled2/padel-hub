begin;
set local lock_timeout = '3s';

-- The publication trigger runs as postgres. The manifest reader is owned by
-- the review role, whose privileges postgres does not inherit on Supabase.
-- Use a temporary self-grant only if SET ROLE is not already available.
do $$
declare
  needs_role boolean := not pg_has_role('postgres', 'padelhub_review_writer', 'SET');
begin
  if has_function_privilege('postgres', 'private.review_media_manifest(uuid)', 'EXECUTE') then
    return;
  end if;
  if needs_role then
    grant padelhub_review_writer to postgres with inherit false, set true;
  end if;
  set local role padelhub_review_writer;
  grant execute on function private.review_media_manifest(uuid) to postgres;
  reset role;
  if needs_role then
    revoke padelhub_review_writer from postgres granted by postgres;
  end if;
end $$;
commit;
