begin;
-- The submit RPC already holds the profile, listing and media locks.
-- AFTER triggers run alphabetically. Only the exact screened revision may publish.
-- Emergency stop: ALTER TABLE public.listings DISABLE TRIGGER zz_publish_screened_listing;
set local lock_timeout = '3s';
create function private.publish_screened_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
 l public.listings := new;
 seller uuid := new.seller_id;
 p public.seller_profiles;
 settings public.platform_settings;
 counted integer;
 cap integer;
 photos integer;
 manifest jsonb;
begin
 if tg_relid <> 'public.listings'::regclass or seller is null or seller is distinct from auth.uid()
    or new.seller_deleted_at is not null or new.version is distinct from old.version + 1
    or new.submitted_at is distinct from now() then return new; end if;

 if not exists (
   select 1 from private.listing_screening_results s
   where s.listing_id = l.id and s.listing_version = l.version and s.rule_version = 2
     and s.outcome = 'clear' and cardinality(s.flags) = 0 and s.issue is null
 ) or exists (
   select 1 from private.listing_moderation_state m where m.listing_id = l.id
   and (m.last_decision = 'removed' or (m.last_decision = 'rejected'
        and m.reviewed_content_version >= l.content_version))
 ) then return new; end if;

 select * into strict settings from public.platform_settings where id;
 select * into strict p from public.seller_profiles where user_id = seller;
 manifest := private.review_media_manifest(l.id);
  if p.account_status is distinct from 'active' or p.is_public is not true or p.public_contact_consent is not true or not exists(
   select 1 from private.seller_contacts where user_id = seller and whatsapp_e164 is not null
  ) then
   raise exception 'Public active profile and explicit contact consent required' using errcode = '23514';
  end if;
  cap := coalesce(
   p.listing_limit_override,
   case when p.account_type = 'business' then settings.business_active_pending_limit else settings.individual_active_pending_limit end
  );
  select count(*) into counted from public.listings where seller_id = seller and status in ('active', 'pending');
  if cap is null or counted > cap then raise exception 'Approval exceeds current listing limit' using errcode = 'PT409'; end if;
  select count(*) into photos
  from public.listing_media m
  join public.media_assets a on a.id = m.media_id
  where m.listing_id = l.id and m.owner_id = seller and a.owner_id = seller and a.purpose = 'listing_photo' and a.status = 'ready';
  if manifest is null or photos <> jsonb_array_length(manifest) or photos < 1 or photos > 4 then
   raise exception 'Invalid reviewed photos' using errcode = '23514';
  end if;
  update public.listings
  set status = 'active', last_approved_content_version = content_version,
      approved_at = now(), published_at = coalesce(published_at, now()),
      version = version + 1, updated_at = now()
  where id = l.id and status = 'pending' and version = l.version and seller_id = seller;
  if not found then return new; end if;
 insert into private.listing_moderation_state(
  listing_id, last_decision, decision_reason, decided_by, decided_at,
  reviewed_listing_version, reviewed_content_version, reviewed_profile_version, reviewed_media_manifest
 ) values (
  l.id, 'approved', null, null, now(), l.version, l.content_version, p.version, manifest
 ) on conflict(listing_id) do update set
  last_decision = excluded.last_decision,
  decision_reason = excluded.decision_reason,
  decided_by = excluded.decided_by,
  decided_at = excluded.decided_at,
  reviewed_listing_version = excluded.reviewed_listing_version,
  reviewed_content_version = excluded.reviewed_content_version,
  reviewed_profile_version = excluded.reviewed_profile_version,
  reviewed_media_manifest = excluded.reviewed_media_manifest;

 insert into private.audit_logs(actor_user_id, actor_role, action, target_type, target_id, before_state, after_state)
 values (null, 'system', 'listing.auto_approved', 'listing', l.id::text,
   jsonb_build_object('status','pending','version',l.version),
   jsonb_build_object('status','active','version',l.version+1,'rule_version',2,
     'reviewed_content_version',l.content_version,'reviewed_profile_version',p.version,
     'reviewed_media_manifest',manifest));
 return new;
exception when others then
 -- Roll back publication and the moderation record together. Preserve the pending ad.
 begin
   update private.listing_screening_results set outcome='unavailable',issue='publication_error'
   where listing_id=new.id and listing_version=new.version and outcome='clear';
 exception when others then
   return new;
 end;
 return new;
end $$;
revoke all on function private.publish_screened_listing() from public, anon, authenticated, service_role;
create trigger zz_publish_screened_listing after update of status on public.listings
for each row when (old.status in ('draft','rejected') and new.status='pending')
execute function private.publish_screened_listing();
-- Hold activation until both web and mobile responses support active ads.
alter table public.listings disable trigger zz_publish_screened_listing;
commit;
