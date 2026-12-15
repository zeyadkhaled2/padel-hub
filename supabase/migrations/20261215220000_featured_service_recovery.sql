-- Manual service recovery for a verified interval when Featured was enabled
-- but delivery failed. Scheduled switch pauses are already protected.
begin;
set local lock_timeout='3s';

create table private.featured_recovery (
  campaign_id uuid not null references private.featured_campaigns(id),
  incident text not null,
  loss tstzrange not null,
  actor uuid not null,
  reason text not null,
  request_key text not null,
  replacement boolean not null,
  result jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key(campaign_id,incident),
  unique(campaign_id,request_key)
);
alter table private.featured_recovery enable row level security;
alter table private.featured_recovery force row level security;
create policy recovery_admin on private.featured_recovery to postgres using(true) with check(true);
revoke all on private.featured_recovery from public,anon,authenticated,service_role;

-- Retain only elapsed protected windows. No polling or read-time writes.
create table private.featured_protected_intervals (
  campaign_id uuid not null references private.featured_campaigns(id),
  protected_time tstzrange not null
);
create index featured_protection_history on private.featured_protected_intervals(campaign_id);
alter table private.featured_protected_intervals enable row level security;
alter table private.featured_protected_intervals force row level security;
create policy protected_admin on private.featured_protected_intervals to postgres using(true) with check(true);
revoke all on private.featured_protected_intervals from public,anon,authenticated,service_role;
create function private.record_featured_protection() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.state_changed_at < new.state_changed_at then
    insert into private.featured_protected_intervals values
      (old.id,tstzrange(old.state_changed_at,new.state_changed_at,'[)'));
  end if;
  return new;
end $$;
revoke all on function private.record_featured_protection() from public,anon,authenticated,service_role;
create trigger record_featured_protection after update on private.featured_campaigns
  for each row when (old.state in ('paused_seller','paused_platform'))
  execute function private.record_featured_protection();

-- The existing authenticated photo handler validates the returned ready manifest.
-- Never reuse another seller's media, even when an original attachment is gone.
create function public.admin_featured_previous_photo(p_listing uuid,p_asset uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  perform private.admin_bulk_require_caller();
  return (select a.ready_manifest from public.listings l join public.media_assets a
    on a.owner_id=l.seller_id and a.id=p_asset and a.status='ready' and a.purpose='listing_photo'
    where l.id=p_listing and l.seller_deleted_at is null and exists(
      select 1 from (select identity_media_ids from private.featured_campaigns
        where listing_id=p_listing order by starts_at desc,id desc limit 1) c
      where p_asset=any(c.identity_media_ids)));
end $$;
revoke all on function public.admin_featured_previous_photo(uuid,uuid) from public,anon,service_role;
grant execute on function public.admin_featured_previous_photo(uuid,uuid) to authenticated;

-- Keep the old extension calculation internal to prevent unlinked adjustments.
revoke execute on function public.admin_featured_extend_campaign(uuid,integer,text,text) from authenticated,anon,public,service_role;

create function public.admin_featured_recover(
  p_campaign_id uuid, p_start timestamp, p_hours integer, p_incident text,
  p_reason text, p_key text, p_replace boolean default false
) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  actor_id uuid := private.admin_bulk_require_caller();
  ref text := lower(btrim(p_incident));
  why text := btrim(p_reason);
  loss_start timestamptz := p_start at time zone 'Africa/Cairo';
  span tstzrange;
  prof public.seller_profiles;
  c private.featured_campaigns;
  prior private.featured_recovery;
  observed timestamptz;
  response jsonb;
  replacement_id uuid;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Requires read committed' using errcode='25001';
  end if;
  if p_start is null or not isfinite(p_start) or p_hours is null or p_hours not between 1 and 168
    or p_replace is null or coalesce(length(ref),0) not between 3 and 80
    or coalesce(length(why),0) not between 3 and 500 or coalesce(length(btrim(p_key)),0) not between 8 and 128 then
    raise exception 'Invalid incident' using errcode='22023';
  end if;
  p_key := btrim(p_key);
  span := tstzrange(loss_start,loss_start+p_hours*interval '1 hour','[)');
  select s.* into prof from public.seller_profiles s join public.listings l on l.seller_id=s.user_id
    join private.featured_campaigns f on f.listing_id=l.id where f.id=p_campaign_id for share of s;
  if not found then raise exception 'Missing owner' using errcode='PT404'; end if;
  perform 1 from private.featured_inventory_state where id for update;
  select * into strict c from private.featured_campaigns where id=p_campaign_id for update;
  observed := clock_timestamp();
  select * into prior from private.featured_recovery where campaign_id=c.id and request_key=p_key;
  if found then
    if prior.loss=span and prior.incident=ref and prior.reason=why and prior.replacement=p_replace then
      return prior.result || jsonb_build_object('idempotent_replay',true);
    end if;
    raise exception 'Conflicting retry' using errcode='PT409';
  end if;
  if prof.account_status<>'active' or exists(select from private.account_deletion_requests where user_id=prof.user_id and status='pending')
     or (c.state in ('paused_seller','paused_platform') and upper(span)>c.state_changed_at)
     or lower(span)<c.starts_at or upper(span)>least(observed,c.ends_at)
     or exists(select from private.featured_outage_windows where tstzrange(started_at,ended_at,'[)') && span)
     or exists(select from private.featured_recovery where campaign_id=c.id
         and (incident=ref or loss && span or replacement))
     or exists(select from private.featured_protected_intervals where campaign_id=c.id and protected_time && span) then
    raise exception 'Ineligible or already protected incident' using errcode='PT409';
  end if;
  if p_replace then
    if prof.account_type<>'business' or not exists(select from private.featured_live_snapshot(c,observed)
      where effective_close_reason='expired') then
      raise exception 'Only expired business campaigns qualify' using errcode='PT409';
    end if;
    insert into private.featured_credits(owner_user_id,source,duration_hours,issued_by,issue_reason)
      values(prof.user_id,'replacement',72,actor_id,why) returning id into replacement_id;
    response := jsonb_build_object('credit_id',replacement_id,'duration_hours',72);
  else
    response := public.admin_featured_extend_campaign(c.id,p_hours,why,p_key);
  end if;
  insert into private.featured_recovery(campaign_id,incident,loss,actor,reason,request_key,replacement,result)
    values(c.id,ref,span,actor_id,why,p_key,p_replace,response);
  insert into private.audit_logs(actor_user_id,actor_role,action,target_type,target_id,after_state,reason)
    values(actor_id,'admin','featured.recovery','listing',c.listing_id::text,
      response || jsonb_build_object('campaign_id',c.id,'incident',ref,'from',lower(span),'until',upper(span)),why);
  return response;
end $$;
revoke all on function public.admin_featured_recover(uuid,timestamp,integer,text,text,text,boolean) from public,anon,service_role;
grant execute on function public.admin_featured_recover(uuid,timestamp,integer,text,text,text,boolean) to authenticated;

notify pgrst,'reload schema';
commit;
