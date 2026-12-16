# Raketna — UX Phase 3 Report: Product Experience, Seller Profiles & Buyer Trust

Date: 16 December 2026

Selected Direction: **Direction C — Intelligent Product Experience**

## 1. Executive Summary

Phase 3 redesigned the buyer journey from clicking a listing to evaluating equipment condition, reviewing the seller storefront, and initiating a WhatsApp conversation — while preserving all Phase 1 and Phase 2 accessibility, responsive, localization, and security guarantees.

Following the creative exploration of three distinct concepts (`A — Premium Equipment Showcase`, `B — Trust-First Marketplace`, `C — Intelligent Product Experience`), **Direction C** was selected and implemented with four user-approved features:

1. **Raketna Equipment Passport + Category-Specific Specs**
2. **Enhanced Gallery Zoom & Fullscreen Inspection**
3. **Smart WhatsApp Starters + Contextual Safety Drawer**
4. **Adaptive Seller Storefront + More from this Seller**

All automated quality gates passed after the final edit:
- `npm run test:unit`: **125 / 125** passing
- `npm run check` (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` across 50/50 routes): **0 errors**
- `.cache/verify-phase3.mjs`: **0 axe-core WCAG 2.2 AA violations** across 16 scans (`en` & `ar` × `/equipment/[id]` & `/@omar_padel` × `390×844` & `1440×900` × `dark` & `light`), and **0px** horizontal overflow across all 19 viewport widths (`320–2560px`)
- Existing Playwright regression suites (`scripts/test-feed-saves.mjs`, `scripts/test-admin-detail-ui.mjs`, `scripts/test-mobile-my-ads.mjs`): **all passed**

---

## 2. User Journey & Exploration Findings

Before implementation, 24 isolated prototypes were generated and inspected across mobile (`390×844`) and desktop (`1440×900`), in both English (LTR) and Arabic (RTL) (see artifact `phase3_design_exploration.md` and `phase3-concepts/`).

Key friction points addressed:
- **Redundant summary strips:** The previous detail buy-box duplicated information in `.detail-highlights-strip` directly below the price and title. Replacing it with a clean **Equipment Passport** header (`Equipment Passport` / `بطاقة مواصفات المعدات`) and status badges keeps the buy-box scannable.
- **Cold-start WhatsApp friction:** Buyers opening WhatsApp had to type common questions from scratch (availability, negotiability, swap interest). Copyable contextual chips let buyers copy a localized starter with one tap while still keeping WhatsApp messages unsent until the user sends them in WhatsApp.
- **Safety information density:** The full safety checklist occupied permanent vertical space in the buy-box. Moving the checklist into an expandable `<details className="detail-safety-details">` drawer keeps the core disclaimer visible while making detailed inspection guidance one tap away.
- **Seller storefront continuity:** Listings previously lacked direct "More from this seller" discovery on the equipment page, and small-inventory seller storefronts (`1` or `2` ads) left sparse grid tracks on desktop.

---

## 3. Implemented Improvements

### A. Raketna Equipment Passport (`src/features/marketplace/public-detail.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)
- Added `.detail-passport-head` and `.detail-passport-badge` (`Equipment Passport` / `بطاقة مواصفات المعدات`) above the listing title and status pills.
- Removed the redundant `.detail-highlights-strip` from the buy-box while preserving all category-specific technical specifications (`rackets`, `balls`, `shoes`, `accessories`), seller-reported condition notes, and availability confirmation date.
- Surfaced the seller account type (`Business account` / `حساب نشاط تجاري` vs personal account) directly inside the seller card without inventing unverified trust scores or ratings.

### B. Enhanced Gallery Zoom & Fullscreen Inspection (`src/features/marketplace/product-gallery.tsx`, `src/app/globals.css`)
- Added `onDoubleClick` zoom toggle on `.gallery-lightbox-stage` (`.is-zoomed`) inside the fullscreen lightbox modal alongside existing button, swipe, thumbnail, and keyboard (`ArrowLeft`, `ArrowRight`, `Home`, `End`, `Escape`) navigation.

### C. Smart WhatsApp Starters & Contextual Safety Drawer (`src/features/marketplace/whatsapp-starters.tsx`, `src/features/marketplace/public-detail.tsx`, `messages/{en,ar}.json`)
- Created `WhatsAppStarters` (`src/features/marketplace/whatsapp-starters.tsx`), rendering up to 3 contextual copy-to-clipboard chips tailored to the listing title and offer terms:
  - Availability question (`starterAvailable`)
  - Price negotiability question (`starterNegotiable`, shown when `is_negotiable`)
  - Swap interest question (`starterSwap`, shown when `offer_type === 'swap' || offer_type === 'both'`)
- Clicking any starter copies the localized prompt to the clipboard and announces `Copied` / `تم النسخ` via `role="status"`.
- Wrapped the active safety checklist in `<details className="detail-safety-details">` with a localized summary toggle (`safetyToggleLabel`) while keeping the concise safety notice visible by default.
- Preserved the secure `/api/contact/[id]` WhatsApp redirect, consent checks, and analytics without exposing private phone numbers in markup.

