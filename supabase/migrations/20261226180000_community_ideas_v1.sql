-- Raketna Community Ideas V1: text-only anonymous idea board with manual moderation.
-- Exactly three states: under_review (private initial), public (visible), declined (off board).
-- Author identity, contact details, and consent records are strictly private and excluded
-- from all public projections and direct client database access.
begin;
set local lock_timeout = '3s';

-- 1. Dedicated read-only capability role for public-safe community projections.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'padelhub_community_reader') then
    create role padelhub_community_reader nologin noinherit nobypassrls;
  end if;
end $$;
grant padelhub_community_reader to postgres with set true, inherit false;
grant usage on schema public, private to padelhub_community_reader;
grant execute on function private.active_viewer_uid() to padelhub_community_reader;

-- 2. Africa/Cairo calendar week helper: week starts Saturday at 00:00 local time (DST-safe).
create or replace function private.cairo_week_window(p_at timestamptz)
returns table (
  week_key text,
  week_starts_at timestamptz,
  next_reset_at timestamptz
)
language plpgsql
immutable
set search_path = ''
as $$
declare
  local_date date;
  days_since_sat integer;
  week_start_date date;
  next_start_date date;
begin
  local_date := (p_at at time zone 'Africa/Cairo')::date;
  -- PostgreSQL extract(dow): 0=Sun, 1=Mon, ..., 5=Fri, 6=Sat.
  -- (dow + 1) % 7 maps Sat->0, Sun->1, ..., Fri->6.
  days_since_sat := mod(extract(dow from local_date)::integer + 1, 7);
  week_start_date := local_date - days_since_sat;
  next_start_date := week_start_date + 7;

  return query select
    to_char(week_start_date, 'YYYY-MM-DD'),
    (week_start_date::timestamp at time zone 'Africa/Cairo'),
    (next_start_date::timestamp at time zone 'Africa/Cairo');
end $$;
revoke all on function private.cairo_week_window(timestamptz)
  from public, anon, authenticated, service_role;

-- 3. Private Community Ideas table (strictly 3 states; no attachments, comments, or author edits).
create table private.community_ideas (
  id uuid primary key default gen_random_uuid(),
  author_user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 10 and 1000),
  status text not null default 'under_review'
    check (status in ('under_review', 'public', 'declined')),
  consent_whatsapp_contact boolean not null default false,
  consent_social_credit boolean not null default false,
  consent_recorded_at timestamptz not null default clock_timestamp(),
  submission_week_key text not null check (submission_week_key ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  upvotes_count integer not null default 0 check (upvotes_count >= 0),
  downvotes_count integer not null default 0 check (downvotes_count >= 0),
  published_at timestamptz,
  moderated_at timestamptz,
  moderated_by uuid,
  moderation_note text check (moderation_note is null or char_length(btrim(moderation_note)) <= 500),
  removed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check (removed_at is null or status = 'declined')
);

create index community_ideas_public_feed
  on private.community_ideas(published_at desc, id desc)
  where status = 'public' and removed_at is null;
create index community_ideas_author_week
  on private.community_ideas(author_user_id, submission_week_key, created_at desc);
create index community_ideas_moderation_queue
  on private.community_ideas(status, created_at asc, id asc);

-- 4. Private Votes table (one changeable/removable up/down vote per account per idea, zero points).
create table private.community_idea_votes (
  idea_id uuid not null references private.community_ideas(id) on delete cascade,
  voter_user_id uuid not null references auth.users(id) on delete cascade,
  vote smallint not null check (vote in (-1, 1)),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (idea_id, voter_user_id)
);

create index community_idea_votes_voter
  on private.community_idea_votes(voter_user_id, idea_id);

-- 5. Forced RLS and zero direct access for API roles.
alter table private.community_ideas enable row level security;
alter table private.community_ideas force row level security;
alter table private.community_idea_votes enable row level security;
alter table private.community_idea_votes force row level security;

revoke all on private.community_ideas, private.community_idea_votes
  from public, anon, authenticated, service_role;

-- Public-safe column-level read grant ONLY (excludes author_user_id, consent_*, moderation_note, moderated_by).
grant select (id, body, status, upvotes_count, downvotes_count, published_at, created_at, removed_at)
  on private.community_ideas to padelhub_community_reader;
grant select (idea_id, voter_user_id, vote)
  on private.community_idea_votes to padelhub_community_reader;

create policy community_public_read on private.community_ideas
  for select to padelhub_community_reader
  using (status = 'public' and removed_at is null);
create policy community_ideas_manage on private.community_ideas
  to postgres using (true) with check (true);

create policy community_own_vote_read on private.community_idea_votes
  for select to padelhub_community_reader
  using (voter_user_id = (select private.active_viewer_uid()));
create policy community_votes_manage on private.community_idea_votes
  to postgres using (true) with check (true);

