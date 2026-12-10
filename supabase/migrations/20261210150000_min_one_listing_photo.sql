-- Lower minimum listing photos invariant from 3 to 1 (maximum stays 4) across
-- draft submission, manual admin review approval, and listing photo-count trigger,
-- while preserving 1–6 legacy compatibility for post-approval lifecycle updates.
begin;

grant padelhub_listing_guard, padelhub_listing_writer, padelhub_review_writer to postgres;

create or replace function private.check_photo_count() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
 target uuid;
 l public.listings;
 photos integer;
 legacy_approved_transition boolean := false;
begin
 if tg_table_name = 'listings' then
  target := coalesce(new.id, old.id);
  legacy_approved_transition := tg_op = 'UPDATE'
   and old.status in ('active', 'reserved', 'sold', 'traded')
   and new.status in ('active', 'reserved', 'sold', 'traded');
 else
  target := coalesce(new.listing_id, old.listing_id);
 end if;

 select * into l from public.listings where id = target;
 if found and l.status in ('pending', 'active', 'reserved', 'sold', 'traded') then
  select count(*) into photos from public.listing_media where listing_id = target;
  if legacy_approved_transition then
   if photos < 1 or photos > 6 then
    raise exception 'invalid listing photo count' using errcode = '23514';
   end if;
  elsif photos < 1 or photos > 4 then
   raise exception 'invalid listing photo count' using errcode = '23514';
  end if;
 end if;
 return null;
end $$;

