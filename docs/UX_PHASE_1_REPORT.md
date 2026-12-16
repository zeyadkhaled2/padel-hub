# Raketna — Phase 1 UX, Accessibility & Responsive Excellence Report

Date: 16 December 2026

## Executive Summary

Phase 1 resolved all six critical UX and accessibility issues identified in the prior audit (`Raketna-UX.html` / `measurements.csv`) and confirmed additional improvements across public, seller, and admin surfaces using `axe-core` (WCAG 2.2 AA), Playwright Chrome, and a 19-width responsive matrix (320px–2560px) in English (LTR), Arabic (RTL), dark mode, and temporary light-mode CSS preview.

Key outcomes:
- **Admin price contrast restored:** Fixed the Tailwind v4 `--color-base` token collision in `src/app/globals.css` that caused `.text-base` to render in `--canvas` (`1.09:1` dark / `1.07:1` light) on admin cards; `price_egp` on `/admin/listings/[id]` now renders in `#f3f6ff` (`text-foreground`) in dark mode and `#14234b` in light mode.
- **Equipment detail gallery contrast & keyboard access:** Fixed `.gallery-counter` and `.gallery-nav-btn` on `/equipment/[id]` to use `#ffffff` on their dark translucent backdrop (resolving `2.01:1` light-mode contrast failures) and made `.gallery-track` keyboard-focusable (`tabIndex={0}`, `role="region"`), resolving `scrollable-region-focusable`.
- **Feed gallery touch targets & keyboard navigation:** Enlarged `.feed-post-dot` hit targets to `28 × 28px` while preserving compact `6 × 6px` (`16 × 6px` active) visual indicators inside, exposed accessible `44 × 44px` (`40 × 40px` desktop) prev/next buttons across viewports, and added `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard navigation (RTL-aware).
- **Small-screen (`320 × 568`) first-screen product visibility:** Compacted mobile header, search, and gallery proportions (`max-block-size: min(32svh, 178px)` on `<= 350px` / `<= 620px` height), bringing the first listing's price from `y=608–631` (below the 568px viewport) up to `y=539–562` (inside the initial viewport).
- **Landscape (`844 × 390`) intentional compact layout:** Added `@media (max-height: 500px)` rules (non-sticky compact 48px header, single-row scrollable quick filters, and a 2-column horizontal feed card at `>= 560px` width), bringing the first product image from `y=352` to `y=246` and the first price from `y=661` to `y=325` (both visible in the 390px viewport).
- **Floating mobile navigation:** Updated `MobileBottomNav` to hide automatically when text inputs/textareas/selects are focused or when `visualViewport` shrinks (`< 75%` height), and hid `.mobile-bottom-nav` at `max-height: 450px` while adding `scroll-margin-block-end` clearance for interactive controls.
- **Accessible names (`label-content-name-mismatch`):** Resolved all mismatch findings across sort buttons (`search-controls.tsx`, `desktop-search-controls.tsx`), seller card links (`public-card.tsx`), profile handle copy (`profile-form.tsx`), admin triage cards (`overview-sections.tsx`), empty photo slots (`photo-form.tsx`), `CopyEmailButton`, and admin workspace header links (`shell.tsx`, `pages.tsx`).

## Issues Discovered & Resolved

| ID | Issue | Root Cause | Resolution |
|---|---|---|---|
| **A** | Admin review price ~1.09:1 contrast | `--color-base: var(--canvas)` in `@theme inline` collided with Tailwind's `.text-base` utility | Removed `--color-base` from `@theme inline` in `src/app/globals.css`; added explicit `text-foreground` in `src/features/admin/pages.tsx` |
| **A2** | Detail gallery counter 2.01:1 light contrast | `.gallery-counter` & `.gallery-nav-btn` used `color: var(--text)` on `rgba(14,22,41,0.72)` | Set `color: #ffffff` on `.gallery-counter` and `.gallery-nav-btn` in `src/app/globals.css` |
| **B** | Feed gallery dots 6 × 6px (`target-size`) | `.feed-post-dot` sized the `<button>` directly to `6 × 6px` | Rendered `.feed-post-dot` as a `28 × 28px` hit target wrapping a `6 × 6px` (`16 × 6px` active) `.feed-post-dot-visual` span; enabled `.feed-post-nav` on touch and added keyboard arrow/Home/End support |
| **B2** | Detail gallery `scrollable-region-focusable` | `.gallery-track` had `overflow-x: auto` without `tabIndex` | Added `tabIndex={0}`, `role="region"`, and `aria-label` when `total > 1` in `src/features/marketplace/product-gallery.tsx` |
| **C** | `320 × 568` first price below viewport | Tall header/search/gallery pushed price to `y=608` | Tightened mobile header/search/feed spacing and capped gallery height on `<= 350px` / `<= 620px` height in `src/features/marketplace/marketplace-home.module.css` |
| **D** | `844 × 390` image at `y=352`, price at `y=661` | Sticky 72px header + vertical card stacking | Added `@media (max-height: 500px)` non-sticky 48px header, horizontal pill rail, and 2-column horizontal feed card layout |
| **E** | Floating mobile nav over keyboard / short screens | No virtual-keyboard or short-height suppression | Added `focusin`/`focusout` + `visualViewport` keyboard detection in `src/components/layout/mobile-bottom-nav.tsx` and `@media (max-height: 450px)` hide + `scroll-margin-block-end` in `src/app/globals.css` |
| **F** | `label-content-name-mismatch` across 8 controls | `aria-label` omitted visible text inside buttons/links | Aligned `aria-label` or switched to `.sr-only` context in `search-controls.tsx`, `desktop-search-controls.tsx`, `public-card.tsx`, `profile-form.tsx`, `overview-sections.tsx`, `photo-form.tsx`, `copy-email-button.tsx`, `shell.tsx`, and `pages.tsx` |