-- 6. Public-safe projection RPC owned by padelhub_community_reader (cannot read author or consent columns).
grant create on schema public to padelhub_community_reader;
set local role padelhub_community_reader;

create or replace function public.list_public_community_ideas(
  p_page integer default 1,
  p_limit integer default 20
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  viewer uuid := private.active_viewer_uid();
  safe_page integer := coalesce(p_page, 1);
  safe_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_total integer;
  v_items jsonb;
begin
  if safe_page < 1 or safe_page > 10000 then
    raise exception 'Invalid page' using errcode = '22023';
  end if;

  select count(*)::integer into v_total
  from private.community_ideas i
  where i.status = 'public' and i.removed_at is null;

  with paged as (
    select
      i.id,
      i.body,
      i.upvotes_count,
      i.downvotes_count,
      coalesce(i.published_at, i.created_at) as published_at,
      i.created_at,
      coalesce(v.vote, 0)::integer as viewer_vote
    from private.community_ideas i
    left join private.community_idea_votes v
      on viewer is not null and v.idea_id = i.id and v.voter_user_id = viewer
    where i.status = 'public' and i.removed_at is null
    order by coalesce(i.published_at, i.created_at) desc, i.id desc
    limit safe_limit offset ((safe_page - 1) * safe_limit)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'body', body,
    'upvotes_count', upvotes_count,
    'downvotes_count', downvotes_count,
    'published_at', published_at,
    'created_at', created_at,
    'viewer_vote', viewer_vote
  )), '[]'::jsonb)
  into v_items
  from paged;

  return jsonb_build_object(
    'total', v_total,
    'page', safe_page,
    'page_size', safe_limit,
    'items', v_items
  );
end $$;

reset role;
revoke create on schema public from padelhub_community_reader;
revoke all on function public.list_public_community_ideas(integer, integer) from public, service_role;
grant execute on function public.list_public_community_ideas(integer, integer) to anon, authenticated;

-- 7. Authenticated submission RPC (max 3 submissions per account per Africa/Cairo Saturday-start week).
create or replace function public.submit_community_idea(
  p_body text,
  p_consent_whatsapp_contact boolean default false,
  p_consent_social_credit boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  caller uuid := private.verified_auth_caller();
  clean_body text := btrim(coalesce(p_body, ''));
  now_ts timestamptz;
  win record;
  acct_status text;
  week_count integer;
  new_row private.community_ideas;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Idea submission requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  if char_length(clean_body) < 10 or char_length(clean_body) > 1000 then
    raise exception 'Idea must be between 10 and 1000 characters' using errcode = '22023';
  end if;
  if p_consent_whatsapp_contact is null or p_consent_social_credit is null then
    raise exception 'Consent flags must be explicit booleans' using errcode = '22023';
  end if;

  perform private.require_mutable_account(caller);
  perform pg_advisory_xact_lock(hashtextextended('community_idea_submit:' || caller::text, 0));

  select account_status into acct_status
  from public.seller_profiles
  where user_id = caller
  for share;
  if found and acct_status = 'suspended' then
    raise exception 'Account suspended' using errcode = '42501';
  end if;

  now_ts := clock_timestamp();
  select * into win from private.cairo_week_window(now_ts);

  select count(*)::integer into week_count
  from private.community_ideas
  where author_user_id = caller
    and submission_week_key = win.week_key;

  if week_count >= 3 then
    raise exception 'Weekly idea submission limit reached' using errcode = '54000';
  end if;

  insert into private.community_ideas (
    author_user_id,
    body,
    status,
    consent_whatsapp_contact,
    consent_social_credit,
    consent_recorded_at,
    submission_week_key,
    created_at,
    updated_at
  ) values (
    caller,
    clean_body,
    'under_review',
    p_consent_whatsapp_contact,
    p_consent_social_credit,
    now_ts,
    win.week_key,
    now_ts,
    now_ts
  )
  returning * into new_row;

  return jsonb_build_object(
    'id', new_row.id,
    'body', new_row.body,
    'status', new_row.status,
    'consent_whatsapp_contact', new_row.consent_whatsapp_contact,
    'consent_social_credit', new_row.consent_social_credit,
    'created_at', new_row.created_at,
    'submissions_this_week', week_count + 1,
    'weekly_submission_limit', 3,
    'next_submission_reset_at', win.next_reset_at
  );
end $$;

revoke all on function public.submit_community_idea(text, boolean, boolean)
  from public, anon, service_role;
grant execute on function public.submit_community_idea(text, boolean, boolean)
  to authenticated;

-- 8. Authenticated author status read RPC (authors see ONLY their own ideas).
create or replace function public.get_my_community_ideas()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  caller uuid := private.verified_auth_caller();
  win record;
  week_count integer := 0;
  v_items jsonb := '[]'::jsonb;
begin
  select * into win from private.cairo_week_window(statement_timestamp());

  select count(*)::integer into week_count
  from private.community_ideas
  where author_user_id = caller
    and submission_week_key = win.week_key;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id,
    'body', i.body,
    'status', i.status,
    'consent_whatsapp_contact', i.consent_whatsapp_contact,
    'consent_social_credit', i.consent_social_credit,
    'upvotes_count', i.upvotes_count,
    'downvotes_count', i.downvotes_count,
    'published_at', i.published_at,
    'created_at', i.created_at,
    'rewarded', false,
    'rewarded_points', 0,
    'rewarded_at', null
  ) order by i.created_at desc, i.id desc), '[]'::jsonb)
  into v_items
  from (
    select * from private.community_ideas
    where author_user_id = caller
    order by created_at desc, id desc
    limit 50
  ) i;

  return jsonb_build_object(
    'submissions_this_week', week_count,
    'weekly_submission_limit', 3,
    'next_submission_reset_at', win.next_reset_at,
    'items', v_items
  );