create or replace function public.submit_listing(p_listing_id uuid, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_profile_caller();
  p public.seller_profiles;
  l public.listings;
  settings public.platform_settings;
  cap integer;
  counted integer;
  photos integer;
begin
  perform private.require_mutable_account(caller);
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Submission requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  select * into settings from public.platform_settings where id for share;
  if not found then raise exception 'Settings unavailable' using errcode = '55000'; end if;
  select * into p from public.seller_profiles where user_id = caller for update;
  if not found or p.account_status <> 'active' then raise exception 'Profile unavailable' using errcode = '42501'; end if;
  select * into l
  from public.listings
  where id = p_listing_id and seller_id = caller and seller_deleted_at is null
  for update;
  if not found then raise exception 'Listing unavailable' using errcode = '42501'; end if;
  if p_expected_version is distinct from l.version then raise exception 'Stale listing version' using errcode = 'PT409'; end if;
  if l.status not in ('draft', 'rejected') then raise exception 'Listing is not a draft or rejected' using errcode = 'PT409'; end if;
  if not p.is_public or not p.public_contact_consent or not exists (
    select 1 from private.seller_contacts where user_id = caller and whatsapp_e164 is not null
  ) then
    raise exception 'Public profile and explicit contact consent required' using errcode = '23514';
  end if;
  cap := coalesce(
    p.listing_limit_override,
    case when p.account_type = 'business' then settings.business_active_pending_limit else settings.individual_active_pending_limit end
  );
  select count(*) into counted
  from public.listings
  where seller_id = caller
    and seller_deleted_at is null
    and status in ('active', 'pending');
  if counted >= cap then raise exception 'Listing limit reached' using errcode = 'PT409'; end if;
  perform a.id from public.media_assets a join public.listing_media m on m.media_id = a.id where m.listing_id = l.id order by a.id for update of a;
  select count(*) into photos
  from public.listing_media m
  join public.media_assets a on a.id = m.media_id
  where m.listing_id = l.id and a.owner_id = caller and a.status = 'ready' and a.purpose = 'listing_photo';
  if photos < 1 or photos > 4 then
    raise exception 'Invalid listing photo count' using errcode = '23514';
  end if;
  update public.listings set status = 'pending', version = version + 1, submitted_at = now(), updated_at = now() where id = l.id;
  perform private.record_listing_action(caller, l.id, 'listing.submit', l.version + 1);
  return public.get_my_listing(l.id);
end $$;

create or replace function private.decide_listing(
 p_listing_id uuid,
 p_expected_listing_version integer,
 p_expected_content_version integer,
 p_expected_profile_version integer,
 p_reviewed_manifest jsonb,
 p_decision text,
 p_reason text
) returns jsonb
language plpgsql set search_path = '' as $$
declare
 caller uuid := private.verified_reviewer();
 seller uuid;
 p public.seller_profiles;
 l public.listings;
 settings public.platform_settings;
 manifest jsonb;
 photos integer;
 counted integer;
 cap integer;
 actor text;
begin
 if current_setting('transaction_isolation') <> 'read committed' then
  raise exception 'Review decisions require READ COMMITTED isolation' using errcode = '25001';
 end if;
 if p_decision not in ('approved', 'rejected') or p_decision is null then
  raise exception 'Invalid decision' using errcode = '22023';
 end if;
 if char_length(p_reason) > 1000 or (p_decision = 'rejected' and char_length(btrim(coalesce(p_reason, ''))) = 0) then
  raise exception 'Rejection reason required, at most 1000 characters' using errcode = '22023';
 end if;
 select * into settings from public.platform_settings where id for share;
 if not found then raise exception 'Settings unavailable' using errcode = '55000'; end if;
 select seller_id into seller from public.listings where id = p_listing_id;
 if not found then raise exception 'Listing unavailable' using errcode = '42501'; end if;
 select * into p from public.seller_profiles where user_id = seller for update;
 if not found then raise exception 'Profile unavailable' using errcode = '42501'; end if;
 select * into l from public.listings where id = p_listing_id for update;
 if not found then raise exception 'Listing unavailable' using errcode = '42501'; end if;
 if l.status <> 'pending'
  or l.version is distinct from p_expected_listing_version
  or l.content_version is distinct from p_expected_content_version
  or p.version is distinct from p_expected_profile_version then
  raise exception 'Stale review; reload listing and profile' using errcode = 'PT409';
 end if;
 perform a.id from public.media_assets a join public.listing_media m on m.media_id = a.id where m.listing_id = l.id order by a.id for update of a;
 manifest := private.review_media_manifest(l.id);
 if p_reviewed_manifest is distinct from manifest then
  raise exception 'Stale reviewed media manifest' using errcode = 'PT409';
 end if;
 if p_decision = 'approved' then
  if p.account_status <> 'active' or not p.is_public or not p.public_contact_consent or not exists(
   select 1 from private.seller_contacts where user_id = seller and whatsapp_e164 is not null
  ) then
   raise exception 'Public active profile and explicit contact consent required' using errcode = '23514';
  end if;
  cap := coalesce(
   p.listing_limit_override,
   case when p.account_type = 'business' then settings.business_active_pending_limit else settings.individual_active_pending_limit end
  );
  select count(*) into counted from public.listings where seller_id = seller and status in ('active', 'pending');
  if counted > cap then raise exception 'Approval exceeds current listing limit' using errcode = 'PT409'; end if;
  select count(*) into photos
  from public.listing_media m
  join public.media_assets a on a.id = m.media_id
  where m.listing_id = l.id and m.owner_id = seller and a.owner_id = seller and a.purpose = 'listing_photo' and a.status = 'ready';
  if photos <> jsonb_array_length(manifest) or photos < 1 or photos > 4 then
   raise exception 'Invalid reviewed photos' using errcode = '23514';
  end if;
  update public.listings
  set status = 'active', last_approved_content_version = content_version,
      approved_at = now(), published_at = coalesce(published_at, now()),
      version = version + 1, updated_at = now()
  where id = l.id;
 else
  update public.listings set status = 'rejected', version = version + 1, updated_at = now() where id = l.id;
 end if;
 insert into private.listing_moderation_state(
  listing_id, last_decision, decision_reason, decided_by, decided_at,
  reviewed_listing_version, reviewed_content_version, reviewed_profile_version, reviewed_media_manifest
 ) values (
  l.id, p_decision, p_reason, caller, now(), l.version, l.content_version, p.version, manifest
 ) on conflict(listing_id) do update set
  last_decision = excluded.last_decision,
  decision_reason = excluded.decision_reason,
  decided_by = excluded.decided_by,
  decided_at = excluded.decided_at,
  reviewed_listing_version = excluded.reviewed_listing_version,
  reviewed_content_version = excluded.reviewed_content_version,
  reviewed_profile_version = excluded.reviewed_profile_version,
  reviewed_media_manifest = excluded.reviewed_media_manifest;
 select role into actor from private.admin_roles where user_id = caller;
 insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, before_state, after_state, reason)
 values (
  caller, actor, 'listing.' || p_decision, 'listing', l.id::text,
  jsonb_build_object('status', l.status, 'version', l.version, 'content_version', l.content_version, 'profile_version', p.version),
  jsonb_build_object(
   'status', case when p_decision = 'approved' then 'active' else 'rejected' end,
   'version', l.version + 1,
   'reviewed_content_version', l.content_version,
   'reviewed_profile_version', p.version,
   'reviewed_media_manifest', manifest
  ),
  p_reason
 );
 return jsonb_build_object(
  'id', l.id,
  'status', case when p_decision = 'approved' then 'active' else 'rejected' end,
  'version', l.version + 1
 );
end $$;

revoke padelhub_listing_guard, padelhub_listing_writer, padelhub_review_writer from postgres;
notify pgrst, 'reload schema';

commit;
