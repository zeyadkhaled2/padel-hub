-- Streamline seller listing boilerplate:
-- 1. Default new listing drafts to offer_type = 'sale'.
-- 2. Make description optional across all categories.
-- 3. Require condition_disclosure only when condition = 'used' (new items require no wear/damage disclosures).
-- 4. Drop separate required racket_damage_repair_disclosure from listing_complete (single disclosure field when used; legacy values preserved).

begin;

alter table public.listings
  alter column offer_type set default 'sale';

alter table public.listings
  drop constraint listing_complete;

alter table public.listings
  add constraint listing_complete
  check (
    status in ('draft', 'rejected', 'archived', 'removed')
    or (
      char_length(btrim(coalesce(title, ''))) >= 3
      and (category = 'accessories' or char_length(btrim(coalesce(model, ''))) >= 1)
      and (description is null or char_length(btrim(description)) >= 1)
      and governorate_slug is not null
      and brand_slug is not null
      and condition is not null
      and (condition = 'new' or char_length(btrim(coalesce(condition_disclosure, ''))) >= 3)
      and offer_type is not null
      and (brand_slug <> 'other' or brand_custom is not null)
      and (offer_type not in ('sale', 'both') or price_egp is not null)
      and (offer_type not in ('swap', 'both') or char_length(btrim(coalesce(swap_preference, ''))) >= 3)
      and (category <> 'balls' or char_length(btrim(coalesce(balls_quantity_packaging, ''))) >= 2)
    )
  );

notify pgrst, 'reload schema';

commit;
