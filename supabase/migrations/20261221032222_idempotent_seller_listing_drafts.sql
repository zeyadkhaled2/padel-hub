-- A request belongs to one seller and cannot be retargeted after it resolves.
-- Keep a tombstone when the listing is deleted (the seller can never replay it into a new draft).
begin;

create table private.listing_draft_requests (
  seller_id uuid not null references public.seller_profiles(user_id) on delete cascade,
  request_id uuid not null,
  category text not null check (category in ('rackets', 'balls', 'shoes', 'accessories')),
  listing_id uuid references public.listings(id) on delete set null,
  primary key (seller_id, request_id)
);
create index listing_draft_requests_listing_idx on private.listing_draft_requests(listing_id);
alter table private.listing_draft_requests enable row level security;
alter table private.listing_draft_requests force row level security;
revoke all on private.listing_draft_requests from public, anon, authenticated, service_role;
grant select, insert on private.listing_draft_requests to padelhub_listing_writer;
create policy listing_draft_requests_read on private.listing_draft_requests
  for select to padelhub_listing_writer using (seller_id = (select private.auth_uid()));
create policy listing_draft_requests_create on private.listing_draft_requests
  for insert to padelhub_listing_writer with check (seller_id = (select private.auth_uid()));

create function public.create_listing_draft_idempotent(
  p_category text, p_request_id uuid, p_allow_create boolean
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := private.verified_profile_caller();
  prior private.listing_draft_requests;
  result jsonb;
begin
  if p_request_id is null or p_allow_create is null or p_category is null
      or p_category not in ('rackets', 'balls', 'shoes', 'accessories') then
    raise exception 'Invalid draft creation request' using errcode = '22023';
  end if;
  perform private.require_mutable_account(caller);
  -- Use the existing seller lock so simultaneous creation attempts serialize.
  perform 1 from public.seller_profiles
    where user_id = caller and account_status = 'active' for update;
  if not found then
    raise exception 'Profile unavailable' using errcode = '42501';
  end if;

  select * into prior from private.listing_draft_requests
    where seller_id = caller and request_id = p_request_id;
  if found then
    if prior.category <> p_category or prior.listing_id is null then
      raise exception 'Draft creation request cannot be reused' using errcode = 'PT409';
    end if;
    result := public.get_my_listing(prior.listing_id);
    if result is null or (result ->> 'status') is distinct from 'draft' then
      raise exception 'Original draft is no longer editable' using errcode = 'PT409';
    end if;
    return result;
  end if;
  if not p_allow_create then
    return null;
  end if;

  -- Delegate all creation, status defaults, ownership, and auditing to the existing RPC.
  -- The mapping and the listing commit in the same transaction or neither does.
  result := public.create_listing_draft(p_category);
  insert into private.listing_draft_requests(seller_id, request_id, category, listing_id)
    values(caller, p_request_id, p_category, (result ->> 'id')::uuid);
  return result;
end $$;
revoke all on function public.create_listing_draft_idempotent(text, uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.create_listing_draft_idempotent(text, uuid, boolean) to authenticated;
-- Existing membership and effective schema capabilities are deployment state.
-- Do not revoke a grant that was in place before this migration.
do $bootstrap$
declare
  actor name := current_user;
  add_membership boolean := not pg_catalog.pg_has_role(
    current_user, 'padelhub_listing_writer', 'SET'
  );
  add_schema_create boolean := not pg_catalog.has_schema_privilege(
    'padelhub_listing_writer', 'public', 'CREATE'
  );
begin
  if add_membership then
    if exists (
      select 1 from pg_catalog.pg_auth_members
        where roleid = 'padelhub_listing_writer'::regrole
          and member = actor::regrole
          and grantor = actor::regrole
    ) then
      raise exception 'Existing migration actor SET grant requires manual review'
        using errcode = '55000';
    end if;
    execute pg_catalog.format(
      'grant padelhub_listing_writer to %I with inherit false, set true granted by current_user',
      actor
    );
  end if;
  if add_schema_create then
    grant create on schema public to padelhub_listing_writer;
  end if;

  alter function public.create_listing_draft_idempotent(text, uuid, boolean)
    owner to padelhub_listing_writer;

  if add_schema_create then
    revoke create on schema public from padelhub_listing_writer;
  end if;
  if add_membership then
    execute pg_catalog.format(
      'revoke padelhub_listing_writer from %I granted by current_user',
      actor
    );
  end if;
end $bootstrap$;
notify pgrst, 'reload schema';
commit;