end $$;

revoke all on function public.get_my_community_ideas() from public, anon, service_role;
grant execute on function public.get_my_community_ideas() to authenticated;

-- 9. Authenticated up/down voting RPC (one changeable/removable vote per account per public idea, no points).
create or replace function public.vote_community_idea(
  p_idea_id uuid,
  p_vote integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  caller uuid := private.verified_auth_caller();
  acct_status text;
  idea private.community_ideas;
  now_ts timestamptz := clock_timestamp();
  v_up integer := 0;
  v_down integer := 0;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Voting requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  if p_idea_id is null or p_vote is null or p_vote not in (-1, 0, 1) then
    raise exception 'Invalid vote' using errcode = '22023';
  end if;

  perform private.require_mutable_account(caller);

  select account_status into acct_status
  from public.seller_profiles
  where user_id = caller
  for share;
  if found and acct_status = 'suspended' then
    raise exception 'Account suspended' using errcode = '42501';
  end if;

  select * into idea
  from private.community_ideas
  where id = p_idea_id
  for update;
  if not found or idea.status <> 'public' or idea.removed_at is not null then
    raise exception 'Idea not available for voting' using errcode = 'PT404';
  end if;

  if p_vote = 0 then
    delete from private.community_idea_votes
    where idea_id = p_idea_id and voter_user_id = caller;
  else
    insert into private.community_idea_votes (idea_id, voter_user_id, vote, created_at, updated_at)
    values (p_idea_id, caller, p_vote::smallint, now_ts, now_ts)
    on conflict (idea_id, voter_user_id)
    do update set vote = excluded.vote, updated_at = now_ts;
  end if;

  select
    count(*) filter (where vote = 1)::integer,
    count(*) filter (where vote = -1)::integer
  into v_up, v_down
  from private.community_idea_votes
  where idea_id = p_idea_id;

  update private.community_ideas
  set upvotes_count = v_up,
      downvotes_count = v_down,
      updated_at = now_ts
  where id = p_idea_id;

  return jsonb_build_object(
    'idea_id', p_idea_id,
    'viewer_vote', p_vote,
    'upvotes_count', v_up,
    'downvotes_count', v_down
  );
end $$;

revoke all on function public.vote_community_idea(uuid, integer) from public, anon, service_role;
grant execute on function public.vote_community_idea(uuid, integer) to authenticated;

-- 10. MFA-admin moderation queue & manual decision RPCs.
create or replace function public.admin_list_community_ideas(
  p_status text default 'under_review',
  p_page integer default 1
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  safe_status text := coalesce(nullif(btrim(p_status), ''), 'under_review');
  safe_page integer := coalesce(p_page, 1);
  v_total integer := 0;
  c_under_review integer := 0;
  c_public integer := 0;
  c_declined integer := 0;
  v_items jsonb := '[]'::jsonb;
begin
  if safe_status not in ('under_review', 'public', 'declined', 'all') then
    raise exception 'Invalid status filter' using errcode = '22023';
  end if;
  if safe_page < 1 or safe_page > 10000 then
    raise exception 'Invalid page' using errcode = '22023';
  end if;

  select
    count(*) filter (where status = 'under_review')::integer,
    count(*) filter (where status = 'public')::integer,
    count(*) filter (where status = 'declined')::integer
  into c_under_review, c_public, c_declined
  from private.community_ideas;

  v_total := case safe_status
    when 'under_review' then c_under_review
    when 'public' then c_public
    when 'declined' then c_declined
    else c_under_review + c_public + c_declined
  end;

  with paged as (
    select
      i.id,
      i.body,
      i.status,
      i.consent_whatsapp_contact,
      i.consent_social_credit,
      i.consent_recorded_at,
      i.upvotes_count,
      i.downvotes_count,
      i.published_at,
      i.moderated_at,
      i.moderation_note,
      i.removed_at,
      i.created_at,
      p.public_id as author_public_id,
      p.username as author_username,
      p.display_name as author_display_name,
      p.account_type as author_account_type,
      p.account_status as author_account_status,
      case when i.consent_whatsapp_contact then sc.whatsapp_e164 else null end as author_whatsapp_e164
    from private.community_ideas i
    left join public.seller_profiles p on p.user_id = i.author_user_id
    left join private.seller_contacts sc on sc.user_id = i.author_user_id
    where safe_status = 'all' or i.status = safe_status
    order by
      case when safe_status = 'under_review' then i.created_at end asc nulls last,
      i.created_at desc,
      i.id desc
    limit 20 offset ((safe_page - 1) * 20)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'body', body,
    'status', status,
    'consent_whatsapp_contact', consent_whatsapp_contact,
    'consent_social_credit', consent_social_credit,
    'consent_recorded_at', consent_recorded_at,
    'upvotes_count', upvotes_count,
    'downvotes_count', downvotes_count,
    'published_at', published_at,
    'moderated_at', moderated_at,
    'moderation_note', moderation_note,
    'removed_at', removed_at,
    'created_at', created_at,
    'author_public_id', author_public_id,
    'author_username', author_username,
    'author_display_name', author_display_name,
    'author_account_type', author_account_type,
    'author_account_status', author_account_status,
    'author_whatsapp_e164', author_whatsapp_e164,
    'rewarded', false,
    'rewarded_points', 0,
    'rewarded_at', null
  )), '[]'::jsonb)
  into v_items
  from paged;

  return jsonb_build_object(
    'total', v_total,
    'page', safe_page,
    'counts', jsonb_build_object(
      'under_review', c_under_review,
      'public', c_public,
      'declined', c_declined
    ),
    'items', v_items
  );
