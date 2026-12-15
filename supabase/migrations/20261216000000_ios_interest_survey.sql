-- One claim per signed-in account; no impression row for guests.
create table private.ios_interest_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  choice text check (choice in ('yes', 'web', 'no_iphone'))
);

create table private.ios_interest_browsers (
  browser_id uuid primary key,
  choice text not null check (choice in ('yes', 'web', 'no_iphone'))
);

alter table private.ios_interest_accounts enable row level security;
alter table private.ios_interest_browsers enable row level security;
revoke all on table private.ios_interest_accounts, private.ios_interest_browsers
  from public, anon, authenticated, service_role;

create function public.claim_ios_interest_prompt(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    raise exception 'An account is required' using errcode = '22023';
  end if;

  insert into private.ios_interest_accounts (user_id)
    values (p_user_id)
    on conflict (user_id) do nothing;
  return found;
end;
$$;

create function public.record_ios_interest_response(p_user_id uuid, p_browser_id uuid, p_choice text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (p_user_id is null) = (p_browser_id is null)
      or p_choice is null or p_choice not in ('yes', 'web', 'no_iphone') then
    raise exception 'One identity and a valid choice are required' using errcode = '22023';
  end if;

  if p_user_id is not null then
    -- Concurrent updates wait and recheck choice IS NULL. Never change a recorded choice.
    update private.ios_interest_accounts
      set choice = p_choice
      where user_id = p_user_id and choice is null;
    if found then
      return true;
    end if;
    return exists (
      select 1 from private.ios_interest_accounts
      where user_id = p_user_id and choice is not null
    );
  end if;

  insert into private.ios_interest_browsers (browser_id, choice)
    values (p_browser_id, p_choice)
    on conflict (browser_id) do nothing;
  return true;
end;
$$;

create function public.get_ios_interest_totals()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'yes', count(*) filter (where choice = 'yes'),
    'web', count(*) filter (where choice = 'web'),
    'no_iphone', count(*) filter (where choice = 'no_iphone'),
    'account_responses', count(*) filter (where account_response),
    'browser_responses', count(*) filter (where not account_response)
  )
  from (
    select choice, true as account_response
      from private.ios_interest_accounts where choice is not null
    union all
    select choice, false as account_response from private.ios_interest_browsers
  ) as responses;
$$;

revoke all on function public.claim_ios_interest_prompt(uuid),
  public.record_ios_interest_response(uuid, uuid, text), public.get_ios_interest_totals()
  from public, anon, authenticated, service_role;
grant execute on function public.claim_ios_interest_prompt(uuid),
  public.record_ios_interest_response(uuid, uuid, text), public.get_ios_interest_totals()
  to service_role;
