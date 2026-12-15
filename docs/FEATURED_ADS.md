# Raketna Featured ads pilot

Implemented locally against main 9bb09d2 on 15 December 2026. The pilot defaults to off. No live campaigns, payments, impression collection or production deployment.

## Rollout

1. Check the target migration history and backup, then apply `supabase/migrations/20261215130000_featured_pilot.sql` after the bulk import migration. No existing listings need a backfill.
2. Set server-only `FEATURED_ADS_ENABLED=1` and redeploy. Verify the ordinary homepage first. With no grants, ordering stays chronological.
3. An MFA-verified admin opens an approved, publicly visible listing in Admin → Listings and chooses three or seven days. Use End boost to revoke. Admin → Settings offers 5, 10, 15, 30 or 60 minutes. Check that at least six ads match the desired surface before granting a boost.
4. To return to ordinary search, set the flag to 0 and redeploy. This hides the controls and row. Existing campaign clocks continue, so revoke first if the grants should end permanently.

The server reads a ranked page in one RPC. The first `featured_count` entries are promoted. Pagination passes a server timestamp valid for 30 minutes. Stale timestamps use the current turn. If the RPC fails, ordinary search takes over. The same compact cover card is used in both layouts. The research below includes future options for paid campaigns and analytics.

## Pause policy and lifecycle (Phase 1 hardened)

Each campaign tracks explicit millisecond balances (`remaining_ms` and `seller_pause_remaining_ms`, starting at 168 hours = 604,800,000 ms) settled strictly against database timestamps (`clock_timestamp()` / `statement_timestamp()`).

- **Seller-controlled pauses** consume the cumulative 168-hour allowance per campaign: `archived`, `draft`, `rejected` (awaiting corrections), `reserved`, private seller profile (`is_public = false` or `account_status = 'hidden'`), disabled public contact consent (`public_contact_consent = false`), and missing/empty WhatsApp contact (`whatsapp_e164`). Moving across seller-controlled states never resets or double-counts the allowance. Once the 168-hour allowance is exhausted, remaining promotion time counts down while the ad stays hidden.
- **Platform-controlled pauses** freeze **both** the promotion timer and the remaining seller-controlled pause allowance, even after the 168-hour seller allowance has been exhausted:
  - Pending admin approval or pending admin review after an edit (`pending_review`). While genuinely `pending`, `pending_review` takes priority over overlapping seller-controlled reasons. When rejected, the campaign switches to seller-controlled pause; when approved (for normal edits), it auto-resumes if all other eligibility checks pass.
  - Temporary marketplace-wide inventory drop below 6 publicly visible active ads (`insufficient_inventory`).
- **Lightweight inventory floor & trade-offs**: Before activation, `admin_featured_state` and `admin_featured_change` check bounded (`LIMIT 18` / `LIMIT 6`) visible active counts for both the homepage and the listing's category. Activation is blocked when neither surface has at least 6 matching ads; if the category has fewer than 6 while the homepage has 6+, the admin UI shows a homepage-only eligibility notice. After activation, triggers consult a single-row boundary tracker (`private.featured_inventory_state`) and only update campaigns when the marketplace-wide count crosses the `5 ↔ 6` boundary (zero campaign writes on normal listing activity, no scheduled jobs, no polling). Trade-off: because `category_count <= homepage_count` always, post-activation inventory protection triggers only when no qualifying surface exists (homepage `< 6`); a campaign whose category dips below 6 while the homepage remains `>= 6` keeps rotating on the homepage. Losing a rotation turn never pauses a campaign.
- **Product replacement abuse prevention**: Campaign activation snapshots `category`, `brand_slug`, `brand_custom`, and `model`. Normal edits (price, description, condition, photos, location) auto-resume on approval. Changes to category, brand, or model are flagged in the existing Admin listing review UI (previous vs. proposed product identity) and require an explicit admin decision (`admin_approve_listing_featured`: keep boost vs. end boost as `identity_replaced`). Plain `admin_approve_listing` without explicit confirmation holds the boost in `identity_change_unconfirmed` instead of auto-resuming.
- **Terminal events & Phase 2 preservation**: `sold`, `traded`, `deleted`, `removed`, `suspended`, manual admin `revoked`, natural `expired`, and `identity_replaced` permanently close the campaign and never revive. `sold` and `traded` preserve `transferable = true`, `preserved_remaining_ms`, and `original_ends_at` for Phase 2 one-time transfers; all other terminal reasons set `transferable = false`. Campaign history rows are never deleted and `listings.published_at` is never modified.
- **My Ads & Admin controls**: My Ads (`/account/listings`) displays owner-only localized states (EN/AR) with remaining promotion time, remaining pause protection, and Cairo timestamps on page load (no polling). MFA-verified admins can inspect full campaign state, remaining balances, pause reason, inventory notices, multi-campaign shared-slot warnings, product identity diffs, and revoke running or paused campaigns; all admin actions write to `private.audit_logs`.

