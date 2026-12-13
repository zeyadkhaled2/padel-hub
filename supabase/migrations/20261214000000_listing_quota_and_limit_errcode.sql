-- Forward-only migration: expose effective listing_limit in get_my_profile_bundle()
-- and emit dedicated SQLSTATE 54000 (program_limit_exceeded) in submit_listing()
-- so the UI can distinguish quota exhaustion from stale-version PT409 conflicts.

begin;

grant padelhub_profile_writer, padelhub_listing_writer to postgres;

create or replace function public.get_my_profile_bundle()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := private.verified_profile_caller();
  result jsonb;
begin
  select jsonb_build_object(
    'user_id', p.user_id,
    'public_id', p.public_id,
    'username', p.username,
    'display_name', p.display_name,
    'account_type', p.account_type,
    'bio', p.bio,
    'governorate_slug', p.governorate_slug,
    'district_text', p.district_text,
    'favorite_racket', p.favorite_racket,
    'avatar_preset', p.avatar_preset,
    'likes_count', p.likes_count,
    'is_public', p.is_public,
    'account_status', p.account_status,
    'version', p.version,
    'public_contact_consent', p.public_contact_consent,
    'whatsapp_e164', c.whatsapp_e164,
    'contact_version', c.version,
    'listing_limit', coalesce(
      p.listing_limit_override,
      case
        when p.account_type = 'business' then coalesce(s.business_active_pending_limit, 20)
        else coalesce(s.individual_active_pending_limit, 5)
      end
    )
  )
  into result
  from public.seller_profiles p
  join private.seller_contacts c on c.user_id = p.user_id
  left join public.platform_settings s on s.id = true
  where p.user_id = caller;

  return result;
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
  if counted >= cap then raise exception 'Listing limit reached' using errcode = '54000'; end if;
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

revoke padelhub_profile_writer, padelhub_listing_writer from postgres;
notify pgrst, 'reload schema';

commit;
