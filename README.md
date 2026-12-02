# Raketna (راكتنا) — PadelHub

An Egypt-first, bilingual (English & Egyptian Arabic) marketplace for buying, selling, and swapping padel equipment in EGP. Live at **[raketna.com](https://raketna.com)** (`PadelHub` is the repository and working name).

Raketna is built as a lightweight connection bridge: anonymous visitors browse manually reviewed listings and tap through to WhatsApp to coordinate payment and meetup directly with sellers—with zero platform commission, checkout, or escrow.

## What's built

- **Bilingual & responsive storefront**: Full English (`en`) and Egyptian Arabic (`ar`, RTL) support, light/dark/system themes, server-rendered discovery with pulsing photo-icon skeleton states, and isolated `/demo` preview routes kept separate from live inventory.
- **Equipment discovery & search**: Interactive category showcase and filters across **Rackets**, **Balls**, **Shoes**, and **Accessories**; search across titles, brands, models, and descriptions; location, price, condition, category-curated brand, and offer-type filters; exact EU shoe-size filtering (`20–55`, including half sizes); URL-persisted state and pagination.
- **Accounts & shareable storefronts**: Email-verified sign-in, sign-up, and password recovery (via Resend custom SMTP, with optional Google OAuth), private-by-default profiles (`Personal` and `Business` account types—every account can both buy and sell), permanent `/@username` storefronts with profile likes, and client-side branded QR cards with native sharing and PNG download backed by revocable `/api/profiles/[id]` redirects.
- **Seller listings & media pipeline**: Express category-adaptive listing editor with inline photo uploads, lifecycle management (`draft`, `pending`, `active`, `sold`, `traded`, `archived`, `rejected`, plus confirmed seller deletion), mandatory damage/repair disclosures for used rackets, 3–4 photo rules, client-side JPEG/PNG/WebP/HEIC preparation paired with server-side Sharp WebP processing (EXIF-stripped), private Storage (`media-private`), SHA-256 verification, upload idempotency, and conditional ETag public delivery.
- **Direct WhatsApp contact & privacy-safe analytics**: Server-controlled `/api/contact/[id]` WhatsApp handoff gated by explicit seller consent and active listing eligibility; approximate 30-day listing views for sellers and admin-only WhatsApp click totals (no visitor IP or identity tracking).
- **Manual moderation & security**: TOTP MFA-protected (`aal2`) admin console (Overview, Listings, Reports, Sellers), manual listing approval before publication, optimistic concurrency checks, PostgreSQL `ENABLE` + `FORCE ROW LEVEL SECURITY` with least-privilege capability roles, bilingual `/privacy` and `/terms` pages, and authenticated account-deletion requests.

## Product boundaries

- **Manual approval required**: Every listing is reviewed for completeness and rules before appearing in public search (moderation is not an authenticity or condition guarantee).
- **Private by default**: Profiles stay private until opted in; WhatsApp contact requires explicit consent.
- **No checkout or payments**: No commissions, delivery, escrow, or inventory reservations in MVP.
- **No automatic expiry or media deletion**: Listings never expire automatically, and saved listing/profile images are never auto-deleted.
- **Demo separation**: Illustrative `/demo` inventory never mixes with or falls back into live marketplace pages.

## Tech stack

- **Frontend & Server**: Next.js 16 (App Router, Webpack bundler), React 19, TypeScript (strict), Tailwind CSS v4, `next-intl`, `next-themes`, Zod, `lucide-react`
- **Media & QR**: `sharp` (server-side WebP variants), `libheif-js` (client-side HEIC fallback), `qrcode`
- **Backend & Infrastructure**: Supabase (PostgreSQL with RLS & versioned SQL migrations, Auth, private Storage), Resend custom SMTP, Vercel (`fra1`)
- **Testing & CI**: Node test runner (`tests/unit`), Supabase DB/RLS tests (`supabase/tests`), Playwright E2E (`tests/e2e`), GitHub Actions

## Local development

Requires **Node.js 22+** and **npm**.

```sh
npm ci
npm run dev
```

Visit `http://localhost:3000/en`, `http://localhost:3000/ar`, `http://localhost:3000/en/demo`, or `http://localhost:3000/ar/demo`. Demo routes run locally without environment variables or external accounts.

For authenticated, listing, photo, and admin flows, configure the server-only environment variables documented in [`.env.example`](.env.example) (`PADELHUB_SUPABASE_URL`, `PADELHUB_SUPABASE_PUBLISHABLE_KEY`, `PADELHUB_SUPABASE_SERVICE_ROLE_KEY`, `PADELHUB_APP_ORIGIN`—never exposed as `NEXT_PUBLIC_*`) and see [docs/LOCAL_ACCOUNTS.md](docs/LOCAL_ACCOUNTS.md) and [docs/PHOTOS.md](docs/PHOTOS.md).

### Verification commands

```sh
npm run check          # ESLint, Next typegen + TypeScript check, production build
npm run test:unit      # Zero-dependency unit tests
npm run test:db        # Supabase migration & RLS policy tests (requires local Supabase)
npx playwright install chromium
npm run test:e2e       # Browser E2E tests (runs local server on port 3100)
npm run test:loading   # Delayed-response product-grid streaming checks (after npm run build)
```

Production build output is in `.next`; `npm start` serves it locally after a successful build.

## Documentation

Start with [`AGENTS.md`](AGENTS.md) if you are contributing or running an agent session, then review the canonical docs:

- [Progress & handoff log](docs/PROGRESS.md) — latest changes, verification results, and open next steps
- [Product plan](docs/PRODUCT_PLAN.md) — approved scope, behavior rules, and pilot targets
- [Design specification](docs/DESIGN_SPEC.md) — visual tokens, typography, RTL rules, and UI surfaces
- [Architecture](docs/ARCHITECTURE.md) — app structure, data boundaries, security, and migrations
- [Feature roadmap](docs/FEATURE_ROADMAP.md) — completed milestones and post-pilot deferrals
- [Operations & backups](docs/OPERATIONS_AND_BACKUPS.md) · [Launch readiness](docs/LAUNCH_READINESS.md) · [Admin review](docs/ADMIN_REVIEW.md)

## Goals

### Short-term — Controlled pilot & launch readiness
- **Finish pre-pilot operational gates**: Complete physical iPhone Safari and Android Chrome QA (real HEIC camera uploads, native QR card sharing into WhatsApp/Instagram, and WhatsApp tap-to-chat), enroll production admin TOTP MFA, verify production backup/restore procedures, and confirm hosting commercial-use eligibility before inviting real sellers.
- **Run a focused Egypt pilot**: Onboard real players and shops with clear, self-reported learning targets (not guarantees): **20 approved listings** from **10 sellers**, **5 sellers** reporting inquiries, **3 self-reported deals**, and qualitative interviews with **5 buyers** and **5 sellers**.
- **Sharpen discovery & seller UX**: Use pilot feedback and prior UX reviews to make mobile browsing more search-first, tighten category-relevant filters and empty states, and keep listing creation fast without relaxing drafts, consent, or manual approval safeguards.

### Medium-term — Liquidity & community adoption
- **Grow organic supply across Egyptian clubs**: Make `/@username` storefronts and scannable Raketna QR cards the easiest way for players, coaches, and local pro shops to share their available gear in WhatsApp groups and courtside.
- **Keep trust high as volume grows**: Maintain fast, transparent manual moderation, clear condition disclosures, and reliable private-by-default privacy controls.

### Long-term — Post-pilot evolution
- **Validate sustainable monetization**: Only after marketplace liquidity is proven and explicitly approved, test lightweight revenue options such as featured listings or monthly business accounts—without compromising free individual browsing and listing.
- **Expand thoughtfully on real demand**: Consider deferred capabilities such as listing reservation / available-again controls, swap cash-difference preferences, expanded admin tooling (audit/analytics/settings/seller restoration UI), Google OAuth, and eventually native mobile apps once web product-market fit is established.