## Phase 1 assumptions for review

1. **Inventory pause granularity**: Because every visible listing in a category is also counted on the homepage (`category_count <= homepage_count`), post-activation `insufficient_inventory` protection triggers only when the homepage drops below 6 visible active ads (no qualifying surface remains). If a listing's specific category drops below 6 while the homepage remains `>= 6`, the campaign continues rotating on the homepage rather than pausing.
2. **Product identity fields**: Substantial product identity changes are defined as normalized changes to `category`, `brand_slug`, `brand_custom`, or `model`. Edits to `title`, `price_egp`, `description`, `condition`, photos, and location are treated as normal edits and auto-resume upon approval.
3. **Closed status display on My Ads**: `my_featured_boosts()` surfaces the latest campaign per non-deleted listing so sellers see **Boost expired** and **Boost cancelled** (`revoked`, `identity_replaced`, `removed`, `suspended`). Completed `sold` and `traded` listings omit the cancelled/expired pill so they remain clean until Phase 2 transfer UI is introduced.

## Database operating switch, outage recovery & Agent B handoff (A01–A10)

### Migration order (all local / unapplied)
1. `20261215130000_featured_pilot.sql` (Phase 1 core campaigns, intervals, browse RPC)
2. `20261215180000_featured_credits_and_transfers.sql` (Phase 2 credits, redemption, transfers, extensions)
3. `20261215200000_featured_hardening_a.sql` (Agent A: DB runtime switch, outage windows, serialized inventory sync, moderation/media triggers, transfer invalidation, post-lock timestamps, business eligibility, A10 review evidence RPC)
4. `20261215210000_featured_credits_hardening.sql` (Agent B: Cairo calendar bounds, Starter→Pro upgrade delta, normalized idempotency, unbounded aggregates, integrated with Agent A runtime/inventory/business hooks)
5. `20261215220000_featured_service_recovery.sql` (incident records, protected intervals and restricted previous-photo access)

### Database-enforced operating switch & rollout ordering (A06 & A09)
- **Authoritative switch**: `private.featured_runtime_state.is_enabled` starts `false` by default and is toggled only by MFA-verified admins via `public.admin_featured_set_enabled(p_enabled boolean, p_reason text, p_expected_revision bigint default null)`. Admin settings sends the revision read from the database. An old page cannot reverse a later incident. If the state already matches, the request has no effect. A deliberate two-argument operator call acts on the current state.
- **Rollout order**: (1) Apply migrations with `FEATURED_ADS_ENABLED=0` and `is_enabled=false`. (2) Deploy app with `FEATURED_ADS_ENABLED=1` while DB remains `is_enabled=false` (browse stays organic, direct RPCs fail closed with `PT503`). (3) Enable DB via `admin_featured_set_enabled(true, '...')`.
- **Emergency shutdown**: Call `admin_featured_set_enabled(false, '<reason>')` FIRST (authoritative across all clients and direct RPCs). This opens a `private.featured_outage_windows` row, freezes running and seller-paused campaigns as `paused_platform / platform_disabled`, freezes pending `transfer_deadline`s via `outage_paused_at`, suppresses Featured winners in `browse_featured_listings` (organic order preserved), and blocks activation/redemption/transfer with `PT503` while keeping revocation, moderation, and audit working. Optionally set `FEATURED_ADS_ENABLED=0` to hide UI controls.
- **Recovery**: Call `admin_featured_set_enabled(true, '<reason>')`. This closes the outage window, extends frozen `transfer_deadline`s once by the exact elapsed outage duration (`outage_extended_ms`), reconciles inventory, and resumes eligible `platform_disabled` campaigns. Repeat toggles are idempotent no-ops (no double compensation, no resurrection of expired/closed grants).
- **Serving outage while DB remains enabled**: If the Next.js/Vercel layer fails while `is_enabled=true`, running clocks continue until an admin calls `admin_featured_set_enabled(false, ...)` or compensates affected campaigns manually through the incident form on the seller page.

