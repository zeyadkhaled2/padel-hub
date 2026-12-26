# Raketna Community & Rewards V1 — Internal Specification & Rollout Notes

## Scope Summary
- **Community Ideas**: Text-only anonymous idea board with strictly three moderation states (`under_review`, `public`, `declined`), manual admin moderation/removal, optional separate unchecked consent checkboxes (WhatsApp contact, named social/video credit), and changeable/removable up/down voting (zero vote points).
- **Rewards Ledger**: Server-controlled points ledger for active **Personal** accounts (`individual`). Points never expire, transfer, or convert to paid credits. Business entitlements and free Business custom profile picture access remain untouched.
- **Earning Actions**:
  - Welcome grant: **250 pts** once per eligible active Personal user on first authenticated rewards access — **gated OFF by default** (`platform_settings.rewards_welcome_grant_enabled = false`) until owner confirmation before production launch.
  - Weekly Share & Earn: **50 pts** combined allowance per user per week across `Share Profile`, `Copy Link`, and `Copy QR` after a supported client action reports success. Resets Saturday `00:00` in `Africa/Cairo` (DST-safe via `private.cairo_week_window`, no cron required). Requires public profile + active visible ad; never auto-publishes private profiles.
  - Admin-selected original idea reward: **150 pts** granted once per idea manually by an MFA-verified admin (separate from publishing; grant record preserved on status changes or removal; no global cap).
- **Redemptions**:
  - **Custom Profile Picture (500 pts once)**: Permanent access to upload/replace custom profile pictures (subsequent changes free; presets preserved; Business accounts retain free access). Uploads reuse Sharp validation/compression/EXIF stripping, private storage, ownership checks, and manual moderation (`private.profile_avatar_reviews`).
  - **72-Hour Promotional Boost (1,000 pts)**: Narrow Personal reward path into `private.featured_campaigns` (`source = 'reward_boost'`, `transferable = false`). No transfer, no conversion to paid credit, and paid ads carry **weight 3** vs reward boosts **weight 1** per eligible ad under contention (smooth deterministic ring, zero duplicate placements; weight is not a guaranteed impression count).

## Future Level Placeholders (Internal Documentation Only)
No thresholds, live levels, badges, progress UI for levels, or level database infrastructure are implemented in Release 1. The five reserved future placeholder names are documented here only:

1. Level 1
2. Level 2
3. Level 3
4. Level 4
5. Level 5

## Product Defaults Requiring Owner Confirmation Before Shipping
1. **Welcome Grant (`250 pts`)**: Implemented behind `platform_settings.rewards_welcome_grant_enabled` (default `false` in migration `20261226181000_rewards_ledger_and_redemptions_v1.sql`). Confirm whether to enable for production via `admin_set_rewards_welcome_grant(true, '...')`.
2. **Reading / Posting / Voting Access**: Public reading of approved `public` ideas; authenticated verified posting and voting.
3. **Weekly Submission Cap**: Maximum **3** idea submissions per account per Africa/Cairo Saturday-start week.
4. **Share & Earn Eligibility**: Requires a public profile (`is_public = true`) AND at least one active visible listing.
5. **Voting Cadence**: Currently one changeable or removable up/down vote per account per public idea with zero vote points (separate from the agreed Saturday 00:00 Cairo weekly share reset). Earlier discussion also considered weekly voting — confirm final cadence before launch.

## Migration Order & Rollback Plan
1. Verify all prerequisite Featured Ads migrations (`20261215130000` through `20261215220000`) and homepage migrations (`20261226000535`, `20261226025807`) are applied first.
2. Apply `supabase/migrations/20261226180000_community_ideas_v1.sql`
3. Apply `supabase/migrations/20261226181000_rewards_ledger_and_redemptions_v1.sql`
4. Apply `supabase/migrations/20261226210000_community_rewards_v1_hardening.sql`

### Rollback Plan (Non-Destructive First)
- **Immediate app rollback**: Revert web deployment to prior `main` commit (`63ef89c`). Existing marketplace, auth, profile, listing, and paid Featured flows remain backwards-compatible because all new columns (`platform_settings.rewards_*`, `seller_profiles.avatar_media_id`, `seller_profiles.pending_avatar_media_id`, `featured_campaigns.source = 'reward_boost'`) and JSON fields are strictly additive.
- **Pause welcome grant without schema rollback**: Run `select public.admin_set_rewards_welcome_grant(false, 'Rollback pause');`.
- **Full DB rollback (only if no production reward grants have been issued)**:
  1. Restore prior definitions of `browse_featured_listings`, `apply_featured_transition`, `admin_featured_recover`, `update_seller_profile`, `get_my_profile_bundle`, `market_item`, `get_public_profile`, and `private.guard_attachment` from migrations `20261226025807`, `20261215180000`, `20261215220000`, `20261214000000`, and `20261117000700`.
  2. Drop Community & Rewards RPCs (`admin_get_rewards_settings`, `is_media_asset_unreferenced`, `private.require_mfa_admin_reader`, etc.), then drop `private.profile_avatar_reviews`, `private.reward_ledger`, `private.reward_redemptions`, `private.reward_accounts`, `private.community_idea_votes`, `private.community_ideas`, and `padelhub_community_reader`.
  3. Drop `pending_avatar_media_id` and `avatar_media_id` from `public.seller_profiles`, and drop `rewards_welcome_grant_enabled` and `rewards_welcome_grant_points` from `public.platform_settings`.