### D. Adaptive Seller Storefront & More from this Seller (`src/features/profile/public-page.tsx`, `src/features/marketplace/public-detail.tsx`, `src/app/globals.css`)
- Added parallel `fetchPublicProfile` lookup in `public-detail.tsx` to render up to 3 other active listings from the same seller under `#more-from-seller-heading` (`More from this seller` / `المزيد من نفس البائع`) with a link to view the full storefront.
- Added `.storefront-account-pill` (`Business account` / `Personal account`) on `src/features/profile/public-page.tsx`.
- Added `data-count={profile.items.length}` on `.listing-grid` inside `.storefront-listings` with adaptive CSS rules for `data-count="1"` and `data-count="2"` so small inventories look intentional on desktop and tablet rather than leaving empty grid columns.

### E. Accessibility & Theme Contrast Fixes Resolved During Verification
- **Light-mode off-screen card link contrast (`src/app/globals.css`):** Set `content-visibility: visible` on `.detail-similar-section .listing-card` so off-screen "More from this seller" cards do not lag behind theme switches during `transition: color 0.15s` (resolved `color-contrast` 1.08:1 flag on `.listing-card-link > bdi` in `390×844` light preview).
- **Arabic compare button accessible name (`messages/ar.json`):** Updated `compareAdd` and `compareAdded` to begin with `"مقارنة: ..."` so the accessible name contains the exact standalone visible label `"مقارنة"` (WCAG 2.5.3 `label-content-name-mismatch`).
- **Profile like link accessible name (`src/features/profile/like-profile-button.tsx`):** Replaced `aria-label={t('likeSignInAria', ...)}` on the signed-out `<Link>` with an appended `<span className="sr-only">` so the accessible name starts with the visible `"Like {count}"` / `"إعجاب {count}"` label while preserving sign-in context.
- **Listing card photo dot target size (`src/app/globals.css`):** Upgraded `.card-photo-dot` buttons to `24 × 24px` interactive hit targets (`gap: 2px`) while keeping the compact `6 × 6px` (`16 × 6px` active) visual pill via `::before` (resolved WCAG 2.2 AA `target-size` on `/@omar_padel`).

---

## 4. Verification Results

### Automated Unit & Build Checks
- `npm run test:unit`: **125 / 125 passed**
- `npm run check`:
  - `eslint .`: **passed**
  - `next typegen && tsc --noEmit`: **passed**
  - `next build --webpack`: **passed** (50/50 routes)

### Browser & Accessibility Verification (`.cache/verify-phase3.mjs`)
- **Functional assertions:**
  - `WHATSAPP_STARTERS_COUNT: 3`
  - `#more-from-seller-heading` present with seller's other active listing
  - Safety `<details>` drawer toggles cleanly
  - Fullscreen lightbox `onDoubleClick` zoom state verified
  - Sold listing unavailable state verified
  - Adaptive storefront `data-count="2"` verified on `/en/@omar_padel`
- **axe-core WCAG 2.2 AA scans (16 / 16 passed with 0 violations):**
  - `/en/equipment/[id]`: `390×844` dark (`0`), `390×844` light (`0`), `1440×900` dark (`0`), `1440×900` light (`0`)
  - `/ar/equipment/[id]`: `390×844` dark (`0`), `390×844` light (`0`), `1440×900` dark (`0`), `1440×900` light (`0`)
  - `/en/@omar_padel`: `390×844` dark (`0`), `390×844` light (`0`), `1440×900` dark (`0`), `1440×900` light (`0`)
  - `/ar/@omar_padel`: `390×844` dark (`0`), `390×844` light (`0`), `1440×900` dark (`0`), `1440×900` light (`0`)
- **Responsive overflow matrix (19 widths: `320, 360, 375, 390, 414, 430, 480, 600, 768, 820, 844, 912, 1024, 1280, 1366, 1440, 1536, 1920, 2560`px, including `320×568` & `844×390` landscape):**
  - `PHASE3_MATRIX_MAX_OVERFLOW_PX: 0`

### Existing Regression Suites
- `node scripts/test-feed-saves.mjs`: **passed**
- `node scripts/test-admin-detail-ui.mjs`: **passed** (32 viewport, locale, and theme combinations)
- `node scripts/test-mobile-my-ads.mjs`: **passed** (EN/AR at 320, 390, 768, 1440)

### Visual Inspection
Inspected updated screenshots in `phase3-after/` (`detail-en-desktop.png`, `detail-ar-mobile.png`, `profile-en-desktop.png`, `profile-ar-mobile.png`) confirming layout hierarchy, RTL alignment, sticky contact bar clearance, and adaptive storefront grids.

---

## 5. Files Changed

- `src/features/marketplace/whatsapp-starters.tsx` (new)
- `src/features/marketplace/public-detail.tsx`
- `src/features/marketplace/product-gallery.tsx`
- `src/features/profile/public-page.tsx`
- `src/features/profile/like-profile-button.tsx`
- `src/app/globals.css`
- `messages/en.json`
- `messages/ar.json`
- `docs/UX_PHASE_3_REPORT.md` (new)
- `docs/PROGRESS.md`

---

## 6. Remaining Limitations & Recommendations for Phase 4

- **Limitations:** Browser verification used isolated synthetic Supabase/media fixtures via `.cache/verify-phase3.mjs`; Lighthouse CLI, physical mobile device testing, and screen-reader (NVDA/VoiceOver) manual sweeps were not executed in this session.
- **Recommendations for Phase 4 (Seller Dashboard, Listing Creation, Account & Admin):**
  - Streamline the multi-step listing creation and photo upload flow on narrow mobile viewports (`320–390px`).
  - Surface clearer listing readiness and moderation feedback in `My Ads`.
  - Continue refining admin moderation tables and bulk-import ergonomics on tablet/desktop widths.