### Canonical lock ordering (Agent B contract)
Every mutating Featured RPC and trigger MUST acquire locks strictly in this order to prevent deadlocks:
`auth.users` (`require_mutable_account`) → `platform_settings` (`FOR SHARE`) → `seller_profiles` (`ORDER BY user_id`) → `listings` (`ORDER BY id`) → `featured_credits` (`ORDER BY id`) → `featured_inventory_state` (`id=true FOR UPDATE`) → `featured_runtime_state` (`id=true FOR UPDATE`) → `featured_campaigns` (`ORDER BY listing_id, id`).
Always enforce `transaction_isolation = 'read committed'` (`25001`) and sample `clock_timestamp()` **after** acquiring all locks.

### Key interfaces for Agent B
- `public.admin_featured_set_enabled(p_enabled boolean, p_reason text) -> jsonb` (`{ is_enabled, active_outage_id, changed, affected_campaigns, affected_transfers }`)
- `public.admin_featured_review_evidence(p_listing_id uuid) -> jsonb` (MFA-admin only; returns `previous_approved` with `media_ids`, `last_moderation` with `reviewed_media_ids`, `proposed` with `media_ids`, `cycles_90d`, `resubmissions_30d`, `related_accounts_by_contact` public handles only, `unavailable_signals: ['ip_address', 'device_fingerprint', 'payment_method']`)
- Status/error codes: `PT503` (`Featured Ads are currently disabled`), `PT409` (conflicts, expired, ineligible source/business, insufficient inventory), `42501` (unauthorized, non-business transfer, moderator, recovery session), `25001` (fixed-snapshot isolation rejected).
- Safe local test commands (disposable DB + run-scoped roles, never touches shared roles):
  - `node scripts/test-featured-hardening-a.mjs`
  - `node scripts/test-featured-phase2-db.mjs`

## What buyers see

One set of up to three clearly marked listings leads the first page. The homepage draws from all eligible categories. Choosing Rackets narrows that same placement to rackets. A listing earns a turn among other eligible sellers. It keeps its real publication date.

| Surface | First page | Following pages |
| --- | --- | --- |
| Feed | Compact row of up to three cards under the toolbar. On mobile show two and a hint of the third, with horizontal scroll. The first ordinary post follows immediately. | Regular posts |
| Grid | The shared Featured row spans the grid. On mobile the row scrolls horizontally. | Regular grid |
| Explicit price order | Strict numeric order. No reserved positions. | Same |
| Free-text search | Organic only for the pilot. Revisit after measuring query relevance. | Same |
| Saved, seller profiles, related gear | No reserved positions. | Same |

Use the existing Indigo Fade, a small star with **Featured** / **مميّز**, and a short explanation accessible to keyboard and screen reader users. Suggested Arabic copy for paid placements is «إعلان مدفوع بيظهر بالتناوب مع إعلانات بتناسب بحثك». For free pilot placements say «إعلان مميّز بيظهر بالتناوب». A boost conveys no authenticity or condition guarantee. Preserve standard details, hearts and WhatsApp checks. No auto-sliding while the user reads. Support swiping, keyboard navigation and RTL. Never nest a swipe gallery inside the horizontal row. Use only the cover image there.

## Why this size

At review, the public search returned 36 eligible ads from 28 sellers. There were 34 rackets and 2 pairs of shoes. A full sponsored shoe row would crowd out the whole category.

| Matching ads | Maximum Featured positions |
| --- | --- |
| 0–5 | 0 |
| 6–11 | 1 |
| 12–17 | 2 |
| 18+ | 3 |

Use the smaller of this cap and the number of distinct eligible sellers. Collapse empty space. Flag categories below six listings before credit redemption and offer a waitlist. Do not charge for a placement with no eligible surface. If a small category has a qualifying homepage boost, it may still appear on the all-gear homepage. Explain this before activation.

