begin;
set local lock_timeout = '3s';
alter table public.listings enable trigger zz_publish_screened_listing;
commit;