## Before & After Measurements

| Metric | Before | After |
|---|---|---|
| Feed `320 × 568` header height | 56px | 52px |
| Feed `320 × 568` first image `top` | 334px | 303px |
| Feed `320 × 568` first price `top`–`bottom` | 608–631px (below 568px fold) | 539–562px (visible above 568px fold) |
| Feed `844 × 390` header height | 72px | 52px (non-sticky) |
| Feed `844 × 390` first image `top` | 352px | 246px |
| Feed `844 × 390` first price `top`–`bottom` | 661–687px (below 390px fold) | 325–351px (visible above 390px fold) |
| Admin review price color (dark mode) | `rgb(12, 18, 32)` (1.09:1) | `rgb(243, 246, 255)` |
| 19-width responsive matrix max overflow | 0px | 0px |
| Feed gallery keyboard `ArrowRight` | Not supported | Advances `1 / 3` → `2 / 3` |
| Mobile bottom nav on input focus | Visible | Hidden (`data-keyboard-open="true"`) |

## Screenshots (Local Loopback Artifacts)

Before and after captures were generated under `.cache/` (gitignored):
- Before: `.cache/phase1-baseline/feed-320x568.png`, `.cache/phase1-baseline/feed-844x390.png`, `.cache/phase1-baseline-2/admin-review-1440.png`
- After: `.cache/phase1-after/feed-320x568.png`, `.cache/phase1-after/feed-844x390.png`, `.cache/phase1-after/admin-review-1440.png`

## Responsive Coverage Matrix

Tested `0px` horizontal overflow across all **19 requested widths** (`320, 360, 375, 390, 414, 430, 480, 600, 768, 820, 844, 912, 1024, 1280, 1366, 1440, 1536, 1920, 2560px`) on `/en`, `/ar`, and `/en/admin/listings/[id]` (`MATRIX_MAX_OVERFLOW_PX: 0`).

## Accessibility Results (`axe-core` WCAG 2.2 AA)

Scanned 26 routes across `390 × 844` and `1440 × 900`, in both dark and temporary light-mode previews (104 scans total) using `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, and `wcag22aa` tags:
- Baseline scan (15 routes): **25 violation groups** (`target-size` on `.feed-post-dot`, `color-contrast` 1.09:1/1.07:1 on `.text-base > bdi`, `color-contrast` 2.01:1 on `.gallery-counter`, `scrollable-region-focusable` on `.gallery-track`, and `label-content-name-mismatch`).
- Final post-edit scan (26 routes): **0 violations** on 25 of 26 routes; 1 transient `color-contrast` report on `.language` during `seller-ar | 390 × 844 | light` immediately after programmatic `data-theme="light"` toggle (not observed at `1440 × 900` or on other routes).

## Verification Commands Run

- `npm run check`: **passed** (ESLint, `next typegen && tsc --noEmit`, `next build --webpack`, 50/50 routes).
- `npm run test:unit`: **125 / 125 passed**.
- `node scripts/test-feed-saves.mjs`: **passed** (1440, 390, 360, 768px EN/AR).
- `node scripts/test-admin-detail-ui.mjs`: **passed** (32 viewport/locale/theme combinations).
- `node scripts/test-mobile-my-ads.mjs`: **passed** (320, 390, 768, 1440px EN/AR).
- `node .cache/verify-phase1.mjs`: **passed** (`MATRIX_MAX_OVERFLOW_PX: 0`, `320×568` and `844×390` fold checks, keyboard gallery test, input-focus bottom-nav hide, admin price color, 104 `axe-core` scans).

## Files Changed

- `src/app/globals.css`
- `src/components/layout/mobile-bottom-nav.tsx`
- `src/components/ui/copy-email-button.tsx`
- `src/features/admin/overview-sections.tsx`
- `src/features/admin/pages.tsx`
- `src/features/admin/shell.tsx`
- `src/features/marketplace/desktop-search-controls.tsx`
- `src/features/marketplace/feed-post-card.tsx`
- `src/features/marketplace/marketplace-home.module.css`
- `src/features/marketplace/product-gallery.tsx`
- `src/features/marketplace/public-card.tsx`
- `src/features/marketplace/search-controls.tsx`
- `src/features/photos/photo-form.tsx`
- `src/features/profile/profile-form.tsx`
- `docs/UX_PHASE_1_REPORT.md`
- `docs/PROGRESS.md`

## Remaining Limitations

- Automated browser checks used a local production build (`next start`) with loopback synthetic Supabase RPC/Auth responses rather than live production data or physical iOS/Android hardware.
- Lighthouse CLI was not installed in this environment, so Lighthouse scores were not measured.
- Light mode remains disabled in production per current policy and was tested via temporary `data-theme="light"` DOM preview only.
- Screen-reader voice output (NVDA/VoiceOver/TalkBack) was not manually exercised.

## Recommended Phase 2 Improvements

1. Revisit `Raketna-UX.html` experiment ideas: quick-compare shortlist (2–3 rackets), guided condition photo prompts (face/edge/grip), and editable swap-offer WhatsApp openers.
2. Preserve guest save intent across sign-in so tapping Save as a guest confirms the save automatically after authentication.
3. Add a dedicated Lighthouse CI check and physical iPhone/Android Safari/Chrome verification before enabling any public light-theme switch.