## Evidence behind the design

- [Dubizzle Egypt's feature guide](https://help.dubizzle.com.eg/hc/en-us/articles/4405885484431-Refresh-Featured-ads) distinguishes periodic refresh from rotation. Its [response guide](https://help.dubizzle.com.eg/hc/en-us/articles/4405540214543-How-to-get-more-responses-to-my-ad) describes four leading slots while the first guide describes six. Adopt the rotation principle. Raketna's own plans describe three to four.
- [Gumtree](https://help.gumtree.com/articles/Generic/What-are-features?at=What+are+features%3F&c=All) separates category Featured placements, homepage Spotlight and bumps. Include homepage rotation with the category boost during the pilot. Consider a separate product only after proving demand.
- [Etsy search](https://www.etsy.com/seller-handbook/article/how-etsy-search-works/375461474487) separates advertising from ordinary ranking. [Etsy Ads reporting](https://help.etsy.com/hc/en-us/articles/360034223613-How-to-Review-the-Performance-of-Your-Etsy-Ads) provides a useful model for showing sellers what was actually delivered.

## Rotation and pagination

Use the server clock and ten-minute UTC windows to start. A new visit gets the current window. The same set stays fixed through Feed/Grid switching, scrolling, detail return and pagination. A client-side timer never reorders visible cards.

1. Apply all browse predicates before considering promotions. Require active status, no seller deletion, current approval, the existing private.market_visible check, eligible seller and matching filters including zone, budget, condition, shoe size and swap eligibility. The active boost must match the approved listing content version.
2. Build the ordinary order using published_at descending and ID as a stable tie-breaker. Compute total from this set once. Include the whole result set in selection so a listing ranked 31 can win a turn.
3. Group matching campaigns by seller. Order sellers by a stable internal hash and ID. Choose consecutive sellers on a ring starting at floor(server_epoch_seconds / 600) modulo seller count. When the ring completes a turn, advance each seller to their next campaign ordered by start time and ID. Cap one winner per seller. A second campaign from the same shop rotates within its allowance. Show a warning before concurrent activation. This policy shares seller turns and does not guarantee each individual ad equal views.
4. Put the chosen IDs first in slot order and then the remaining organic IDs in their original order. Slice into pages of 24 **after** ranking. Three winners leave 21 ordinary ads on page one. With 36 matches, page two still has 12. Never repeat a winner in the ordinary list in the same snapshot. Boosted ads that did not win can still rank organically without a Featured label.
5. Carry the page-one rotation window in pagination links, validate it server-side, allow only recent nonfuture windows (suggested 30 minutes), and drop it on filter changes. Use the original eligibility time for new campaign starts and verify current eligibility again for expirations and withdrawals. Back uses existing marketplace scroll restoration. If inventory changes mid-session, safety takes priority over identical paging. Refresh an expired window from page one. Hard snapshot consistency under concurrent inventory changes would require a saved list of IDs or a cursor and is outside this pilot.

The included standalone demo uses 30 synthetic listings. In a stable pool of eight sellers across 96 windows, all eight received 12 turns in each of three positions. Traffic concentration and mobile swiping can produce unequal actual exposure. Compare measured impressions by position and seller before offering guarantees.

## Original design considerations

| Area | Proposed change |
| --- | --- |
| Supabase | One private placement table with listing ID, approved version, starts_at, ends_at, cancelled_at, actor, source and audit reference. Require positive duration, nonoverlapping live intervals per listing and an idempotency key for activation. Use UTC timestamptz and half-open intervals. Enable forced RLS, revoke direct client access, use narrow execution roles and explicit grants. |
| Admin | Start with an MFA-protected action on the existing inventory detail. Validate actor, lock listing, recheck version, status and visibility, then create or revoke a placement with an audit event in one transaction. Do not change listing publication dates. |
| Search | In a migration, factor shared matching logic for search_public_listings and search_swappable_listings into one internal browse path or introduce one versioned browse RPC for both. Keep old callers working. The response adds an optional featured_slot and opaque placement token to winning public items plus the rotation window. Never expose private seller IDs or billing details. |
| Server | Extend src/features/marketplace/public-data.ts, search.ts and types.ts. Preserve the current response shape and validation for the unpromoted path. Reuse the existing server-side search. No per-card reads or client shuffle. |
| UI | Partition the single ordered response in marketplace-results.tsx. Pass a shared featured row and remaining items into marketplace-feed-shell.tsx. Reuse PublicCard for Grid and the existing saved-post actions. A page with only matching promotions must not show an empty-state alert. Use localized text in both message files. |
| Expiry | Eligibility is checked on each request. The pause policy above applies. Expiry affects placement only. Keep attached images, saves policy and original listing lifecycle unchanged. |
| Recovery | A server feature flag switches back to the current search path. If promotional ranking fails, serve ordinary results and log a diagnostic without personal data. Do not undo historical records. |

## Commercial pilot

Current plan copy in messages/en.json advertises Starter with one three-day credit and Pro with two seven-day credits plus one three-day credit per month. Standalone prices shown are EGP 49 for three days and EGP 99 for seven. Keep the grants manual, with checkout disabled. Before paid rollout reconcile English and Arabic plans with the variable slot cap, small-category exceptions, homepage bonus, edit policy, early removal and how unused time is handled. No automatic renewals.

If all 15 founding coaches and 10 founding shops redeem their allowances, that is 15 × 3 + 10 × 17 = **215 campaign-days** per 30-day month, or 7.17 simultaneous campaigns on average. Three homepage positions supply 90 position-days. Evenly distributed demand with a full row would cover at most 42% of those campaign-days in homepage positions. This is a capacity illustration, not a traffic forecast. A seller buying seven days gets seven days of participation. Do not promise continuous visibility. Start with at most six distinct concurrent pilot sellers in Rackets and queue further starts until measured.

## Future measurement and go-live checks

Use a visible impression threshold of at least 50% of the card on screen for one continuous second in a visible tab. Deduplicate across Feed/Grid switches in the same tab per campaign, surface and rotation window. Count only the visible cards in a horizontal row. Keep anonymous aggregate daily counters. Bound ingestion, validate tokens and apply rate limits. Distinguish delivered slots, visible impressions, detail opens and actual WhatsApp button activations. Keep redirect requests separate, as current analytics already do. Do not equate taps with sales.

Run a free 14-day pilot. Compare contact taps per 1,000 visible impressions for featured and ordinary inventory, as well as total contact taps per browsing session if measured with a privacy-preserving denominator. Check whether ordinary sellers lose reach. Watch mobile slot three and median exposure per eligible hour. Use a small randomized no-placement comparison group for a free trial only if traffic supports it. Report raw counts with rates and avoid uplift claims on sparse observations.

Before enabling, test winner uniqueness, same seller with five campaigns, price sort, search, swap-only plus both, sale-only, zone, page boundaries at 24/25/36, expiry at the exact timestamp, invalidation during approval edits, concurrent activation, unauthorized grants, cross-view deduplication and RTL at 360/390/768/1440px. Verify no ad, photo or organic rank is modified when the boost expires. Measure first-page latency against ordinary search and test the off switch.

## Phase 2: Self-service credits, redemption & one-time transfers

Added in unapplied migration `supabase/migrations/20261215180000_featured_credits_and_transfers.sql` (behind `FEATURED_ADS_ENABLED=1`). No payment gateways, live subscription billing, automatic renewals, or cron jobs.

### Credit model & lifecycle

- **Sources**: `subscription_starter` (1 × 3-day credit per monthly `YYYY-MM` period), `subscription_pro` (2 × 7-day + 1 × 3-day credits per monthly `YYYY-MM` period), `standalone` (3-day or 7-day, non-expiring unless explicitly configured), `complimentary`, and `replacement`.
- **States**: `available` → `redeemed` (linked atomically to `redeemed_campaign_id`) or `revoked` (admin-only on unused credits with required reason) or `expired` (evaluated live against database `statement_timestamp()` at read/redemption time).
- **Duplicate prevention**: Unique partial index on `(owner_user_id, source, entitlement_period, period_slot)` prevents duplicate monthly grants for the same period; `private.issue_subscription_credits(...)` provides the secure internal interface for future verified subscription fulfillment.
- **Subscription expiration**: Expiration blocks new redemption of expired monthly credits only. Previously redeemed running boosts, their remaining eligible transfer rights, standalone credits, and valid complimentary credits remain intact.

### Self-service redemption & one-time transfer

- **Redemption (`public.redeem_featured_credit`)**: Re-validates authenticated business eligibility, no pending account deletion, active/public/consented profile with WhatsApp, listing ownership/active/approved-version visibility, no existing open boost, marketplace inventory floor (≥ 6 visible active ads), and unused unexpired credit ownership. Locks `auth.users → seller_profiles → listings → featured_credits` in fixed order and enforces per-request `idempotency_key`. Any failure rolls back without consuming the credit.
- **One-time transfer (`public.transfer_featured_campaign`)**: Belongs to the individual campaign (never the seller or month). Marking a Featured ad `sold` or `traded` immediately removes it from rotation and records `transfer_deadline` (preserving the exact remaining expiry deadline, continuing to count down live). Eligible transfers lock both listings in deterministic UUID order, verify destination ownership/active/approved/unboosted/surface eligibility, preserve `transfer_deadline` and remaining `seller_pause_remaining_ms`, permanently set `transfer_used = true` on both campaigns, and prevent the relisted original ad from regaining the boost. Never auto-selects a destination ad.
- **Admin credit & downtime controls**: MFA-verified admins manage seller credits, revocations, campaign history, transfer history, and verified downtime extensions (1–168 hours via `admin_featured_recover`) on Admin → Seller Detail, with mandatory reasons recorded in `private.audit_logs` and `private.featured_campaign_extensions`.

## Phase 2 hardening (Agent B: B01–B05)

Added in unapplied forward migration `supabase/migrations/20261215210000_featured_credits_hardening.sql`.

- **Calendar-month validity (`Africa/Cairo`, B01)**: For the manual pilot, monthly plan credits (`subscription_starter`, `subscription_pro`) derive `[valid_from, expires_at)` from real `YYYY-MM` calendar months in `Africa/Cairo` (`YYYY-MM-01 00:00:00` inclusive to next month `00:00:00` exclusive, stored as UTC `timestamptz`), handling leap years, year rollover, and Egypt DST transitions. Direct RPC redemption before `valid_from` or at/after `expires_at` is rejected (`PT409`). Monthly credits are never permanent; standalone credits retain optional `expires_at`. *Future billing assumption*: when automated billing launches, billing-cycle anchor periods may replace calendar months by passing explicit verified cycle bounds to `issue_subscription_credits`.
- **Single monthly allowance across plans (B02)**: Canonical monthly slots (`monthly_3d_1`, `monthly_7d_1`, `monthly_7d_2`) are unique per `(owner_user_id, entitlement_period, period_slot)` across all plan sources. Free receives 0 credits; Starter receives `monthly_3d_1` (72h); Pro receives `monthly_3d_1` (72h) + `monthly_7d_1` (168h) + `monthly_7d_2` (168h). A same-month Starter → Pro upgrade inserts only the two missing 168h slots even if the Starter 72h credit was already spent or revoked. Pro → Starter, duplicate Pro, and re-upgrades in the same month are rejected (`23505`). Revoked slots are never silently reissued. *Non-destructive reconciliation plan if legacy rows ever conflicted*: query `select owner_user_id, entitlement_period, count(*) from private.featured_credits where entitlement_period is not null and duration_hours = 72 group by 1, 2 having count(*) > 1;` — revoke any unused duplicate 72h slot with an audited reason rather than deleting history (0 rows exist in production).
- **Admin request idempotency (B04)**: `private.featured_admin_idempotency` records `(action, target_id, idempotency_key)` with normalized `request_payload` and `response`. Admin forms keep the same key across retries and ambiguous errors, rotating only after confirmed success or explicit input edits. Exact replays return the original result without extra ledger/audit rows; mismatched payloads fail with `PT409`.
- **Exact totals beyond 60 records (B05)**: `my_featured_dashboard` and `admin_featured_seller_summary` compute balances (`available_3d`, `available_7d`, `future_3d`, `future_7d`, `running_count`, `paused_count`) across all qualifying rows before limiting historical rows, and keep all available/future credits and valid transfer opportunities reachable.

## Plain-language seller policy summary

- **Mid-month upgrade (Starter → Pro)**: If you start December on Starter (1 × 3-day credit), redeem that 3-day boost, and upgrade to Pro later in December, you receive only the 2 missing 7-day credits for December—never a duplicate 3-day credit.
- **Sale and one-time transfer**: If you activate a 7-day boost and mark your racket sold after 2 days, it leaves Featured rotation immediately. Your remaining 5 days keep counting down toward the original expiry deadline, and you can transfer that remaining time once (carrying over any unused 7-day seller pause protection) to another approved, active ad you own before the deadline. Once transferred, that boost cannot be transferred a second time, and relisting the sold ad will not restore the boost.
- **Admin approval delay**: If you edit a boosted ad and it waits 9 days in `pending` admin review, both your remaining boost timer and your 7-day seller pause allowance stay completely frozen during genuine review time.
- **Exhausted 7-day seller pause allowance**: If you archive, reserve, or hide your profile for more than 7 cumulative days (168 hours) during one boost, the 7-day protection runs out; after that, remaining boost time counts down while the ad stays hidden until you make it active again or it expires.
- **Verified service outage**. During a platform pause, boost and transfer clocks freeze automatically. For verified delivery failure while clocks were running, use the recovery procedure below.

### Manual service recovery and review

In Admin settings, give a reason before pausing or resuming Featured. Use the database switch first during an incident. Hiding the UI alone leaves clocks running. Once service returns, confirm delivery and resume the switch. No background jobs or impression tracking are required.

For an uncovered interval, open the seller's campaign history. An MFA-verified administrator enters an incident reference, Cairo start time, whole hours lost and reason. Verify the loss independently. The database checks the time range against campaign life, platform outages, recorded pauses and previous compensation. It rejects overlapping hours, repeated incident references and future intervals. An exact retry returns the prior result. Open campaigns receive the verified hours. A naturally expired campaign can receive one manually approved 72-hour replacement credit for an active business. This uses the smallest available credit and may exceed the hours lost. It requires owner confirmation before paid use. The expired campaign remains closed. Ordinary manual grants cannot select replacement. All recovery records remain linked to the campaign and actor.

During listing review, compare the previous boost snapshot with the current ad. Prior images require a verified administrator and matching owner and snapshot. Missing images stay unavailable. Reviewers see 90-day transfer and relisting activity, 30-day submission and withdrawal counts and related shop handles. A shared contact can be legitimate. These signals alone have no effect on eligibility. The comparison cannot establish whether a physical item changed hands.

Roll back delivery by pausing the database switch and confirming organic results. Then hide the app controls if needed. Retain campaign, credit, incident and audit history. No production rollout occurred during local verification.

## Proposed policy decisions reserved for owner (`D01–D04` — NOT implemented as active entitlements/sanctions)

- **D01 (Buyer cancels after seller marked sold)**: Currently same-ad transfers remain blocked. *Proposed option*: allow an MFA-verified admin, before the existing `transfer_deadline`, to apply the campaign's single unused transfer right back onto the reapproved original listing owned by the same business, permanently consuming the one-time transfer right and keeping the original expiry deadline (no second transfer, no timer reset).
- **D02 (Admin correction of mistakenly redeemed credit)**: No automatic refund exists. *Proposed option*: allow an MFA-verified admin to revoke an active mistakenly redeemed boost within a short grace window (e.g., < 30 minutes) and issue one audited `replacement` credit of matching duration, linking the revoked `campaign_id` in the audit record to prevent double compensation.
- **D03 (Business → Individual conversion with pending transfer)**: Currently business eligibility is enforced on redemption and account conversion is distinct from subscription expiry. *Proposed option*: preserve historical records and either (a) grandfather already-earned paid/redeemed transfer rights until their existing deadline, or (b) require manual admin resolution while blocking new self-service redemptions.
- **D04 (Abuse review thresholds & related-shop signals)**: No automated penalties or new identity tracking exist. *Proposed sample thresholds for manual reviewer visibility only*: e.g., ≥ 3 sell→transfer→relist cycles in 30 days, ≥ 4 withdraw→resubmit cycles on a single boosted ad, or multiple business accounts sharing an existing authorized contact/WhatsApp number. *False-positive risks*: family/coach teams or multi-branch shops legitimately sharing one support WhatsApp number, seasonal stock turnover, and genuine typos during listing edits. Keep strictly informational for authorized reviewers.
