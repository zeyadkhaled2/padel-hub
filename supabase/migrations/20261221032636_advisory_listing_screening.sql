begin;
-- Advisory screening only. All publishing decisions remain with moderators.
set local lock_timeout = '3s';
create table private.listing_screening_results (
 listing_id uuid not null references public.listings(id) on delete cascade,
 listing_version integer not null,
 rule_version smallint not null default 2,
 outcome text not null check(outcome in ('clear','flagged','unavailable')),
 flags text[] not null default '{}',
 issue text,
 evaluated_at timestamptz not null default clock_timestamp(),
 primary key(listing_id,listing_version)
);
alter table private.listing_screening_results enable row level security;
alter table private.listing_screening_results force row level security;
revoke all on private.listing_screening_results from public,anon,authenticated,service_role;
create index listing_screen_recent_owner_idx
  on public.listings(seller_id, submitted_at desc, id)
  where submitted_at is not null;
-- Re-submission of one listing counts as another submission event.
create index listing_screen_submit_events_idx
  on private.audit_logs(actor_user_id, created_at desc)
  where target_type = 'listing' and action = 'listing.submit';
-- Only structured serious reports on which a moderator actually took action.
-- Free-text rejection/removal audit reasons are not an authoritative severity.
create index listing_screen_serious_listing_report_idx
  on private.abuse_reports(target_listing_id, resolved_at desc)
  where target_type = 'listing' and status = 'resolved_action_taken'
    and reason_code in ('spam','abuse','prohibited') and handled_by is not null;
create index listing_screen_serious_profile_report_idx
  on private.abuse_reports(target_profile_id, resolved_at desc)
  where target_type = 'profile' and status = 'resolved_action_taken'
    and reason_code in ('spam','abuse','prohibited') and handled_by is not null;

create function private.listing_screen_normalize(input text) returns text
language sql immutable set search_path='' as $$
  select lower(btrim(regexp_replace(coalesce(input,''), '[[:space:]]+', ' ', 'g')))
$$;
revoke all on function private.listing_screen_normalize(text) from public, anon, authenticated, service_role;


create function private.screen_listing_submission() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  cutoff timestamptz := new.submitted_at;
  flags text[] := '{}';
  issue text;
  low_egp integer;
  high_egp integer;
  candidate_text text;
  duplicate_hit boolean;
  prior_violation boolean;
  seller_account_type text;
  frequency integer;
  history_limit_hit boolean;
  normalized_title text;
  normalized_description text;