end $$;

revoke all on function public.admin_list_community_ideas(text, integer) from public, anon, service_role;
grant execute on function public.admin_list_community_ideas(text, integer) to authenticated;

create or replace function public.admin_moderate_community_idea(
  p_idea_id uuid,
  p_decision text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  actor uuid := private.admin_bulk_require_caller();
  clean_note text := nullif(btrim(coalesce(p_note, '')), '');
  idea private.community_ideas;
  now_ts timestamptz := clock_timestamp();
  next_status text;
  next_removed_at timestamptz;
  next_published_at timestamptz;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Moderation requires READ COMMITTED isolation' using errcode = '25001';
  end if;
  if p_idea_id is null or p_decision is null or p_decision not in ('publish', 'decline', 'remove') then
    raise exception 'Invalid moderation decision' using errcode = '22023';
  end if;
  if clean_note is not null and char_length(clean_note) > 500 then
    raise exception 'Moderation note too long' using errcode = '22023';
  end if;
  if p_decision = 'remove' and (clean_note is null or char_length(clean_note) < 3) then
    raise exception 'Reason required to remove content' using errcode = '22023';
  end if;

  select * into idea
  from private.community_ideas
  where id = p_idea_id
  for update;
  if not found then
    raise exception 'Idea not found' using errcode = 'PT404';
  end if;

  if p_decision = 'publish' then
    next_status := 'public';
    next_removed_at := null;
    next_published_at := coalesce(idea.published_at, now_ts);
  elsif p_decision = 'decline' then
    next_status := 'declined';
    next_removed_at := idea.removed_at;
    next_published_at := idea.published_at;
  else
    -- Remove content off the board while keeping strictly 3 states and preserving any reward grant record.
    next_status := 'declined';
    next_removed_at := now_ts;
    next_published_at := idea.published_at;
  end if;

  update private.community_ideas
  set status = next_status,
      published_at = next_published_at,
      moderated_at = now_ts,
      moderated_by = actor,
      moderation_note = coalesce(clean_note, moderation_note),
      removed_at = next_removed_at,
      updated_at = now_ts
  where id = p_idea_id;

  insert into private.audit_logs (
    actor_user_id, actor_role, action, target_type, target_id, before_state, after_state, reason
  ) values (
    actor,
    'admin',
    'community.idea.' || p_decision,
    'community_idea',
    p_idea_id::text,
    jsonb_build_object('status', idea.status, 'removed_at', idea.removed_at),
    jsonb_build_object('status', next_status, 'removed_at', next_removed_at),
    clean_note
  );

  return jsonb_build_object(
    'id', p_idea_id,
    'status', next_status,
    'published_at', next_published_at,
    'removed_at', next_removed_at,
    'moderated_at', now_ts
  );
end $$;

revoke all on function public.admin_moderate_community_idea(uuid, text, text) from public, anon, service_role;
grant execute on function public.admin_moderate_community_idea(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