begin
  if tg_relid <> 'public.listings'::regclass or new.seller_id is distinct from auth.uid() or cutoff is null then
    return new;
  end if;
  begin
    case new.category
      when 'rackets' then low_egp := 200; high_egp := 75000;
      when 'balls' then low_egp := 20; high_egp := 8000;
      when 'shoes' then low_egp := 150; high_egp := 40000;
      when 'accessories' then low_egp := 15; high_egp := 30000;
      else issue := 'unsupported_category';
    end case;

    if new.offer_type in ('sale', 'both') then
      if new.price_egp is null then issue := 'missing_sale_price';
      elsif new.price_egp < low_egp or new.price_egp > high_egp then
        flags := array_append(flags, 'unrealistic_price');
      end if;
    elsif new.offer_type is distinct from 'swap' or new.price_egp is not null then
      issue := 'unsupported_offer';
    end if;

    candidate_text := concat_ws(' ', new.title, new.model, new.brand_custom, new.description, new.condition_disclosure,
      new.swap_preference, new.racket_damage_repair_disclosure, new.balls_availability_note, new.district_text);
    if candidate_text ~* '(https?://|www[.]|(^|[[:space:]/])(wa[.]me|t[.]me|bit[.]ly|tinyurl[.]com)([/[:space:]]|$)|([[:alnum:]-]+[.])+(com|net|org|eg|io|co|me)([/?#][^[:space:]]*|[[:space:][:punct:]]|$))'
    then flags := array_append(flags, 'external_link'); end if;
    if candidate_text ~* '(guaranteed profit|guaranteed returns|airdrop bonus|send (your )?otp|private key required|ربح مضمون|أرباح مضمونة|كود التحقق|ابعت رمز التحقق|ارسل رمز التحقق)'
    then flags := array_append(flags, 'suspicious_text'); end if;

    normalized_title := private.listing_screen_normalize(new.title);
    normalized_description := private.listing_screen_normalize(new.description);

    with recent as materialized (
      select l.id, l.status, l.submitted_at, l.category, l.brand_slug, l.brand_custom, l.model, l.title,
        l.description, l.condition, l.offer_type, l.price_egp, l.governorate_slug, l.zone_slug
      from public.listings l
      where l.seller_id = new.seller_id and l.id <> new.id
        and l.submitted_at >= cutoff - interval '90 days' and l.submitted_at <= cutoff
      order by l.submitted_at desc, l.id
      limit 65
    )
    select count(*) > 64,
      coalesce(bool_or(r.status in ('pending','active','reserved','sold','traded','rejected','archived')
        and r.submitted_at >= cutoff - interval '30 days'
        and r.category = new.category
        and r.brand_slug is not distinct from new.brand_slug
        and private.listing_screen_normalize(r.brand_custom) = private.listing_screen_normalize(new.brand_custom)
        and private.listing_screen_normalize(r.model) = private.listing_screen_normalize(new.model)
        and r.condition is not distinct from new.condition
        and r.offer_type is not distinct from new.offer_type
        and r.price_egp is not distinct from new.price_egp
        and r.governorate_slug is not distinct from new.governorate_slug
        and r.zone_slug is not distinct from new.zone_slug
        and private.listing_screen_normalize(r.title) = normalized_title
        and private.listing_screen_normalize(r.description) = normalized_description), false),
      coalesce(bool_or(exists (
        select 1 from private.abuse_reports a
        where a.target_type = 'listing' and a.target_listing_id = r.id
          and a.status = 'resolved_action_taken' and a.handled_by is not null
          and a.reason_code in ('spam','abuse','prohibited')
          and a.resolved_at >= cutoff - interval '90 days' and a.resolved_at <= cutoff
      )), false) into history_limit_hit, duplicate_hit, prior_violation
    from recent r;
    -- Check the current ID on resubmission, plus the profile itself (including
    -- a previous moderator suspension after reinstatement). These are indexed
    -- exact-target lookups; open/dismissed/untyped reports do not count.
    if not prior_violation then
      select exists (
        select 1 from private.abuse_reports a
        where a.target_type = 'listing' and a.target_listing_id = new.id
          and a.status = 'resolved_action_taken' and a.handled_by is not null
          and a.reason_code in ('spam','abuse','prohibited')
          and a.resolved_at >= cutoff - interval '90 days' and a.resolved_at <= cutoff
      ) or exists (
        select 1 from private.abuse_reports a
        where a.target_type = 'profile' and a.target_profile_id = new.seller_id
          and a.status = 'resolved_action_taken' and a.handled_by is not null
          and a.reason_code in ('spam','abuse','prohibited')
          and a.resolved_at >= cutoff - interval '90 days' and a.resolved_at <= cutoff
      ) into prior_violation;
    end if;

    -- Server-owned account type from the same profile that the submit RPC
    -- already locks. Business never runs this advisory event lookup.
    select p.account_type into seller_account_type
      from public.seller_profiles p where p.user_id = new.seller_id;
    if seller_account_type = 'individual' then
      select count(*) into frequency from (
        select 1 from private.audit_logs a
        where a.actor_user_id = new.seller_id and a.target_type = 'listing'
          and a.action = 'listing.submit'
          and a.created_at >= cutoff - interval '60 minutes' and a.created_at <= cutoff
        limit 4
      ) hits;
      -- The current (fifth) submit audit is written by the unchanged RPC after this trigger.
      if frequency >= 4 then flags := array_append(flags, 'submission_frequency'); end if;
    elsif seller_account_type is distinct from 'business' then
      issue := coalesce(issue, 'account_type_unavailable');
    end if;
    if duplicate_hit then flags := array_append(flags, 'duplicate_text_attributes'); end if;
    if prior_violation then flags := array_append(flags, 'recent_serious_moderation_violation'); end if;
    if history_limit_hit then issue := coalesce(issue, 'history_bound'); end if;


    insert into private.listing_screening_results(listing_id,listing_version,outcome,flags,issue)
    values(new.id,new.version,case when issue is not null then 'unavailable'
      when cardinality(flags)>0 then 'flagged' else 'clear' end,flags,issue)
    on conflict do nothing;
  exception when others then
    -- Errors may include user content. Store only an outcome code.
    begin
      insert into private.listing_screening_results(listing_id,listing_version,outcome,issue)
        values(new.id,new.version,'unavailable','screening_error') on conflict do nothing;
    exception when others then
      return new;
    end;
  end;
  return new;
end $$;
revoke all on function private.screen_listing_submission() from public,anon,authenticated,service_role;
create trigger screen_listing_submission after update of status on public.listings
  for each row when (old.status in ('draft','rejected') and new.status='pending')
  execute function private.screen_listing_submission();
commit;
