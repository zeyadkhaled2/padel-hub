# PadelHub progress

## 2027-01-02 — Modern Web Guidance Full-Site Audit, Local Fixes & Post-Fix Browser Re-Audit

- **Global shell, theme chrome, OS text scale & modern CSS (`src/components/layout/locale-document.tsx`, `src/components/providers/theme-provider.tsx`, `src/components/layout/site-chrome.tsx`, `src/app/globals.css`, `next.config.ts`)**:
  - Updated `viewport` to `colorScheme: 'dark light'` with media-aware light/dark `themeColor`, added `<meta name="text-scale" content="scale">`, and added client `ThemeMetaSync` in `ThemeProvider` so `<meta name="color-scheme">` and `<meta name="theme-color">` stay synchronized when toggling between Light and Dark themes.
  - Wrapped non-admin shell in `.site-shell` (`min-block-size: 100dvh` flex column) so short pages (`/community`, `/auth/*`, `/404`) pin `.site-footer` cleanly to the bottom.
  - Removed fixed `body { font-size: 16px }` so root OS text scale flows through `rem`; added `scrollbar-gutter: stable`, `interpolate-size: allow-keywords`, `@media (prefers-contrast: more)` scrollbar overrides, smooth `::details-content` transitions for `.faq-item` (with `prefers-reduced-motion` guard), `field-sizing: content` on `.account-form textarea` and community composer `.textarea`, `:user-invalid` field styling, and `content-visibility: auto` on below-the-fold listing cards (`nth-child(n + 7)`) and `.site-footer`.
  - Added staged security headers in `next.config.ts`: `Strict-Transport-Security`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Cross-Origin-Resource-Policy: same-origin`, and `Content-Security-Policy-Report-Only`.
- **PDP hero LCP fix, overlays, search, forms & landmarks (`product-gallery.tsx`, `marketplace-results.tsx`, `prompt.module.css`, `comparison-finder.module.css`, `search-controls.tsx`, `desktop-search-controls.tsx`, `auth-form.tsx`, `auth-page.tsx`, `forgot-password-page.tsx`, `reset-password-page.tsx`, `legal-page.tsx`, `plans-page.tsx`, `community-page.tsx`, `community.module.css`, `route-skeletons.tsx`, `rewards-panel-client.tsx`, `inventory-page.tsx`, `messages/{en,ar}.json`)**:
  - Fixed the PDP blank-hero hydration bug in `ProductGallery` by keeping initial Slide 0 immediately visible without an `opacity: 0` hydration gate, setting Slide 1+ to `loading="lazy" fetchPriority="low"` and non-primary thumbs to `loading="lazy"`, and adding WCAG carousel slide roles (`role="group" aria-roledescription="slide"`). Tightened home grid `priority` from `index < 4` to `index < 2`.
  - Eliminated Compare tray + iOS interest survey overlap via `:has(..., .compare-tray)` in `prompt.module.css`; aligned dark-mode Finder selected pills to white-on-`var(--cta)` (≥ 4.5:1 contrast); removed redundant `<ChevronDown>` SVGs from Filters `<select>` controls to eliminate double arrows.
  - Upgraded search bars to semantic `<search>` landmarks with `type="search"`, `autoCorrect="off"`, `autoCapitalize="none"`, `spellCheck={false}`, and IME-safe Enter handling.
  - Updated `AuthForm` to use `autoComplete="username"` on sign-in, place signup password hints above the input, add `onInvalid` inline error announcements (`inlinePasswordRequired` added in `messages/{en,ar}.json`), and replace nested `<header>`/`<footer>` tags inside `<main>` across Auth, Legal, Plans, Community, and skeleton routes so every audited page has exactly 1 `banner`, 1 `main`, and 1 `contentinfo` landmark.
  - Added CSS anchor-positioned sliding tab underline enhancement with fallback in `community.module.css` and `tabIndex={0} role="region"` keyboard scroll regions on Rewards history and Admin inventory tables.
- **Verified `legacy-scan` JS modernizations (`racket-picker.tsx`, `seller-listings-board.tsx`, `prep-scheduler.ts`, `prepare-image.ts`)**:
  - Added IME guard (`!event.nativeEvent.isComposing && event.keyCode !== 229`) on `racket-picker.tsx:118`, replaced 4× `.slice().sort()` with `.toSorted()` in `seller-listings-board.tsx`, and replaced 2× deferred `new Promise` executors with `Promise.withResolvers()` in photo prep.
- **Exact checks & results**:
  - `npx modern-web-guidance@latest legacy-scan src --json`: **0 findings across 345 files** (down from 7).
  - `npm run check` (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` 58/58 routes): **PASS**.
  - `npm run test:unit`: **194/194 PASS**.
  - `CI=1 npx playwright test tests/e2e/foundation.spec.ts tests/e2e/feed.spec.ts tests/e2e/marketplace-compare-finder.spec.ts`: **42/42 PASS** (desktop & mobile).
  - Full local browser re-audit on `http://127.0.0.1:3231` (1440×900 & 390×844, EN/AR, Light/Dark): verified security headers, synced Light/Dark `color-scheme` & `theme-color` meta, `<meta name="text-scale" content="scale">`, `scrollbar-gutter: stable`, `interpolate-size: allow-keywords`, single-arrow Filters `<select>` + Escape close, Finder pill contrast, sticky-bottom footer (`footerBottomGap: 0`), single `banner`/`main`/`contentinfo` landmarks across Home, Community, About, Plans, Legal, Auth (all 4 routes), and 404, FAQ `<details>` toggle, and 0 horizontal overflow at 390px.
- **Connected Docker Supabase verification (`http://127.0.0.1:54321` + `http://127.0.0.1:3231`)**:
  - Updated `ProductGallery` with `data-active={isActiveSlide ? 'true' : undefined}` and aligned `tests/e2e/buyer-experience.spec.ts` (active slide selector + exact swap-text locator).
  - Updated `AuthForm` (`src/features/auth/auth-form.tsx`) to use `noValidate` + explicit `onSubmit` validation that sets `aria-invalid="true"`, renders `#email-error`/`#password-error` (`role="alert"`), and focuses the first invalid field.
  - Final verification: `npm run check` (58/58 routes) **PASS**, `npm run test:unit` **194/194 PASS**, `PADELHUB_AUTH_E2E=1` Playwright (`buyer-experience.spec.ts` 2/2, `admin.spec.ts` 2/2, `media-optimization.spec.ts` 2/2 across desktop & mobile) **6/6 PASS (0 retries)**.
  - Live connected browser audit verified: PDP Slide 0 hero paints immediately (no blank box) with `loading="eager" fetchpriority="high"` and Slides 1+ `loading="lazy" fetchpriority="low"`; homepage limits `fetchpriority="high"` to the top 2 cards; `/en/auth/signup` renders password hint above the input; `/en/auth/signin` empty submit sets `aria-invalid="true"` on both inputs, renders `#email-error` and `#password-error` (`role="alert"`), and focuses `#email`.
  - **Non-blocking Welcome Gift pill, 390px mobile polish & full connected E2E green pass (`welcome-gift-modal.tsx`, `welcome-gift.module.css`, `mobile-bottom-nav.tsx`, `public-page.tsx`, `messages/{en,ar}.json`, `tests/e2e/{account,seller-experience,buyer-experience}.spec.ts`)**:
    - Converted the homepage Welcome Gift auto-popup into a non-blocking floating claim pill (`data-welcome-gift-pill`, auto-hidden via `:has(...)` when dialogs, Compare tray, or iOS survey are visible) that opens the exact approved gift-box modal on click (while `?welcome_gift=1` member return still opens the modal directly).
    - Added concise `shell.navSignIn` (`دخول` in AR, `Sign in` in EN) for the 390px mobile bottom nav (preventing `تسجيل الدخ...` truncation), shortened `market.placeholder` (`Try Head, Vertex or balls` / `جرّب Head أو Vertex أو كور`) to fit cleanly at 390px, and removed the nested `<header>` banner inside `<main>` on `/@handle` Seller Profile (`public-page.tsx`).
    - Aligned stale pre-Dec-29 E2E selectors in `account.spec.ts` (single-page editor submit state + Arabic mobile `دخول` label) and `seller-experience.spec.ts` (`.profile-hub-rail-actions` QR button, `main input[type=file]:visible`, `"Ad posted."` status, and strict-mode `.first()`).
    - Final verification: `modern-web-guidance legacy-scan src`: **0/345**, `npm run check` (58/58 routes): **PASS**, `npm run test:unit`: **194/194 PASS**, CI Playwright (`foundation`, `feed`, `marketplace-compare-finder`): **42/42 PASS**, Connected `PADELHUB_AUTH_E2E=1` Playwright against local Docker Supabase (`account` 8/8, `seller-experience` 4/4, `buyer-experience` 2/2, `admin` 2/2, `media-optimization` 2/2 across desktop & mobile): **18/18 PASS (0 retries)**.
  - **Pre-production adversarial audit & 10 release-readiness fixes (`qr-card.ts`, `next.config.ts`, `forgot-password-form.tsx`, `reset-password-form.tsx`, `how-it-works-section.tsx`, `workspace-ui.tsx`, `reports/admin-page.tsx`, `page-loading.tsx`, `welcome-gift.module.css`, `globals.css`, `messages/{en,ar}.json`, `tests/unit/story-card.test.ts`)**:
    - **Fixed 2 production blockers sharing one root cause (`resolveLightQrPalette()` in `qr-card.ts`)**: previously returned the literal CSS string `'var(--text)'` from `:root { --brand-ink: var(--text) }`, which crashed PDP **Create story** with `CanvasGradient.addColorStop` `SyntaxError` and rendered the Seller **QR card & modal** with invisible white-on-white branding. Now recursively resolves `:root` CSS custom properties, validates via `CSS.supports('color', ...)`, and is covered by a new unit regression test in `tests/unit/story-card.test.ts`.
    - **Security headers (`next.config.ts`)**: added `Cross-Origin-Resource-Policy: cross-origin` for public shareable assets (`/images/og/*`, `/brand/*`, favicons) and added `worker-src 'self' blob:` + `'wasm-unsafe-eval'` to `Content-Security-Policy-Report-Only` for client photo prep & HEIC WASM decoding.
    - **Auth, Light PDP, Mobile 390px, Headings & Landmarks**: upgraded `ForgotPasswordForm` and `ResetPasswordForm` with `noValidate` + inline `aria-invalid`/`role="alert"` focus routing and hint-above-input; fixed `.gallery-expand-btn` (`44×44`, crisp `#ffffff` icon in Light mode) and `44px` mobile `.detail-starter-chip`; shortened `market.placeholder` (`Search rackets, gear…` / `ابحث عن معدات…`) for zero 390px clipping; hid Welcome Gift pill on mobile soft keyboard (`data-keyboard-open="true"`); increased mobile `.site-footer` bottom clearance to `148px`; fixed `/about` `h1 → h2` heading hierarchy in `HowItWorksSection`; replaced nested `<header>`/`<main>` in `AdminPageHeader`, `reportQueueHeader`, and `PageLoading`.
    - **Final release verification**: `modern-web-guidance legacy-scan src`: **0/345**, `npm run check` (58/58 routes): **PASS**, `npm run test:unit`: **195/195 PASS**, Playwright E2E (`foundation`, `feed`, `marketplace-compare-finder`, `buyer-experience`): **44/44 PASS** (plus earlier connected `account` 8/8, `seller-experience` 4/4, `admin` 2/2, `media-optimization` 2/2), and live connected browser verification on `http://127.0.0.1:3231` confirmed **8/8 PASS** (including `482 KB` `raketna-story-*.png` download with 0 console errors, crisp dark-ink Seller QR modal in Light & Dark, `44×44` white Light-mode fullscreen icon, `CORP: cross-origin` on OG/favicon, `worker-src`/`wasm-unsafe-eval` in CSP-Report-Only, Forgot Password inline errors + focus, unclipped 390px EN/AR search placeholders, `/about` `h1→h2` outline, and 390px Community footer copyright visible `70px` above bottom nav).
  - **Auto community idea screening rollout (`supabase/migrations/20261228210000_screen_community_ideas.sql`, `supabase/tests/*.test.sql`)**:
    - Verified `community-and-rewards.test.sql` (**119/119 PASS**), `categories.test.sql` (14/14), `category-curated-brands.test.sql` (8/8), `listings.test.sql`, `review.test.sql`, `seller-delete-listing.test.sql`, and `streamlined-listing-fields.test.sql` locally against Docker Supabase. (Note: `foundation.test.sql` expects legacy 37-table count vs 47 current tables, and `lifecycle.test.sql`/`photo-rules-and-dashboard.test.sql` retain pre-existing manual-review expectations predating Dec 29 auto-approve.)
    - Applied `screen_community_ideas` to hosted **`padelhub-staging`** (`sxghreukdkxclymysryp`, version `20270102150337`): verified `fn_owner = postgres`, `trigger_enabled = 'O'`, zero `EXECUTE` grants to `anon`/`authenticated`/`service_role`, rolled-back simulation via `public.submit_community_idea` confirmed EN & AR product requests auto-publish (`status = 'public'`) and spam stays `'under_review'`, and `get_advisors(security)` reported 0 `ERROR`s / 0 new findings.
    - Applied `screen_community_ideas` to hosted **`padelhub-prod`** (`ernfqdooxvopxslotebs`, version `20270102150422`): verified `fn_owner = postgres`, `trigger_enabled = 'O'`, zero `EXECUTE` grants to `anon`/`authenticated`/`service_role`, existing `private.community_ideas` rows untouched (`total_ideas = 3`, `public_ideas = 1`, `under_review_ideas = 0`), and `get_advisors(security)` reported 0 `ERROR`s / 0 new findings.
  - **Live production deployment & read-only smoke verification (`https://raketna.com`, commit `8c07896`)**:
    - Pushed `8c07896` (`51` files — Rounds 1 & 2 fixes + `20261228210000_screen_community_ideas.sql` + tests, excluding untracked local TikTok, Compare V2, and internal docs) to `origin/main` and verified live on `https://raketna.com`:
      - **Headers & meta**: `strict-transport-security`, `cross-origin-opener-policy: same-origin-allow-popups`, `cross-origin-resource-policy: same-origin` on `/en`, `cross-origin-resource-policy: cross-origin` on `/images/og/raketna-og-en.jpg`, `content-security-policy-report-only` with `worker-src 'self' blob:` and `'wasm-unsafe-eval'`, `<meta name="text-scale" content="scale">`, synced Light/Dark `color-scheme` & `theme-color`, and `<= 2` high-priority homepage card images.
      - **Mobile 390×844 (EN & AR)**: 0 horizontal scrolling, unclipped `"Search rackets, gear…"` / `"ابحث عن معدات…"`, Arabic bottom nav `"دخول"`, single-arrow Filters `<select>`s (0 overlaid SVGs), and 0 auto-blocking Welcome Gift dialogs.
      - **Live PDP & Seller Profile**: Slide 0 eager/high-priority + Slide 1+ lazy; **Create story** downloaded `raketna-story-9c6bc32f-f390-48.png` (`~2.0 MB`) with 0 console errors; Light-mode `.gallery-expand-btn` `44×44` white icon; single `banner` landmark on `/en/@abdelrahman_sayed` with crisp dark-ink QR modal in Light mode.
      - **Auth, About & Community**: empty submit inline `aria-invalid="true"` + `role="alert"` + focus routing on `/en/auth/signin` (`#email`) and `/en/auth/forgot-password` (`#reset-email`); `/en/about` clean `h1 → h2 → h3` outline; `/en/community` 390px footer copyright visible `70.6px` above `.mobile-bottom-nav`.
- **Next steps**: Monitor `Content-Security-Policy-Report-Only` telemetry on `https://raketna.com` before promoting CSP to enforced mode, and keep local untracked TikTok/Compare V2 assets out of `main` until explicitly ready to ship.

## 2026-12-31 — TikTok captions and posting plan

- Added standalone docs/raketna-tiktok-jan-2027.html and matching CSV with 10 Egyptian Arabic captions, five hashtags per post, dates and measurement fields. Jan 2–15 is a proposed test based on account activity by hour (Dec 1–30, Africa/Cairo). No weekday data, scheduling or publishing.
- npm run check passed. CSV checks verified 10 distinct IDs, dates, 15 fields and five unique hashtags each. Chrome Playwright at 360 dark and 1280 light verified 10 loaded covers, no horizontal overflow and all 10 copy payloads with a mock clipboard. Next, record 72-hour results per post and revisit the timing.

## 2026-12-31 — Remaining nine hybrid carousels

- Added docs/carousel-designs/series.mjs, series/ gallery, previews and 45 PNGs for ideas 3, 16, 31, 42, 51, 53, 61, 72 and 81. docs/raketna-nine.zip contains the offline viewer and images. Original hybrid unchanged. The quiz, condition illustration, chats and swap amounts are examples. Model reference https://noxsport.com/en/blogs/making-you-improve/at10-luxury-genius-comparativa-de-las-nuevas-palas-de-agustin-tapia-para-2025
- Visually checked all nine contact sheets and desktop/mobile gallery captures. npm run check passed with one unused data variable warning, fixed and verified with targeted ESLint. ZIP CRC passed. Chrome Playwright on the extracted ZIP at 360 dark and 1280 light verified all nine selectors, forward buttons, keyboard back, image decoding and 1080 × 1920 dimensions, no page overflow. No device swipe or TikTok overlay test. Next, review in TikTok drafts before publication. Nothing published.

## 2026-12-31 — Hybrid price carousel

- Added docs/carousel-designs/hybrid.mjs, hybrid/ viewer and PNGs, plus docs/raketna-hybrid.zip. Shared the renderer styles without rerendering the original concepts on import. Used A for the hook, B for dialogue and CTA, C for the illustrative price reveal.
- npm run check passed. Chrome Playwright verified five 1080 × 1920 images, keyboard forward and button back navigation and no document overflow at 360 dark and 1280 light. Visually reviewed the contact sheet. No physical swipe or TikTok overlay test. Next, review the concept and check placement in TikTok before publishing.

## 2026-12-31 — Three carousel concepts for idea 01

- docs/carousel-designs contains the 3 × 5 PNG concepts, local comparison page and Node renderer. docs/raketna-15-slides.zip includes the images and viewer. Conversation and price are illustrative. The renderer references local .cache/raketna-walkthrough-ad assets and Chrome. The exported files work independently.
- Fixed first-render text overlap and lint import errors. npm run check passed on rerun. Playwright Chrome verified all 15 PNG dimensions (1080 × 1920), decoding, slide navigation and no horizontal overflow at 360 dark and 1280 light. ZIP contents matched local files. No TikTok overlay test, publishing or account integration. Next, select a direction and check in-app placement.

## 2026-12-31 — Egyptian Arabic TikTok idea bank

- Added docs/raketna-carousels.html and matching CSV with 100 covers, slide outlines, CTAs and ten pilot picks. Used project research aggregates and linked external sources. No account analytics or raw Facebook rows verified. No publishing or app changes.
- npm run check passed (lint, typecheck, build). Python CSV check found 100 distinct covers, 10 columns and complete core fields. Playwright Chrome at 360px dark and 1280px light showed 100 cards without horizontal overflow, 10 starred, 15 price cards and one price search match.
- Next, verify listing permissions and facts, then test the ten picks and compare same-age results by objective.

## 2026-12-29 — Admin Overview/Nav Fix, Single-Page Ad Posting, Community Mobile Sheet, Whole-Site Declutter & Official Colored Social Icons

- **Admin Overview & Audit `system` / `listing.auto_approved` fix + mobile 5-tab bar (`src/features/admin/validation.ts`, `types.ts`, `overview-sections.tsx`, `workspace.module.css`, `messages/{en,ar}.json`, `tests/unit/admin-scoped-reads.test.ts`, `tests/unit/photos-admin-reports.test.ts`)**:
  - Root-caused production `"Overview metrics could not be loaded. Try again."`: auto-approval (`private.publish_screened_listing()`) logs `actor_role = 'system'` and `action = 'listing.auto_approved'` into `private.audit_logs`, which `adminActivityItemSchema` rejected (`z.enum(['admin', 'moderator', 'owner'])`), failing both `/admin` and `/admin/audit`. Added `'system'` to `actor_role`, `'listing.auto_approved': 'listingAutoApproved'` to `KNOWN_ACTIVITY_ACTIONS`, success icon/badge mapping in `overview-sections.tsx`, EN/AR labels (`System` / `النظام`, `Auto-approved ad` / `نشر تلقائي للإعلان`), and unit regression tests.
  - Replaced the hardcoded 4-column `.navList` grid on `<1024px` (which orphaned `Community & Rewards` onto a broken 2nd row) with a single-row horizontally scrollable 5-tab bar and shortened the tab label to `Community` / `المجتمع`.
- **Community mobile "My submissions" Bottom Sheet & trimmed composer (`src/features/community/ideas-board-client.tsx`, `community.module.css`, `messages/{en,ar}.json`)**:
  - Replaced the unstyled floating `My submissions (N)` link and unframed inline cards (which previously opened between `Hide form` and the composer and bled into public ideas) with a balanced equal-height 2-button row (`+ Suggest an idea` + `My ideas · N`) opening a Radix `Sheet` bottom drawer (side sheet on desktop) with title, weekly usage counter, close button, and framed submission cards. Trimmed redundant composer disclaimer/footnote copy.
- **Single-page Ad Posting & cleaned Live Ad Edit screen (`src/features/listings/listing-form.tsx`, `src/app/globals.css`, `tests/e2e/account.spec.ts`, `tests/e2e/seller-experience.spec.ts`)**:
  - Removed the 2-step wizard tabs (`activeStep`, `editor-wizard-steps`, disabled `Continue`, hidden `editor-step-panel`, missing mobile draft Step 2 `Back`, and redundant `Buyer preview` box) so Photos, Details & Condition, Price/Offer & Location, optional specs, and `Post ad` / `Save draft` flow on one fast scrollable screen, with `Delete draft` moved cleanly to the bottom.
  - Upgraded the non-editable active-ad screen (`/account/listings/[id]`) with a cover thumbnail header, prominent primary `Pause & edit ad` card (with accurate instant-screening copy), clean `Mark sold / traded` actions, and secondary `Archive` / `Delete` cards.
- **Whole-site copy declutter, PDP cleanup, compact Footer & colored official Instagram/TikTok SVG-only icons (`src/features/marketplace/public-detail.tsx`, `src/components/ui/social-links.tsx`, `src/components/layout/site-footer.tsx`, `src/features/listings/seller-listings-board.tsx`, `src/features/profile/profile-form.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`, `tests/e2e/buyer-experience.spec.ts`)**:
  - **PDP**: Removed 5 redundant safety/caution blocks (`DismissibleSafetyTip`, generic `confirmHint`, `racketDisclosureNotice`, `meetup_inspect_hint`, `reports.sectionHint`), keeping one inline safety link under the WhatsApp CTA, and deduplicated `Equipment specifications` so only category-specific extra specs (racket shape/weight/year, shoe EU size, ball pack) render below the buy box.
  - **Social icons & Footer**: Replaced monochrome text-labeled footer social pills with official colored **Instagram** (multi-stop gradient camera squircle) and **TikTok** (cyan/magenta/white layered note squircle) SVG-only `40×40` (`44×44` mobile) icon buttons linking to `@ziadontech`, removed the redundant `footerSafetyNote` pill and duplicate `Rewards` link, and merged the trust line into `footerTagline`.
  - **Copy & empty states**: Fixed stale `"3 required, 4 max"` photo text in `photos.limits` → `1–4 photos`, aligned manual-review strings with instant screening, shortened Rewards card/confirm copy, collapsed the profile-creation privacy guide into `<details>`, and removed the 3-step onboarding wall below the My Ads category launcher.
- **Exact checks & results**:
  - `npm run check` (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` 58/58 routes): **PASS**.
  - `npm run test:unit`: **194/194 PASS** (including new `system` + `listing.auto_approved` Admin overview & audit parser tests).
  - `CI=1 npx playwright test tests/e2e/foundation.spec.ts tests/e2e/feed.spec.ts tests/e2e/marketplace-compare-finder.spec.ts`: **42/42 PASS** (`0` failed) across desktop and mobile.
- **Limitations & next steps**: Authenticated browser suites (`PADELHUB_AUTH_E2E=1` for `/admin`, `/account/listings/[id]`, and signed-in `/community` bottom sheet) were not run against a local Docker Supabase instance in this session; verify those live routes on staging/preview or a physical phone before committing and deploying to production.

## 2026-12-29 — Option A Mobile Profile Ad Cards, Apple Liquid Glass Bottom Navbar & "Post ad" CTA

- **Option A full-width mobile Active Ads cards in My Profile (`src/features/profile/profile-page.tsx`, `profile-form.tsx`, `profile-hub.module.css`)**:
  - Replaced the cramped `64×64px` mobile thumbnail row (`<= 639px`) with full-width showcase cards featuring a `4:3` `object-fit: cover` photo stage (preserving swipeable `ListingCardPhoto`), a frosted category + condition pill overlay on the photo, bold `1.25rem` (`20px`) tabular EGP pricing, clear `0.975rem` titles, and a dedicated `44px` full-width `Feature ad` + `Edit` action footer bar (adapting cleanly when boosted or Edit-only). Desktop/tablet (`>= 640px`) retains horizontal rows with a slightly enlarged `88×88px` photo.
- **Apple Liquid Glass larger mobile bottom navbar (`src/components/layout/mobile-bottom-nav.tsx`, `src/app/globals.css`)**:
  - Upgraded `.mobile-bottom-nav` to a floating full-capsule (`border-radius: 999px`, `68px` total height) with multi-layer translucent Liquid Glass backdrop (`-webkit-backdrop-filter` before `backdrop-filter: blur(24px) saturate(1.8)` so Tailwind/LightningCSS preserves unprefixed `backdrop-filter`), edge-to-edge top specular sheen, Light/Dark glass tokens, `@supports` fallback, and `prefers-reduced-motion` compliance.
  - Enlarged all 5 equal tap zones to `54px` height (`70px` wide at `390px`), `23px` icons (`24px` avatar), `31px` glossy cobalt Sell orb, and floating active glass pill. Updated mobile `.compare-tray` bottom offset (`80px → 90px`) and footer/scroll-margin clearance (`108px → 120px`) so no floating controls overlap.
- **"Post ad" creation CTA (`messages/en.json`, `messages/ar.json`)**:
  - Updated `listingEditor.submit` from `"Submit for review"` / `"إرسال الإعلان للمراجعة"` to `"Post ad"` / `"نشر الإعلان"`, along with matching `draftVsSubmitHint` and `checklistReadyStatus` (`"Ready to post"` / `"جاهز للنشر"`).
- **Exact checks & results**:
  - `npm run check` (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` 58/58 routes): **PASS**.
  - `npm run test:unit`: **194/194 PASS**.
  - `CI=1 npx playwright test tests/e2e/foundation.spec.ts tests/e2e/feed.spec.ts tests/e2e/marketplace-compare-finder.spec.ts`: **42/42 PASS** (`0` failed), including narrow `320px` floating island bounds and `.compare-tray` clearance above `.mobile-bottom-nav`.
  - Live Chromium inspection (`390×844` @ 2x across EN/AR, Dark/Light on `next start`): verified `overflow: false`, `navHeight: 68px`, `navRadius: 999px`, `backdropFilter: "blur(24px) saturate(1.8)"`, `minTabHeight: 54px`, `minTabWidth: 70px`, frosted blur behind the glass pill, and zero truncation on `تسجيل الدخول` / `Community`.
- **Limitations & next steps**: Local Docker Supabase was offline during this session, so authenticated `/account` My Profile & `/account/listings/[id]` browser flows were verified via build/typecheck/unit checks and CSS inspection rather than live authenticated Chromium screenshots; verify `/account` with real listing photos and `/account/listings/[id]` on a physical iPhone/Android or connected preview before committing & pushing to production.

## 2026-12-29 — Auto-Approval Fix (Staging & Production) + Mobile Profile/Nav Preview

- **Root cause & fix for ads staying `pending`**: Confirmed on `padelhub-prod` (`ernfqdooxvopxslotebs`) and `padelhub-staging` (`sxghreukdkxclymysryp`) that `zz_publish_screened_listing` was enabled (`tgenabled = 'O'`), and all 13 production submissions since `2026-12-22` passed screening with `flags = []`, but `private.publish_screened_listing()` (owned by `postgres`) failed calling `private.review_media_manifest(uuid)` (owned by `padelhub_review_writer`) because `has_function_privilege('postgres', 'private.review_media_manifest(uuid)', 'EXECUTE')` was `false` on hosted Supabase — causing `exception when others` to roll back publication and record `outcome = 'unavailable', issue = 'publication_error'`.
- **Authorized DB rollout (`restore_screened_listing_manifest_access`)**:
  - **`padelhub-staging` (`sxghreukdkxclymysryp`)**: Applied migration (recorded version `20261229171705`). Verified `postgres` `EXECUTE = true`, `anon`/`authenticated`/`service_role` `EXECUTE = false`, `leftover_temp_grants = 0`, zero `ERROR` security advisors, and ran a rolled-back end-to-end submission simulation on draft `dcd7c90f-ae2b-47a1-ae6c-d2e3e76f5a04` (`v13 → v15`, `status = 'active'`, `screen_outcome = 'clear'`, `screen_issue = null`, `mod_decision = 'approved'`, `audit_action = 'listing.auto_approved'`, leaving listing untouched at `draft v13`).
  - **`padelhub-prod` (`ernfqdooxvopxslotebs`)**: Applied migration (recorded version `20261229171754`). Verified `postgres` `EXECUTE = true`, `anon`/`authenticated`/`service_role` `EXECUTE = false`, `leftover_temp_grants = 0`, `sample_manifest_photos = 4`, `current_pending_ads = 0`, and zero `ERROR` security advisors (`get_advisors(security)`).
- **Mobile UI preview (no app code edited yet)**: Inspected `src/features/profile/profile-hub.module.css` (confirmed `.profile-dubizzle-ad-visual` shrinks to `64×64px` below `600px`) and `src/components/layout/mobile-bottom-nav.tsx` + `src/app/globals.css`. Delivered an interactive standalone HTML preview artifact (`mobile-profile-and-nav-preview.html`) comparing `Current (64×64px)` vs. 3 enlarged card options (`Option A` full-width `4:3` showcase, `Option B` `124×124px` large row, `Option C` swipeable spotlight deck) and the larger Apple Liquid Glass bottom navbar (`54px` touch tabs, `66px` translucent glass capsule, `31px` glossy Sell orb) across AR RTL / EN LTR and Light / Dark themes.
- **Limitations & next steps**: Local `supabase/migrations/20261228210100_restore_screened_listing_manifest_access.sql` remains untracked in git (not committed yet); no application code or `npm run check` changes were made in this session. Next: once owner picks the preferred mobile Profile ad-card layout + Liquid Glass navbar refinements, implement them in `profile-hub.module.css`, `profile-form.tsx`, and `globals.css` and run full checks + Playwright verification.

## 2026-12-29 — Temporary LAN phone review

- Started a four-hour private-subnet preview for the two Compare pages, their static assets and photos only, backed by the checked local build. No app changes, firewall edits or deployment. Both locales and a WebP returned 200. Admin returned 404. Unrelated navigation prefetches and Vercel Insights are intentionally unavailable.
- Fixed static chunk matching and verified 45 picker options and selection of Siux Fenix Pro 2026 in Pixel 7 emulation via the LAN address. No new build for this preview-only session. Next check actual phone connectivity and touch behavior.

## 2026-12-29 — Mobile-first responsive picker

- The same picker now fills portrait phone screens, keeps search and play-style shortcuts visible, and opens brand and year controls in a bottom sheet with live results. Larger cards retain the first visible racket on resize toggle. Wider layouts adapt to three or four columns. Landscape uses a compact header. Enlarged mobile Change targets. Carbon artwork is unchanged.
- Fixed truncated narrow search text and nested Escape closing both dialogs. Final `npm run check` passed (58 static pages). Playwright on port 3218 passed 2 access checks (8 conditional skips) and 23 configured tests (3 conditional skips). Verified both themes and RTL at 320, 390, 768, 844 landscape and 1440. Inspected Chromium screenshots for the grid, sheet, enlarged cards and comparison. Verified scroll position retained the same model on enlargement at 320 and 390. Both local routes on 3227 returned 200.
- Internal review only. The shared Vercel Insights script is unavailable locally. Physical iOS/Android keyboard behavior, safe areas and low-end device speed remain to be verified before rollout.

## 2026-12-29 — Carbon racket picker

- Change opens a localized dialog using the same Carbon renderer for selectable front-view cards. Multi-word case-insensitive search combines with brand, year and play style. The 47-model catalog has 9 brands and 4 years. Both current choices are excluded, leaving 45 alternatives before filtering. Filters reset on reopening.
- Added result count, reset and empty state. Only visible cards allocate drawing buffers. Shared static artwork across renders. All 116 images matched the uncached comparison renderer pixel for pixel in local Chromium.
- Fixed overlapping grid rows and Escape focus restoration found during review. Final `npm run check` passed. Playwright on 3218 passed 2 unconfigured access checks (8 conditional skips) and 23 configured Compare and marketplace tests (3 conditional skips). Covered combined filtering, reset, duplicate prevention, replacement, focus and row spacing at 320/390/768/1440 in both themes. Inspected 390 AR dark, 768 EN light and 1440 EN dark. Both local routes on 3227 returned 200 with two articles.
- Internal only. Vercel Insights script still returns 404 locally. Next check native select controls and picker scrolling on physical phones.

## 2026-12-29 — Compare V2 limited to a pair

- Fixed selection to two distinct rackets, removed third-slot and removal controls, and kept replacement, rotation, zoom and rounded skill highlights. The separate marketplace comparison tray is unchanged.
- `npm run check` passed. Playwright passed 2 access checks without the catalog (6 conditional skips) and 21 configured Compare V2 and marketplace tests (3 conditional skips). Inspected 390 AR dark, 768 EN light and 1440 EN dark previews. Both preview locales on port 3227 returned 200 and exactly two articles.
- Local review only. Suggested next step is optional brand and play-style filters in the existing picker for 47 models across 9 brands. No filters added this session.

## 2026-12-29 — Skill-only color highlights

- Removed overall competition, cups, skill glow and the obsolete trophy explanation. Overall remains visible. Only the unique highest rounded score and its bar use the card accent. Ties and other values stay neutral. Labels are fixed and the source dataset is unchanged.
- `npm run check` passed. Playwright passed 2 unconfigured checks (6 conditional skips) and 21 configured Compare and marketplace checks (3 conditional skips). Verified canvas colors, rounded ties and no overall trophy. Inspected 390 AR dark, 768 EN light, 1440 EN dark. Both locales returned 200 on local port 3227.
- Internal preview only. Next check accent readability on physical phones in three-card mode.

## 2026-12-29 — Rounded skill comparisons and style-colored glow

- Kept the dataset and four original labels. Numbers, labels and gauge fills use the card color. A unique highest displayed integer across selected rackets lights all three elements. No glow for tied leaders or fewer than two ratings. Only the overall trophy requires matching styles, with no award for a rounded tie.
- Verified the NOX vs Adidas example including 88.5 vs 89 Control, third-racket changes, missing ratings and overall trophies through Chromium canvas and accessibility checks. Reviewed 390 AR dark, 768 EN light and 1440 EN dark previews. Both local routes on 3227 returned 200.
- `npm run check` passed. Playwright without catalog passed 2 access checks (6 conditional skips). With catalog, Compare V2 and marketplace compare/finder passed 21 (3 conditional skips). Internal review only. Next check glow readability on physical phones, especially with three columns.

## 2026-12-29 — Same-style trophies and Carbon typography

- Mixed styles stay selectable. Overall and skill trophies only compare peers with the same style and available scores. A pair can compete alongside a third unrelated racket. Added a localized explanation for mixed selections.
- Revised the lower panel with larger year and skill text, measured model wrapping, material codes on the first line, inset footer labels and equal-width gauges. Chromium pixel checks against the Pilot matched all 116 images above y=284 without trophies.
- `npm run check` passed. Playwright on port 3218 passed 2 unconfigured access checks (6 conditional skips) and 21 configured Compare and marketplace checks (3 conditional skips). Verified actual trophy pixels for mixed and same-style selections. Reviewed 390 AR dark, 768 EN light and 1440 EN dark screenshots and checked long names and 100 scores. Both local preview routes returned 200 on port 3227.
- Still internal only. Three-up text is small at phone widths. Tap to enlarge. Next check readability on physical phones.

## 2026-12-29 — Compare winners on Carbon cards

- Removed the duplicate scores table and legend. Gold cups mark overall and skill winners on each canvas, including zoom. The original accent colors and bars now highlight winning skills. Ties share the cup, with at least two numeric ratings required. Selection uses exact scores while the original artwork still rounds. Screen readers receive the exact scores and results.
- `npm run check` passed. Browser pixel comparison of all 116 photos matched the Pilot outside result areas. Inspected 390/768/1440 screenshots. Playwright passed 2 unconfigured access checks (6 conditional skips) and 21 configured Compare and marketplace checks (3 conditional skips) after narrowing a test selector to individual skills. Tests inspect actual trophy pixels, including ties and missing scores. Both locales returned 200 on local port 3227.
- Local only. Next review should check trophy readability with three cards on a physical phone. Rounded values may look tied when exact scores differ.

## 2026-12-29 — Restored original Carbon cards in Compare V2

- Replaced the initial generic card layout with the original canvas renderer from `E:/gptChatsFolder/2026-12-24/new-chat/Raketna-Pilot.html`. This four-skill variant matches Batch 2.2. Kept its English artwork, rounded scores and top-two personal highlights. Winner trophies below use exact ratings. Serial numbers follow distinct catalog order. Tap to enlarge, especially with three columns on mobile.
- Local Chromium pixel comparison against the original Pilot renderer using identical inputs matched all 116/116 photos across 47 models at 800×1240. Inspected 390 AR dark, 768 EN light and 1440 EN dark screenshots. No physical devices tested. Shared Vercel Insights remains unavailable locally.
- `npm run check` passed. Playwright on local port 3218 passed both unconfigured access checks (6 conditional skips), then 21 tests with the batch enabled (3 conditional skips) across compare-v2 and marketplace-compare-finder, including zoom, rotation and RTL. Restarted local preview on 3227 and checked both locales returned 200 with canvas markup.
- Next step is owner review of the connected cards. The images remain limited to internal review. No deployment.

## 2026-12-29 — Raketna Compare V2, local prototype

- Added `/ar/compare` and `/en/compare` separately from the marketplace listing tray. Run locally in PowerShell with `$env:RAKETNA_COMPARE_DIR='E:/raketna-padel-rackets-batch2.2'; npm run dev -- --hostname 127.0.0.1`. The server reads the external JSON and only the selected catalog's WebPs. No review assets were copied to public or committed. Without this variable or on Vercel the page and photo endpoint return 404.
- Interpreted 47 as distinct technical models, excluding three cosmetic variants. The catalog contains 116 photos. Eight models have only a front view. The other 39 cycle through the available photos independently. Search by brand, model or year to replace a racket or add a third.
- Kept the supplied ratings and provisional flags (23 models). Counter Origin, Blade Team V2 and Carbon Force have no overall or sweet spot score. Missing scores display a dash. At least two numeric values are needed to award a row and joint leaders share the trophy.
- Next steps include confirming the catalog selection and obtaining commercial clearance before any public rollout. Batch 2.2 is internal review only. No deployment or database changes.
- Verification on the final build: `npm run check` passed (58/58 static pages). Playwright with the installed Chromium and a local server on 3218 ran `compare-v2.spec.ts` without the directory (2 passed, 6 conditional skips), then with the directory plus `marketplace-compare-finder.spec.ts` (21 passed, 3 conditional skips). This includes byte checks for all 116 photos, ties, missing ratings and both themes at 320/390/768/1440. Inspected reduced-motion screenshots at 390 AR dark, 768 EN light and 1440 EN dark. Fixed bar alignment and dark racket contrast. The shared Vercel Insights script returns 404 locally. No physical-device or Lighthouse run. Both preview locales returned 200 on loopback port 3227.

## 2026-12-28 — Instant Optimistic Feedback for Community Voting, Marketplace Save, Tabs, Filters & Buttons (local commit on `main`)

Eliminated server-wait lag on interactive toggles and navigation buttons so UI feedback renders at `0ms` while backend sync runs safely in the background (preserving server-authoritative confirmation for points/rewards/redemptions/auth/moderation).

- **Community Upvote / Downvote (`src/features/community/ideas-board-client.tsx`, `types.ts`, `community.module.css`)**:
  - Added pure `applyOptimisticVote` helper and zero-latency optimistic updates for `viewer_vote`, `upvotes_count`, `downvotes_count`, and filled thumb icons — removing the button disable during network requests.
  - Serialized per-idea background sync queue (`pendingVoteTargetRef` + `inFlightVotesRef` + `confirmedVotesRef`) so rapid clicks converge cleanly to the final choice with automatic rollback + inline error notice on failure.
- **Community Ideas / Rewards Tab Switch (`src/features/community/community-tabs.tsx`, `community-page.tsx`)**:
  - Added client `CommunityTabs` using `useTransition` + optimistic `pendingTab` so active tab underline/color flips immediately on tap while the next tab loads.
- **Marketplace Save / Heart (`src/features/marketplace/marketplace-feed-shell.tsx`, `featured-row.module.css`, `globals.css`)**:
  - Converted Save/Unsave across Grid cards, Feed posts, Featured row, Saved badge, and Saved sidebar/sheet to instant `0ms` optimistic updates with per-listing serialized sync and automatic per-listing rollback on failure (removing the global `busy` freeze across all cards).
- **Category Tabs & Sidebar Filters (`src/features/marketplace/search-controls.tsx`, `feed-sidebars.tsx`)**:
  - Added instant optimistic active state (`pendingCategory` / `pendingPatch`) so mobile category tabs and desktop sidebar category/condition/swap controls highlight immediately while `router.push` loads results.
- **Global Button Tactile Feedback (`src/components/ui/button.tsx`, `src/app/globals.css`, `community.module.css`, `featured-row.module.css`)**:
  - Added `touch-action: manipulation`, subtle `:active:not(:disabled)` press scale (`0.94–0.975`), and icon active pop transitions across site buttons, utility buttons, vote/save/compare/tab/filter controls, all respecting `@media (prefers-reduced-motion: reduce)`.
- **Verification**:
  - `npm run check` (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` 55/55 routes): **PASS**.
  - `npm run test:unit`: **194/194 PASS** (added `applyOptimisticVote` toggle/switch/clamp tests in `tests/unit/community-and-rewards.test.ts`).
  - `CI=1 npx playwright test tests/e2e/foundation.spec.ts tests/e2e/feed.spec.ts tests/e2e/marketplace-compare-finder.spec.ts`: **42/42 PASS** (`0` failed, `0` flaky).
- **Next**: Ready to push to `origin/main` and deploy on owner confirmation.

## 2026-12-27 — Production Rollout: Community/Rewards, Profile, PDP, Storefront, Footer Badges & Mobile Nav UX Polish

Ported all 8 approved UX polish commits from `feat/ux-declutter-pass` (`2e5dc61..03fd466`) onto `main` while preserving Welcome Gift 250 Points (`WelcomeGiftSlot`, unclaimed Rewards entry, toast, i18n keys) and the true HTTP `404` dynamic-route fix.

- **Included polish updates**:
  - **Community & Rewards (`rewards-panel-client.tsx`, `community.module.css`)**: Merged top balance + weekly share strip, compact share/copy/QR controls, equal-height redeem catalog cards, unified tabbed Redemptions / Points Activity card with keyboard navigation, and preserved the Welcome Gift unclaimed entry + toast.
  - **My Profile (`profile-form.tsx`, `profile-hub.module.css`, `profile-rewards-card.tsx`)**: Decluttered profile hub layout, balanced quick-share / copy controls, and fixed QR expansion & `360px` wrapping.
  - **Header & Mobile Bottom Nav (`site-header.tsx`, `mobile-bottom-nav.tsx`, `globals.css`)**: Desktop header shows user avatar + `My profile` / `صفحتي`; slimmer mobile bottom nav with equalized `22px` icons and slightly larger `25px` Sell badge.
  - **Product Detail & Public Storefront (`public-detail.tsx`, `dismissible-safety-tip.tsx`, `public-page.tsx`, `about/page.tsx`)**: One-time dismissible PDP safety tips & Rewards notice (no returning-visitor flash, restricted-storage safe, linked to About), removed repeated `How it works` block from homepage and duplicate storefront URL text, aligned `Padel shop` badge.
  - **Footer (`site-footer.tsx`, `social-links.tsx`, `messages/{en,ar}.json`)**: Added official-style Google Play & App Store "Coming soon" badges alongside Instagram/TikTok links.
- **Verification**:
  - `npm run check` (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` 55/55 routes): **PASS**.
  - `npm run test:unit`: **193/193 PASS**.
  - `CI=1 npm run test:e2e`: **56/56 PASS** (`0` failed).
  - Connected `PADELHUB_AUTH_E2E=1` Playwright (`account.spec.ts` + `buyer-experience.spec.ts`, desktop & mobile): **10/10 PASS** (updated desktop/mobile account nav label expectations and storefront meta check to match the approved polish).

## 2026-12-27 — Production Rollout: Raketna Welcome Gift | 250 Points + True HTTP 404 Fix (`456195c` LIVE at `https://raketna.com`)

Completed authorized production rollout of `feat/welcome-gift-250` (`456195c`) to both staging and production Supabase projects and Vercel Production (`https://raketna.com`).

- **Remote Supabase migrations applied**:
  - **`padelhub-staging` (`sxghreukdkxclymysryp`)**: Applied `welcome_gift_explicit_claim` (recorded version `20261227211344`).
  - **`padelhub-prod` (`ernfqdooxvopxslotebs`)**: Applied `welcome_gift_explicit_claim` (recorded version `20261227211422`).
  - Verified live on `padelhub-prod`: `get_my_rewards_dashboard` (`stable`, `authenticated` only), `get_welcome_gift_state` (`stable`, `anon` + `authenticated`), and `claim_welcome_gift` (`volatile`, `authenticated` only) all carry `security definer`, `search_path=""`, `TimeZone=UTC`, and zero `PUBLIC` grants; `get_advisors(security)` reports zero new errors; owner's pre-existing `public.platform_settings` (`rewards_welcome_grant_enabled = true`, `rewards_welcome_grant_points = 250`) preserved untouched; rolled-back `anon` check returned `{"enabled":true,"points":250,"audience":"guest","eligible":true,"claimed":false,"account_key":null}`.
- **Deploy & Production Smoke (`https://raketna.com`, `origin/main` @ `456195c`)**:
  - Fast-forward merged `feat/welcome-gift-250` (`cd40b24..456195c`) into `main` and pushed to `origin/main` (preserving all unrelated local untracked files).
  - **Live read-only HTTP & Playwright smoke checks on `https://raketna.com`**:
    - True HTTP `404` restored on `/en/does-not-exist`, `/en/@nonexistent_smoke_check_xyz`, `/en/sellers/nonexistent_smoke_check_xyz`, and `/en/equipment/00000000-0000-0000-0000-000000000000`.
    - Admin fail-closed: `/en/admin` and `/en/admin/community` return `307 -> /en/auth/signin`.
    - EN Desktop (`1440×900`): Welcome Gift guest modal (`Welcome gift`, `250 points`, `Sign up to claim`) renders cleanly; CTA opens `/en/auth/signup?gift=welcome` with contextual notice (`Create a Personal account to claim your 250 welcome points.`); dismissing modal reveals homepage with `31/31` listing photos decoded (`0` broken); `/en/community` and `/en/community?tab=rewards` load with `0` browser `pageerror`s.
    - AR Mobile (`390×844`): Welcome Gift guest modal (`هدية الترحيب`, `250 نقطة`, `سجّل لاستلام الهدية`) renders cleanly in RTL with `0` horizontal overflow and `0` browser `pageerror`s.

## 2026-12-27 — Raketna Welcome Gift | 250 Points (`feat/welcome-gift-250`, merged to `main` in `456195c`)

Implemented the approved one-time 250-point Welcome Gift experience on dedicated branch `feat/welcome-gift-250` branched off latest `origin/main` (`cd40b24`), faithfully reproducing `Raketna-Welcome.html` while converting welcome-bonus granting from automatic dashboard credit to explicit, server-authorized claiming. Local verification fixtures kept `public.platform_settings.rewards_welcome_grant_enabled = false` by default.

- **Critical backend change — forward-only migration (`supabase/migrations/20261227152538_welcome_gift_explicit_claim.sql`)**:
  - Replaced `public.get_my_rewards_dashboard()` as strictly read-only (`stable`), removing automatic `welcome_grant` insertion on Rewards/Profile loads and adding `welcome_claimed` and `welcome_eligible`.
  - Added `public.get_welcome_gift_state()` (`stable`, `anon` & `authenticated`) with explicit `current_user = 'anon'` guard so guests receive only minimum public campaign state (`enabled`, `points`, `audience: 'guest'`) and signed-in accounts receive eligibility + non-sensitive `public_id` as `account_key`. Excludes Business, suspended/restricted, pending-deletion, and already-claimed accounts.
  - Added `public.claim_welcome_gift()` (`volatile`, `authenticated` only, zero client parameters, `READ COMMITTED`, `verified_auth_caller`, `require_mutable_account`, locks `platform_settings FOR SHARE`, `seller_profiles FOR SHARE`, and `ensure_reward_account_for_update`, inserts atomically with `on conflict (unique_grant_key) where unique_grant_key is not null do nothing` using existing `welcome:<user_id>` key, updates spendable & lifetime balances atomically, and returns the created ledger entry).
- **Approved Welcome Gift UI (`src/features/rewards/welcome-gift-{artwork,modal,slot,toast}.tsx`, `welcome-gift.module.css`)**:
  - Reused the verbatim inline SVG artwork from `Raketna-Welcome.html` with `useId()`-scoped `<defs>` IDs (midnight-black gift box, royal-blue satin ribbon, silver Raketna monogram, yellow padel ball) inside the dark premium card (`#354c7a → #182339 → #10131b`, `max-width: 384px`, `26px` radius) across both light and dark website themes, EN LTR and AR RTL. Removed all prototype-only controls.
  - Mounted via `<Suspense fallback={null}><WelcomeGiftSlot /></Suspense>` on the main marketplace homepage (`src/features/marketplace/marketplace-page.tsx`) only after server auth/eligibility resolves, avoiding flashes or collisions with open dialogs, PDP visits, auth, editor, or admin routes.
  - Signed-in flow: pending CTA lock → server claim → modal closes → compact dark toast (`250 points added` / `ضفنا 250 نقطة لرصيدك` + `View rewards` / `المكافآت`, 4.5s auto-dismiss, `role="status"`, no auto-redirect) → immediate balance/lifetime/activity sync across tabs. Cleanly handles transient failures with inline retry, `already_claimed` from another tab (closes + refreshes, no misleading toast), and mid-claim campaign disable (closes cleanly, 0 points).
  - Dismissal: Close button, Escape, backdrop click, Radix Dialog focus trap/restore, and separate 7-day `localStorage` suppression keys for guest vs per-account member (`raketna:welcome-gift:dismissed:guest` vs `raketna:welcome-gift:dismissed:member:<public_id>`). Dismissing never awards points; eligible signed-in users can still claim via the compact unclaimed gift entry added inside `/community?tab=rewards` (`src/features/rewards/rewards-panel-client.tsx`).
- **Guest auth intent & return-to-marketplace flow (`src/features/auth/*`, `src/app/[locale]/auth/{signin,signup,callback}`, `src/features/profile/actions.ts`, `src/i18n/client-messages.ts`, `messages/{en,ar}.json`)**:
  - Strict allowlisted `gift=welcome` param and HttpOnly `raketna_welcome_gift_intent=1` cookie preserve intent across email signup/confirmation, sign-in, Google OAuth, and first-time Personal profile onboarding, returning eligible users to `/${locale}?welcome_gift=1` with contextual signup/sign-in banners — still requiring an explicit `Claim gift` click (never auto-granting on auth or onboarding).
  - Added `welcomeGift` to `PUBLIC_FULL_NAMESPACES` in `src/i18n/client-messages.ts` (caught by connected browser verification) and synced `ProfileRewardsCard` / `RewardsPanelClient` on cross-tab claims.
- **Exact checks & results**:
  - `npm run check` (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` 55/55 routes): **PASS**.
  - Full unit test suite (`tests/unit/*.test.ts`): **193/193 PASS** (including new Welcome Gift state/claim parser, 7-day guest/member TTL isolation, auth allowlist, and client-message allowlist tests).
  - SQL pgTAP (`supabase/tests/community-and-rewards.test.sql` against disposable Postgres 17): **107/107 PASS** (verifying disabled/enabled, anon isolation, zero auto-grant on dashboard read, explicit claim, duplicate claim, account switch + campaign toggle, Business, and pending deletion).
  - Concurrency race harness (`scripts/test-community-rewards-races.mjs`): **7/7 PASS** (including new Race 7 `concurrent_welcome_gift_claim`: 10 simultaneous calls → exactly 1 grant of 250 pts).
  - Connected local browser verification (`next start` production build + local Docker Supabase `supabase_db_padelhub-local`, isolated fixtures cleaned up and `rewards_welcome_grant_enabled` restored to `false`): **PASS** across all scenarios (T0–T8: campaign OFF/ON, guest flow + contextual signup/signin notices + 7-day suppression, no auto-grant on Profile/Rewards/PDP, EN/AR LTR/RTL, light/dark, `360px`/`390px`/`1440px` with zero overflow, onboarding return + explicit claim, dismissal + manual Rewards claim, Business/pending-deletion/previously-rewarded exclusion, mid-claim campaign disable, simulated network failure + retry). Captured all 8 required screenshots + prototype reference render for owner visual review.
  - **CI Playwright E2E suite (`CI=1 npm run test:e2e`)**: Fixed all 6 pre-existing post-UX-declutter assertions in `tests/e2e/foundation.spec.ts` (desktop `Sign in` in `.site-header .header-actions`) and `tests/e2e/marketplace-compare-finder.spec.ts` (concise Finder subtitle, zero-shift `aria-pressed="true"` pills preserving `>= 4.5` light/dark contrast, and mobile Compare `::after` `>= 44px` hit-target check). Full local GitHub Actions CI run: `npm run check` **PASS**, `npm run test:unit` **193/193 PASS**, `CI=1 npm run test:e2e` **56/56 PASS (0 failed)**.
  - **Connected Auth-Fixture E2E suite (`PADELHUB_AUTH_E2E=1`, all 24/24 tests across desktop + mobile)**:
    - **Confirmed & fixed real production HTTP 404 regression**: Removed `src/app/[locale]/[handle]/loading.tsx`, `src/app/[locale]/sellers/[username]/loading.tsx`, and orphaned `src/app/[locale]/equipment/[id]/loading.tsx` — in Next.js 16, `loading.tsx` wraps the route in `<Suspense>` and flushes HTTP `200 OK` headers before `notFound()` executes, turning hidden/suspended seller profiles (`/@username`), removed/missing ads (`/equipment/:id`), and unknown single-segment paths into HTTP `200` soft-404s. Removing those 3 `loading.tsx` files restored immediate true HTTP `404` revocation across all 5 public surfaces (`admin-sellers.spec.ts`, `admin.spec.ts`, `account.spec.ts`).
    - Aligned stale post-UX-declutter & Next.js 16 `<Activity mode="hidden">` selectors in `tests/e2e/{account,admin,buyer-experience,media-optimization,seller-experience}.spec.ts` (`getByRole('main')`/`:visible` scoping, Step-2 submit navigation, `New ad` disclosure, `Not submitted` draft badge, current light `--ink` token, and offscreen lazy-loaded gallery exclusion).
    - Verified **24/24 PASS** (`account` ×8, `admin` ×2, `admin-growth` ×2, `admin-review-workbench` ×2, `admin-sellers` ×2, `buyer-experience` ×2, `media-optimization` ×2, `seller-experience` ×4), followed by clean `npm run check` + `193/193` unit + `56/56` CI E2E.
- **Status**: Applied to staging (`20261227211344`) and production (`20261227211422`), merged into `main`, and verified live at `https://raketna.com` (see rollout entry above).

## 2026-12-27 — Production SEO Favicon Fix (`public/favicon-96x96.png` & stable root icons)

Fixed search-engine favicon discovery (Google old logo cache / Bing generic globe) with a minimal, dependency-free production update preserving PWA functionality and all existing modern brand assets (white R with `#608FFF` blue accent on black):

- **Stable root favicon assets (`public/favicon-96x96.png`, `public/favicon.ico`, `public/icon.svg`, `public/apple-icon.png`, `public/apple-touch-icon.png`)**: Generated crisp `96×96` `public/favicon-96x96.png` (`1,482` bytes) from `icon.svg` via `sharp`, and moved `favicon.ico` (`16×16, 32×32, 48×48`), `icon.svg`, and `apple-icon.png` (`180×180`) from `src/app/` to `public/` so Next.js no longer emits hashed URLs or misdeclared `sizes="16x16"` for the multi-frame `.ico`.
- **Explicit metadata & WebSite structured data (`src/components/layout/locale-document.tsx`, `src/lib/seo.ts`, `tests/unit/seo.test.ts`)**: Declared stable `icons` in `generateMetadata` (`/favicon-96x96.png` `96x96`, `/icon.svg` `any`, `/favicon.ico` `16x16 32x32 48x48`, `shortcut` `/favicon.ico`, `apple` `/apple-touch-icon.png` `180x180`), aligned `WebSite` JSON-LD `url` to root `https://raketna.com/` with bilingual `alternateName` (`Raketna` ↔ `راكتنا`), and added unit tests verifying actual asset dimensions and WebSite JSON-LD.
- **Checks**: `npm run check` (`eslint .`, `tsc --noEmit`, `next build --webpack` 55/55 routes), unit tests (**187/187 PASS**), local `next start` HTML/MIME check, and live production verification on `https://raketna.com` (EN & AR `<head>` `<link>` tags, WebSite JSON-LD, HTTP `200` with no redirects and exact MIME types for all favicon/PWA/robots assets).

## 2026-12-27 — Production Rollout: Release 1 Community & Rewards + Always-Pin 3 Most Recent (`cf8c191` LIVE at `https://raketna.com`)

Completed authorized production rollout of Release 1 (`cf8c191`) to `padelhub-prod` (`ernfqdooxvopxslotebs`) and Vercel Production (`https://raketna.com`, deployment `dpl_21QrhB9JhpLg4WviKPx5zshxk4ZV`).

- **Pre-flight safety checks & backup**:
  - Verified `padelhub-prod` (`ernfqdooxvopxslotebs`, `eu-central-1`, `ACTIVE_HEALTHY`, Postgres `17.12.0.002`, `media-private` private bucket).
  - Verified live in production that all schema/function effects of the 3 unrecorded historical migrations (`20261210150000`, `20261211183000`, `20261214000000`) plus Featured prerequisites already existed — none were replayed or auto-repaired.
  - Saved a 2.1 MB pre-migration logical backup (`public`, `private`, `supabase_migrations`) outside the repo prior to DDL.
- **4 Release Migrations applied atomically in order (no `--include-all`)**:
  1. `20261226180000_community_ideas_v1.sql` — applied & recorded.
  2. `20261226181000_rewards_ledger_and_redemptions_v1.sql` — applied & recorded.
  3. `20261226210000_community_rewards_v1_hardening.sql` — applied & recorded.
  4. `20261227000501_homepage_pin_three_most_recent.sql` — applied & recorded.
  - Confirmed `public.platform_settings.rewards_welcome_grant_enabled = false` (**OFF**), `private.featured_runtime_state.is_enabled = true`, and the 3 historical migration records untouched.
- **Deploy & Production Smoke (`https://raketna.com`, `dpl_21QrhB9JhpLg4WviKPx5zshxk4ZV`, `cf8c191`)**:
  - Fast-forward merged `cf8c191` into `main` (`63ef89c..cf8c191`) and pushed to `origin/main`.
  - **Homepage 3-pin check (past midnight Cairo, 0 listings today)**: Confirmed `browse_featured_listings()` and live `https://raketna.com/en` pin the exact 3 newest active organic listings (`b41980d7…`, `ebae35c2…`, `bd9e566a…` from Dec 26) with `today_pinned_count = 3` and the `More gear` divider rendering in Feed view.
  - **Marketplace, Search & Photos**: All 11 public routes (`/en`, `/ar`, category/search filters, listing detail, `/en` & `/ar` Community & Rewards, `/en` & `/ar` sign-in) returned `200`; listing photo `/api/media/...` returned `200 image/webp` (`public, max-age=300`, `x-vercel-cache=HIT`).
  - **Community, Rewards, Admin & Security**: `/ar/community` RTL + mobile `Suggest an idea` CTA verified; zero deferred features (`Level 1`, `Saturday Challenge`, `Token Pass`, `Scout`) exposed; zero browser `pageerror`s; anon `/en/admin` and `/en/admin/community` fail closed (`3xx`/`404`); cross-origin `POST /api/account/avatar` returned `403`.
- **Next**: Owner can activate welcome grants separately via `/admin/community` when ready for launch.

## 2026-12-27 — Homepage Always-Pin 3 Most Recent Organic Listings (`20261227000501`, applied to staging ONLY)

Removed the calendar-day `m.published_at >= today_start` restriction from homepage organic pinning via one forward-only SQL migration (`supabase/migrations/20261227000501_homepage_pin_three_most_recent.sql`) without editing any prior migration, adding queries/cron/dependencies, or touching production.

- **Forward-only SQL migration (`supabase/migrations/20261227000501_homepage_pin_three_most_recent.sql`)**:
  - Updated `public.search_public_listings` (from `20261226025807`) and `public.browse_featured_listings` (from `20261226210000`, preserving exact 3:1 paid-to-reward rotation, owners, `search_path = ''`, and ACLs) to always pin the 3 most recently published eligible organic listings (`order by m.published_at desc, m.id`, excluding Featured winners `w.id is null` in `browse_featured_listings`) regardless of publication date.
  - Preserved hourly deterministic shuffle (`md5(shuffle_hour::text || ':' || m.id::text)`) for all remaining organic listings, pagination/snapshot stability, filters, search, explicit sorting, `latest_published_at`, and `today_pinned_count` (keeping the `More gear` divider working with zero frontend changes).
- **Regression tests (`supabase/tests/homepage-shuffle.test.sql`)**: Expanded from 17 to **29/29** pgTAP assertions covering zero listings published today, only 1 or 2 published today (plus deterministic `id` tie-breaker), 3 newest spanning different days, midnight rollover, new publication displacing the 3rd pin into the shuffled pool, and Featured winner exclusion with zero duplicates across Featured, organic pins, and pagination.
- **Exact checks & results**:
  - `npm run check`: **PASS** (`eslint .` 0 errors, `tsc --noEmit` 0 errors, `next build --webpack` 58/58 routes); unit tests: **186/186 PASS**.
  - Disposable local Postgres 17 (63 migrations): `homepage-shuffle.test.sql` (**29/29**), `community-and-rewards.test.sql` (**90/90**), `marketplace.test.sql` (**54/54**), `scripts/test-featured-hardening-a.mjs` (**PASS**, A01–A10 + R01–R09).
  - **`padelhub-staging` (`sxghreukdkxclymysryp`)**: Applied `20261227000501_homepage_pin_three_most_recent.sql` (`63/63` migrations, `rewards_welcome_grant_enabled = false`), verified live function owners/bodies, and ran a rolled-back live transaction confirming 3 pins with zero listings today and Featured winner exclusion with zero duplicates.
  - **Production (`ernfqdooxvopxslotebs`)**: Not modified. Read-only `list_migrations` confirmed production needs 4 new Release 1 + homepage-pin migrations (`20261226180000`, `20261226181000`, `20261226210000`, `20261227000501`).

## 2026-12-27 — Release 1 Staging Migration, Preview Deploy & Hosted Smoke (`padelhub-staging` ONLY)

Executed authorized staging rollout for Release 1 Community & Rewards (`feat/community-rewards-v1`, commit `3d1ba45`). Production (`ernfqdooxvopxslotebs`) and `main` were NOT touched.

- **Staging DB migrations (`padelhub-staging` / `sxghreukdkxclymysryp`)**:
  - Re-verified exact 18-migration dry-run plan before applying (`20261215101938` through `20261226210000`, skipping already-applied `20261215185754`).
  - Applied all 18 migrations cleanly via `supabase db push --remote=... --include-all --skip-vault --yes`.
  - Confirmed `62/62` migrations recorded, `public.platform_settings.rewards_welcome_grant_enabled = false` (**OFF**), `admin_dashboard_overview()` fix intact, and `media-private` bucket private (`public=false`, `8 MiB`, `image/webp`).
- **Isolated Vercel Staging Preview**:
  - Pushed `3d1ba45` to `origin/staging` (zero changes to `main` or production); Vercel Preview build `dpl_BH8JL2qfkfFXWyuUUCZWnxio68Dc` reached `Ready` (`fra1`), bound exclusively to `Preview (staging)` env vars (`PADELHUB_SUPABASE_URL = https://sxghreukdkxclymysryp.supabase.co`, `PADELHUB_APP_ORIGIN = https://padel-hub-git-staging-zeyadkhaled2s-projects.vercel.app`).
- **Connected hosted-staging smoke suite (real hosted `sxghreukdkxclymysryp` Auth + TOTP MFA + `media-private` Storage + Next.js server, isolated synthetic fixtures cleaned up on exit)**:
  - **STG 1 (Existing marketplace)**: EN/AR homepage rendering, public profile `/@handle`, and hosted `media-private` listing photo delivery (`200 image/webp`) — **PASS**.
  - **STG 2 (Rewards & Origin guard)**: Welcome grants OFF (`0` balance on fresh account), `499/500` progress bar capped at `99%`, H3 cross-origin avatar POST rejected `403`, and Share Profile (cancel=0, success=+50) + Copy QR (+50) combined 50-pt weekly allowance — **PASS**.
  - **STG 3 (Community)**: Anonymous idea submission with WhatsApp consent, MFA admin view showing `@handle` + consented WhatsApp + welcome switch `OFF`, manual publish, exactly-once 150-pt idea reward, zero PII in public `/en/community` HTML, and voting — **PASS**.
  - **STG 4 (Avatar moderation)**: 500-pt permanent unlock, real PNG upload to hosted `media-private`, pending `404` → MFA admin approve → `200 image/webp`, and single-step preset restore clearing custom avatar while preserving permanent unlock — **PASS**.
  - **STG 5 (Featured ads & Business)**: Paid `standalone` Business credit grant/redemption + Personal 72h reward boost UI redemption (`1,000` pts deducted, lifetime `1,500` preserved, instant history sync), verified `reward_boost` non-transferable + 3:1 paid-majority rotation across 3 snapshot turns with zero duplicates, and Business free custom avatar entitlement intact — **PASS**.
  - Post-smoke audit confirmed `0` leftover smoke users, `0` smoke ideas, `0` smoke listings, and `rewards_welcome_grant_enabled = false`.
- **Remaining before Production**: Owner iPhone test on the staging preview URL (native iOS share sheet, Copy Link, Copy QR, RTL/LTR mobile feel, avatar upload), final sign-off on the 5 working product defaults (especially welcome grants OFF vs ON), and checking production's exact missing migration set before any prod rollout.

## 2026-12-27 — Release 1 Staging Readiness & Full Integration Verification (local branch `feat/community-rewards-v1`, NOT pushed/deployed)

Completed final staging-readiness audit and full local integration verification on top of approved UI commit `1f3a878`. No push, deployment, staging modification, or production access occurred.

- **Staging migration audit (read-only against `padelhub-staging` `sxghreukdkxclymysryp`)**:
  - Staging has **44** applied migrations (`20261116000100`–`20261215033522` plus out-of-order `20261215185754_fix_admin_overview_audit_targets`), versus **62** in the repo (**18 missing**: `20261215101938` admin bulk import prerequisite, 5 Featured migrations `20261215130000`–`20261215220000`, 9 intermediate app/homepage migrations `20261216000000`–`20261226025807`, and 3 Community & Rewards migrations `20261226180000`–`20261226210000`).
  - Verified locally on a disposable Postgres 17 database that replaying staging's exact 44 applied migrations followed by the 18 missing migrations in chronological order succeeds cleanly, preserves `20261215185754`, keeps `rewards_welcome_grant_enabled = false`, and passes `community-and-rewards.test.sql` (**90/90**).
- **Two confirmed defects fixed minimally**:
  1. **Progress bar visual 100% before threshold (`src/features/rewards/types.ts`, `tests/unit/community-and-rewards.test.ts`)**: `computeNextRewardProgress` previously used `Math.round((safeBalance / targetPoints) * 100)`, producing `percent = 100` at `498–499/500` and `995–999/1000` while `ready = false`. Changed to `ready ? 100 : Math.min(99, Math.floor((safeBalance / targetPoints) * 100))` with regression tests and live DOM `inlineSize === '99%'` verification on both `/account` and `/community?tab=rewards`.
  2. **Stale redemption history after live redemption (`src/features/rewards/rewards-panel-client.tsx`)**: After `unlockCustomAvatarAction` or `redeemRewardBoostAction`, `revalidateRewardsPaths()` sent a refreshed `initial` prop, but `RewardsPanelClient` ignored subsequent `initial` updates so newly redeemed rows did not appear in Redemption History until a manual reload. Added render-time `prevInitial !== initial` sync (zero extra requests, `react-hooks/set-state-in-effect` compliant).

Exact checks & results:
- **`npm run check`**: **PASS** (`eslint .` 0 errors/warnings, `next typegen && tsc --noEmit` 0 errors, `next build --webpack` **58/58 routes**).
- **Unit tests (`node --import ./tests/unit/register.mjs --test --test-concurrency=4 "tests/unit/*.test.ts"`)**: **186/186 PASS**.
- **Disposable local Postgres 17 suites**:
  - `community-and-rewards.test.sql`: **90/90 PASS** (exact staging out-of-order replay AND fresh 62-migration replay).
  - `scripts/test-community-rewards-races.mjs`: **6/6 PASS** (`final spendable=170, lifetime=1670`).
  - Featured Ads DB & concurrency regressions: `test-featured-hardening-a.mjs` (**PASS**, A01–A10 + R01–R09), `test-featured-phase2-db.mjs` (**PASS**, 54/54 + 3 races), `test-featured-agent-b-db.mjs` (**PASS**, B01–B10 + races).
  - Core SQL regressions: `profiles.test.sql` (**73/73**), `public-profiles.test.sql` (**14/14**), `avatar-presets.test.sql` (**10/10**), `marketplace.test.sql` (**54/54**), `homepage-shuffle.test.sql` (**17/17**), `photos.test.sql` (**18/18**).
- **Connected local E2E (`next start` + local Docker Supabase Auth/MFA/Storage)**: **PASS** — 499/500 progress cap (`99%`), Share Profile (cancel=0, success=+50), Copy Link, and Copy QR combined 50-pt weekly allowance, anonymous submission + admin-only identity/WhatsApp visibility + publish + exactly-once 150-pt reward + 0-pt voting, 500-pt avatar unlock + real PNG upload + pending `404`→approved `200` + single-step preset restore retaining unlock, 1,000-pt 72h boost UI redemption + instant history sync + lifetime separation, Business entitlements intact, welcome grant OFF, and zero deferred features (levels, Saturday Challenge, AI, Scout) in UI.
- **Blocked / remaining**: Approval required before applying the 18 missing migrations to `padelhub-staging` (`--include-all` needed because of out-of-order `20261215185754`) and executing staging smoke + physical iOS/Android OS share-sheet spot check.

## 2026-12-26 — Community & Rewards Release 1 UI Polish Pass (local branch `feat/community-rewards-v1`, NOT pushed/deployed)

Completed the focused pre-ship UI polish pass on top of P3 baseline `b4e484d` with zero new dependencies, zero DB/permission/points/timing/eligibility/welcome-default changes, and zero deferred features. No push, deployment, or staging/production access occurred.

- **1. Easier mobile posting & RTL bidi polish (`src/features/community/community-page.tsx`, `ideas-board-client.tsx`, `community.module.css`, `messages/{en,ar}.json`)**:
  - Removed the redundant `Community` eyebrow and bulky intro copy; kept a single `<h1>` heading and the `Ideas / Rewards` switch, with the voting rule stated once above the feed.
  - Below `960px`, placed a visible `"Suggest an idea"` / `"اقترح فكرة"` action above the first idea (including on page 2) that reveals the **same reused composer form** in place above the feed (collapsed initially; guests follow `/auth/signin`; stays open on validation errors and shows confirmation after submit; preserves anonymous-to-public / visible-to-admin notice, both independent unchecked consents, and reachable `My submissions`). Desktop (`>= 960px`) preserves the side composer column.
  - Set user-generated idea bodies to `dir="auto"` with logical alignment (`text-align: start; unicode-bidi: plaintext`) and isolated counts, signed amounts, and timestamps with `<bdi>` while preserving `44px` vote targets, active vote states, totals, and pagination.
- **2. Simplified My Profile Rewards card (`src/features/rewards/profile-rewards-card.tsx`, `src/features/profile/profile-form.tsx`, `src/features/rewards/types.ts`, `community.module.css`, `messages/{en,ar}.json`)**:
  - Consolidated into one compact panel: available balance + quiet `"View rewards"` / `"عرض المكافآت"` link (lifetime earned kept strictly in the full Rewards view), one progress bar + one short goal line (e.g., `"150 points to unlock your profile photo"` / `"فاضلك 150 نقطة وتفتح صورة البروفايل"`), and a non-auto-redeeming ready link at goal completion.
  - Collapsed weekly sharing to one compact row: eligible users see `"Share profile · +50"` / `"شارك بروفايلك · +50"` + copy link (QR stays reachable in the profile header); collected users see one compact line with the localized `Africa/Cairo` weekday reset date (`formatCairoWeekdayDate` with `numberingSystem: 'latn'` for uniform Arabic digits), hiding "next collection" when available. Removed the duplicate permanent success/already-collected banner while keeping `sr-only` status announcements, cancellation/error feedback, and instant balance sync across header copy, QR, and card share.
- **3. Shortened full Rewards view (`src/features/rewards/rewards-panel-client.tsx`, `community.module.css`, `messages/{en,ar}.json`)**:
  - Compacted top balance + secondary lifetime earned + brief dismissible welcome banner; kept desktop side-by-side / mobile stacked catalog cards.
  - Displayed direct per-reward point shortfalls when balance is insufficient and hid the ad `<select>` until the user can redeem; replaced the amber warning box with a calm neutral priority note preserving 3:1 weight, no guaranteed views, non-transferability, and non-conversion terms before confirmation.
  - Replaced the forced `520px` mobile redemption table with stacked labeled cards below `640px` (zero horizontal scroll; desktop table preserved), moved Recent Points Activity into a collapsed native `<details>` disclosure, and ensured `< 960px` bottom padding clears the mobile bottom navigation bar.

Exact checks & results:
- **Static checks & build (`npm run check`)**: `eslint .` (0 errors/warnings), `next typegen && tsc --noEmit` (0 errors), `next build --webpack` (**58/58 routes**).
- **Unit tests (`node --import ./tests/unit/register.mjs --test --test-concurrency=4 "tests/unit/*.test.ts"`)**: **186/186 passed** (including `formatCairoWeekdayDate` EN/AR test and `2,318/2,318` EN/AR message parity).
- **Connected local Chromium verification (`next start` + local Docker Supabase, isolated fixtures cleaned on exit)**: **PASS** across `390px`, `360px`, and `1440px` in EN & AR RTL, light & dark — verified 20 ideas on page 1, page-2 mobile CTA, guest `/auth/signin` link, signed-in toggle + single reused form + validation keep-open + unchecked consents + submit confirmation + reachable `My submissions`, English idea `dir="auto"` in Arabic RTL, available/collected/unavailable/ready Profile Rewards card states, instant header-copy sync (`350→400`, exact 1 server-action POST, zero duplicate banner, zero auto-redeem), Rewards shortfall with hidden ad selector, neutral 3:1 priority note, mobile stacked history (zero sideways scroll), desktop table, collapsed `<details>` activity disclosure clearing `.mobile-bottom-nav`, and zero console/page errors.
- **Blocked checks**: Physical iOS/Android device testing (native OS share sheet) — **BLOCKED** (no physical handset connected locally; tested in Chromium `390×844` and `360×800`). Staging/production verification — **BLOCKED** (not authorized; staging also lacks prerequisite Featured baseline migrations).
- **Next**: Owner visual review of captured EN/AR mobile & desktop screenshots before any staging/production rollout.

## 2026-12-26 — P3 Hardening & Connected Verification for Community & Rewards V1 (local branch `feat/community-rewards-v1`, NOT pushed/deployed)

Implemented and verified all 10 P2 independent-review fixes (`H1`, `H2`, `H3`, `H4+M1`, `M2`, `M3`, `M4`, `L1`, `#9 Pagination`, `#10 Storage lifecycle`) plus two additional SQL defects surfaced by live Postgres and connected PostgREST verification (weighted Featured `ring_size` over-counting `sum(c.weight)` instead of `count(*)` on expanded tickets, `STABLE` admin read RPCs calling `FOR SHARE`, and 3-valued `NULL` boolean on `admin_list_pending_avatars.is_current`). No push, deployment, staging/production mutation, billing change, or welcome-grant activation occurred.

- **Forward-only DB hardening (`supabase/migrations/20261226210000_community_rewards_v1_hardening.sql`)**:
  - **H1**: Added pure `STABLE` MFA-admin reader helper `private.require_mfa_admin_reader()` (no `FOR SHARE` in read-only transactions) and narrow `public.admin_get_rewards_settings()` read RPC (zero broadened `platform_settings` table grants); migrated all 5 `STABLE` MFA-admin read RPCs (`admin_get_rewards_settings`, `admin_get_avatar_delivery`, `admin_list_community_ideas`, `admin_lookup_reward_account`, `admin_list_pending_avatars`) to it and fixed `coalesce(..., false)` on `is_current`.
  - **H4+M1**: Added `public.seller_profiles.pending_avatar_media_id` (+ FK + `private.guard_attachment()` check) and `'superseded'` status on `private.profile_avatar_reviews`. Uploading a replacement attaches to `pending_avatar_media_id` while keeping approved `avatar_media_id` publicly served; rejecting clears only `pending_avatar_media_id`; uploading a newer replacement or choosing a preset/initials marks prior pending uploads `'superseded'` so late/out-of-order approvals fail `PT409`; permanent unlock is preserved.
  - **M3**: Added `pg_advisory_xact_lock` + conflicting-reuse validation (`PT409` if same `idempotency_key` is reused with changed `user_id`, `points_delta`, or `reason`) to `public.admin_adjust_reward_points`.
  - **#10**: Added `service_role`-only `public.is_media_asset_unreferenced(uuid)` to verify zero DB references before failed-attempt orphan storage cleanup.
  - **Bonus rotation fix**: Fixed `weighted_tickets.ring_size` in `public.browse_featured_listings` from `sum(c.weight) over ()` to `count(*) over ()` on expanded ticket rows so 3:1 paid-to-reward rotation wraps cleanly across every turn.
- **App, UI, & Localization (`src/features/{admin,community,featured,listings,marketplace,photos,profile,rewards}/*`, `src/components/layout/*`, `src/app/[locale]/community/page.tsx`, `messages/{en,ar}.json`, `docs/COMMUNITY_AND_REWARDS_V1.md`)**:
  - **H1**: Replaced direct `platform_settings` table read in `src/features/admin/community-page.tsx` with `fetchAdminRewardsSettings(gate.client)`; failed reads render an unavailable alert and disable the toggle controls.
  - **H2**: Added `'reward_boost'` to `ownerFeaturedBoostSchema`, added `sourceRewardBoost` EN/AR labels in `src/features/featured/types.ts` + `messages/{en,ar}.json`, and hid unsupported expired-replacement/transfer controls for `reward_boost` in `src/features/admin/featured-credits.tsx`.
  - **H3 + #10**: Extracted testable `createAvatarHandlers` (`src/features/photos/avatar-handlers-core.ts`) enforcing strict `Origin` equality (missing, `"null"`, and mismatched `Origin` fail `403` before auth/Sharp/Storage), pre-checking profile eligibility and optimistic `version` before rate-limit/Sharp/Storage, tracking uploaded keys per attempt, cleaning up partial storage failures and confirmed-unreferenced deterministic DB rejections (`42501`/`PT409`/`22023`/`23514`), and **never** deleting storage on ambiguous/5xx/timeout errors.
  - **H4+M1**: Updated `AvatarEditButton` (`src/features/profile/avatar-picker.tsx`) and `ProfileForm` (`src/features/profile/profile-form.tsx`) so opening the picker alone disables Save, clicking the previous preset or initials previews and enables single-step save to clear custom + pending assets, and refreshed profile versions sync cleanly after custom uploads.
  - **M2**: Carried authorized `avatarMediaId` with zero extra per-card queries through `FeedPostItem` / `FeedPostCard`, `fetchViewerHeaderState()` -> `LocaleDocument` -> `MobileBottomAccountTab`, `/account` fallback hero, and `/account/listings` header.
  - **M3 + L1**: Enforced required `idempotency_key` (`8–128` chars) in `adjustRewardPointsAction` and stable-on-retry / rotate-on-success key lifecycle in `AdminRewardAdjustmentClient`; localized all admin error/success codes with safe `errGeneric` fallback and added accessible localized labels across all admin inputs (`2,307/2,307` EN/AR keys).
  - **M4**: Unified all `/account` sharing entry points (handle copy pill, QR share dialog, and `ProfileRewardsCard`) in `ProfileForm` with in-flight deduplication and monotonic sequence guards so balance, collected badge, next Cairo reset time, and honest success/already-collected/cancelled/failed states update immediately without reload or polling.
  - **#9 Pagination**: Wired Previous/Next pagination with filter/locale preservation and post-moderation empty-page clamping for public ideas (`?page=`), admin ideas (`?ideaPage=`), and pending avatars (`?avatarPage=`).

Exact checks & results:
- **Static checks & build (`npm run check`)**: `eslint .` (0 errors/warnings), `next typegen && tsc --noEmit` (0 errors), `next build --webpack` (**58/58 routes**).
- **Unit tests (`node --import ./tests/unit/register.mjs --test --test-concurrency=4 "tests/unit/*.test.ts"`)**: **185/185 passed** (including new `tests/unit/avatar-handlers.test.ts` 6/6 and expanded H2/H4+M1/L1/EN-AR parity checks in `tests/unit/community-and-rewards.test.ts`).
- **Disposable local Postgres 17 DB suites**:
  - `npm run test:db -- --sql-only=community-and-rewards.test.sql`: **90/90 assertions passed** (including H1, H4+M1 full state machine, M3 idempotency + conflict, #9 pagination, #10 unreferenced check, and 3:1 rotation).
  - `node scripts/test-community-rewards-races.mjs`: **6/6 live lock-contention races passed** (added `concurrent_admin_adjustment_replay` and `concurrent_admin_adjustment_conflict`; final `spendable=170, lifetime=1670`).
  - Existing core DB regressions: `homepage-shuffle.test.sql` (**17/17**), `marketplace.test.sql` (**54/54**), `avatar-presets.test.sql` (**10/10**), `profiles.test.sql` (**73/73**), `public-profiles.test.sql` (**14/14**), `photos.test.sql` (**18/18**).
  - Featured Ads DB regressions on all 62 migrations: `node scripts/test-featured-hardening-a.mjs` (**PASS**, A01–A10 + R01–R09), `node scripts/test-featured-phase2-db.mjs` (**PASS**, 54/54 + 3 races), `node scripts/test-featured-agent-b-db.mjs` (**PASS**, B01–B10 + races).
- **Connected local browser verification (real local Docker Supabase Auth + TOTP MFA + `media-private` Storage + Sharp + `next start` on `127.0.0.1:3100`)**: **PASS** across EN desktop (`1440×900`, light) and AR mobile (`390×844`, RTL dark) — verified H1 OFF→ON→reload→OFF→reload + non-admin 404, H3 403 origin blocks, M3 adjustment + key rotation, L1 EN/AR a11y labels, M4 handle-copy instant sync without reload (`500→550`), 500-pt custom avatar unlock, real PNG upload A (`404` before approval → `200 image/webp` after admin approval), M2 avatar rendering across `/@handle`, `FeedPostCard`, `/account/listings`, and mobile bottom nav, H4+M1 replacement B + rejection preserving A + C + picker open Save-disabled + single-step preset reset clearing A+C, and #9 pagination across public ideas (EN/AR), admin ideas, and pending avatars (including post-moderation page-2→page-1 clamping). Captured updated EN/AR Rewards Card screenshots.
- **Staging baseline status (from local repo records only — no remote staging access/changes)**: Per `docs/FEATURED_ADS.md` (`Migration order (all local / unapplied)`) and `docs/PROGRESS.md` (last recorded staging migration `032`), `padelhub-staging` (`sxghreukdkxclymysryp`) does **not** yet have the prerequisite Featured baseline migrations (`20261215130000`–`20261215220000`).
- **Unavailable / BLOCKED checks**: Physical mobile device testing (native iOS/Android OS share sheets) — **BLOCKED** (no physical handset attached in this local desktop environment; mobile viewport `390×844` tested in Chromium). Staging connected smoke — **BLOCKED** (no staging changes/access authorized in P3, and staging lacks Featured baseline migrations).
- **Next**: Hand off to independent review on `feat/community-rewards-v1`; obtain owner sign-off on Rewards card screenshots and the 5 product defaults before any staging or production migration/deployment.

## 2026-12-26 — Community & Rewards V1 (local branch `feat/community-rewards-v1`, NOT deployed)

Implemented Release 1 of **Raketna Community & Rewards V1** locally on branch `feat/community-rewards-v1` (base `main` at `63ef89c`). No production or staging migrations were applied, no deployment was triggered, no external messages/paid services were enabled, and the mobile app was left untouched.

- **Checkpoint A — Rules & Data (`supabase/migrations/20261226180000_community_ideas_v1.sql`, `20261226181000_rewards_ledger_and_redemptions_v1.sql`, `supabase/tests/community-and-rewards.test.sql`, `scripts/test-community-rewards-races.mjs`, `docs/COMMUNITY_AND_REWARDS_V1.md`)**:
  - **Community Ideas**: Text-only anonymous idea board with strictly three states (`under_review`, `public`, `declined`), manual admin moderation & content removal, optional separate unchecked WhatsApp/social consent columns kept strictly in `private.community_ideas` (forced RLS, zero direct client grants), public-safe projection owned by dedicated capability role `padelhub_community_reader`, max 3 submissions/week per account in `Africa/Cairo`, and changeable/removable up/down voting with zero vote points.
  - **Rewards Ledger & Cairo Weekly Share**: Server-controlled append-only `private.reward_ledger` + locked `private.reward_accounts` + persistent `private.reward_redemptions`. Lifetime earned is derived strictly from valid earning entries (`counts_toward_lifetime = true`) and never lowered by spending. Reversible 250-point welcome grant defaults **OFF** (`platform_settings.rewards_welcome_grant_enabled = false`) so unconfirmed bonus grants never silently activate in production. Weekly 50-pt combined allowance across `Share Profile`, `Copy Link`, and `Copy QR` uses `private.cairo_week_window` (Saturday 00:00 `Africa/Cairo`, DST-safe, unique grant key `'share:<uid>:<week>'`, no cron, never auto-publishes private profiles, requires public profile + active visible ad).
  - **Idea Rewards & Admin Controls**: Separate manual 150-pt idea reward (`admin_award_idea_reward`, once per idea, preserved on status change/removal, no global cap), balance & activity lookup (`admin_lookup_reward_account`), audited manual adjustments with mandatory reason (`admin_adjust_reward_points`), and reversible welcome-grant toggle (`admin_set_rewards_welcome_grant`).
  - **Custom Profile Picture (500 pts once, Business free, presets preserved)**: Permanent unlock (`unlock_custom_avatar`), server-validated/EXIF-stripped Sharp WebP upload (`POST /api/account/avatar` → `save_profile_avatar`), manual moderation (`private.profile_avatar_reviews`, `admin_list_pending_avatars`, `admin_moderate_avatar`, `GET /api/admin/avatars/[mediaId]`), and approved public delivery via `GET /api/media/[mediaId]?avatar=1`.
  - **72-Hour Personal Boost (1,000 pts) & 3:1 Weighted Rotation**: Narrow Personal reward path (`redeem_reward_boost`) inserting `source = 'reward_boost', transferable = false` into `private.featured_campaigns`, preserving all Business-only restrictions and preventing transfer or conversion to paid credit (including inside `apply_featured_transition` and `admin_featured_recover`). Updated `browse_featured_listings` with smooth deterministic 3:1 paid:reward rotation under contention and zero duplicate placements.
  - **Future levels**: Five placeholder names (`Level 1`–`Level 5`) recorded strictly in `docs/COMMUNITY_AND_REWARDS_V1.md` with zero live thresholds, badges, UI, or DB infrastructure.
- **Checkpoint B — Experience, Localization & Admin UI (`src/features/community/*`, `src/features/rewards/*`, `src/app/[locale]/community/*`, `src/app/[locale]/admin/community/page.tsx`, `src/features/admin/community-*.tsx`, `src/features/profile/*`, `src/components/layout/*`, `messages/{en,ar}.json`)**:
  - Added `Community` (`Ideas` & `Rewards` tabs) to desktop header, 5-tab mobile bottom nav (`repeat(5, minmax(0, 1fr))`), and footer, plus scoped client i18n (`src/app/[locale]/community/layout.tsx`) so `/` HTML does not serialize `community`/`rewards` strings.
  - Added dismissible welcome banner, **My Profile Rewards Card** draft (`ProfileRewardsCard`) in `/account`, Share & Earn buttons (invoking reward claims strictly after confirmed browser share/clipboard success), explicit redemption confirmation + 3:1 priority disclosure, persistent redemption history, custom avatar upload inside `AvatarEditButton`, and minimal MFA Admin moderation/lookup/adjustment workbench at `/admin/community`.

Checks & verification:
- **Unit tests** (`node --import ./tests/unit/register.mjs --test --test-concurrency=4 "tests/unit/*.test.ts"`): **176/176 passed** (including 7 new tests in `tests/unit/community-and-rewards.test.ts` + updated `tests/unit/client-messages.test.ts` and EN/AR 2,271-key parity check).
- **Static checks & production build**: `npm run lint` (0 errors/warnings), `npm run typecheck` (0 errors), `npx next build --webpack` (**58/58 routes**).
- **Loopback Chromium EN/AR desktop & mobile tests**: Passed across `/en/community`, `/ar/community` (RTL), `/en/community?tab=rewards`, `/ar/community?tab=rewards`, `/en/account`, `/ar/account`, interactive `Copy link` (+50 pts → Collected state), and `/en` at `320px`/`390px`/`1440px` in dark & light themes with zero console/page errors and zero horizontal overflow. Homepage HTML delta: `127.1 KB → 130.3 KB` (+3.2 KB EN), `139.3 KB → 142.7 KB` (+3.4 KB AR), zero `community`/`rewards` namespace leakage.
- **Docker Postgres 17 disposable DB verification (all passed after fixing `admin_featured_recover` `p_start` signature, switching `private.market_visible` → `private.featured_visible`, and using `private.admin_bulk_require_caller()` / `private.verified_auth_caller()` in `postgres`-owned RPCs)**:
  - `community-and-rewards.test.sql`: **58/58 assertions passed** (privacy/RLS, 3-state moderation, voting, Cairo Saturday 00:00 + spring/autumn DST boundaries, welcome grant default-OFF & account-switch dedupe, 50-pt combined share allowance, 150-pt idea reward preservation on removal, audited admin lookup/adjustments, 500-pt permanent custom avatar unlock + Business free upload + manual approval, 1,000-pt 72h Personal boost, non-transferability, 3:1 paid:reward weighted rotation, and persistent expired redemption history).
  - `node scripts/test-community-rewards-races.mjs`: **4/4 live lock-contention race tests passed** (`concurrent_idea_reward`, `concurrent_weekly_share`, `concurrent_avatar_unlock`, `concurrent_boost_redemptions`; final `spendable=0, lifetime=1500`).
  - Existing DB regression suites: `homepage-shuffle.test.sql` (**17/17**), `marketplace.test.sql` (**54/54**), `avatar-presets.test.sql` (**10/10**), `profiles.test.sql` (**73/73**), `public-profiles.test.sql` (**14/14**), `photos.test.sql` (**18/18**).
- **Unrun checks**: Staging verification (not authorized / staging lacks Featured baseline migrations) and full connected Playwright auth/upload suite.
- **Next**: Run Prompt 2 independent review, review the My Profile Rewards Card draft screenshots with Ziad, and confirm the 5 product defaults before any staging/production rollout.

## 2026-12-26 — Vercel Fast Origin Transfer quick fixes (scoped client i18n + 24h edge photo TTL)

Reduced Vercel Fast Origin Transfer ahead of the planned Cloudflare R2 public media migration without touching any database schema or private media headers:

- **Scoped `NextIntlClientProvider` messages (`src/i18n/client-messages.ts`, `src/components/layout/locale-document.tsx`, `src/app/global-not-found.tsx`, `src/app/[locale]/{auth,account,admin}/layout.tsx`, `tests/unit/client-messages.test.ts`)**: Stopped serializing the entire `messages/{en,ar}.json` catalog into every public HTML/RSC response (including the Next.js 16 `global-not-found` fallback slot embedded in every route's RSC payload). `LocaleDocument` now passes `pickPublicClientMessages(...)` (**118.4 KB → 22.4 KB (-81.0%)** EN, **168.2 KB → 30.8 KB (-81.7%)** AR), `global-not-found.tsx` passes `pickShellClientMessages(...)` (deduplicated against `LocaleDocument`'s `shell`), and nested layouts in `/[locale]/auth`, `/[locale]/account`, and `/[locale]/admin` supply private/editor/admin namespaces only on those routes. Local `next start` uncompressed HTML dropped from **230.5 KB → 127.1 KB** on `/en` and **203.1 KB → 113.8 KB** on `/en/auth/signin?reason=save` with zero `bulkImport`/`notFoundPage`/`legal` leaks.
- **Extended public edge CDN photo TTL to 24h (`src/features/photos/handlers.ts`, `tests/unit/photos-delivery-and-upload.test.ts`, `tests/e2e/media-optimization.spec.ts`, `scripts/staging-app.mjs`)**: Bumped `PUBLIC_REVALIDATE_HEADERS` `s-maxage` from `3600` (1h) to `86400` (24h) (`public, max-age=300, s-maxage=86400, stale-while-revalidate=604800`) for anonymous approved public listing photos so Vercel edge POPs re-fetch far less often from origin/Supabase; all non-public, owner-only, admin-review, and error responses remain `private, no-store` with no `ETag`.

Checks passed:
- Unit tests (`node --import ./tests/unit/register.mjs --test --test-concurrency=4 "tests/unit/*.test.ts"`): **169/169 passed** (including `tests/unit/client-messages.test.ts`).
- Static checks & production build: `npm run lint` (0 errors/warnings), `npm run typecheck` (0 errors), `npx next build --webpack` (54/54 routes).
- Local Chrome verification against `next start`: `verify-homepage-shuffle.mjs` passed across EN/AR (`320px`/`390px`/`1440px`, dark & light, including `/auth/signin?reason=save`).
- Next: Cloudflare R2 public media bucket migration (`media.raketna.com`) once Ziad creates the R2 bucket & custom domain.

## 2026-12-26 — Homepage polish + Vercel Fluid CPU optimization bundle

Synced local `main` cleanly to `origin/main` (`4b99697`, preserving prior `949e54e` dirty edits in `git stash` as `backup-pre-sync-949e54e-20261226`), applied migration `20261226025807_homepage_freshness_and_pinned_count.sql` to `padelhub-prod` (`ernfqdooxvopxslotebs`), and released the approved homepage UX + Vercel Fluid Active CPU optimization bundle to `origin/main`:

- **Option A — Hide unfiltered total ad count (`src/features/marketplace/marketplace-results.tsx`)**: Removed `MIN_UNFILTERED_PUBLIC_AD_COUNT = 50` and set `showResultCount = hasActiveFilter` so the ad-count pill only displays when a search query or filter is active.
- **Global freshness accuracy & 24h Page-1 gate (`supabase/migrations/20261226025807_homepage_freshness_and_pinned_count.sql`, `src/features/marketplace/search.ts`, `types.ts`, `marketplace-results.tsx`)**: Added `latest_published_at` (`select max(published_at) from matches`) to `search_public_listings`, `browse_featured_listings`, and `search_swappable_listings`, plus `resolveFreshnessPublishedAt` so the pulsing `Updated X ago` pill reflects the true newest matching ad (even if shuffled onto Page 2), hides on Page 2+, and hides when the newest matching ad is older than 24 hours.
- **Intentional Today / More-gear Feed divider (`supabase/migrations/20261226025807_homepage_freshness_and_pinned_count.sql`, `marketplace-feed-shell.tsx`, `marketplace-home.module.css`, `messages/{en,ar}.json`)**: Added `today_pinned_count` (`0..3` on unfiltered homepage Page 1) from SQL and rendered a calm hairline `More gear` / `معدات أخرى` separator in Feed view directly between today's pinned posts and the hourly shuffled mix.
- **UX #2 — Mobile 1-tap Sort (`src/features/marketplace/search-controls.tsx`)**: Made the existing accessible Sort button visible on `< 640px` (`44×44px` touch target, primary-tinted when a non-default sort is active, `end-0` LTR/RTL-safe popover) so mobile buyers can switch `Recommended` / `Newest first` / `Price` in 1 tap without opening the Filters drawer.
- **UX #3 — Feed loading skeleton (`src/features/marketplace/product-grid-skeleton.tsx`, `marketplace-page.tsx`, `marketplace-home.module.css`)**: Added reduced-motion-safe `FeedStreamSkeleton` for Feed view loading transitions instead of bare loading text.
- **UX #4 — Guest Save sign-in context (`src/features/marketplace/marketplace-feed-shell.tsx`, `src/app/[locale]/auth/signin/page.tsx`, `src/features/auth/{types,validation,auth-notice}.ts*`, `messages/{en,ar}.json`)**: Guest Save clicks navigate to `/auth/signin?reason=save` and display a calm bilingual status banner (`saveRequiresSignIn`).
- **Vercel Fluid Active CPU optimizations (CPU #1–#3)**:
  - **Edge CDN caching for approved public photos (`src/features/photos/handlers.ts`, `tests/unit/photos-delivery-and-upload.test.ts`, `tests/e2e/media-optimization.spec.ts`, `scripts/staging-app.mjs`)**: Updated `PUBLIC_REVALIDATE_HEADERS` to `public, max-age=300, s-maxage=3600, stale-while-revalidate=86400` and `PUBLIC_OG_JPEG_HEADERS` to `public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800` for anonymous approved public photos only; all drafts, pending, rejected, owner-only, admin-review, and error responses remain `private, no-store` with zero ETag.
  - **Removed 60-second idle polling (`src/features/marketplace/marketplace-feed-shell.tsx`)**: Removed `window.setInterval(refresh, 60_000)` on `readSavedPosts()` while keeping `focus` and `pageshow` cross-tab sync intact.
  - **Cached crawler/static routes (`src/app/sitemap.ts`, `src/app/robots.ts`, `src/app/[locale]/about/page.tsx`, `src/app/[locale]/plans/page.tsx`)**: Switched `/sitemap.xml` to `revalidate = 3600` (with explicit `sort: 'newest'`) and `/robots.txt` to `revalidate = 86400`, and removed redundant `force-dynamic` from `/about` and `/plans`.

Checks passed:
- Docker Postgres 17 disposable DB tests (`npm run test:db -- --sql-only=...`): `homepage-shuffle.test.sql` (17/17) and `marketplace.test.sql` (54/54).
- Hosted Supabase (`padelhub-prod` / `ernfqdooxvopxslotebs`): Applied migration `20261226025807` (`homepage_freshness_and_pinned_count`) with zero data deletions/mutations; verified capability-role owners/ACLs and live `anon` read-only smoke queries (55 active listings, `default_today_pinned = 2`, `default_latest = 2026-12-25T23:52:27Z`).
- Unit tests (`node --import ./tests/unit/register.mjs --test --test-concurrency=4 "tests/unit/*.test.ts"`): 167/167 passed.
- Static checks & build: `npm run lint` (0 errors/warnings), `npm run typecheck` (0 errors), `npx next build --webpack` (54/54 routes; `/robots.txt` `1d` ISR, `/sitemap.xml` `1h` ISR), and EN/AR message parity (2,084/2,084 keys).
- Local Chrome verification against `next start`: `verify-homepage-shuffle.mjs` (55 synthetic ads, EN/AR at `320px`/`390px`/`1440px` dark & light), `scripts/test-today-cards.mjs` (PASS), and `scripts/test-feed-saves.mjs` (PASS, `0px` scroll-restore delta across `360`/`390`/`768`/`1440px`).
- Next: Cloudflare R2 public media bucket migration once Ziad sets up the R2 bucket/custom domain.

## 2026-12-26 — Homepage top-3-today & 1-hour deterministic shuffle

Implemented and released unfiltered homepage discovery ordering per Ziad's approved choices (unfiltered homepage only, pin up to 3 most recent organic listings published today in `Africa/Cairo`, deterministic 1-hour shuffle for remaining organic listings, and clean sort dropdown with `Recommended` default + explicit `Newest first` option).

- **Database migration (`supabase/migrations/20261226000535_homepage_recent_shuffle.sql`)**: Updated `public.search_public_listings` (adding optional trailing `p_snapshot bigint default null` and `'newest'` sort), `public.search_swappable_listings` (allowing `'newest'` sort), and `public.browse_featured_listings` while preserving capability-role ownership (`padelhub_market_reader`, `padelhub_swap_reader`, `padelhub_feature_reader`), RLS, and Featured Ads placement rules. Unfiltered default browse (`sort = ''`) keeps Featured winners in their top slots (when enabled), pins up to 3 most recent non-featured listings published today (`Africa/Cairo` calendar day), and deterministically shuffles the remaining listings on a 1-hour bucket anchored by `p_snapshot` across pagination. Filtered queries, category tabs, text search, and explicit sorts (`newest`, `low`, `high`) preserve strict chronological/price ordering without `snapshot` query clutter. Added pgTAP coverage in `supabase/tests/homepage-shuffle.test.sql`.
- **Marketplace app & localization (`src/lib/domain/equipment.ts`, `src/features/marketplace/search.ts`, `public-data.ts`, `search-panel.tsx`, `search-controls.tsx`, `desktop-search-controls.tsx`, `messages/{en,ar}.json`)**: Added `'newest'` to `SEARCH_SORT_OPTIONS`, parsed optional `snapshot` in `parsePublicSearchResponse` and forwarded `p_snapshot` in `searchPublic`, labeled default `sort=""` as `Recommended` / `المقترحة` with explicit `Newest first` / `الأحدث أولاً` alongside price sorts, guarded active sort-chip lookup, and updated sort listbox React keys to prevent `""`/`"newest"` key collisions. Added unit tests in `tests/unit/marketplace-and-analytics.test.ts`.
- **Verification**:
  - Local Docker Postgres 17 disposable DB tests: `homepage-shuffle.test.sql` (12/12), `marketplace.test.sql` (54/54), `recovery-authorization.test.sql` (12/12), and `shoe-search.test.sql` (15/15).
  - Hosted Supabase (`padelhub-prod` / `ernfqdooxvopxslotebs`): Applied migration `20261226000535` with zero data deletions/mutations; verified function signatures, capability-role owners/ACLs, live `anon` smoke queries (55 active listings), and `get_advisors(security)` (zero new findings).
  - Release worktree (`origin/main` + scoped changes): `npm run test:unit`, `npm run check` (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack`), and EN/AR browser verification.

## 2026-12-21 — Website release candidate

**Hold for connected verification.** The local candidate supersedes 93f4da5. No hosted writes, deployment, billing, moderation or iOS changes were made in this pass.

- Preserved the profile form edits and associated browser tests. Form submission captures the submitter and each save is associated with the editor session. Admin tests open disclosures and scope feedback. Buyer tests check the share control against its current styling. Seller and account tests follow the active wizard step and wait for saves.
- Added connected assertions for rejected weight 299 and year 2009 with the database version and stored values unchanged. The four-category fixture now opens the pricing panel on a populated draft before inspecting offer controls. The account test no longer infers swap eligibility from a hidden panel.
- npm run check exited 0 (lint, typecheck, production build). npm run test:unit exited 0 with 141 passed, 0 failed, 0 skipped. git diff --check passed.
- Public Playwright ran on the production build using one Chromium worker and zero retries. A temporary runner managed Next separately using the repository config without its webServer hook. 44 passed, 0 failed, 20 connected tests excluded by the existing gate. Playwright exited 0 and the server stopped. The lazy draft fixture passed 5/5. A temporary synthetic profile probe passed repeated display name saves and reloads at 390 and 1440 px after waiting for a single mounted heading, matching the account test.
- The local Docker engine denied access. Loopback services respond but the disposable fixture identity and credentials could not be established. No connected tests were executed in this pass. The last full result available for review was 9 passed and 11 failed on an earlier revision. All 11 need re-verification, including desktop and mobile account, admin sellers, moderation, buyer and seller flows and desktop media. No claim of resolution based on synthetic checks.
- Production catalog inspected read-only. 48 recorded versions versus 52 locally. The submit and moderation functions contain the 1–4 photo guards, both search functions have p_zone and the submission function contains quota code 54000. These are functional indicators for three older migration gaps. Do not replay those files solely on history differences. The new draft function and request table are both absent.
- Next run all 20 connected cases on this revision using the verified disposable local stack, Auth, Storage and captured mail. Use node scripts/local-app.mjs test --workers=1 --retries=0 with the repository's local setup and a clean environment. Verify failures with traces. After passing and obtaining owner approval, apply only 20261220131254_idempotent_seller_listing_drafts.sql after checking for drift. Verify authenticated draft creation and repeat-request behavior before deploying the website. Smoke test posting, saving, moderation and contact. Roll back the website to its prior deployment if necessary and preserve the additive database objects and draft records.

## 2026-12-20 — Connected web review on 5f98e42

**Release decision** — Hold for a connected rerun. This local follow-up changes only tests and documentation. Production, staging, migrations, deployment order, manual approval, billing and iOS are unchanged.

- The latest completed connected log supersedes the partial handoff. 9 of 20 passed. Recovery, deletion with and without a profile, the focused photo contract on both viewports and mobile media passed in that run.
- Updated checks for eight failures with identifiable control or expectation mismatches. These cover account disclosures twice, desktop seller tables and report confirmation, desktop buyer color and mobile contact target, desktop Arabic media removal and the mobile seller wizard. The desktop seller and both mobile admin timeouts still need traces. None of the 11 failures has been confirmed resolved against a database.
- Corrected the seller journey to exercise autosave, zero-photo rejection, valid two-photo repost eligibility, both wizard steps and invalid weight retention. Scoped the lazy-draft file input to the active editor. No test skips or increased timeouts.
- Local results include 141/141 unit tests and a passing npm run check. After the last seller selector adjustments, targeted ESLint and full tsc --noEmit passed again. Public Playwright logged 44 passes and 20 connected cases excluded by the existing environment gate with one worker and zero retries. The runner did not return a final teardown status. The public tests and app code were unchanged during the test repairs.
- Local browser fixtures passed all five lazy-draft scenarios, eight Today combinations and responsive Feed checks at 360, 390, 768 and 1440 px. A temporary Chromium probe exercised the two revised seller steps with synthetic media and a simulated backend. It does not establish Storage or database behavior.
- Docker Desktop denied engine access here. Next run the full 20-case suite on the combined revision using disposable Supabase, Auth, Storage and captured mail. Inspect remaining timeouts with traces, confirm the complete public run exits cleanly and obtain independent sign-off before release.

## Growth Loops: Similar Gear, WhatsApp Group Post Copy, Request Gear CTA & Budget Chips — 2026-12-15

- **More gear like this on `/equipment/[id]` (`src/features/marketplace/public-detail.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**:
  - Server-fetched up to 4 active listings in the same category (prioritizing the same governorate first, excluding the current listing) and rendered them in `.detail-similar-section` below the PDP grid with a localized `Browse all` link so shared links no longer dead-end.
- **1-Tap WhatsApp Group Post copy on active ads (`src/features/listings/seller-listings-board.tsx`, `messages/{en,ar}.json`)**:
  - Added a `WhatsApp post` (`بوست واتساب`) copy button alongside `Story card` on every active listing in `/account/listings`, copying a ready-to-paste EN/AR WhatsApp message (title, price/swap, and live `raketna.com` URL) with instant `Post copied` feedback.
- **Request this gear on WhatsApp on empty searches (`src/features/marketplace/marketplace-results.tsx`, `src/features/legal/support-whatsapp.ts`, `src/app/api/support-contact/route.ts`, `messages/{en,ar}.json`)**:
  - Added `'request'` topic + sanitized optional `q` search query support to `/api/support-contact` and surfaced a `Request this gear on WhatsApp` CTA on empty filtered search states to capture buyer demand for B2B seller outreach.
- **Homepage Budget Quick-Chips (`src/features/marketplace/search-controls.tsx`, `src/features/marketplace/search-panel.tsx`, `messages/{en,ar}.json`)**:
  - Added 1-tap `Under 3,000 EGP` (`max=3000`) and `3,000–6,000 EGP` (`min=3000&max=6000`) toggleable pill buttons in `.quick-filter-rail`.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.
  - `npm run test:unit`: **`102 / 102` passed**.
  - `CI=true npx playwright test tests/e2e/foundation.spec.ts tests/e2e/shoe-search.spec.ts tests/e2e/preferences.spec.ts tests/e2e/media-boundary.spec.ts`: **`26 / 26` active tests passed** (`2` skipped).

## Restore the Original Desktop Homepage — 2026-12-14

- Used pre-storefront commit `3ea45a0` as the desktop homepage reference. Restored its full-width hero, search/sort/filter row, filter sheet and three-column desktop catalog in place of the redesign's sidebar and search hero. Used one server-rendered result stream and one set of responsive controls.
- Kept the existing shared Button for Sell gear, Search, Filters and empty-state actions. Rechecked 44px desktop controls and aligned the results spacing. Desktop-only spacing/focus styles are scoped to the homepage.
- The phone keeps its existing hero, search/sort/filter controls, card appearance, result anchor and Back restoration. No changes to listing details, mobile WhatsApp or footer clearance, My Profile, My Ads, seller account badges, or backend permissions.
- The production Chromium regression uses loopback-only data in English and Arabic and covers desktop search, filtering, sorting, responsive layouts, URL/result anchors and unchanged equipment detail behavior.

## Remove Customer-Facing Account Type Pills — 2026-12-14

- Removed Personal/Business pills and explanatory type-only notes from My Profile, My Ads, public storefronts, and listing seller cards. Names, handles, avatars, public visibility, and actual seller features remain. Public link preview descriptions no longer insert an account type label.
- Kept the stored account type, admin badges and controls, listing allowances, seller eligibility, and structured Person/Organization data unchanged. This is a presentation-only change, not a migration or a change to business perks.
- Coverage: English/Arabic fixtures assert consistent seller identity in Browse, listing details, and public profiles, and verify My Profile and My Ads omit account labels while preserving the configured listing allowance.

## Mobile Equipment Contact Safe Area — 2026-12-14

- Lifted the sticky WhatsApp button with a 32px minimum bottom clearance, or the device's bottom safe-area inset plus 8px when larger, and kept a minimum 48px tap target. No change to the WhatsApp destination, color, or desktop listing layout.
- The sticky action only yields to the inline button when that button is genuinely visible below the sticky header. The listing-to-footer gap is now 24px on mobile; the space needed for the sticky bar is reserved after the footer links on active listings only.
- The production browser regression (`npm run test:loading` after build) checks touch hit targets, zero/reported inset cases, footer access, both languages and inactive listings against synthetic data, without opening WhatsApp. Chromium touch emulation is not a physical iPhone test.

## Mobile My Ads and Localized Listing Actions — 2026-12-14

- Missing or blank titles now use the existing localized equipment category in the card, action sheet, and story export. Removed the use of category IDs as keys under the wrong translation namespace.
- On narrow screens, cards place the ad title and price first, use 44px actions, and keep View public ad prominent. Story sharing moves to More actions on narrow screens; desktop retains its existing shortcut. The page and action sheet keep the existing Raketna palette and RTL behavior.
- Delete uses a dedicated confirmation with the ad name/status, consequence, and separate Cancel/Delete actions. Cancel receives focus by default and dismissal returns to the trigger. An unsuccessful delete stays in the sheet for retry; the server authorization, version check, and deletion policy are unchanged.
- Regression command after production build: `PLAYWRIGHT_EXECUTABLE_PATH=/path/to/chromium node scripts/test-mobile-my-ads.mjs`. It uses a loopback-only signed-in fixture for English/Arabic at 320/390/768/1440px, verifies focus, localized titles, no horizontal overflow, safe cancellation and mocked delete failure/retry. No production ads are changed by this test.

## Equipment Details and My Profile Polish — 2026-12-14

- Standardized equipment detail section spacing to 16px on narrow layouts and 24px on desktop. Specs, descriptions, safety and reporting share one continuous flow, even when disclosures or descriptions are missing. Kept the gallery, seller profile link, WhatsApp color and mobile contact behavior.
- Reorganized My Profile into a clear identity and visibility header, editable settings, an active-listings area and a separate privacy/support column on desktop. Sharing is only offered for active public profiles; private profiles can open the existing visibility editor. The listing area distinguishes empty results from a load error.
- Preserved the existing palette, mobile browse, consent and account flows. No dependencies, data migrations, new services or billing.
- Validation: 105 unit tests passed; the storefront browser regression checked English/Arabic browse and navigation, 16/24px detail spacing, contact behavior and a sold listing without optional sections. Signed-in local Chromium fixtures rendered the profile in both locales at 320/390/768/1440px and checked keyboard expansion and inline editing. No production account data or live mutations used.

## Button Audit and Page-Top Navigation — 2026-12-14

- Audited the shared-button migration against its parent: all 143 migrated actions were included in a 273-element comparison across 35 files. Native types, destinations, event handlers, form intent, disabled state, and other non-style props matched. Signed-in seller/admin mutations were not exercised.
- The localized shell now scrolls fresh page visits to the top. Browser Back/Forward and same-page filters retain their context; cross-page fragment links wait for their streamed target and align it below the sticky header. Replaced the four isolated page-level top effects.
- Opening a listing via its image now saves browse position as well as opening it via the title. The marketplace restores the saved position only on history navigation, and modified clicks leave the current tab's state alone.
- Exact checks: `npm run check` and 105/105 unit tests passed. Production Chromium passed English/Arabic on 390/768/1440px, public link/submit/WhatsApp semantics, filtered Back, fresh page top, cross-page Support anchor, and Back restoration from the listing photo. No public browser page errors. No push, merge, or deploy.

## Shared shadcn Button Actions — 2026-12-14

- On `design/storefront-v2`, routed 143 existing standard actions through one shadcn-based `Button`, preserving the approved layouts, underlying links, form submitters, disabled states, and specialized control styling.
- Added Radix Slot composition and explicit site variants (primary, secondary, danger, WhatsApp). The existing utility styling is still available on the same component. The listing WhatsApp action keeps the approved green at rest and on hover. The Radix Slot version was already present transitively and is now declared directly.
- Exact checks: `npm run check` passed (lint, types, and production build; 42/42 pages). `npm run test:unit` passed 105/105. Chromium production regression passed English/Arabic at 390/768/1440px, loading/empty/error and filtered Back flows, link and sign-in submit semantics, and mobile/desktop contact with unchanged green hover. No browser page errors. Signed-in mutations were not run.
- No push, merge to main, or deployment.

## Storefront V2 — Approved Desktop/Mobile Split — 2026-12-14

- On `design/storefront-v2`, restore the `origin/main` mobile browse experience below 768px: original hero and Sell CTA, search/sort/filter controls, quick filters, result heading, and card styling. The original hero and mobile search control sources match upstream `3ea45a0` byte for byte.
- Keep the approved redesigned desktop browse and listing detail on desktop/mobile. Both browse variants share one streamed results grid, pagination, and scroll restoration; the original mobile Search anchor remains unique.
- `npm run check` passed (lint, TypeScript, and production build, 42/42 routes); 102/102 unit tests passed. Chromium regression passed English/Arabic at 390/768/1440px, responsive browse visibility, filter behavior, Back-state restoration, and inline/sticky listing contact. Additional demo-data browser renders passed browse and listing at 320/390/1440px and RTL detail at 390/1440px.
- No changes to main, deployment, or listing-detail implementation in this adjustment.

## Storefront V2 Visual Polish and Branch Preview — 2026-12-14

- Polished `design/storefront-v2` in place. The phone category row uses shorter labels and wraps safely on narrow screens; desktop filters stay in view while browsing. Condition badges now distinguish new and used gear in the marketplace, seller/location are easier to scan on mobile, and duplicate result-reset UI was removed (active chips and empty-state reset are unchanged).
- Consolidated the mobile listing header into one row with accessible share buttons. Fixed a photo-frame sizing bug that could clip tall gallery images even when `object-fit: contain` was set. The full image now fits in the frame without changing gallery or contact behavior.
- Verified the live Raketna theme tokens were reused; the existing V2 WhatsApp green remains the only added UI color. No schema, auth, checkout or deployment changes.
- Exact checks: `npm run check` passed (lint, types, production build, 42/42 pages); 102/102 unit tests passed. Production Chromium regression passed English/Arabic at 390/768/1440px, filter and Back behavior, empty/error, and responsive WhatsApp visibility. Additional screenshot checks passed browse/detail at 320/390/1440px and Arabic detail at 390/1440px, with all preview photos decoded and portrait image bounds matching the gallery frame.
- The screenshots use the actual branch against loopback demo data and public product photos. No private inventory or signed-in seller session was used. Review the bundle or a non-production preview before merging.

## Storefront V2 Mockup Implementation — 2026-12-14

- Implemented on `design/storefront-v2` from up-to-date `origin/main` (`3ea45a0`); no remote push or deployment.
- Browse: compact search-first intro, scrollable category controls, desktop governorate/condition/price rail and mobile advanced-filter sheet. The search state stays in the URL; existing result streaming, card navigation, pagination and scroll restoration remain in place.
- Listing: the full contained gallery remains available; the decision panel places price, seller, labeled condition and key specs before the contact action. Mobile contact is visible whenever its inline counterpart is outside the viewport. Existing contact policy, tracking endpoint and inactive-listing behavior are unchanged.
- Seller editor: added Photos, Details and Review jump links and photograph/review guidance. Kept the current signed-in draft, upload and moderation workflows instead of adding guest drafts or automatic publication.
- Kept Raketna's existing tokens and brand assets. The sole new UI color is `#146547` on listing WhatsApp buttons. Localized the additions in English and Egyptian Arabic.
- Exact checks: `npm run check` passed (ESLint, generated route types/TypeScript, webpack production build, 42/42 routes); `npm run test:unit` passed 102/102. `PLAYWRIGHT_EXECUTABLE_PATH=/tmp/chromium npm run test:loading` passed against a production build with loopback fixtures: English/Arabic at 390/768/1440px, empty/error results, category and desktop rail filters, Back-state restoration, mobile filter dialog, contained images, and desktop/mobile WhatsApp visibility and color. No browser page errors. The signed-in seller editor was not exercised end to end.
- Next: review the branch in a preview environment with a signed-in test seller before merging.

## 2026-12-14 — Coach outreach workbook

Saved Raketna-Outreach.xlsx in the session output directory. Preserved the input, removed the individual seller sheet, reconciled the dashboard to 62 entries and added 17 Egyptian Arabic drafts across 15 rows in column N. The three bulk sellers remain without drafts. Column M includes 13 research links. Academy applications are proposed only. No outreach sent.

`npm run check`, workbook formula, worksheet order and error-cache checks passed. Reopened the file and verified filters, retained lead fields A–L, message count, links and totals. No app changes or applicable browser tests. Native Excel was not tested. Confirm Royal and Farag details and coordinate shared academy contacts before sending.

## 2026-12-14 — Dinosaur reel revision

Saved `dino/Raketna-Dinosaurs-v2.mp4` in the session visualization folder, preserving the original. Replaced two narration clips with Charon using explicit كِ pronunciation guidance for الراكِتات and راكِتنا. Updated the spoken and visible ending to «لو كان في راكِتنا مكانوش انقرضو». Kept the original effects.

`npm run check` and FFmpeg full decode passed. FFprobe reported 16 seconds, 480 frames, 1080×1920 H.264 and AAC. Inspected frames 210, 246, 436 and 477 for both captions. No app UI changed, so browser tests were inapplicable. Next, listen to `dino/new-lines.wav` to confirm the consonants by ear before publication.

## Approved SVG video base — 2026-12-14

- Ziad approved Candy V2 for future SVG videos. Recorded the reference in DESIGN_SPEC.md and copied the artwork, animation source, dependencies for typography, preview and archive into `E:\Raketna mascot\SVG video base V2`. All 13 copies matched the source SHA-256 hashes.
- This was an asset archival and documentation session. No app or animation changes. The checks from the preceding V2 session still apply. For the next reel, copy the master into a separate working folder and adapt the scene.

## Mascot SVG and opening tests — 2026-12-14

- Saved candy-v2 outside the repo with four mascot SVGs, two 10-second edits, source and preview in Raketna-v2.zip. Kept the originals. Enlarged eyes, improved outlines and spiral, reused a small felt pattern. Face-first edit shows the first bite at 2.4s. Spiral-first edit rotates the same footage and audio by 0.9s.
- npm run check passed (lint, types, build, 42 pages). Chrome rendered the animation, inspected all four rasterized SVGs and eight final frames, FFmpeg decoded both 300-frame clips, checked ZIP entries. No listening test or publication. Compare watch time and shares on each platform before choosing a continuing format.

## Candy racket mascot loop — 2026-12-14

- Rebuilt the supplied mascot as a layered 2D SVG, animated the two-bite joke and rendered a 10s vertical loop with Egyptian captions and synthetic effects only. Local candy folder contains Raketna-Sweet.mp4, Mascot.svg and Raketna-Source.zip. No publishing. The stylized redraw simplifies the original 3D fuzz.
- npm run check passed (lint, types, production build, 42 pages). Chrome rendered 300 frames. Verified SVG rasterization, reviewed eight final frames including the loop endpoints and fully decoded both streams with FFmpeg (1080×1920, 30 fps, 10s, −20.1 LUFS, −1.8 dBFS peak). No listening or separate social playback test. Review crunch timing and looping on mobile before posting.

## Three-page player guide — 2026-12-14

- Replaced the long story in a separate local sketch carousel covering player-to-player sales, WhatsApp without registration and listing review. Three 1080×1920 PNGs in Raketna-TikTok.zip plus editable HTML and PDF in the sketch visualization folder. Previous Canva design unchanged. Automatic review blocked uploading the earlier private sketch sheet. Canva generation reported quota exceeded. No Canva import tested or publication.
- npm run check passed (lint, types, build, 42 pages). Rendered HTML in Chrome, verified all PNG dimensions and checked three Poppler-rendered PDF pages visually. No app UI changes. If needed, verify type and spacing after a future Canva import.

## Raketna TikTok carousel — 2026-12-14

- Saved Canva design DAHdqn6t9Tk, seven 1080×1920 pages in the selected 3D Egyptian cartoon style. User approved the spelling corrections and player-to-player ending «بتشتري من لاعب وبتبيع للاعب». Verified saved copy and page count, visually checked all pages and revised previews. No publishing. Local contact sheet only. Export originals from Canva for posting.
- npm run check passed (lint, types, production build, 42 pages). No app change or browser test needed for this design session.

## Cat chase motion revision — 2026-12-14

- Canva Seedance asset VAHdqlMDABk generated at 720×1280. Assembled the first 13 seconds with Arabic captions, the existing two-second brand end card and previous effects-only audio in local cat/Raketna-Cat-Film.mp4. No publication or app changes.
- Checked 20 source samples and six export frames. FFmpeg full decode passed, 360 frames, 24 fps, upscaled 1080×1920, 15 seconds. The ball leaves view around the crate. Review effects sync by ear on a phone. No new browser playback or app checks for this media-only revision.

## Cat collar reel — 2026-12-14

- Local cat/Raketna-Cat-POV.mp4 outside the repo. Chose the three-cat ending. Generated stills with camera movement, animated ball and paws, synthetic effects only and branding from 13s. No publishing or app changes.
- npm run check passed (lint, typecheck, build, 42 pages). Chrome canvas render, 14 draft and 12 final frames reviewed. FFmpeg decoded all 450 frames, 1080×1920, 15s, −15.5 LUFS, −1.1 dBFS peak. No separate browser playback or listening check. Next, review motion and synthetic meows on a phone.

## Groom line only — 2026-12-14

- Raketna-Arees-v2.mp4 uses a new Fenrir take with Cairo pronunciation and slightly impatient mid-game delivery requested. Sped up 22% to fit. Original preserved. Replaced AAC frames 607–683 only, original video SHA-256 unchanged. FFmpeg decoded 540 frames and both streams are 18s. Encoded audio outside the edit is identical, with tiny decoded noise differences around 17s (−70 dBFS RMS or less in 100ms windows). No listening review. Next, confirm delivery at 13s by ear. Media-only edit, no app or browser tests repeated since the passing checks above.

## العريس sketch reel — 2026-12-14

- Exported Raketna-Arees.mp4 and dialogue.wav locally in the groom visualization folder. Eight original brown ink cartoon panels with teal and orange accents, animated speech bubbles and effects. Google AI Studio voices Puck, Charon and Fenrir. No music or beats. Characters use held poses. No publication or app changes.
- npm run check passed (lint, typecheck, production build, 42 pages). Rendered in headless Chrome, checked 11 draft and 10 final frames. FFmpeg decoded all 540 frames (1080×1920, 18s, −15.6 LUFS, −1.4 dBFS peak). No separate playback or listening check. Next, review Egyptian pronunciation and voice timing by ear before release.

## Dinosaur reel — 2026-12-14

- Rendered Raketna-Dinosaurs.mp4 locally outside the repo from eight original stills with animated effects, freeze, rewind, orbital rock and brand reveal. Google AI Studio Charon narration, Arabic captions, synthetic effects, no music or beats. EGP 24,999 is a fictional price. Nothing published.
- Chrome canvas render and npm run check passed (lint, typecheck, build, 42 pages). Reviewed 11 draft frames and 4 export frames. FFmpeg full decode passed, 480 frames, 1080×1920, 16s, −16 LUFS, −1.3 dBFS peak. No app changes or separate browser playback test. Dinosaur poses are still. Next, listen for Egyptian pronunciation, especially راكِتنا, and check comic timing before release.

## Seller reel voice revision — 2026-12-14

- Generated Fola speech in Google AI Studio using راكِتنا and راكِتك with kasra under ك. Keep a clear ك sound and omit shadda throughout the script and captions. Synced six lines to the original beat. Saved Raketna-Fola.mp4 and Raketna-voice.wav outside the repo. No publishing or app changes.
- npm run check passed (lint, types, production build, 42 pages). Chrome rendered 480 frames. FFmpeg decoded the 16s 1080×1920 export without errors and five frames were visually reviewed. No separate playback or listening review. Next, check the spoken ك at 4s and 12s by ear.

## Seller reel pilot — 2026-12-14

- Created two local 16s portrait MP4s outside the repo using the Raketna logo and racket artwork. The incoming call joke uses Egyptian captions, an original beat and either Microsoft Hoda speech or a backing track for the founder. No publication or app changes.
- Passed npm run check (lint, types, production build, 42 static pages). FFmpeg decoded both exports without errors. Checked sampled frames and muted Chrome playback through the end of the voiced cut (1080×1920, 480 frames). Next, listen for pronunciation and comic timing before choosing a voice. No listening review performed.

## First-Class Listing Quota UX & Dedicated `54000` Limit Error — 2026-12-14

- **SQL migration (`supabase/migrations/20261214000000_listing_quota_and_limit_errcode.sql`)**:
  - Updated `public.get_my_profile_bundle()` (owned by `padelhub_profile_writer`) to expose the seller's effective `listing_limit` (`coalesce(p.listing_limit_override, business/individual platform_settings default)`), keeping the UI synced with admin overrides and platform defaults.
  - Updated `public.submit_listing()` (owned by `padelhub_listing_writer`) to raise SQLSTATE `54000` (`program_limit_exceeded`) when `counted >= cap` instead of sharing `PT409` with stale-version conflicts.
- **Error mapping & DTO parsing (`src/lib/errors/domain.ts`, `src/features/profile/{types,validation}.ts`, `src/features/listings/{types,validation}.ts`, `tests/unit/{equipment-and-shared,listings-validation}.test.ts`)**:
  - Added `PG_ERROR_CODE.LIMIT_EXCEEDED = '54000'` → `'limit_reached'` → `'limitReached'`.
  - Added `listing_limit` to `Profile` with a safe `account_type`-based fallback (`5` / `20`) in `parseProfileBundle` for backwards compatibility prior to applying the migration.
- **Quota pill, at-limit banner, 6th-draft editor notice & `/plans` CTA (`src/features/listings/{index-page,editor-page,listing-form,seller-listings-board}.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**:
  - Added a live `{used} / {limit} active slots` pill in the `/account/listings` header (neutral when under cap, amber when at cap).
  - Rendered an amber `.seller-quota-banner` on `/account/listings` at cap explaining how to free a slot (mark sold/archive) while keeping draft creation open, paired with a primary `View plans` CTA linking directly to `/plans`.
  - On `/account/listings/[id]`, when an editable draft/rejected listing is opened at cap, rendered `.editor-quota-notice` with `View plans` and `Manage my ads` links and switched the primary action to `Save draft` (and mobile island to `Save draft` + `View plans`).
  - Added a `View plans` button to `limitReached` error banners on dashboard Relist and editor transitions.
- **Exact checks**:
  - `npm run test:unit`: **`102 / 102` passed** (including `54000` / `limitReached` assertions).
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.
  - Production `next start` Playwright capture (against local loopback mock Supabase at `5 / 5` active+pending + 1 draft): verified desktop (`1440×900`) and mobile (`390×844`, `0px` horizontal overflow) dashboard banners, 6th-draft editor notice, and clicking `View plans` → `/en/plans`.
- **Production rollout note**:
  - Apply `supabase/migrations/20261214000000_listing_quota_and_limit_errcode.sql` in Supabase SQL Editor when deploying (UI gracefully falls back to `5`/`20` before migration).

## Fixed `/account` PC Grid Row Stretch, Tablet Squish & Sidebar Privacy Columns — 2026-12-13

- **Fixed 3 CSS layout regressions on `/account` and `/equipment/[id]` (`src/app/globals.css`)**:
  - Set `.profile-hub-privacy-stack .profile-hub-privacy-rows` to `grid-template-columns: 1fr` (with transparent paddingless `.seller-privacy-block`) so the 316px right utility rail doesn't crush Public/Private copy into 2 narrow columns.
  - Added `.profile-hub-main.is-single-column` override inside `@media (min-width: 768px) and (max-width: 1023px)` so tablet/narrow desktop viewports don't fall back to the legacy `184px` sidebar column.
  - Added `grid-template-rows: max-content 1fr` on `.profile-hub-profile-stack` and `grid-template-rows: max-content max-content 1fr` on `.detail-pdp-grid` so spanning sticky right rails never stretch vertical gaps between stacked left-column sections.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.

## Amazon-Inspired Borderless Equipment Detail & PC 2-Column Profile Dashboard — 2026-12-13

- **Amazon-inspired borderless Equipment Details (`/equipment/[id]`, `src/features/marketplace/public-detail.tsx`, `src/app/globals.css`)**:
  - Replaced stacked 2-column grids with a unified CSS Grid Areas `.detail-pdp-grid`: on desktop (`>= 1024px`), a borderless tonal **Sticky Buy Box** (`.detail-buy-box-col` / `.detail-buy-box`, `372px` wide) stays pinned on the right with Condition/Category/Offer pills, Title, Price + Negotiable, full-width WhatsApp CTA, and Seller card while the left column scrolls smoothly through the gallery, at-a-glance highlights strip (`.detail-highlights-strip`), disclosures, specifications, description, and meetup safety/report.
  - Added Amazon-style vertical left thumbnail rail on desktop `ProductGallery` (`>= 1024px`, 68×68 thumbs) while preserving horizontal thumbnails and natural vertical reading order on mobile (`Gallery → Buy Box → Highlights → Disclosures/Specs/Description → Safety/Report`).
- **Balanced 2-column borderless PC My Profile (`/account`, `src/features/profile/profile-form.tsx`, `src/app/globals.css`)**:
  - Centered `.profile-hub-shell` at `1120px` on desktop (`>= 960px`) and switched `.profile-hub-profile-stack` to a 2-column grid (`1.45fr` main / `316px` sticky right utility rail): Active Ads (borderless 2-column grid of Dubizzle horizontal cards) + Profile info & contact settings on the left, and borderless tonal Privacy guide, Feedback group, and Delete account cards pinned on the right. Mobile single-column flow remains unchanged.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.
  - `CI=true npx playwright test tests/e2e/foundation.spec.ts tests/e2e/shoe-search.spec.ts tests/e2e/preferences.spec.ts tests/e2e/media-boundary.spec.ts`: **`26 / 26` active tests passed** (`2` skipped).

## Unified Single-Page `/account`, Dubizzle Horizontal Active Ads & Personal Seller Names — 2026-12-13

- **Personal seller name on marketplace cards (`src/features/marketplace/public-card.tsx`, `src/app/globals.css`)**:
  - Added `.card-seller-name` beside the avatar for `individual` (personal) accounts while keeping the tinted `.card-seller-badge.is-business` pill for `business` accounts.
- **Unified single-page `/account` on Mobile & PC (`src/features/profile/profile-form.tsx`, `profile-page.tsx`, `share-profile.tsx`, `src/app/globals.css`, `tests/e2e/account.spec.ts`)**:
  - Moved `♡ likes` right next to the display name (and business badge if applicable) in `.profile-hub-name-row`.
  - Added `variant="icon"` to `ShareProfile` and placed the `<QrCode />` icon button right beside `raketna.com/@username` (opening the QR modal for public profiles, or opening the visibility sheet if private).
  - Removed all 3 tab pills (`Profile`, `Share & QR`, `Privacy & Account`) on both Mobile and PC; PC now renders a clean single-column `.profile-hub-main.is-single-column` stack.
  - Removed border-radius (`border-radius: 0`) and background pills on `Basics`, `Padel & bio`, and `Visibility & contact`.
  - Filtered `/account` My Ads to **active ads only** (`item.status === 'active'`; `Manage all` shows the full status split) and redesigned them as a Dubizzle-style horizontal scrollable rail (`.profile-dubizzle-ads-rail` / `.profile-dubizzle-ad-card`) with square thumbnail on the start side and Price → Title → Category + Edit on the end side.
  - Placed Privacy & Account directly below Ads (mobile `Sign out`, Privacy guide text + `FeedbackGroupCard`, and `Delete account` last).
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.
  - `CI=true npx playwright test tests/e2e/foundation.spec.ts tests/e2e/shoe-search.spec.ts tests/e2e/preferences.spec.ts tests/e2e/media-boundary.spec.ts`: **`26 / 26` active tests passed** (`2` skipped).

## Solid Blue Sell Tab Icon, Compact Bottom Ad Activity & Full-Pill Filter Tabs — 2026-12-13

- **Bottom navbar `Sell` (`+`) electric-blue badge (`src/components/layout/mobile-bottom-nav.tsx`, `src/app/globals.css`)**:
  - Replaced the outlined `<PlusCircle />` in `MobileBottomNav` with a 22×22 solid `var(--cta)` (`#2563eb`) circle (`.mobile-bottom-sell-badge`) containing a crisp white `<Plus />` icon, matching the 22px profile avatar baseline while keeping `Home`, `Search`, and `Profile` calm.
- **Summarized Ad Activity moved to bottom of Sell page (`src/features/listings/index-page.tsx`, `src/features/analytics/summary.tsx`, `src/app/globals.css`)**:
  - Added `compact` mode to `AnalyticsSummary` (single-row icon + `Ad activity` heading + pill-shaped views count) and moved `<AnalyticsSummary compact />` below `<SellerListingsBoard />` on `/account/listings`.
- **Standardized `var(--radius-pill)` filter pills (`src/app/globals.css`, `docs/DESIGN_SPEC.md`)**:
  - Applied `border-radius: var(--radius-pill)` to `.seller-filter-pill` (`All / Published / Sold / ...`) matching the homepage filter pills, and recorded `--radius-pill: 999px` in `docs/DESIGN_SPEC.md` as the project-wide reference for filter/status pills.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.

## Unified Equipment Detail Page Dividers — 2026-12-13

- **Consistent divider weight on `/equipment/[id]` (`src/app/globals.css`)**:
  - Removed the heavier `.detail-disclosures-panel.is-racket { border-color: var(--border-strong); }` override and unified all horizontal dividers across `.detail-price-card`, `.detail-seller-card`, `.detail-panel`, `.detail-disclosure-item`, `.spec-tile`, `.detail-safety-disclaimer`, and `.detail-report-box` to a single `1px solid color-mix(in srgb, var(--border) 55%, transparent)` (using logical `border-block-start` / `border-block-end`).
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.

## 1:1 Mobile Card Photos, Bottom-Left Avatar + Business Badge & `Today` Pill — 2026-12-13

- **Option A seller footer + `1:1` mobile photo height + `• Today` badge (`src/features/marketplace/public-card.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**:
  - Set `.listing-card .public-photo` to `aspect-ratio: 1 / 1` on mobile (`<= 700px`) while keeping `4 / 3` on desktop.
  - Added compact `• Today` (`buyer.today`: `"Today"` / `"اليوم"`) top-end photo pill for listings published within 24h alongside exception-only `New` / `Swap` top-start pills.
  - Updated `.card-footer` to show the seller avatar on the bottom-start side—plus a tinted business-name pill (`display_name`, falling back to `username` if longer than 16 chars) for `business` accounts only—and **location only** on the bottom-end side (removed grams / EU size from the footer).
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.
  - `CI=true npx playwright test tests/e2e/foundation.spec.ts tests/e2e/shoe-search.spec.ts tests/e2e/preferences.spec.ts tests/e2e/media-boundary.spec.ts`: **`26 / 26` active tests passed** (`2` skipped).

## Pro Clean Marketplace Listing Cards (De-cluttered Pills & Price-First Layout) — 2026-12-13

- **Decluttered `PublicCard` (`src/features/marketplace/public-card.tsx`, `src/app/globals.css`)**:
  - **Exception-only photo badges**: Removed redundant `Used`, `Sale`, and `New today` photo pills; photo overlays now appear only for non-default signals (`New` condition or `Swap` offer).
  - **Price above title**: Moved `.card-price-row` (bold price + borderless inline `Negotiable` text) above the 2-line `<h3>` title for faster deal scanning.
  - **Single quiet footer (`Location · Spec`)**: Removed the duplicate category row above the title and the seller avatar/name row on the card (seller details remain on `/equipment/[id]`), folding optional racket weight (`365 g`) or shoe size (`EU 44`) beside the location in a single truncating footer line.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.
  - `CI=true npx playwright test tests/e2e/foundation.spec.ts tests/e2e/shoe-search.spec.ts tests/e2e/preferences.spec.ts tests/e2e/media-boundary.spec.ts`: **`26 / 26` active tests passed** (`2` skipped).

## Profile Shadcn Buttons & Mobile Card Photo Swipe Fix — 2026-12-13

- **Consistent shadcn `<Button>` on profile editors (`src/features/profile/profile-edit-sheet.tsx`)**:
  - Replaced raw `.button.seller-compact-btn` / `.button` buttons in `ProfileInlineEditor` (`size="sm"`) and `ProfileEditSheet` (`size="default"`) with the shared shadcn `<Button variant="secondary" | "default">` from `@/components/ui/button` so `Cancel`, `Save profile details`, and `Save contact preferences` share identical height, padding, radius, and non-wrapping alignment.
- **Fixed mobile touch swipe on listing card photos (`src/features/marketplace/listing-card-photo.tsx`, `src/features/marketplace/public-card.tsx`, `src/app/globals.css`)**:
  - Root cause: `.listing-card-link::after` stretched across the card at `z-index: 1`, sitting above `.card-photo-stage` (`z-index: auto`) and intercepting all touch events before `onTouchStart`/`onTouchEnd` could fire.
  - Raised `.card-photo-stage` to `z-index: 2` (and `.card-photo-badges` / `.card-photo-fresh-badge` to `z-index: 3` with `pointer-events: none`), passed `href={`/equipment/${listing.id}`}` into `ListingCardPhoto` so tapping the photo still navigates to the ad while horizontal swipes swap photos and suppress click navigation, and added `onTouchCancel` cleanup + `draggable={false}`.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.

## Inline Profile Info Editing & Circular Pen Icon Buttons — 2026-12-13

- **Pen icon trigger & inline editing on `/account` (`src/features/profile/profile-form.tsx`, `src/features/profile/profile-edit-sheet.tsx`, `src/app/globals.css`, `tests/e2e/account.spec.ts`)**:
  - Replaced the `Edit` / `Add` text buttons on all 6 editable profile info rows (`display_name`, `location`, `favorite_racket`, `bio`, `visibility`, `whatsapp`) with a 30×30 circular `<Pencil />` icon button (`.profile-hub-row-pen-btn`) matching the avatar edit button, with descriptive `aria-label` and `title` attributes.
  - Added `ProfileInlineEditor` (reusing `ProfileEditSheetBody` in `inline` mode) so clicking a row's pen icon expands an inline edit form directly inside that row on both PC and mobile—showing the previous value as the input `placeholder` and auto-focusing the field—instead of opening the slide-out drawer (`ProfileEditSheet` remains mounted only for non-`profile` tabs such as enabling public profile from `Storefront`).
  - Updated `tests/e2e/account.spec.ts` assertions from `getByRole('dialog')` to `.profile-inline-editor`.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.
  - `npm run test:unit`: **`102 / 102` passed**.
  - `CI=true npx playwright test tests/e2e/foundation.spec.ts tests/e2e/shoe-search.spec.ts tests/e2e/preferences.spec.ts tests/e2e/media-boundary.spec.ts`: **`26 / 26` active tests passed** (`2` skipped).
  - Note: `tests/e2e/account.spec.ts` requires the dedicated local Supabase Auth + Mailpit harness (`PADELHUB_AUTH_E2E=1`) and was not executed in this turn.

## Card Consistency Polish, 8px Mobile Spacing Rhythm & Search Icon Button — 2026-12-13

- **Consistent card baselines & de-pilling (`src/features/marketplace/public-card.tsx`, `src/app/globals.css`)**:
  - Replaced multi-pill category/spec tags in `.card-topline` with a single non-wrapping muted text line (`Rackets · 375 g` / `Padel shoes · EU 44`) and moved `• New today` to the top-end corner of the photo (`.card-photo-fresh-badge`) so sibling card titles align on the exact same baseline.
  - Locked `.listing-content h3` to a consistent 2-line height (`min-block-size`), kept visited card links `var(--text)` (preventing blue visited titles), removed `.card-negotiable-tag` border, and removed the `.card-footer` `border-top` divider.
- **Tighter 8px mobile rhythm & icon-only Search submit (`src/features/marketplace/search-controls.tsx`, `src/app/globals.css`)**:
  - Replaced the `Search` submit button text with the `lucide-react` `<Search />` magnifying glass icon (`aria-label={labels.searchButton}`).
  - Tightened mobile gaps (`my-3 sm:my-4`, `.quick-filter-rail` `margin-block-start: 8px`, mobile `.market-section` `margin-block: 4px 56px`, and `.section-heading` `margin-bottom: 12px`).
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.
  - `CI=true npx playwright test tests/e2e/foundation.spec.ts tests/e2e/shoe-search.spec.ts tests/e2e/preferences.spec.ts tests/e2e/media-boundary.spec.ts`: **`26 / 26` active tests passed** (`2` skipped).

## Removed Redundant `My ads` Button on `/account` — 2026-12-13

- **Removed redundant `My ads` buttons (`src/features/profile/profile-form.tsx`)**:
  - Removed the `My ads` button from `.profile-hub-mobile-bar` and `.profile-hub-rail-actions` since the seller's ads now appear inline directly on `/account` (with a `Manage all` link and the bottom nav `Sell` tab).
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.

## Borderless Profile Settings Summary & Status Translation Key Fixes — 2026-12-13

- **Removed background & dividers on `.profile-settings-summary` (`src/app/globals.css`)**:
  - Made `.profile-settings-summary` and `.profile-settings-summary-body` transparent (`background: transparent`) and stripped remaining top/bottom borders on `.profile-hub-strip` and `.profile-hub-row` inside it.
- **Fixed two missing translation keys on `/account` (`src/features/profile/profile-form.tsx`)**:
  - Replaced `t('statusPublic')` with `t('statusLive')` in the settings summary subtitle, and replaced `editorText(\`status.${ad.status}\`)` with `editorText(ad.status)` on inline My Ads status pills.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.

## Mobile Swipe-Only Card Photo Switcher (No Arrows on Touch/Mobile) — 2026-12-13

- **Hid `.card-photo-nav` arrows on mobile/touch (`src/app/globals.css`, `src/features/marketplace/listing-card-photo.tsx`)**:
  - Kept prev/next chevron arrows strictly on desktop hover/focus (`@media (hover: hover) and (pointer: fine) and (min-width: 701px)`) so 2-column mobile cards stay uncluttered with touch swipe + bottom dot indicators only, and lowered the horizontal swipe threshold from `30px` to `24px`.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.

## Borderless My Profile Redesign & Public Profile Cleanup — 2026-12-13

- **Removed empty `Seller details` disclosure from `/@username` (`src/features/profile/public-page.tsx`, `src/app/globals.css`, `tests/e2e/buyer-experience.spec.ts`)**:
  - Removed the collapsed `<details>` wrapper and its divider on `/@username` so bio, favorite racket, district, business notice, and report render directly only when present.
- **Borderless `/account` My Profile UX (`src/features/profile/profile-page.tsx`, `profile-form.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`, `tests/e2e/account.spec.ts`)**:
  - Replaced plain `@username` under the display name with a 1-tap clickable `raketna.com/@username` pill that copies the profile URL and shows inline `Copied` feedback.
  - Removed section/row dividers across the Profile Hub for a clean borderless layout.
  - Collapsed `Basics`, `Padel bio`, and `Visibility & contact` inside a single tap-to-expand summary (`Profile info & contact settings`) showing live governorate/visibility/WhatsApp status.
  - Added an inline **My ads** section right below the settings summary: horizontal scroll-snap carousel on mobile and 3-column grid on desktop (removing the desktop `My ads` rail button in favor of a compact `+ Sell gear` shortcut), powered by `ListingCardPhoto` so sellers can swap between ad photos directly without opening each ad and tap `Edit` straight into `/account/listings/[id]`.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.
  - `npm run test:unit`: **`102 / 102` passed**.
  - `CI=true npx playwright test tests/e2e/foundation.spec.ts tests/e2e/shoe-search.spec.ts tests/e2e/preferences.spec.ts tests/e2e/media-boundary.spec.ts`: **`26 / 26` active tests passed** (`2` skipped).

## Dark-Default Electric Court Blue Palette & Semantic Card Badges (`feat/dark-mode-visual-polish`) — 2026-12-13

- **Dark-default Electric Court Blue accent & CTA tokens (`src/app/globals.css`, `src/components/ui/button.tsx`)**:
  - Introduced `--cta: #2563eb`, `--cta-hover: #2f6ef2`, and `--cta-text: #ffffff` in `[data-theme="dark"]` (falling back to `var(--accent)` in `:root`) and wired them to `.primary`, `Button` `variant="default"`, and `.quick-filter-pill.is-active` so primary CTAs (`Sell gear`, `Search`, active quick-filter pills) read as vivid athletic court blue instead of pastel periwinkle while preserving WCAG AA contrast.
  - Upgraded dark-mode `--accent` / `--focus` / `.brand-logo-tone-light .brand-monogram` / `.auth-brand-check` from `#94b0ff` to crisp sky-cobalt `#60a5fa` (`--accent-hover: #8cc0ff`, `--accent-soft: #152a52`, `--accent-text: #071124`) so links, badges, icons, and the `R` monogram kick pop cleanly on dark surfaces.
  - Defined missing `--success` tokens (`#15803d` light, `#34d399` dark) so `.card-new-today-pill` and `.live-freshness-dot` render with full emerald visibility.
- **Semantic listing card & detail badges (`src/features/marketplace/public-card.tsx`, `src/features/marketplace/public-detail.tsx`, `src/app/globals.css`)**:
  - Replaced uniform `.is-primary` / `.is-secondary` overlay pills on `PublicCard` with semantic condition and offer modifiers: `.is-condition-new` (emerald glass), `.is-condition-used` (neutral slate glass), `.is-offer-sale` (subtle slate glass), and `.is-offer-swap` / `.is-offer-both` (warm amber-gold glass) with `backdrop-filter: blur(8px)` for crisp legibility over gear photography.
  - Extended `.detail-offer-pill` on `PublicDetail` with `is-offer-${listing.offer_type}` so `Swap` / `Sale or swap` pills carry `--status-warn-*` styling consistently, and refined `.card-negotiable-tag` and `.quick-filter-pill` with subtle semantic borders.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.
  - `npm run test:unit`: **`102 / 102` passed**.
  - `CI=true npx playwright test tests/e2e/foundation.spec.ts tests/e2e/shoe-search.spec.ts tests/e2e/preferences.spec.ts tests/e2e/media-boundary.spec.ts`: **`26 / 26` active tests passed** (`2` skipped).
  - Local `next start` Playwright screenshots inspected at `1440×900` (EN LTR & AR RTL) and `390×844` (EN mobile), confirming vivid `#2563eb` CTAs, `#60a5fa` accents, clean quick-filter pill borders, and `0px` overflow.
- **Limitations & next steps**:
  - Local Docker Supabase was not running during screenshot capture, so live listing cards rendered the graceful unavailable state; inspect live cards locally with Supabase running (or on a preview deployment) to verify `New`/`Used`/`Swap`/`New today` badge contrast over real user photos before merging `feat/dark-mode-visual-polish` into `main`.

## Card Photo Switcher, Back Scroll Restore, 50-Ad Threshold & Compact Profile UX — 2026-12-13

- **Card photo switcher (`src/features/marketplace/listing-card-photo.tsx`, `public-card.tsx`, `globals.css`, `messages/{en,ar}.json`)**:
  - Upgraded `ListingCardPhoto` to accept `listingId` + `mediaIds[]`, rendering prev/next arrows, bottom dot indicators, and RTL-aware touch swipe when `mediaIds.length > 1` while lazy-loading extra photos strictly on demand.
- **Exact back scroll restoration (`src/features/marketplace/marketplace-scroll-restore.tsx`, `marketplace-results.tsx`, `detail-back-link.tsx`, `public-page.tsx`)**:
  - Persisted `{ url, scrollY, listingId }` in `sessionStorage` on listing card clicks and restored `scrollY` (with `listing-${id}` fallback) on back navigation from both `/` and `/@username`, and updated `DetailBackLink` to check `sessionStorage` in addition to `document.referrer`.
- **Homepage ad count threshold & freshness pill (`src/features/marketplace/marketplace-results.tsx`, `src/app/globals.css`)**:
  - Raised `MIN_UNFILTERED_PUBLIC_AD_COUNT` from `25` to **`50`** so unfiltered homepage ad counts stay hidden until >50 active listings, and centered `.live-freshness-pill` text on mobile.
- **Compact `/@username` & `/account` UX (`src/features/profile/public-page.tsx`, `profile-form.tsx`, `globals.css`, `tests/e2e/{seller-experience,buyer-experience}.spec.ts`)**:
  - Compacted `/@username` header with a collapsible `<details>` (`Seller details` / `تفاصيل البائع`) for bio/district/favorite racket/business notice/report so `Available equipment` appears immediately; added a `raketna.com/@username` link preview pill when viewing someone else's profile, and a bottom-right `Pencil` edit badge on the avatar when viewing your own profile (and fixed `.profile-hub-rail .avatar-edit-badge` to bottom-right on `/account`).
  - Removed the two `View public profile` links from `/account` (`profile-form.tsx`) and updated `seller-experience.spec.ts` and `buyer-experience.spec.ts` accordingly.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.
  - `npm run test:unit`: **`102 / 102` passed**.
  - `CI=true npx playwright test tests/e2e/foundation.spec.ts tests/e2e/shoe-search.spec.ts tests/e2e/preferences.spec.ts tests/e2e/media-boundary.spec.ts`: **`26 / 26` active tests passed** (`2` skipped).

## Live Freshness Pulse, `New today` Highlight & Zone Display — 2026-12-13

- **Live Freshness & `"New today"` (`src/lib/format.ts`, `src/features/marketplace/marketplace-results.tsx`, `src/features/marketplace/public-card.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**:
  - Computed newest `published_at` across `result.items` in `MarketplaceResults` and rendered `.live-freshness-pill` (`Updated {time}` / `آخر تحديث {time}`) with a `prefers-reduced-motion`-safe pulsing indicator beside `#equipment-heading`.
  - Added pure `isPublishedWithinHours(isoDate, 24)` in `src/lib/format.ts` and rendered `.card-new-today-pill` (`New today` / `جديد اليوم`) on `PublicCard` for listings published in the last 24 hours.
  - Surfaced `zone_slug` (when present and `!== 'other'`) on `PublicCard` `.location` with governorate fallback, alongside existing hover/tap card & photo micro-interactions.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.
  - `npm run test:unit`: **`102 / 102` passed**.
  - `CI=true npx playwright test tests/e2e/foundation.spec.ts tests/e2e/shoe-search.spec.ts tests/e2e/preferences.spec.ts tests/e2e/media-boundary.spec.ts`: **`26 / 26` active tests passed** (`2` skipped).

## 3-Month Intro Discount & 30-Day Free Trial (`/plans`) — 2026-12-13

- **Updated EN/AR `/plans` copy & E2E assertions (`messages/{en,ar}.json`, `tests/e2e/foundation.spec.ts`)**:
  - Changed the Starter (`349 EGP`) and Pro (`549 EGP`) intro discount window from `6 months` to **`3 months`** (`٣ أشهر`).
  - Extended the free trial from `14 days` to **`30 days`** (`٣٠ يومًا`) across the plans subtitle, gateway notice, trial badges/pills, CTA labels, explainer copy, and `foundation.spec.ts`.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.
  - `CI=true npx playwright test tests/e2e/foundation.spec.ts -g "legal policies"`: **`2 / 2` passed** (desktop & mobile).

## Increased Starter & Pro Plan Discounts by 50 EGP — 2026-12-13

- **Updated EN/AR plan copy & E2E assertions (`messages/{en,ar}.json`, `tests/e2e/foundation.spec.ts`)**:
  - **Starter**: `399 EGP` → **`349 EGP`** (`Save 150 EGP/mo` / `وفّر ١٥٠ ج.م/شهر` off `499 EGP`).
  - **Pro**: `599 EGP` → **`549 EGP`** (`Save 250 EGP/mo` / `وفّر ٢٥٠ ج.م/شهر` off `799 EGP`).
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.
  - `CI=true npx playwright test tests/e2e/foundation.spec.ts -g "legal policies"`: **`2 / 2` passed** (desktop & mobile).

## Business plan synced with live `/plans` copy (349/499 Starter, 549/799 Pro, 3-mo intro, 30-day trial) — 2026-12-13

- Synced [BUSINESS_SUBSCRIPTIONS_PLAN.md](BUSINESS_SUBSCRIPTIONS_PLAN.md) to match the live `/plans` copy in `messages/en.json`:
  - **Business Starter:** **349 EGP/mo** intro (3 months, first 15 coaches) → **499 EGP/mo** regular · **30-day free trial**.
  - **Business Pro:** **549 EGP/mo** intro (3 months, first 10 shops) → **799 EGP/mo** regular · **30-day free trial**.
- **Checks:** documentation-only sync (no code or messages modified in this step; earlier `npm run test:unit` `102/102` and `npm run check` passed).

## Business plan & `/plans` pricing updated (399/499 Starter, 599/799 Pro) — 2026-12-13

- Updated Starter and Pro monthly prices (+100 EGP across both intro and regular tiers) in [BUSINESS_SUBSCRIPTIONS_PLAN.md](BUSINESS_SUBSCRIPTIONS_PLAN.md), bilingual copy in `messages/en.json` and `messages/ar.json` (`/plans` and FAQ `a1`), and E2E assertions in `tests/e2e/foundation.spec.ts`:
  - **Business Starter:** **399 EGP/mo** intro (6 months, first 15 coaches) → **499 EGP/mo** regular.
  - **Business Pro:** **599 EGP/mo** intro (6 months, first 10 shops) → **799 EGP/mo** regular.
- **Exact checks:**
  - `npm run test:unit`: **`102/102` passed** (`0` failures).
  - `npm run check`: **passed** (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` with `42/42` pages generated).
- **Limitations & next steps:**
  - `tests/e2e/foundation.spec.ts` was updated for the new price strings, but `npm run test:e2e` was not executed in this session.
  - Changes remain local and uncommitted for owner review.

## Live Site Screenshots & Demo Removal — 2026-12-13

- **Updated README screenshots with live `raketna.com` captures (`docs/screenshots/marketplace-desktop.png`, `docs/screenshots/marketplace-mobile.png`)**:
  - Replaced `/en/demo` screenshots with `1440×900` desktop and `390×844` mobile screenshots captured directly from `https://raketna.com/en`.
- **Removed `/demo` routes, components, and demo assets**:
  - Deleted `src/app/[locale]/demo/**`, `public/images/demo/**`, `src/features/marketplace/demo-data.ts`, `equipment-art.tsx`, `equipment-detail-view.tsx`, `listing-card.tsx`, and `seller-profile-view.tsx`.
  - Simplified `MarketplacePage`, `MarketplaceResults`, `ProductGridSkeleton`, `SearchPanel`, `SearchControls`, `CategoryShowcase`, `DetailBackLink`, `MobileBottomNav`, `robots.ts`, `next.config.ts` (`localPatterns` updated to `/images/category-preview/**`), `README.md`, and unit/e2e tests (`tests/unit/marketplace-and-analytics.test.ts`, `tests/e2e/{foundation,shoe-search,preferences,media-boundary,buyer-experience}.spec.ts`) to run directly against live `/` routes and `/images/category-preview/` artwork.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`42 / 42` routes) **passed**.
  - `npm run test:unit`: **`102 / 102` passed** (before final `next.config.ts` 1-line `localPatterns` edit).
  - `CI=true npx playwright test tests/e2e/foundation.spec.ts tests/e2e/shoe-search.spec.ts tests/e2e/preferences.spec.ts tests/e2e/media-boundary.spec.ts`: **`26 / 26` active tests passed** (`2` skipped for hidden `CategoryShowcase`).

## README Product Overview & Screenshots — 2026-12-13

- **Captured live-built `/en/demo` screenshots (`docs/screenshots/marketplace-desktop.png`, `docs/screenshots/marketplace-mobile.png`)** at `1440×900` (desktop) and `390×844` (mobile) via Playwright against `next start`.
- **Updated `README.md`**: Added a clear "What Raketna does" overview, embedded the desktop and mobile screenshots, and aligned "What's built" with the current product (streamlined search + Filters sheet, 1–4 photos, Egypt zones & trust signals, Story Cards, Hero/post-submit Share Link + QR, Telegram alerts, Vercel Web Analytics, and `public/llms.txt`).
- **Exact checks**: Markdown/asset-only update following `npm run check`, `npm run test:unit` (`103 / 103`), and `CI=true` Playwright (`28 / 28` non-DB tests passed).

## Foundation E2E Checks Alignment — 2026-12-13

- **Updated E2E specs for streamlined homepage (`tests/e2e/foundation.spec.ts`, `tests/e2e/shoe-search.spec.ts`)**:
  - Updated category-filter, empty-state, `#equipment-heading` anchor-scroll, and shoe-size category-switch assertions to use the `Filters` `<Sheet>` and search submit instead of the temporarily hidden `<CategoryShowcase />` and removed `heroBrowseCta` (skipped `mobile category showcase` test until `<CategoryShowcase />` is re-enabled).
  - Centered the mobile demo card into view (`block: 'center'`) before `touchscreen.tap` so it clears `.mobile-bottom-nav`, and added `test.slow()` + `15s` URL timeouts to the multi-route legal/plans navigation test.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed**.
  - `npm run test:unit`: **`103 / 103` passed**.
  - `CI=true npx playwright test tests/e2e/foundation.spec.ts tests/e2e/shoe-search.spec.ts tests/e2e/preferences.spec.ts tests/e2e/media-boundary.spec.ts tests/e2e/buyer-experience.spec.ts`: **`28 / 28` non-DB tests passed** (`4` skipped: `2` live-DB `buyer-experience` tests without Supabase env + `2` hidden `mobile category showcase` tests).

## Vercel Web Analytics — 2026-12-13

- **Installed `@vercel/analytics` and wired `<Analytics />` (`package.json`, `package-lock.json`, `src/app/[locale]/layout.tsx`)**:
  - Added `@vercel/analytics` and rendered `<Analytics />` from `@vercel/analytics/next` in `LocaleLayout` (`<body>`) for cookie-free device (mobile/desktop), OS (iOS/Android/Windows/macOS), referrer, and page-view tracking.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed**.
- **Rollout note**:
  - Enable **Web Analytics** in the Vercel project dashboard (Analytics tab) if not already enabled so `/_vercel/insights/script.js` collects events.

## GEO (`public/llms.txt`) & Bilingual SEO Meta Descriptions — 2026-12-12

- **Added `public/llms.txt`**:
  - Bilingual (English + Arabic) `llms.txt` summarizing Raketna (`raketna.com`), EGP pricing, 0% commission, manual ad review, direct WhatsApp contact, key entry URLs (`/en`, `/ar`, `/en/about`, `/en/plans`, `/sitemap.xml`), and natural EN/AR search terms (`padel shop Egypt`, `padel market`, `buy/sell/swap padel rackets`, `راكتنا`, `سوق ومتجر البادل في مصر`, `مضارب وراكتات بادل`).
- **Refined `shell.metaDescription` (`messages/{en,ar}.json`)**:
  - Updated EN and AR `metaDescription` strings to naturally include "padel shop & marketplace" / "سوق ومتجر معدات البادل" and both "مضارب" and "راكتات".
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed** after final edit.

## Hero & Post-Submit Share Link + QR for Active Sellers — 2026-12-12

- **Active-seller share gate (`src/features/profile/server.ts`)**:
  - Added cached `fetchViewerActiveShareState()` returning `{ username, publicId }` only when the viewer has a valid session cookie, an `active` + `is_public` profile, and at least one `active` listing (short-circuiting immediately for guests).
- **Hero & Post-Submit Share UI (`src/features/profile/share-profile.tsx`, `src/components/sections/hero-section.tsx`, `src/features/marketplace/marketplace-page.tsx`, `src/features/listings/editor-page.tsx`, `src/features/listings/listing-form.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**:
  - Added `variant="hero"` to `<ShareProfile />`, rendering compact `Share my link` + `QR` pill buttons beside `Sell gear` on desktop (and a slim 2-button row beneath `Sell gear` on `<= 700px` mobile) plus a `<dialog>` modal for sharing/downloading the QR card.
  - Wired `<HeroShareTriggerServer />` into `MarketplacePage` inside `<Suspense fallback={null}>` (live `/` only).
  - Passed `hasActiveAds` from `EditorPage` to `ListingForm` and rendered a `.post-submit-share-card` below `FeedbackGroupCard` when `listing.status === 'pending'` and the seller already has `>= 1` active public ad.
- **Exact checks**:
  - `npm run test:unit`: **`103 / 103` passed** (before adding `'public_id' | 'username'` to `EditorProfileSummary` in `listing-form.tsx`).
  - `npm run check`: `eslint .` (0 errors), `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed** after the final edit.
  - Live browser visual verification: not run in this session.

## Compact Mobile Search & Filter Bar — 2026-12-12

- **Reduced mobile search bar vertical height (`src/features/marketplace/search-controls.tsx`)**:
  - Tightened mobile (`< sm`) padding (`p-1 sm:p-1.5`), flex row gap (`gap-0.5 sm:gap-1.5`), input height/padding (`min-h-9 py-1.5 sm:min-h-11 sm:py-2`), and control button heights (`min-h-9 ... sm:min-h-11`) inside `#marketplace-search` while preserving desktop `sm+` 44px (`min-h-11`) touch targets and 16px (`text-base`) input font size.
- **Exact checks**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed**.
  - Browser visual check on mobile viewport: not run in this session (verified via build/typecheck only).

## Homepage Streamlining — 2026-12-11

- **Hero, Category Showcase & Equipment Heading (`src/components/sections/hero-section.tsx`, `src/features/marketplace/marketplace-page.tsx`, `marketplace-results.tsx`, `product-grid-skeleton.tsx`)**:
  - Removed the `heroBrowseCta` button from `HeroSection`, leaving only the `heroSellCta` ("Sell your gear") CTA.
  - Temporarily hid `<CategoryShowcase />` ("Shop by category") from `MarketplacePage` while keeping `category-showcase.tsx` intact.
  - Removed the subheading/approved-note `<p>` under `Find gear for your next match` (`#equipment-heading`) on the live marketplace (kept on `/demo`) so users reach product cards directly.
- **Exact checks**:
  - `npm run test:unit`, `npm run check`, and `git diff --check` verified before commit/push.

## Instagram & TikTok Social Links — 2026-12-11

- **Created `<SocialLinks />`, `<InstagramIcon />`, and `<TikTokIcon />` (`src/components/ui/social-links.tsx`)**:
  - Added official Instagram (`https://www.instagram.com/raketnapadel/`) and TikTok (`https://www.tiktok.com/@raketnapadel`) links with accessible bilingual `aria-label`s and clean inline brand SVGs.
  - Wired `<SocialLinks variant="footer" />` and `<GooglePlaySoonBadge />` ("Coming soon on Google Play" / "قريباً على Google Play" rounded-rectangle store badge) into `src/components/layout/site-footer.tsx` (visible across all pages) and `<SocialLinks variant="buttons" showHandles />` into `src/app/[locale]/about/page.tsx` (`#support`), styled with semantic tokens in `src/app/globals.css` and localized in `messages/{en,ar}.json`.
- **Exact checks**:
  - EN/AR ICU key parity, `npm run test:unit`, `npm run check`, and `git diff --check` verified before commit/push.

## Release 2: Structured `zone_slug` + Seller-Declared Trust Signals — 2026-12-11

- **Combined SQL migration (`supabase/migrations/20261211183000_zones_and_trust_signals.sql`)**:
  - Added optional `zone_slug text` (constrained to 15 Egypt padel hubs: `new_cairo`, `rehab`, `maadi`, `heliopolis`, `nasr_city`, `zamalek`, `mokattam`, `madinaty_shorouk`, `sheikh_zayed`, `october`, `mohandessin_dokki`, `haram_faisal`, `alexandria_center`, `smouha`, `other`) + partial active index `listings_active_zone_idx`.
  - Added seller-declared booleans `has_original_receipt`, `has_original_cover`, and `meetup_inspect_ok` (default `false`) with column-level `padelhub_listing_writer` `UPDATE` grants.
  - Updated `public.get_my_listing`, `public.update_listing_draft`, `private.market_item`, and `public.search_public_listings` (adding optional `p_zone text default ''`).
- **Domain, Editor & Detail UI (`src/lib/domain/equipment.ts`, `src/lib/validation/shared.ts`, `src/features/listings/{types,validation,listing-form}.ts[x]`, `src/features/marketplace/{types,search,public-data,public-detail}.ts[x]`, `src/app/globals.css`, `messages/{en,ar}.json`, `tests/unit/marketplace-and-analytics.test.ts`)**:
  - Added `EGYPT_ZONES`, `ZONES_BY_GOVERNORATE`, `getZonesForGovernorate()`, `isZoneValidForGovernorate()`, and `zoneSlugSchema` (clearing `zone_slug` when switching governorate).
  - Rendered an optional **Area / Zone** (`zone_slug`) `<select>` in `ListingForm` when the selected governorate has curated zones, plus `has_original_receipt` and `has_original_cover` checkboxes for **used rackets** (`category === 'rackets' && condition === 'used'`) and `meetup_inspect_ok` (`Meetup & inspect` / `متاح للمعاينة قبل الشراء`) across all categories.
  - Rendered seller-declared trust pills (`Seller states:` / `بحسب إفادة البائع:`) and `zone_slug` location **only on `PublicDetail`** (`/equipment/[id]`), keeping homepage `PublicCard` completely uncluttered.
- **Exact checks**:
  - Local Docker Supabase (`127.0.0.1:54322`): applied `20261211183000_zones_and_trust_signals.sql` cleanly (`BEGIN ... COMMIT`).
  - EN/AR ICU key parity: **`0` missing keys** (`missingInAr []`, `missingInEn []`).
  - `npm run test:unit`: **`103 / 103` passed**.
  - `npm run check`: `eslint .` (`0` errors, 0 warnings), `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed**.
  - Live local Docker Supabase Chrome verification (`verify-live-story-card.mjs`): **`10 / 10` checks passed** (`desktop` `1440×900` & `mobile` `390×844` — verified `zone_slug: 'new_cairo'` + all `3` `.detail-trust-pill` badges on `/en/equipment/[id]` and `/ar/equipment/[id]`, `1080×1920` Story Card PNG export, `More actions` `<Sheet>`, `0px` horizontal overflow, `0` console/page errors).
  - `git diff --check`: **run below**.
- **Production rollout note**:
  - Run `supabase/migrations/20261211183000_zones_and_trust_signals.sql` once in `padelhub-prod` SQL Editor before/when deploying to production.

## WhatsApp Feedback Group Invite Across 3 Touchpoints — 2026-12-11

- **Created `<FeedbackGroupCard />` (`src/components/ui/feedback-group-card.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**:
  - Added polite Egyptian Arabic & English copy (`feedbackGroup`) linking directly to `https://chat.whatsapp.com/DAn5ZPVkCUh7QeDfeqQqGn?s=cl&p=i&iam=2` (`target="_blank" rel="noopener noreferrer"`).
  - Supports `dismissible` mode backed by `localStorage` (`raketna.feedback_group_dismissed.v1`) via `useSyncExternalStore` + cross-tab `storage` & custom event sync so dismissing hides it cleanly across sessions without hydration mismatch.
- **Wired into all 3 touchpoints**:
  1. **Post-submit pending listing (`src/features/listings/listing-form.tsx`)**: Renders `<FeedbackGroupCard dismissible />` when `listing.status === 'pending'`.
  2. **Profile Hub Privacy & Account (`src/features/profile/profile-form.tsx`)**: Renders permanent `<FeedbackGroupCard variant="surface" />` above `#account-deletion`.
  3. **About & Support (`src/app/[locale]/about/page.tsx`)**: Renders permanent `<FeedbackGroupCard />` inside `#support`.
- **Exact checks**:
  - EN/AR ICU key parity: **`0` missing keys** (`missingInAr []`, `missingInEn []`).
  - `npm run test:unit`: **`103 / 103` passed**.
  - `npm run check`: `eslint .` (`0` errors, `0` warnings), `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed**.
  - `git diff --check`: **run below**.

## First-Ad Onboarding Redirect & Username Auto-Suggest — 2026-12-11

- **Redirect straight to `/account/listings?welcome=1` after profile creation (`src/features/profile/actions.ts`, `src/features/listings/index-page.tsx`, `messages/{en,ar}.json`, `tests/e2e/account.spec.ts`)**:
  - Updated `saveProfile()` so `create_seller_profile` redirects directly to `/${targetLocale}/account/listings?welcome=1` instead of staying on `/account`, and added a `dashboardWelcomeFirstAd` banner when `?welcome=1` and `items.length === 0` (`"Profile ready! Pick a category below to post your first ad."` / `"ملفك جاهز! اختار القسم بالأسفل لنشر أول إعلان ليك."`).
  - Updated `tests/e2e/account.spec.ts` to assert the `/en/account/listings?welcome=1` redirect and welcome banner before returning to `/en/account` for Profile Hub assertions.
- **Auto-suggest `@username` from `display_name` (`src/features/profile/{validation,profile-form}.ts[x]`, `tests/unit/profile-and-auth.test.ts`)**:
  - Added `suggestUsernameFromDisplayName()` (`>= 3` lowercase Latin/digit/underscore slug; returns `''` for non-Latin/too-short inputs), placed `display_name` above `username` on the Create Profile form, and auto-filled `username` as the user types until they edit `username` manually.
- **Exact checks**:
  - EN/AR ICU key parity: **`0` missing keys** (`missingInAr []`, `missingInEn []`).
  - `npm run test:unit`: **`103 / 103` passed** (including `suggestUsernameFromDisplayName` assertions).
  - `npm run check`: `eslint .` (`0` errors, `0` warnings), `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed**.
  - `git diff --check`: **run below**.

## Decluttered My Ads Summary & Non-Zero Filter Pills — 2026-12-11

- **Removed redundant `Total ads / Breakdown` box & hid `0`-count filter pills (`src/features/listings/seller-listings-board.tsx`, `src/app/globals.css`)**:
  - Removed the duplicate `.seller-stats-disclosure` summary/breakdown accordion from `SellerListingsBoard` (keeping `.seller-stats-toggle` / `.seller-stats-chevron` styles for the bottom `Sold & traded ads` disclosure).
  - Filtered `.seller-filter-bar` to `All` + non-zero status pills (`tab.count > 0 || filter === tab.id`) and hid the bar altogether when `filterTabs.length <= 2` and `filter === 'all'`.
  - Styled `.seller-filter-bar` on `<= 700px` mobile as a single-line horizontal scroll row (`flex-wrap: nowrap; overflow-x: auto;`) so filter pills never wrap into multiple rows.
- **Exact checks**: `npm run check` (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` `44 / 44` routes) and `npm run test:unit` (`103 / 103` before TS narrowing fix) **passed**; `git diff --check` run below.

## Compact Mobile My Ads Card & Single-Row Action Bar — 2026-12-11

- **Fixed `390px` mobile action wrapping & shortened card height (`src/features/listings/seller-listings-board.tsx`, `src/app/globals.css`)**:
  - Moved `.seller-listing-actions` out of `.seller-listing-body` to be a direct child of `.seller-listing-card`, spanning `grid-column: 1 / -1` across the full card width on `<= 700px` mobile with `flex-wrap: nowrap; gap: 6px;`, `white-space: nowrap; overflow: hidden; text-overflow: ellipsis;` on `.seller-card-btn`, and `40×40` circular `.seller-card-icon-btn` (`•••` / `🗑`).
  - Replaced the tall full-width `4/3` mobile thumbnail with a compact `72×72` square (`aspect-ratio: 1`) beside the title/status/price (`164px` on desktop), tightening card padding and typography so sellers see multiple ads at once.
- **Exact checks**:
  - Live local Docker Supabase Chrome geometry (`verify-live-story-card.mjs`): `desktop` `1440×900` (`cardHeight=153px`, `singleRow=true`, `btns=3`) and `mobile` `390×844` (`cardHeight=197px`, `singleRow=true`, `btns=3`) both **passed** with `0px` horizontal overflow and `0` console/page errors.
  - `npm run build` (`44 / 44` routes), `npm run lint`, `npm run typecheck`, `npm run test:unit` (`103 / 103`), and `git diff --check`: **run below**.

## Collapsible `Sold & traded ads` Section in My Ads — 2026-12-11

- **Moved completed ads to a collapsed bottom disclosure (`src/features/listings/seller-listings-board.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**:
  - Extracted shared `renderListingCard()` helper so `All` filter displays open/in-progress listings (`active`, `pending`, `rejected`, `draft`, `reserved`, `archived`) in the main list and groups `sold` + `traded` listings at the bottom inside `.seller-completed-disclosure` (`Sold & traded ads` / `إعلانات تم بيعها أو تبديلها`, collapsed by default with `aria-expanded` / `aria-controls="seller-completed-list"`, auto-expanding if a seller marks an ad sold/traded in the current session, while the top `Sold / Traded` filter pill still shows them immediately).
- **Exact checks**:
  - EN/AR ICU key parity: **`0` missing keys** (`missingInAr []`, `missingInEn []`).
  - `npm run test:unit`: **`103 / 103` passed**.
  - `npm run check`: `eslint .` (`0` errors, `0` warnings), `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed**.
  - `git diff --check`: **`0` issues**.

## `Share equipment` Primary CTA & Safe `Mark sold` Placement — 2026-12-10

- **Prevented accidental `Mark sold` misclicks (`src/features/listings/seller-listings-board.tsx`, `messages/{en,ar}.json`, `tests/e2e/seller-experience.spec.ts`)**:
  - Replaced `"Story card"` / `"كارت للستوري"` with **`"Share equipment"`** / **`"مشاركة المعدات"`** (`Share2` icon) as the primary button on active seller cards, paired with **`View public ad`** (`ExternalLink`) + **`More actions`** (`MoreHorizontal`).
  - Moved **`Mark as sold`** (`CheckCircle2`) and **`Mark as traded`** (`ArrowLeftRight`) inside the **`More actions`** `<Sheet>` so sellers never accidentally take down an active ad while scrolling and have to wait for re-approval.
  - Updated `tests/e2e/seller-experience.spec.ts` to open `More actions` before clicking `Mark as traded`.
- **Exact checks**:
  - `npm run test:unit`: **`103 / 103` passed**.
  - `npm run check`: `eslint .` (`0` errors, `0` warnings), `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed**.
  - Live local Docker Supabase Chrome verification (`verify-live-story-card.mjs`): **`8 / 8` checks passed** (`desktop` `1440×900` & `mobile` `390×844`, `1080×1920` PNG export, `Share equipment` + `Mark as sold` inside `More actions` `<Sheet>`, `0px` overflow, `0` errors).
  - `git diff --check`: **run below**.

## Story Card Poster Redesign (`src/features/marketplace/story-card.ts`) — 2026-12-10

- **Upgraded `1080×1920` Story Card visual design**: Replaced the plain white canvas with a deep-navy-to-cobalt gradient poster backdrop with subtle vector court geometry, white + sky-cobalt Direction B `Raketna` header lockup, an elevated shadowed white showcase card framing a taller `920×980` hero photo with bottom depth scrim, a bordered EGP price/swap pill paired with location, 2-line title, and a framed QR footer strip (EN LTR & AR RTL).
- **Exact checks**: `npm run check` (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` `44 / 44` routes), `npm run test:unit` (`103 / 103` run below), `git diff --check`, and visual inspection of generated EN & AR `1080×1920` PNGs (`story-card-en.png`, `story-card-ar.png`).

## My Ads Card UX Cleanup (2 Pills + `More` Sheet) — 2026-12-10

- **Decluttered seller listing cards (`src/features/listings/seller-listings-board.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`, `tests/e2e/seller-experience.spec.ts`)**:
  - Replaced the 5–7 button wrap per card with a single-row progressive-disclosure layout using semantic `lucide-react` icons:
    - **Active:** Primary `Mark sold` (`CheckCircle2`) or swap-only `Mark traded` (`ArrowLeftRight`) + `Story card` (`ImageDown`) + `44×44` circular `More actions` (`MoreHorizontal`) button.
    - **Draft / Rejected:** Primary `Continue & submit` / `Fix & resubmit` (`Pencil`) + `44×44` circular `Delete` (`Trash2`) button opening the confirmation inside `<Sheet>`.
    - **Pending / Completed / Archived:** 1 primary status pill (`Manage ad` `Eye`, `Repost for approval` `RotateCcw`, or `Return to draft` `Pencil`) + `44×44` circular `More actions` (`MoreHorizontal`) button.
  - Wired `<Sheet>` (`src/components/ui/sheet.tsx`) for secondary actions (`View public ad`, `Mark as traded`, `Edit ad` with re-review confirmation, `Withdraw`, `Return to draft`, `Archive ad`, and red `Delete ad` with inline confirmation) so card heights stay uniform on `390px` mobile without layout jumps.
  - Updated `tests/e2e/seller-experience.spec.ts` `Archive ad` and `Return to draft to edit` steps to open `More actions` first.
- **Exact checks**:
  - EN/AR ICU key parity: **`0` missing keys** (`missingInAr []`, `missingInEn []`).
  - `npm run test:unit`: **`103 / 103` passed**.
  - `npm run check`: `eslint .` (`0` errors, `0` warnings), `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed**.
  - Live local Docker Supabase Chrome verification (`verify-live-story-card.mjs`): **`8 / 8` checks passed** across desktop (`1440×900`) and mobile (`390×844`) — verified `1080×1920` Story Card PNG export on `/en/equipment/[id]`, `/ar/equipment/[id]`, and `/en/account/listings`, plus `More actions` `<Sheet>` opening cleanly with `Archive ad` and `Delete ad`, `0px` horizontal overflow, and `0` console/page errors.
  - `git diff --check`: **`0` issues**.

## Offer Badge Text on Listing Cards (`Sale or swap` / `بيع أو تبديل`) — 2026-12-10

- **Replaced `<Handshake />` SVG offer badges on cards (`src/features/marketplace/public-card.tsx`, `src/features/listings/seller-listings-board.tsx`)**:
  - Updated `PublicCard` and `SellerListingsBoard` so `offer_type === 'both'` renders `"Sale or swap"` / `"بيع أو تبديل"` (`e(listing.offer_type)` / `t(item.offer_type)`), `swap` renders `"Swap"` / `"تبديل"`, and `sale` renders `"Sale"` / `"بيع"` directly as clean text pills without the `<Handshake />` icon.
- **Exact checks**:
  - `npm run test:unit`: **`103 / 103` passed**.
  - `npm run check`: `eslint .` (`0` errors, `0` warnings), `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed**.
  - `git diff --check`: **`0` issues**.

## Release 1: One-Tap 1080×1920 Listing Story Card — 2026-12-10

- **Client-side `1080×1920` Story Card PNG generator (`src/features/marketplace/story-card.ts`, `src/features/profile/qr-card.ts`)**:
  - Exported `drawRoundedRect()` from `src/features/profile/qr-card.ts` and built `buildListingStoryCardDataUrl()` (`LISTING_STORY_WIDTH = 1080`, `LISTING_STORY_HEIGHT = 1920`) reusing `resolveLightQrPalette()`, `dataUrlToPngFile()`, Direction B brand lockup paths, and `qrcode`.
  - Renders the primary listing photo (`/api/media/[mediaId]?listing=[id]&variant=card`, with center-crop cover fit and brand watermark fallback), floating condition/offer pills, EGP price or swap label, 2-line wrapped title (`wrapCanvasText()`), location, and a bottom QR footer strip pointing to `/[locale]/equipment/[id]` with RTL/LTR support.
  - Added `shareOrDownloadListingStoryCard()` using native Web Share (`navigator.share({ files })`) on mobile with a clean `URL.createObjectURL(blob)` PNG download fallback on desktop (respecting `AbortError` cancellation).
- **Wired into Listing Detail & Seller Dashboard (`src/features/marketplace/{share-listing-button,public-detail}.tsx`, `src/features/listings/seller-listings-board.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**:
  - Added a **`Story card`** / **`كارت للستوري`** pill button beside **Share** on active public listings (`PublicDetail` → `ShareListingButton`) and beside **View public ad** on active cards in `SellerListingsBoard`, with `flex-wrap: wrap; gap: 8px;` on `.detail-share-wrap` and full EN/AR ICU parity (`storyCard`, `storyCardBuilding`, `storyCardShared`, `storyCardDownloaded`, `storyCardScanHint`).
- **Unit tests (`tests/unit/story-card.test.ts`)**: Added 5 `node:test` cases covering `buildListingStoryFilename`, `wrapCanvasText`, native file share, `AbortError` cancellation, and PNG download fallback.
- **Exact checks**:
  - EN/AR ICU key parity: **`0` missing keys** (`missingInAr []`, `missingInEn []`).
  - `npm run test:unit`: **`103 / 103` passed**.
  - `npm run check`: `eslint .` (0 errors, 0 warnings), `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed**.
  - Chrome Playwright E2E (`foundation.spec.ts` + `preferences.spec.ts`): **`24 / 24` passed** across desktop and mobile.
  - Loopback `next start` Chrome verification (`verify-story-ui.mjs`): **`20 / 20` viewport/route checks passed** (`1440×900` desktop & `390×844` mobile across `/en`, `/ar`, `/en/demo`, `/ar/demo`, `/en/demo/equipment/head-delta-motion`, `/ar/demo/equipment/head-delta-motion`, `/en/about`, `/ar/about`, `/en/plans`, `/ar/plans` — `0` console/page errors, `0px` horizontal overflow).
  - Live local Docker Supabase Chrome verification (`verify-live-story-card.mjs`, `127.0.0.1:54321`, synthetic user/listing cleaned up after): **`6 / 6` checks passed** (`desktop` `1440×900` and `mobile` `390×844` across `/en/equipment/[id]`, `/ar/equipment/[id]`, and authenticated `/en/account/listings` — each exported a valid **`1080×1920` PNG**, `0` console/page errors, `0px` horizontal overflow).
  - `git diff --check`: **`0` issues**.
- **Notes / remaining**:
  - `npm run test:db` passed 7 suites (`account-deletion`, `admin-access`, `admin-inventory`, `admin-overview`, `admin-sellers`, `analytics`, `avatar-presets`) and hit a pre-existing failure in `categories.test.sql` (`listings_category_check` from `bags` → `accessories`); `buyer-experience.spec.ts` demo checks passed (`2/2`) while its live test hit a pre-existing strict-mode `.gallery-main-image` locator (`3` images).
  - Release 2 (combined SQL migration for structured neighborhood `zone_slug` + seller-declared trust signals including `Meetup & inspect` / `متاح للمعاينة قبل الشراء`) is ready to design/implement next when requested.

## Lower Minimum Listing Photos to 1 + Hide Unfiltered Homepage Count Under 25 — 2026-12-10

- **Lower hard minimum photos from `3` to `1` (`supabase/migrations/20261210150000_min_one_listing_photo.sql`, `src/lib/domain/equipment.ts`, `messages/{en,ar}.json`, `tests/unit/{equipment-and-shared,listings-validation}.test.ts`)**:
  - Updated `MIN_LISTING_PHOTOS = 1` (keeping `MAX_LISTING_PHOTOS = 4`) so sellers from Dubizzle/WhatsApp with 1–2 existing phone photos are never blocked from submitting, while updating EN & AR UI copy across Photos, Listing Editor, About, and Terms to recommend `3–4` photos (`"3–4 recommended for faster replies"` / `"يُفضل ٣–٤ صور لردود أسرع"`) with singular/plural ICU formatting.
  - Added forward-only migration `supabase/migrations/20261210150000_min_one_listing_photo.sql` updating `private.check_photo_count()`, `public.submit_listing()`, and `private.decide_listing()` from `< 3` to `< 1` (maximum stays `4` for new submissions/approvals and `6` for legacy post-approval updates), preserving `require_mutable_account` and `seller_deleted_at is null`.
- **Hide unfiltered homepage total count under 25 (`src/features/marketplace/marketplace-results.tsx`)**: Added `MIN_UNFILTERED_PUBLIC_AD_COUNT = 25` so the `.result-count` badge on the unfiltered live homepage stays hidden while active public inventory is under 25 ads (reappearing automatically at `>= 25`), while keeping counts visible for search/filter results (`hasActiveFilter`), `/demo`, seller profiles, My Ads, and Admin.
- **Exact checks**:
  - EN/AR ICU key parity: **`0` missing keys** (`missingInAr 0`, `missingInEn 0`).
  - `npm run test:unit`: **`98 / 98` passed**.
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed**.
  - `git diff --check`: **0 issues**.
- **Database rollout & limitations**:
  - Production database migration `supabase/migrations/20261210150000_min_one_listing_photo.sql` must be applied once in Supabase SQL Editor (`padelhub-prod`) so production `submit_listing()` / `decide_listing()` / `check_photo_count()` accept 1–2 photo submissions and approvals; until applied, production Postgres still enforces 3–4 while the client accepts 1–4.
  - Local Docker Supabase (`PADELHUB_AUTH_E2E=1`) is stopped in this session, so SQL migration execution and E2E listing flows were not run against a live DB container here.

## Prevent Accidental Draft Submits + Launch Telegram Admin Alerts — 2026-12-09

- **Anti-accidental-draft UX guardrails (`src/features/listings/listing-form.tsx`, `messages/{en,ar}.json`)**:
  - Intercepted incomplete `intent="submit"` form submissions client-side when `!readiness.readyToSubmit` (`missingItems.length > 0`) so clicking **Submit for review** on desktop or the mobile floating island prevents silent stays: it reveals the actionable `incompleteSubmitNotice` banner (`"Finish these before submitting: {items}"` / `"أكمل المطلوب قبل الإرسال: {items}"`) and immediately calls `jumpToReadinessItem(missingItems[0].key)` to scroll and focus the first missing field/section (`photos`, `basics`, `condition`, `offer`, or `account`, including a fallback `#editor-section-account` link to `/account` if a profile hasn't been created yet). Non-submit lifecycle intents (`delete`, `withdraw`, `reopen`, `relist`, `sold`, `traded`, `archive`) remain untouched.
  - Replaced confusing seller-facing `"Draft"` / `"مسودة"` UI labels under `listingEditor` with `"Not submitted"` / `"لم يُرسل بعد"`, updated `"Edit draft"` / `"تعديل المسودة"` on `/account/listings` cards to `"Continue & submit"` / `"أكمل وأرسل"`, updated `"Delete draft"` / `"مسح المسودة"` to `"Delete ad"` / `"حذف الإعلان"`, and cleaned remaining draft references in `rejectionActionHint`, `draftCategoryHint`, and `inlineConsentBody` while preserving DB enum `'draft'` and `"photos"` / `"admin"` audit messages unchanged.
- **Unlimited Free Telegram Admin Alerts (`src/server/notifications/telegram{-format,}.ts`, `src/features/{listings,profile}/actions.ts`, `src/app/[locale]/auth/callback/route.ts`, `tests/unit/telegram-notifications.test.ts`)**:
  - Config & HTML formatter (`parseTelegramConfig()`, `escapeTelegramHtml()`, `isRecentAccountCreation()`, `formatPendingListingAlert()`, `formatNewUserAlert()`) with zero PII (no emails/phones) and direct `/en/admin/listings/<id>` and `/en/admin/sellers` deep links.
  - Non-blocking `sendAdminTelegramAlert()` (`5s` timeout, `no-store`, fail-open) scheduled via Next.js `after()` after `submit` / `relist` transitions landing in `'pending'`, `create_seller_profile` creation, approved email-signup confirmation sessions, and newly minted (`<= 90s`) Google OAuth accounts.
- **Exact checks**:
  - `npm run test:unit`: **`98 / 98` passed** (including 5 tests in `tests/unit/telegram-notifications.test.ts`).
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed**.
  - EN/AR ICU message key parity: **`0` missing keys** (`missingInAr 0`, `missingInEn 0`).
  - `git diff --check`: **0 issues** (`exit 0`).
- **Activation & limitations**:
  - Live Telegram delivery requires setting `PADELHUB_TELEGRAM_BOT_TOKEN` and `PADELHUB_TELEGRAM_ADMIN_CHAT_ID` in Vercel **Production** environment variables and redeploying once.
  - Authenticated `/account/listings/[id]` browser interaction was not run locally because local Docker Supabase (`PADELHUB_AUTH_E2E=1`) is stopped in this session; `ListingForm` submit interception and `/account/listings` card copy are verified via TypeScript, production bundle build, and code/copy inspection.

## Hide Save Draft Buttons + Arabic Category Pill Fix — 2026-12-09

- **Hide `Save draft` buttons (`src/features/listings/listing-form.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**: Removed the `.editor-summary-save` desktop sidebar button and `.editor-island-save` mobile floating island button, updated `.editor-island-actions` to single-column full width for **Submit for review** (`intent="submit"` already auto-saves edited fields before submitting), and removed `"save a draft"` phrasing from `listingEditor.intro` and `listingEditor.dashboardCreateHint`. Kept `intent="save"` in `src/features/listings/actions.ts` and `save`/`saveShort` message keys intact for future re-activation.
- **Arabic `"جزم"` → `"أحذية"` (`messages/ar.json`)**: Updated `categoryShowcase.shoes`, `categoryPreview.shoes`, and `market.intro` to `"أحذية"` / `"وأحذية"`.
- **Checks (local working tree, uncommitted)**:
  - EN/AR key parity: **`0` missing keys**; `0` remaining `"جزم"` matches.
  - `npm run test:unit`: **`93 / 93` passed**.
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed**.
  - Loopback `next start` Playwright screenshot check (`verify-no-draft-btn.mjs`): confirmed zero `button[value="save"]`, full-width `344px` **Submit for review** inside mobile `.editor-mobile-island`, and `0px` overflow across desktop/mobile EN/AR.
- **Note**: Full `PADELHUB_AUTH_E2E=1` suites (`tests/e2e/account.spec.ts`, `tests/e2e/seller-experience.spec.ts`) still reference the hidden `'Save draft'` button for draft-save persistence scenarios and were not modified or run here.

## Unpushed Local Updates (Scroll Reset, Collapsible Consent & WhatsApp JPEG OG Preview) — 2026-12-09

- Applied local fixes ahead of the next combined deployment (kept uncommitted and unpushed to `main` per user request):
  - **Shadcn `Pagination` on Home Marketplace (`src/components/ui/pagination.tsx`, `src/lib/utils.ts`, `src/features/marketplace/marketplace-results.tsx`, `messages/{en,ar}.json`, `tests/unit/marketplace-and-analytics.test.ts`)**: Created reusable borderless pill-styled shadcn `Pagination` primitives (`Pagination`, `PaginationContent`, `PaginationItem`, `PaginationLink`, `PaginationPrevious`, `PaginationNext`, `PaginationEllipsis`, `getPaginationItems`) and wired numbered page navigation + ellipsis into `MarketplaceResults` with RTL arrow mirroring, `aria-current="page"`, clean page-1 URLs, `44px` touch targets, and single-row `390px` mobile sizing (`< 1 ... 4 5 6 ... 10 >`).
  - **Collapsible seller ad status breakdown (`src/features/listings/seller-listings-board.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**: Replaced the always-expanded 7-box `.seller-stats-grid` with a clean collapsed `"Total ads"` / `"إجمالي الإعلانات"` summary disclosure (`aria-expanded`, inline rejected-count alert pill when `> 0`, `"Breakdown"` / `"التفاصيل"` toggle) that expands the 6 status breakdown tiles (`6×1` desktop, `2×3` mobile EN/AR) only when tapped. Preserved `analytics.hint` ("last 30 UTC calendar days") because `private.listing_daily_metrics.day` buckets daily rollups in UTC (`(now() at time zone 'UTC')::date`).
  - **Specification grid bottom divider fix (`src/app/globals.css`)**: Added `gap: 0 28px; overflow: hidden;` on `.spec-grid` and `margin-block-end: -1px` on `.spec-tile` so internal row hairlines remain while the bottom-most row's trailing `border-block-end` clips cleanly across 1–4 columns above **Description / الوصف**.
  - **Footer navigation scroll reset (`src/features/legal/{plans,legal}-page.tsx`, `src/app/[locale]/about/page.tsx`, `tests/e2e/foundation.spec.ts`)**: Added `<ScrollToTop />` to `/plans`, `/about`, and legal pages (`/privacy`, `/terms`, `/refund-policy`) so tapping footer links on mobile lands at `y = 0` instead of staying scrolled to the bottom, while preserving hash navigation (`/about#support`, `/about#safety-tips`, `/about#open-source-notices`).
  - **Tap-to-open WhatsApp consent in Profile Edit Sheet (`src/features/profile/profile-edit-sheet.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`, `tests/e2e/account.spec.ts`)**: Made `public_contact_consent` collapsible behind a compact tonal `"WhatsApp consent"` / `"موافقة واتساب"` row (`aria-expanded` / `aria-controls`) with a live status pill (`Active`/`Off`) and preserved hidden form submission when collapsed so mobile users editing their WhatsApp number see their input clearly above the virtual keyboard.
  - **WhatsApp-compatible JPEG OG previews (`src/features/photos/{types,validation,processing,handlers,server}.ts`, `src/lib/seo.ts`, `tests/unit/{seo,photos-delivery-and-upload,photos-admin-reports}.test.ts`)**: Added baseline `?format=jpeg` delivery on `/api/media/[mediaId]` exclusively for verified public anonymous listing/profile OG requests (`Content-Type: image/jpeg`, `Cache-Control: public, no-cache`, isolated `"<sha256>-jpeg"` ETag + `304` revalidation), keeping admin/owner routes `private, no-store` WebP, and updated `buildListingSeoData` & `buildProfileSeoData` `og:image`/`twitter:image` URLs + `image/jpeg` metadata type.
- **Exact checks (local working tree)**:
  - EN/AR ICU key parity (`messages/en.json` vs `messages/ar.json`): **`0` missing keys**.
  - **`npm run test:unit`**: **`93 / 93` passed** (including `getPaginationItems` range/ellipsis/clamping tests, JPEG OG delivery, ETag isolation, 304, auth fail-closed, and SEO URL tests).
  - **`npm run check`**: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (`44 / 44` routes) **passed**.
  - **Loopback `next start` Playwright & screenshot inspection** (`verify-home-pagination.mjs`, `verify-seller-stats.mjs`, `verify-updates.mjs`): confirmed single-row numbered home pagination (`1..5` and `1 ... 4 5 6 ... 10`) on desktop `1440×900` & mobile `390×844` EN/AR with RTL chevron mirroring (`matrix(-1, 0, 0, 1, 0, 0)`) and `0px` overflow.
  - Chrome Playwright E2E (`foundation.spec.ts` + `preferences.spec.ts`): **`24 / 24` passed** (including mobile/desktop footer → `/plans` `scrollY <= 4`).
  - Loopback `next start` Playwright verification (`verify-updates.mjs`): confirmed mobile footer → `/plans` `scrollY: 0`, `/about#support` hash scroll preserved (`547px`), mobile EN/AR WhatsApp sheet starts collapsed with `aria-expanded="false"` and hidden input preservation then expands cleanly on tap, and `.spec-grid` bottom divider clipped on `/ar/demo/equipment/head-delta-motion`.
  - `git diff --check`: **run below**.
- **Limitations / not run**:
  - `tests/e2e/account.spec.ts` WhatsApp consent toggle selectors were updated and verified via TypeScript + loopback synthetic `/account` Playwright run; full `PADELHUB_AUTH_E2E=1` Mailpit E2E was not started. Live WhatsApp link-preview crawler check awaits push/deploy when ready.

## Pre-Seed UI/UX Polish, About Dividers Fix & Auto-Title Brand Deduplication — 2026-12-09

- Completed pre-seed visual hierarchy cleanup, live auto-title deduplication, `/about` divider/support fixes, `/plans` above-the-fold framing, empty Seller Dashboard decluttering, and button/badge consistency across EN/AR:
  - **Dimmed primary CTAs & emphasis leaks (`src/components/sections/hero-section.tsx`, `src/features/marketplace/marketplace-results.tsx`, `src/features/legal/plans-page.tsx`, `src/app/[locale]/about/page.tsx`, `src/app/globals.css`)**: Demoted hero `Browse gear` and bottom `Back to gear` links (`/plans`, `/about`) to calm secondary pills (`--radius-pill`); styled live `.approved-inline-note` (`Approved ads only`) with `--muted` instead of cobalt accent; hid `.hero-highlights` at `<= 700px` mobile so Search and Category cards sit higher above the fold.
  - **Auto-title brand deduplication (`src/features/listings/{validation,listing-form}.ts[x]`, `tests/unit/listings-validation.test.ts`)**: Extracted and exported `computeAutoTitle()` with word-boundary `stripLeadingBrand()` so entering a model starting with the selected brand (e.g. `nox` + `Nox AT10 18k`) no longer renders `"Nox Nox AT10 18k"` while preserving distinct words (`Head` + `Headband Pro`) and EU shoe size suffixes.
  - **Empty Seller Dashboard & `/plans` / `/about` cleanup (`src/features/listings/{index-page,seller-listings-board}.tsx`, `src/features/legal/plans-page.tsx`, `src/app/[locale]/about/page.tsx`, `messages/{en,ar}.json`, `src/app/globals.css`)**:
    - Added localized `.seller-launcher-heading` (`launcherHeading`) above the 4 category `+` cards and hid both the 7 zero-count `.seller-stats-grid` KPI cards and `<AnalyticsSummary />` when a seller has 0 ads.
    - Moved `.plans-status-banner` (`Need help picking a plan?`) below `.plans-grid-section` so `Personal` / `Starter` / `Pro` cards lead immediately above the fold.
    - On `/about`: fixed the double hairline divider before `#support` (`التواصل والدعم`) by setting `.faq-item:last-child { border-block-end: 0; }`, removing the focus outline ring on mouse click, removing the jammed `Plans & pricing` / `Refund policy` buttons from `#support` and the orphan `<p className="notice">`, and syncing `marketing.faq.a1` pricing (`299/399` & `499/699` EGP) across `en.json` and `ar.json`.
  - **Visual consistency & editor recovery (`src/features/listings/editor-page.tsx`, `src/app/globals.css`)**: Unified `.spec-value-pill.is-condition-used` to `--status-used-bg`/`--status-used-text`, unified `.header-sell-link.button`, `.detail-whatsapp-cta`, `.share-listing-btn.button`, `.plans-back-btn.button`, and `.about-back-btn.button` to `--radius-pill`, and added a localized `Back to my ads` recovery link in `editor-page.tsx` when loading a listing fails.
- **Exact checks (after final code/CSS edits)**:
  - EN/AR ICU key parity (`messages/en.json` vs `messages/ar.json`): **0 missing keys**.
  - `npm run test:unit`: **`91 / 91` passed** (including `computeAutoTitle` brand deduplication assertions).
  - `npm run check` (`eslint .` 0 errors, `next typegen && tsc --noEmit`, `next build --webpack` **`44 / 44`** routes): **passed**.
  - Chrome Playwright E2E (`foundation.spec.ts` + `preferences.spec.ts`): **`24 / 24` passed** across desktop and mobile.
  - Loopback `next start` Chrome Playwright verification (`verify-preseed.mjs`): **passed** (`0px` overflow across desktop `1440×900` & mobile `390×844`; `.faq-item:last-child` `borderBottomWidth: 0px`; single divider above `#support`; `.plans-grid` above `.plans-status-banner`; identical `.detail-badges .condition.is-used` and `.spec-value-pill.is-condition-used` computed colors; `999px` pill radii verified on screenshots).
  - `git diff --check`: **run before staging**.
- **Limitations / not run**:
  - Empty Seller Dashboard (`0` ads + error recovery view) and authenticated interactive `ListingForm` auto-title DOM interactions were verified via SSR/component diff, `91` unit tests (`computeAutoTitle`), and clean production build rather than a signed-in local Supabase session (`PADELHUB_AUTH_E2E=1` was not started).

## Friendly Profile Copy, Compact Listing Cards & Swap Handshake Badges — 2026-12-09

- Replaced stiff "storefront" phrasing with friendlier player-first wording, tightened listing card photo:text proportions without sacrificing readability, and added a 2-hands handshake SVG badge (`Handshake`) for swappable items:
  - **Friendlier copy (`messages/en.json`, `messages/ar.json`, `tests/e2e/account.spec.ts`)**: Replaced `"Storefront & QR"` / `"المتجر ورمز QR"` with `"Share & QR"` / `"المشاركة ورمز QR"`, `"Public storefront"` / `"Make storefront public"` with `"Public profile"` / `"Make profile public"`, and supporting `"storefront"` strings with `"public profile"` / `"seller profile"` / `"profile link"` (keeping `"Verified Store badge"` / `"شارة المتجر الموثّق"` intact in plans/legal).
  - **Compact listing cards (`src/features/marketplace/{public-card,listing-card}.tsx`, `src/app/globals.css`)**: Merged `.card-posted-time` into the end of `.card-topline`, placed `.card-overlay-pill` badges side-by-side (`flex-direction: row`), trimmed card padding (`11px 14px`), tightened desktop `.listing-card` typography (`15.5px` 2-line title, `18.5px` `.listing-card .price` scoped away from detail views, `22px` footer avatar), and adjusted `<= 700px` mobile spacing. Measured desktop photo:text height ratio improved to **`2.09:1`** EN / **`2.07:1`** AR (`299px : 143px`) and **`2.14:1`** on `/en/demo`.
  - **Swap handshake SVG badge (`src/features/marketplace/public-card.tsx`, `src/features/listings/seller-listings-board.tsx`)**: Renders `"Sale"` / `"بيع"` + `<Handshake />` SVG (`title`/`aria-label` `"Sale or swap"`) when `offer_type === 'both'`, `"Swap"` / `"تبديل"` + `<Handshake />` SVG when `offer_type === 'swap'`, and plain `"Sale"` / `"بيع"` for sale-only listings.
- **Exact checks**:
  - EN/AR ICU key parity (`messages/en.json` vs `messages/ar.json`): **`1,398 / 1,398` keys matched** (`0` missing).
  - `npm run test:unit`: **`90 / 90` passed**.
  - `npm run check` (`eslint .` 0 errors/0 warnings, `next typegen && tsc --noEmit`, `next build --webpack` **`44 / 44`** routes): **passed** after final code/CSS edits.
  - Loopback `next start` Chrome Playwright check (`verify-cards-and-copy.mjs`): **`ok: true`**, `0` overflow (`1440×900` & `390×844` EN/AR), verified `"Share & QR"` / `"المشاركة ورمز QR"` & zero `"storefront"` strings on `/en/account`, `2.07–2.14:1` card photo:text ratio, and exact offer-pill / `<Handshake />` rendering across dark/light/RTL/mobile screenshots.
  - `git diff --check`: **run below after `PROGRESS.md` edit**.
- **Limitations / not run**:
  - Synthetic loopback `get_public_profile` cards did not stream `/api/media/...` images (tested real `EquipmentArt` cards on `/en/demo`); live `PADELHUB_AUTH_E2E=1` Mailpit E2E was not run.

## Rounded Pill Unification, Crisp QR Card & Mobile Bottom Nav Avatar — 2026-12-09

- Applied mobile's rounded pill button language to desktop `/[locale]/account` and public seller profiles (`/[locale]/[handle]`, `/[locale]/sellers/[username]`, `/[locale]/demo/sellers/[username]`), redesigned the storefront QR card and web preview, and added the signed-in user's circular avatar to the mobile bottom navigation bar:
  - **Desktop & public profile rounded pills (`src/app/globals.css`)**: Updated desktop `.profile-hub-rail-btn`, `.profile-hub-signout-btn`, `.profile-hub-tab`, `.profile-hub-row-btn`, `.profile-hub-fixed-pill`, `.profile-hub-storefront-* .button`, `.profile-sheet-footer .button`, and `.avatar-dialog-footer .button` alongside public profile `.profile-like-btn`, `.profile-like-pill`, `.share-action-btn`, `.storefront-page .report-trigger`, `.storefront-empty .button`, and `.storefront-pagination .button` to `--radius-pill`.
  - **Crisp QR card & preview panel (`src/features/profile/qr-card.ts`, `src/app/globals.css`)**: Simplified the `800×960` PNG canvas to a full-bleed `#ffffff` surface with scaled `2.2×` official Direction B logo lockup, borderless cobalt-soft `@username` pill (`32px`), and larger domain caption (`24px`); styled `.profile-qr` as a borderless `24px` tonal container hugging a `248px` `.profile-qr-frame`, replaced square action controls with `44×44px` circular buttons (primary Share + tonal Download/Enlarge), and smoothed `.profile-qr-dialog`.
  - **Signed-in mobile bottom nav avatar (`src/features/profile/server.ts`, `src/app/[locale]/layout.tsx`, `src/components/layout/mobile-bottom-nav.tsx`, `src/app/globals.css`)**: Wrapped `fetchViewerHeaderState()` in `cache()`, returned `avatarPreset`, passed it to `<MobileBottomAccountTab>`, and rendered `<SellerAvatar size={22} className="avatar mobile-bottom-avatar" />` when signed in with an active cobalt ring on account routes (`<User>` fallback retained when signed out or before profile creation).
- **Exact checks**:
  - `npm run check` (`eslint .` 0 errors/0 warnings, `next typegen && tsc --noEmit`, `next build --webpack` **`44 / 44`** routes): **passed** after final code/CSS edits.
  - Loopback `next start` Chrome Playwright verification (`verify-rounded-qr-nav.mjs`): **`ok: true`**, `0` overflow, pill radii `>= 900px` verified on desktop `/en/account` and `/en/@omar_padel`, `22×22px` `/avatars/v1/mekhallil.svg` verified on mobile bottom nav across `/en`, `/en/account`, and `/en/@omar_padel` (with `<User>` SVG confirmed when logged out), and visually inspected dark/light/mobile screenshots + enlarged QR dialog.
  - `npm run test:unit` & `git diff --check`: run cleanly after updating `PROGRESS.md`.
- **Limitations / not run**:
  - Authenticated desktop/mobile/public-profile checks ran against loopback `next start` with synthetic Supabase RPC fixtures; live `PADELHUB_AUTH_E2E=1` Mailpit E2E against local Supabase containers was not executed.

## Desktop-Only Profile Hub Alignment & Spatial Redesign — 2026-12-09

- Redesigned the desktop (`>= 768px`) spatial architecture of `/[locale]/account` (`src/features/profile/profile-form.tsx`, `src/app/globals.css`) while keeping mobile (`<= 767px`), existing sheet editors, Create Profile flow, pending-deletion guard, EN/AR copy parity, and all E2E selectors completely intact:
  - **Unified container grid & borderless top identity header (`src/app/globals.css`)**: Removed `.profile-hub-page { max-width: 1080px; }` so `/account` aligns flush with navbar/footer `.container` (`1240px`), moved mobile breakpoints to `@media (max-width: 767px)`, and turned `.profile-hub-rail` on `>= 768px` into a horizontal borderless identity header band (`auto minmax(0, 1fr) auto`, `align-items: stretch` on `.profile-hub`) directly on `--canvas` with hairline separation, zero dead rail void, and top-end avatar pencil placement (`74px` clearance above the `{percent}% ready` pill vs. `-6px` overlap previously).
  - **Two-column borderless settings workspace + 4-track tabular rows (`src/features/profile/profile-form.tsx`, `src/app/globals.css`)**: Replaced floating desktop pill tabs with a sticky left navigation rail (`220px` desktop, `184px` tablet `768–1023px`) with semantic `id`/`aria-controls`/`aria-labelledby` wiring and full RTL-aware arrow/Home/End keyboard navigation, aligned at `0px` top offset with a capped `720px` borderless `.profile-hub-panel`. Row content snaps to a `4`-track grid (`18px` icon, `210px` label, `minmax(0, 1fr)` value, `auto` status+action), `Storefront & QR` aligns flush-start with a restrained secondary public-profile action, `Privacy & Account` uses borderless tonal `.surface` blocks (`0` double borders), and Arabic `<bdi dir="ltr">` isolates `@username` plus separates governorate and district `<bdi>` spans.
- **Measured Playwright DOM geometry (Before vs. After on loopback `next start`)**:
  - Top baseline offset (`|tabs.t - panel.t|` / rail vs. content): **`48px–60px` → `0px`** across `768`, `1024`, `1280`, `1440`, and `1920px`.
  - Outer keyline drift vs. header `.container`: **`[0, 0]`** (`outerDriftLeft: 0`, `outerDriftRight: 0`) across `768`, `1024`, `1280`, `1440`, `1920px` EN and `1440px` AR RTL.
  - Vertical track variance across all Profile rows (icon, label, value, trailing action edge): **`0px`**; cross-tab `.profile-hub-panel` shift (`Profile` vs. `Storefront & QR` vs. `Privacy & Account`): **`0px`** (`[0, 0, 0]`); Tab 2 `.share-profile-actions` flush alignment delta: **`0px`**; `maxRowGap` between `minmax(0, 1fr)` value track and action track: **`20px`** (row width capped at `720px` vs. `924px` before).
  - Avatar badge vs. readiness pill clearance: **`-6px` overlap (`overlaps: true`) → `74px` (`overlaps: false`)**.
  - Horizontal overflow: **`0px`** across `390×844` mobile and `768`, `1024`, `1280`, `1440`, `1920px` desktop (EN dark/light, AR dark, plus 100%-ready non-admin profile).
- **Exact checks**:
  - `npm run test:unit`: **`90 / 90` passed**.
  - `npm run check` (`eslint .` 0 errors/0 warnings, `next typegen && tsc --noEmit`, `next build --webpack` **`44 / 44`** routes): **passed** (run after final code/CSS edit).
  - Visual screenshot inspection across `1024×768`, `1280×800`, `1440×900` (Tab 1 dark/light, Tab 2 QR, Tab 3, AR Tab 1 & Tab 2), and `390×844` mobile dark: confirmed clean alignment and zero mobile regression.
  - `git diff --check`: **run below after `PROGRESS.md` edit**.
- **Limitations / not run**:
  - Authenticated `/account` verification used the local loopback `next start` + synthetic Supabase harness (`audit-profile-desktop.mjs`); full `PADELHUB_AUTH_E2E=1` Mailpit E2E (`tests/e2e/account.spec.ts`) against local Supabase containers was not started.

## Borderless Desktop & Mobile Profile Hub + Name-Free Avatar Grid — 2026-12-09

- Redesigned `/[locale]/account` around a borderless shadcn + Tailwind Profile Hub across Desktop (`1080px` sticky identity rail + pill-tabbed borderless row workspace) and Mobile (single hero avatar + horizontal pill tabs + hairline rows), and removed all visible text names under avatar tiles inside the picker modal:
  - **Name-free avatar picker & cobalt readiness ring (`src/features/profile/avatar-picker.tsx`, `src/features/profile/validation.ts`)**: Removed the modal preview name and per-tile labels (`aria-label` retained for accessibility; `60px` circular thumbs). Added `computeProfileReadiness()` (5 real items at 20% each: profile created, avatar preset, bio/favourite racket, public storefront, WhatsApp contact) driving a cobalt SVG ring + `{percent}% ready` pill that auto-hides at `100%`.
  - **Focused slide-over Sheet row editing (`src/features/profile/profile-edit-sheet.tsx`)**: Created `<ProfileEditSheet>` using `@/components/ui/sheet` for 6 focused targets (`display_name`, `location`, `favorite_racket`, `bio`, `visibility`, `whatsapp`) preserving `version`/`contact_version` optimistic locking and inline error/conflict recovery.
  - **Borderless Profile Hub & single hero avatar (`src/features/profile/{profile-page,profile-form}.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`, `tests/e2e/account.spec.ts`)**: Removed the duplicate top hero avatar on existing profiles, grouped settings under 3 pill tabs (`Profile`, `Storefront & QR`, `Privacy & Account`, auto-selecting `Privacy & Account` on `#account-deletion`), and updated `tests/unit/profile-and-auth.test.ts` + `tests/e2e/account.spec.ts` selectors.
- **Exact checks (after final edit)**:
  - EN/AR ICU key parity (`messages/en.json` vs `messages/ar.json`): **`1,398 / 1,398` keys matched** (`0` missing).
  - `npm run test:unit`: **`90 / 90` passed** (including `computeProfileReadiness` 20% / 60% / 100% assertions).
  - `npm run check` (`eslint .` 0 errors/0 warnings, `next typegen && tsc --noEmit`, `next build --webpack` **`44 / 44`** routes): **passed**.
  - Chrome Playwright E2E (`foundation.spec.ts` + `preferences.spec.ts`): **`24 / 24` passed**.
  - Authenticated loopback `next start` Chrome verification (`verify-profile-hub.mjs`): **`0` horizontal overflow** on `1440px` EN dark/light, `1440px` AR RTL dark, and `390px` mobile dark; verified zero visible text under the 15 avatar tiles, single hero avatar, cobalt `60% ready` ring, and open `<ProfileEditSheet>` across inspected screenshots.
  - `git diff --check`: **passed**.
- **Not run / next**:
  - Live Supabase Auth + Mailpit `PADELHUB_AUTH_E2E=1` run of `tests/e2e/account.spec.ts` was not executed against a local Auth container; ready to commit and push to `origin/main` when requested.

## Account Hero `<SellerAvatar>` Fix — 2026-12-08

- Replaced the remaining single-letter initial in `src/features/profile/profile-page.tsx` (the `/[locale]/account` top hero header) with `<SellerAvatar>` (`size={60}`, `priority`, preserving `<UserRound size={24} />` when the user has not created a seller profile yet).
- **Exact checks (after edit):** `npm run test:unit` (`90 / 90` passed) and `npm run check` (`eslint .` 0 errors/0 warnings, `next typegen && tsc --noEmit`, `next build --webpack` `44 / 44` routes) passed.

## Desktop Split Auth Shell & WhatsApp-Style Avatar Modal UX — 2026-12-08

- Upgraded desktop authentication layout, replaced the inline avatar grid with a WhatsApp-style pen-on-avatar modal, and verified the `avatar_preset` SQL migration in Docker Postgres:
  - **SQL grant fix & `test:db` (`supabase/migrations/20261208233000_profile_avatar_presets.sql`)**: Added missing `grant update(avatar_preset) on public.seller_profiles to padelhub_profile_writer;`. Verified `avatar-presets.test.sql` passes **`10 / 10`** assertions (plus `account-deletion`, `admin-access`, `admin-inventory`, `admin-overview`, `admin-sellers`, and `analytics` suites).
  - **Pro desktop split auth shell (`src/features/auth/auth-page.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**: Upgraded `/[locale]/auth/signin` and `/[locale]/auth/signup` to a `980px` two-column `.auth-shell` on `>= 900px` pairing a cobalt-navy brand panel (subtle vector court geometry, `<BrandLogo tone="light" />`, 3 product benefits, and 5 overlapping Style B avatars) with the form panel, collapsing cleanly to a `460px` single-column card with compact icon mark on mobile and full RTL mirroring in Arabic.
  - **WhatsApp-style pen-on-avatar modal (`src/features/profile/{avatar-picker,profile-form,types,validation}.ts`, `tests/unit/profile-and-auth.test.ts`, `src/app/globals.css`)**: Replaced the inline 16-tile picker with `<AvatarEditButton>` (circular avatar + floating `Pencil` badge, zero clutter text) opening a Radix Dialog 4-column avatar grid across:
    - **Create Profile (`mode="draft"`)**: sets hidden `avatar_preset` before submit.
    - **Profile Summary (`mode="save"`)**: saves/clears directly via `intent="avatar"` (`update_seller_profile` + `PT409` optimistic version check) without entering full edit mode.
    - **Edit Profile (`mode="draft"`)**: previews and stages `avatar_preset` alongside profile details.
- **Exact checks (after final edits)**:
  - `npm run test:db`: `avatar-presets.test.sql` passed **`10 / 10`** assertions (`account-deletion` `56/56`, `admin-access` `21/21`, `admin-inventory` `78/78`, `admin-overview` `40/40`, `admin-sellers` `151/151`, `analytics` `18/18` passed); stopped at pre-existing `supabase/tests/categories.test.sql` (`listings_category_check` error on legacy `'bags'` fixture from before migration `032`).
  - EN/AR ICU key parity (`messages/en.json` vs `messages/ar.json`): **`1,379 / 1,379` keys matched** (`0` missing).
  - `npm run test:unit`: **`90 / 90` passed** (including `intent: 'avatar'` save, clear, invalid, missing-key, and conflict cases).
  - `npm run check` (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` **`44 / 44` routes**): **passed** (`0` errors, `0` warnings).
  - Chrome Playwright E2E (`CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts`): **`24 / 24` passed** (`45.2s`).
  - Headless Chrome auth UI verification (`verify-auth-ui.mjs` on `next start` with synthetic auth env): **`0` horizontal overflow** across `1440px` EN dark/light, `1440px` EN signup, `1440px` AR RTL dark, and `390px` mobile dark; all 5 screenshots visually inspected.
  - `git diff --check`: **passed**; `raketna-avatars/` remains local-only in `.git/info/exclude`.
- **Limitations & next steps**:
  - Authenticated `/account` live browser walkthrough of the `<AvatarEditButton>` modal (`mode="draft"` and `mode="save"`) was not run against a live Supabase Auth + Mailpit instance (requires `PADELHUB_AUTH_E2E=1` launcher).
  - Update or retire legacy `'bags'` assertions in `supabase/tests/categories.test.sql` separately if needed so full `npm run test:db` exits `0`.
  - Push `supabase/migrations/20261208233000_profile_avatar_presets.sql` to staging/production Supabase when deploying.

## Static Style B Preset Avatars (`public/avatars/v1` + `avatar_preset`) — 2026-12-08

- Wired the 15 Style B player SVG avatars (`tariq`, `youssef`, `karim`, `omar`, `hany`, `nour`, `salma`, `amira`, `mariam`, `farah`, `kimo`, `boody`, `tota`, `zizo`, `mekhallil`) end-to-end across static CDN assets, Postgres RPCs, Server Components, and the bilingual profile form:
  - **Static CDN delivery (`public/avatars/v1/*.svg`, `next.config.ts`)**: Copied all 15 flat-color SVGs (~4.1–4.9 KB raw each; 18.21 KB gzipped total) into `public/avatars/v1/` and configured `Cache-Control: public, max-age=31536000, immutable` for `/avatars/v1/:path*` in `next.config.ts`, avoiding Next.js `/_next/image` optimization and Supabase Storage egress. Cleaned `Rakit.com`/`Rakit` references in the local-only `raketna-avatars/` bundle (`README.md`, `avatars.json`, sample SQL, preview pages, `Avatar.tsx`) to `Raketna`/`raketna.com` and kept `/raketna-avatars/` excluded locally in `.git/info/exclude` (`.gitignore` untouched).
  - **Database & RPCs (`supabase/migrations/20261208233000_profile_avatar_presets.sql`, `supabase/tests/avatar-presets.test.sql`)**: Added nullable `public.seller_profiles.avatar_preset` with `seller_profiles_avatar_preset_check` allowlisting the 15 keys, extended `update_seller_profile` (allowlist + JSON `null` clear + existing `PT409` version check), and included `avatar_preset` directly in `get_my_profile_bundle`, `private.market_item`, `get_public_profile`, and `admin_seller_detail` (zero extra DB joins/round-trips). Added 10 pgTAP assertions in `supabase/tests/avatar-presets.test.sql`.
  - **Shared allowlist, Zod validation & actions (`src/lib/avatars.ts`, `src/lib/validation/shared.ts`, `src/features/profile/{types,validation,actions}.ts`, `src/features/marketplace/{types,search}.ts`, `src/features/admin/sellers.ts`)**: Exported `AVATAR_PRESET_KEYS`, `isAvatarPresetKey`, `getAvatarPresetSrc`, and `avatarPresetSchema` (defaulting missing/unknown keys to `null` for graceful fallback before migration rollout); wired `avatar_preset` into profile create (`create_seller_profile` + `update_seller_profile` follow-up when selected) and edit (`save` / `details`) flows.
  - **Zero-JS `<SellerAvatar>` & accessible `<AvatarPicker>` (`src/components/ui/seller-avatar.tsx`, `src/features/profile/{avatar-picker,profile-form,public-page}.tsx`, `src/features/marketplace/{public-card,public-detail}.tsx`, `src/features/listings/index-page.tsx`, `src/features/admin/seller-detail-page.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**: Built a Server-Component `<SellerAvatar>` rendering static `<img>` tags with initials fallback across marketplace cards, listing details, `/@username` storefront hero, `/sell` dashboard hero, `/account` profile summary, and `/admin/sellers/[id]`; built a client `<AvatarPicker>` (`fieldset` + native `radio` grid with live preview, reset-to-initials button, RTL/mobile 4-column grid, and EN/AR player names).
- **Exact checks**:
  - `GET http://localhost:3000/avatars/v1/tariq.svg`: HTTP `200`, `Content-Type: image/svg+xml`, `Cache-Control: public, max-age=31536000, immutable`.
  - EN/AR ICU key parity (`messages/en.json` vs `messages/ar.json`): **`1,368 / 1,368` keys matched** (`0` missing).
  - `npm run test:unit` (including new avatar allowlist/path/mutation tests and updated `tests/unit/seo.test.ts` fixture): **`90 / 90` passed**.
  - `npm run check` (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` **`44 / 44` routes**): **passed** (`0` errors); subsequent `npm run lint` after silencing `@next/next/no-img-element` in local `raketna-avatars/rakit-avatars/components/Avatar.tsx` passed with **`0` errors, `0` warnings**.
  - Chrome Playwright E2E (`CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts`): **`24 / 24` passed** (`35.5s`).
  - `git diff --check`: **passed**; `git status --short` confirms `raketna-avatars/` remains local-only.
- **Limitations & blocked checks**:
  - `npm run test:db` (`supabase/tests/avatar-presets.test.sql` + existing SQL suite) was **not run** because local Docker Desktop is not running (`npipe:////./pipe/dockerDesktopLinuxEngine` unavailable).
  - `20261208233000_profile_avatar_presets.sql` has not been pushed to staging/production Supabase yet; existing profiles gracefully fall back to initials (`null`) until applied.
  - Authenticated `/account` profile-form visual/E2E walkthrough (EN/AR, light/dark, mobile) with the live picker was not executed in a live Supabase session.
- **Next**:
  1. Start Docker Desktop and run `npm run test:db` to execute `supabase/tests/avatar-presets.test.sql` and the full SQL suite.
  2. Apply `supabase/migrations/20261208233000_profile_avatar_presets.sql` to staging/production Supabase when deploying.
  3. Optionally wire `avatar_preset` (or `png-256/` fallback) into printable QR cards (`src/features/profile/qr-card.ts`) if desired.

## Self-Explanatory Plans Copy, Prototype Badges & Structured WhatsApp Activation (`feat/plans-clarity-and-whatsapp-copy`) — 2026-12-08

- Deepened `/[locale]/plans` clarity, aligned promises with live pilot capabilities, added bespoke prototype badge SVGs, and upgraded the WhatsApp onboarding flow in **PR #23** (`https://github.com/zeyadkhaled2/padel-hub/pull/23`, squash-merged into `main` at `fd713ff`):
  - **Plans copy & pricing hierarchy (`messages/{en,ar}.json`, `src/features/legal/plans-page.tsx`, `src/app/globals.css`)**:
    - Replaced generic CTAs with `"Request 14-day Starter/Pro trial"` (`Activates via WhatsApp · No card needed` hints), updated the H1 to `"Flat monthly plans. Zero cuts on your gear sales."` / `"باقات شهرية ثابتة. بدون أي عمولة على مبيعاتك."`, and replaced unshipped views/taps claims and `"Coming soon"` tags with concise live outcomes.
    - Updated Starter to `299 EGP` beside struck-through `<del>399 EGP</del>` (`Save 100 EGP/mo`, `Founding Coach offer · first 15 coaches`, optimistic 6-month note, and `Earn a Coach page (first 15 coaches)`) and Pro to `499 EGP` beside struck-through `<del>699 EGP</del>` (`Save 200 EGP/mo`, `Founder offer · first 10 shops`, split Founding & Year-1 Verified Shop discount onto two lines).
    - Fixed `.plan-trial-pill` and `.copy-email-btn.is-copied` contrast in `src/app/globals.css` by replacing undefined `--accent-ink` with `--accent-text` / `--accent`.
    - Upgraded `.plans-explainer` (`What is a Featured ad?` + `What happens when you request a trial?`), styled the **Add-ons** cards with standalone `699 EGP / year` Verified Shop Badge pricing (`Pro plan only`), warmed the top hero/banner copy (`Need help picking a plan?`), and added `.plans-custom-strip` (`Running a larger club, academy, or custom setup?`).
  - **Prototype brand badges (`src/features/legal/plan-badges.tsx`)**: Added bespoke inline SVGs `FoundingBusinessBadgeSvg`, `FoundingCoachBadgeSvg` (shield + padel racket), and `VerifiedShopBadgeSvg` (scalloped verification seal containing Raketna's geometric `R` mark via `var(--accent-text)`).
  - **Structured WhatsApp payloads & signed-in `@username` auto-fill (`src/features/legal/support-whatsapp.ts`, `src/app/api/support-contact/route.ts`)**: Replaced `"Hi Raketna team..."` with structured EN & Egyptian-friendly AR onboarding templates (`Account`, `Coach / shop name`, `Approx. items to list`), safely pre-filling valid `@username` for signed-in sellers via `hasSupabaseAuthCookie()` (`0` DB cost for guests) with `307`, `Referrer-Policy: no-referrer`, and `Cache-Control: private, no-store`.
  - **Tests (`tests/unit/support-whatsapp.test.ts`, `tests/e2e/foundation.spec.ts`)**: Expanded unit coverage for valid/invalid/omitted handles across EN/AR topics and updated `/en/plans` E2E assertions.
- **Owner decisions recorded (2026-12-08)**:
  - **Starter:** `399 EGP/mo` regular, `299 EGP/mo` Founding Coach offer (6 months, first 15 coaches), `Earn a Coach page` + `Coach` badge, 40 active/pending ads, `1 × 3-day` monthly Featured spot.
  - **Pro:** `699 EGP/mo` regular, `499 EGP/mo` Founder offer (6 months, first 10 shops), `Founding Business` badge exclusive to Pro (first 10 shops), 50% off Year-1 Verified Shop Badge inside the Pro bundle only, 100 active/pending ads, `2 × 7d + 1 × 3d` monthly Featured spots.
  - **Verified Shop Badge add-on:** `699 EGP/year` standalone, **Pro plan only** (no standalone discount outside Pro), using Raketna's geometric `R` seal.
  - **Locale URLs:** Keep `/en` and `/ar` URL prefixes intact for Google bilingual SEO and `sitemap.xml` indexing.
- **Exact checks (after final code/copy/CSS edit)**:
  - EN/AR ICU key parity: **`1,349 / 1,349` keys matched** (`0` missing).
  - `npm run test:unit`: **`89 / 89` passed**.
  - `npm run check`: **passed** (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` **`44 / 44` routes**).
  - Public Chrome Playwright E2E (`CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts`): **`24 / 24` passed** (`34.3s`).
  - Live dev verification (`verify-plans-clarity.mjs` on `http://localhost:3000` with process-scoped `PADELHUB_SUPPORT_WHATSAPP_E164`, prior to final H1 copy update): **`307` -> `wa.me` with decoded multi-line EN/AR payloads, `0` overflow across `1440px`/`390px` dark/light/RTL, `44px` CTAs, `0` console/page errors**; visually inspected dark, light, and Arabic mobile screenshots (`.plan-trial-pill` contrast re-verified via 2x dark/light closeups after `--accent-text` fix).
  - PR #23 (`88450f1`) squash-merged into `main` at **`fd713ff`** after all CI checks + Vercel Preview passed; remote and local `feat/plans-clarity-and-whatsapp-copy` branches deleted; local `main` fast-forwarded to `fd713ff` (`0` diff); post-merge `Foundation checks / check (push)` passed on `fd713ff`.
  - **Vercel Production deployment (`CkwFA2vbBbgTkVCRd8n1DWTdMoBw`) & live verification**:
    - Cause of initial delay: Vercel missed the GitHub `main` push webhook for `fd713ff` (no `fd713ff` deployment entry existed on Vercel; manual **Redeploy** on `65781bf` would only rebuild the older commit). Triggered **Create Deployment** for `main` (`fd713ff`) via Vercel Dashboard -> reported **`success`** (`Deployment has completed`).
    - Verified live `GET https://raketna.com/en/plans` (`200`, new headline, `299`/`399`/`499`/`699`, `Earn a Coach page`, Coach/Founding/Verified `R` badge previews, `Add-ons`, `Pro plan only`, `Need help picking a plan?`, `.plans-custom-strip`, `0` `"coming soon"`), `GET https://raketna.com/ar/plans` (`200`), and `GET https://raketna.com/api/support-contact?plan=starter&locale=en` (`307` -> `https://wa.me/...` with `Referrer-Policy: no-referrer`, `Cache-Control: private, no-store`, and structured 14-day trial text).
- **Next**:
  1. Onboard the first 10–15 Founding Coaches and Shops (manual 14-day WhatsApp trial activation via `/admin/sellers/[id]`).
  2. Update `docs/BUSINESS_SUBSCRIPTIONS_PLAN.md` (gitignored, updated locally on 2026-12-08) targets when implementing Phase 1–3 billing & Coach profile flags.
  3. Optional follow-up GEO PR: add `public/llms.txt`, `/plans` `OfferCatalog`/`FAQPage` JSON-LD, and official social `sameAs` links in `src/lib/seo.ts`.
  *(Note: this post-deploy handoff update in `docs/PROGRESS.md` sits cleanly on local `main` ready to be included in the next PR branch.)*

## Cal-Inspired Borderless Plans Redesign & WhatsApp Support Redirect (`feat/plans-redesign-and-whatsapp`) — 2026-12-08

- Redesigned `/[locale]/plans` and added a zero-API server-side WhatsApp support redirect on `feat/plans-redesign-and-whatsapp` (off `main` `9ff3838`):
  - **Borderless Cal-inspired `/plans` layout (`src/features/legal/plans-page.tsx`, `src/app/[locale]/plans/page.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**: Applied borderless dark-mode cards using Raketna semantic tokens with subtle CSS corner mesh washes (`is-tier-{personal,starter,pro}`), floating `14-day free trial` / `تجربة مجانية ١٤ يومًا` pills on **Starter** & **Pro** (`0` on **Personal**), compact price/founder kickers, full-width CTAs above a hairline divider, and tightened self-explanatory EN/AR bullets (`Free, forever` / `Personal features, plus:` / `Starter features, plus:`).
  - **WhatsApp Business support redirect (`src/features/legal/support-whatsapp.ts`, `src/app/api/support-contact/route.ts`, `src/app/[locale]/about/page.tsx`, `next.config.ts`, `src/app/robots.ts`, `.env.example`)**: Added `GET /api/support-contact?plan=starter|pro|general&locale=en|ar` reading server-only `PADELHUB_SUPPORT_WHATSAPP_E164` (never hardcoded in Git/HTML), redirecting `307` with `Cache-Control: private, no-store` and `Referrer-Policy: no-referrer` to pre-filled `https://wa.me/...` links (or falling back to `/${locale}/about#support` when unset), and surfaced WhatsApp CTAs on `/plans` and `/about#support` alongside `support@raketna.com`.
  - **Tests (`tests/unit/support-whatsapp.test.ts`, `tests/e2e/foundation.spec.ts`)**: Added 3 unit tests for topic parsing, E.164 validation, and EN/AR links plus E2E assertions for the 2 trial pills, `Free, forever`, and `/api/support-contact` `no-referrer` fallback.
- **Exact checks (after final code/CSS edit)**:
  - EN/AR ICU key parity: **`1,325 / 1,325` keys matched** (`0` missing).
  - `npm run test:unit`: **`89 / 89` passed**.
  - `npm run check`: **passed** (`eslint .` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`44 / 44` routes**).
  - Loopback production Chrome visual & redirect check (`verify-plans-redesign.mjs` with `PADELHUB_SUPPORT_WHATSAPP_E164=+201001234567`): **passed** (`307` -> `wa.me` with `no-referrer` + `no-store`, `1440px`/`768px`/`390px` RTL `0` overflow, `44px` CTAs, `0` console/page errors); visually inspected `plans-en-desktop.png` & `plans-ar-mobile.png`.
  - Public Chrome Playwright E2E (`CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts`): **`24 / 24` passed** (`56.4s`).
  - `git diff --check`: **passed**.
- **Outcome**: Merged into `main` at **`65781bf`** (after re-running transiently timed-out `check (push)`), deployed to Vercel Production (`success`), and verified live on `https://raketna.com` (`/en/plans`, `/ar/plans`, `/en/about`, and `/api/support-contact` `307` -> `https://wa.me/...` with `Referrer-Policy: no-referrer` and `Cache-Control: private, no-store`, confirming `PADELHUB_SUPPORT_WHATSAPP_E164` is active in Production). Superseded by PR #23 (`fd713ff`).

## Add Blue Palette Research Doc & Ignore Local Business Plan (`docs/blue-palette-and-gitignore`) — 2026-12-08

- Added [BLUE_PALETTE_RESEARCH.md](BLUE_PALETTE_RESEARCH.md) to `docs/` and ignored `/docs/BUSINESS_SUBSCRIPTIONS_PLAN.md` in `.gitignore` on clean branch `docs/blue-palette-and-gitignore` (off `origin/main` `a0192f1` in `E:\projects\padelHub\.cache\docs-cleanup-pr`), keeping `docs/BUSINESS_SUBSCRIPTIONS_PLAN.md` strictly local/untracked.
- Exact checks (post-edit): `npm run test:unit` (`86/86` passed), `npm run check` (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` `44/44` routes), `git check-ignore -v docs/BUSINESS_SUBSCRIPTIONS_PLAN.md`, and `git diff --check` passed.

## SEO Indexing, Robots/Sitemap, Rich Link Previews & JSON-LD (`feat/seo-and-rich-previews`) — 2026-12-08

- Enabled search indexing on production (`raketna.com`) while keeping previews and non-public routes locked down, and added rich Open Graph / Twitter link previews + schema.org JSON-LD for coach storefronts and equipment listings on clean branch `feat/seo-and-rich-previews` (off `origin/main` `ec66286` in `E:\projects\padelHub\.cache\seo-and-rich-previews`; primary `E:\projects\padelHub` left untouched):
  - **Environment-aware indexing & `/demo` guard (`src/lib/seo.ts`, `src/app/[locale]/layout.tsx`, `src/app/[locale]/demo/layout.tsx`)**: Switched default public `robots` from hardcoded `noindex` to `isIndexableEnvironment()` (`index: true, follow: true` on `raketna.com`; `noindex, nofollow` when `VERCEL_ENV === 'preview'` or `PADELHUB_APP_ORIGIN` hosts `*.vercel.app`), and explicitly locked `src/app/[locale]/demo/layout.tsx` to `robots: { index: false, follow: false }`.
  - **`robots.txt` & dynamic `sitemap.xml` (`src/app/robots.ts`, `src/app/sitemap.ts`)**: Serves `robots.txt` allowing public routes + `/api/media/` while disallowing `/admin`, `/account`, `/auth`, `/demo`, `/preview`, and private API endpoints (or `Disallow: /` on preview origins); serves dynamic bilingual `sitemap.xml` (`en`/`ar`/`x-default` alternates) for static pages plus up to 5 pages of active public listings (with XML-escaped `escapeXmlText()` image URLs) and public `/@username` storefronts.
  - **Rich link previews, canonicals/`hreflang` & JSON-LD (`src/app/[locale]/page.tsx`, `src/app/[locale]/equipment/[id]/page.tsx`, `src/features/marketplace/{public-data,public-detail}.tsx`, `src/app/[locale]/[handle]/page.tsx`, `src/features/profile/{server,public-page}.tsx`, `src/app/[locale]/about/page.tsx`, `src/features/legal/{plans-page,legal-page}.tsx`)**: Wrapped `publicListing` and `fetchPublicProfile` in React `cache()` for single-fetch SSR; added canonical + `en`/`ar`/`x-default` alternates across public routes; wired dynamic listing OG/Twitter cards (cover photo + EGP price) + `Product`/`Offer` JSON-LD, coach storefront OG/Twitter cards + `ProfilePage` JSON-LD, homepage `Organization`/`WebSite` + `SearchAction` JSON-LD, and About `FAQPage` JSON-LD (XSS-safe `\u003c` escaping via `serializeJsonLd`).
  - **Tests (`tests/unit/seo.test.ts`, `tests/e2e/foundation.spec.ts`)**: Added 6 unit tests for origin/preview guards, alternates, escaping, listing/profile SEO, and JSON-LD builders plus E2E assertions for `/robots.txt`, `/sitemap.xml`, canonical/`hreflang`, JSON-LD, and `/demo` `noindex`.
- **Exact checks (after final code edit)**:
  - `npm run test:unit`: **`86 / 86` passed** (`0` failures, `0` skipped).
  - `npm run check`: **passed** (`eslint .` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`44 / 44` routes**, `/robots.txt` + `/sitemap.xml` dynamic).
  - Loopback mock-Supabase + production Next.js Chrome verification (`verify-seo-dynamic.mjs`): **passed** (`robots.txt`, dynamic `sitemap.xml` with zero unescaped `&`, `/en` & `/ar` equipment `Product` JSON-LD + `/api/media/` OG image + no phone leakage, `/en` & `/ar` `/@coach_karim` `ProfilePage` JSON-LD + OG preview, `/en/demo` & `/ar/demo` `noindex, nofollow`, `0` page/console/HTTP errors).
  - Public Chrome Playwright E2E (`CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts`): **`24 / 24` passed** (`36.7s`) across `[desktop]` and `[mobile]`.
  - `git diff --check`: **passed**.
- **Limitations & next steps**:
  - Google Search Console property verification and `https://raketna.com/sitemap.xml` submission remain manual owner steps after merging/deploying this PR to `main`.

## Compact Tap-to-Expand Delete Account Disclosure (`feat/compact-account-deletion`) — 2026-12-08

- Implemented a compact, progressive-disclosure **Delete account** experience on clean branch `feat/compact-account-deletion` (off `origin/main` commit `acfa621` in `E:\projects\padelHub\.cache\compact-account-deletion`; primary `E:\projects\padelHub` left untouched):
  - **Collapsed-by-default entry (`src/features/profile/account-deletion-card.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**: Replaced the permanently open danger box with a quiet borderless row (`74px` desktop, `70–90px` mobile, `aria-expanded`, `aria-controls`, RTL-safe chevron) that expands on tap, auto-expands on `/account#account-deletion` hash navigation (via `useSyncExternalStore`) or submission errors, and renders directly expanded with the status/error banner when deletion is pending or fails to load.
  - **Intentional friction & escape hatch**: Inside the expanded panel, renders a 3-bullet consequence summary (`Before you continue` + inline `Read privacy policy` link), compact controlled `Reason for leaving (optional)` textarea with `0 / 500` counter, required confirmation checkbox that keeps `Request account deletion` disabled (`opacity: 0.45`) until checked, restored `.seller-danger-button` styles (`#a4261f` light / `#c53b31` dark), and a `Cancel` button that collapses and resets both the checkbox and reason/counter.
  - **E2E tests updated (`tests/e2e/account.spec.ts`)**: Updated both deletion flows to assert collapsed-by-default (`aria-expanded="false"`, hidden inputs), expand on click, verify disabled-until-checked submit state, and submit to pending state.
- **Exact checks (after final code/CSS edit)**:
  - EN/AR ICU key parity (`messages/en.json` vs `messages/ar.json`): **`1,313 / 1,313` keys matched** (`0` missing).
  - `npm run test:unit`: **`80 / 80` passed** (`0` failures, `0` skipped).
  - `npm run check`: **passed** (`eslint .` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`44 / 44` routes**).
  - Loopback mock-Supabase + production Next.js (`next start --port 3102`) Playwright Chrome matrix (`verify-account-deletion.mjs` across `1440px`, `768px`, `390px` × `EN`/`AR`): **passed** (`70–90px` collapsed, `44px` submit button, `0.45` -> `1` opacity, `Cancel` resets checkbox & reason/`0 / 500` counter, `#account-deletion` hash auto-expand, pending-deletion read-only state with `0` inputs, `0` page/console errors, `0` horizontal overflow); visually inspected rebuilt `1440px` EN and `390px` AR screenshots.
  - Public Chrome Playwright E2E (`CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts`): **`22 / 22` passed** (`32.5s`) across `[desktop]` and `[mobile]`.
- **Limitations & next steps**:
  - Authenticated Docker-backed `tests/e2e/account.spec.ts` did not run here because local Supabase Docker was not started (covered instead by the unit validators and loopback mock-Supabase Playwright matrix).
  - Next: push `feat/compact-account-deletion` to `origin` and open a PR into protected `main` (so CI `check` runs and you can squash-merge) when ready.

## Admin Semantic Color Hierarchy (`shadcn/ui` + Tailwind v4) — 2026-12-08

- Branch: `feat/withdraw-and-moderation-emails` (rebased cleanly onto `origin/main` commit `1870255`, in isolated worktree `E:\projects\padelHub\.cache\kashier-policies-copy`; primary `E:\projects\padelHub` left untouched).
- **Zero Custom CSS / Zero Perf Impact**: Layered entirely onto `1870255`'s `.admin-root` tokens, `shadcn/ui` (`Badge`, `Card`, `Button`), and Tailwind v4 utilities (`src/app/globals.css`, `package.json`, and DB RPCs remain untouched — 0 new dependencies, 0 extra client JS, 0 extra DB queries).
- **Overview, Sidebar & Moderation Queues (`src/features/admin/{shell,overview-sections,pages,forms,inventory-page,sellers-page,seller-detail-page}.tsx`, `src/features/reports/admin-page.tsx`)**:
  - **Sidebar & Attention**: Semantic `warning` (amber) pending badge vs `destructive` (crimson) open reports badge in `AdminShell`; amber/crimson/violet attention icon chips and non-zero counts in `NeedsAttentionPanel`.
  - **Headline & Mix KPIs**: Top color accents (`amber` Pending ads, `emerald` Active ads, `violet` Total sellers, `sky` Views) plus semantic metric counts across secondary tiles (`Sold/Traded`, `Rejected`, `Suspended`, `Open reports`, `Contacts`).
  - **Ad Review & Moderation Actions**: 2-column Bento `.listing-detail-fields` grid highlighting EGP formatted `price_egp` (emerald), `condition` (`new` emerald / `used` amber), `offer_type` (violet), and wear/damage disclosures (`border-s-4` amber callout); sky-accented Seller Eligibility card with status/visibility `<Badge>` pills; distinct Emerald **Approve ad** vs `variant="destructive"` **Reject / Remove ad** buttons.
  - **Inventory, Sellers & Reports**: Amber pending row highlighting & review buttons, category `<Badge variant="info">` pills, emerald/violet price cells, inline seller quota progress meters (`ok`/`warn`/`over`), risk/readiness start accents on Seller Detail, and crimson/amber framed report cards with localized target + reason badges.
- **Exact checks (after final edits)**:
  - `git diff -- src/app/globals.css package.json`: empty (`0` lines added).
  - `npm run check`: **passed** (`eslint .` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`44/44` static pages**).
  - `npm run test:unit`: **`80 / 80` passed**.
  - Full CI Playwright Chrome run (`CI=true PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`): **`28 passed` (`43.7s`), `14 skipped`**.
- **Limitations**:
  - Local Docker / Supabase (`127.0.0.1:54321`) was not running here, so the 14 auth- and Supabase-gated Playwright E2E specs (including `/admin` TOTP interactive flows) skipped locally; authenticated visual QA should be verified on production after deploy.

## Admin & Route Skeleton Responsive + Cascade Layer Fix — 2026-12-08

- **Root cause (`src/app/globals.css`, `src/components/ui/route-skeletons.tsx`, `src/features/admin/{pages,inventory-page,sellers-page}.tsx`)**:
  - Unlayered `.page-loading { display: grid; place-items: center; }` at the top of `src/app/globals.css` overrode `@layer components .route-skeleton-page { display: flex; align-items: stretch; }`, causing `RouteSkeletonShell` loading screens on desktop to shrink-wrap to narrow phone-sized widths. Additionally, `AdminWorkspaceSkeleton` (`loading.tsx`) still rendered `<RouteSkeletonShell>` without `.admin-skeleton-grid`/`.admin-skeleton-card` styles.
- **Fixes**:
  - Moved `.page-loading`, `.page-loading-status`, `.page-loading-spinner`, and `.route-progress` inside `@layer components` before `.route-skeleton-page` in `src/app/globals.css` (and removed the dead `.admin-skeleton-card` selector), restoring full `1240px` desktop stretch across all `RouteSkeletonShell` routes (`about`, `account`, `account/listings`, `account/photos`, `plans`, `privacy`, `refund-policy`, `terms`).
  - Rebuilt `AdminWorkspaceSkeleton` (`src/components/ui/route-skeletons.tsx`) to match the full-width responsive Admin App Shell (`lg:w-[264px]` borderless sidebar skeleton + `1440px` 4-KPI, trends/activity, and donut/queue Bento skeleton rows, collapsing cleanly on mobile).
  - Upgraded in-shell `<Suspense>` fallbacks (`AdminOverviewFallback` in `src/features/admin/pages.tsx`, plus filter/table skeletons in `src/features/admin/{inventory-page,sellers-page}.tsx`) to full-width borderless `motion-safe:animate-pulse` cards.
- **Exact checks (skeleton-fix worktree on `3aebeac`)**:
  - `npm run test:unit`: **`80/80` passed** (`0` failures, `0` skipped).
  - `npm run check`: **passed** (`eslint .` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`44/44` routes**).
  - Public Playwright Chrome E2E (`foundation.spec.ts`, `preferences.spec.ts`, `shoe-search.spec.ts` against local `next start --port 3100`): **`24/24` passed** across `[desktop]` and `[mobile]`.
  - Loopback Playwright Chrome skeleton geometry + cascade + 48-check dark-only admin matrix (`verify-skeleton-fix.mjs`):
    - `AdminOverviewFallback` @ `1440px`: `busyWidth: 1120px`, 4 equal `268px` cards in 1 row, `scroll: 1440`, `0` overflow.
    - `AdminWorkspaceSkeleton` (`loading.tsx`) @ `1440px`: `asideWidth: 264px`, `mainWidth: 1176px`, 4 equal `266px` cards in 1 row, `0` overflow; @ `390px` `AR`: `asideWidth: 390px`, `mainWidth: 390px`, `dir: rtl`, `0` overflow; visually inspected desktop & mobile screenshots.
    - `.route-skeleton-page` cascade @ `1440px`: `display: flex`, `alignItems: stretch`, `width: 1240px`.
    - Full **48**-check admin matrix passed (`0` console/page errors, `0` overflow).

## Admin Borderless Surfaces & Reference-Style Overview Charts — 2026-12-08

- Rolled out Raketna's borderless aesthetic across shared `shadcn/ui` primitives and all `/[locale]/admin/*` routes, while upgrading the Admin Overview charts to reduce visual clutter and preserve every real DB-derived metric:
  - **Borderless `shadcn/ui` primitives (`src/components/ui/{card,badge,alert,input,select,textarea,table}.tsx`)**: Removed stroked card borders in favor of soft light-mode elevation (`rounded-[20px] bg-card shadow-[0_2px_14px_rgba(20,35,75,0.045)] dark:shadow-none`), switched `Badge` `outline` and `Alert` variants to tonal borderless surfaces, updated `Input`/`NativeSelect`/`Textarea` to borderless sunken `bg-background` controls with inset focus rings, and softened table row dividers (`border-border/45`).
  - **Overview charts & preserved KPIs (`src/features/admin/{format,overview-sections,pages}.tsx`, `tests/unit/photos-admin-reports.test.ts`)**: Kept the clean 4-card top KPI strip (`Pending ads`, `Active ads`, `Total seller profiles`, `Approximate views`), upgraded `MarketplaceTrendsSection` to a grouped `rounded-full` capsule bar chart with 5 Y-axis scale ticks (`buildNiceScaleTicks` / `formatAxisTick`) and inline 7d/30d proportion bars, enlarged `InventoryMixCard` to a `172px` (`viewBox="0 0 160 160"`) 5-segment donut + Seller health stacked proportion bar + compact `bg-background` tiles preserving all 7 remaining KPIs cleanly, streamlined `Recent activity` into a single borderless Cairo timeline, and converted `Needs attention` + `#pending-queue` into hairline rows.
  - **Borderless Admin Shell & Subpages (`src/features/admin/{shell,inventory-page,sellers-page,seller-detail-page,seller-forms}.tsx`, `src/features/reports/admin-page.tsx`, `src/app/globals.css`)**: Decluttered sidebar/header borders, filter bars, compact 6-column seller summary cards, hairline detail lists, report cards, `.admin-root .language` (`border: 0`), and mobile `.admin-responsive-table tr` dividers. Restored explicit `type="submit"` on `inventory-page.tsx`'s filter submit button to match `Button`'s `type="button"` default on `main`.
- Exact checks:
  - `npm run test:unit`: **`80/80` passed** (`0` failures, `0` skipped — includes `buildNiceScaleTicks` & `formatAxisTick` assertions).
  - `npm run check`: **passed** (`eslint .` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`44/44` routes**).
  - Public Playwright Chrome E2E (`tests/e2e/foundation.spec.ts`, `tests/e2e/preferences.spec.ts`, `tests/e2e/shoe-search.spec.ts` against `next start --port 3100 --hostname 127.0.0.1`, `PLAYWRIGHT_CHANNEL=chrome`): **`24/24` passed** across `[desktop]` and `[mobile]`.
  - Loopback mock-Supabase Playwright Chrome matrix (dark-only `main`, synthetic fixtures): **passed** across **48** viewport/locale/route checks (`320`/`390`/`768`/`1440px` × `EN`/`AR` × all 6 `/admin/*` routes) + MFA gate + Cairo timestamps + all 11 KPIs + public `/en/demo` chrome preservation (`0` page/console errors, `0` overflow).
  - Live Docker Supabase admin Playwright suites (`tests/e2e/admin.spec.ts`, `tests/e2e/admin-sellers.spec.ts`, run via local production `local-app.mjs serve` + `local-app.mjs test --workers=1` against `supabase_db_padelhub-local`): **`4/4` passed** across `[desktop]` and `[mobile]` on the exact same UI edits prior to porting onto `main`.

## Restore `.container` responsive gutters via `@utility container` — 2026-12-08

- **Root cause (`82dc8e9`)**: Wrapping legacy `src/app/globals.css` rules inside `@layer components` caused Tailwind v4's built-in `@layer utilities` `.container` utility (`width: 100%`) to override `.container` (`width: min(1240px, calc(100% - 48px))`, `calc(100% - 28px)` `<= 700px`, `calc(100% - 20px)` `<= 380px`), removing horizontal gutters on mobile/desktop.
- **Fix (`src/app/globals.css`)**: Replaced the `@layer components` `.container` rules with a Tailwind v4 `@utility container` block (preserving `max-width: none`, `margin-inline: auto`, and the `700px`/`380px` mobile gutters).
- Exact checks (`main` hotfix worktree `.cache/main-container-fix`):
  - `npm run check`: **passed** (`eslint .` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`44/44` routes**).
  - Container gutter measurement across `320`/`390`/`768`/`1440px` × `EN`/`AR` on local production `next start`: **`8/8` passed** (`300px`/`10px` at `320px`, `362px`/`14px` at `390px`, `720px`/`24px` at `768px`, `1240px`/`100px` at `1440px`, `0` overflow; visually inspected `390px` screenshot).
  - Public Playwright Chrome E2E (`foundation.spec.ts`, `preferences.spec.ts`, `shoe-search.spec.ts`): **`24/24` passed** across `[desktop]` and `[mobile]`.

## Admin Dashboard Electric Cobalt Bento Redesign, shadcn/ui Phase 1 & Cairo Time Display (UI-only) — 2026-12-07

- Ported Phase 1 `shadcn/ui` + Tailwind CSS v4 Admin Dashboard standardization onto clean `main`:
  - **Phase 1 `shadcn/ui` + Tailwind CSS v4 (`src/components/ui/*`, `src/app/globals.css`)**: Added 9 reusable primitives (`alert`, `badge`, `card`, `input`, `label`, `select`, `separator`, `table`, `textarea`) alongside `button`; wrapped legacy CSS after `@layer base` into `@layer components` while keeping `@media (max-width: 700px)` `:root { --sticky-header-offset: 76px; }` unlayered; extended `@theme inline` with semantic status/chart tokens; scoped `.admin-root` Electric Cobalt & Deep Navy tokens cleanly (`#14234B` + `#2455D6` light / `#0C1220` + `#131C2E` + `#5592FF` dark); and removed bespoke `.admin-*`/`.inventory-*`/`.seller-*` CSS rules.
  - **Dedicated Admin Shell (`src/components/layout/site-chrome.tsx`, `src/app/[locale]/layout.tsx`, `src/features/admin/shell.tsx`)**: Added `SiteChrome` to omit public `SiteHeader`, `SiteFooter`, and `MobileBottomNav` on `/[locale]/admin/*` and wrap admin pages in `.admin-root`; updated `AdminShell` with sticky sidebar (`264px` desktop, responsive top bar `<= 1080px`), `BrandLogo` + `Admin` badge, Lucide icon nav + 4 `Planned` non-link items, `<Preferences />` rendered synchronously outside `<Suspense>` (with streaming `NavCountBadge` counts) to avoid duplicate `.theme-switch` DOM copies during React 19 Suspense streaming, and marketplace/account links.
  - **Bento Overview & Subpages (`src/features/admin/{overview-sections,pages,forms,inventory-page,sellers-page,seller-detail-page}.tsx`, `src/features/reports/{admin-page,forms}.tsx`)**: Consolidated Overview into 4 headline Bento KPI cards + secondary grid (all 11 real KPIs preserved), vertical 7-day engagement capsule bars + 7d/30d table, inline SVG `Inventory mix` donut ring, uniform `Needs attention` cards, Cairo-day-grouped `Recent activity` timeline, centered MFA card, two-column split review workspace, and `shadcn/ui` cards/tables/badges/forms across Listings, Sellers, Seller Detail, and Reports (with explicit `type="submit"` on form actions for `main`'s `Button`).
  - **Egypt Local Time (`Africa/Cairo`) Formatting (`src/features/admin/format.ts`, `messages/{en,ar}.json`, `tests/unit/photos-admin-reports.test.ts`)**: Formatted exact `timestamptz` timestamps and activity groupings in `Africa/Cairo` while keeping pre-aggregated 7d/30d daily engagement buckets honestly labeled as UTC calendar days (zero DB migration).
- Exact checks (after all edits on `main` worktree `.cache/main-admin-deploy`):
  - `npm run test:unit`: **`80/80` passed** (`0` failures, `0` skipped; includes `Africa/Cairo` & `formatUtcDay` assertions in `tests/unit/photos-admin-reports.test.ts`).
  - EN/AR `messages/{en,ar}.json` ICU key parity: **`1,307 / 1,307` matched** (`missingAr: []`, `missingEn: []`).
  - `npm run check`: **passed** (`eslint .` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`44/44` routes**).
  - Public Playwright Chrome E2E (`tests/e2e/foundation.spec.ts`, `tests/e2e/preferences.spec.ts`, `tests/e2e/shoe-search.spec.ts` against `next start --port 3100 --hostname 127.0.0.1`, `PLAYWRIGHT_CHANNEL=chrome`): **`24/24` passed** across `[desktop]` and `[mobile]`.
  - Loopback mock-Supabase Playwright Chrome matrix (`verify-main-admin.mjs`, synthetic fixtures): **passed** across **48** dark-only `320`/`390`/`768`/`1440px` × `EN`/`AR` × all 6 `/admin/*` route checks + MFA gate + WebP delivery + all 11 `"ad"` KPI cards + 7 daily bars + 4 non-link `Planned` nav items + Cairo timestamps without `UTC` + zero `.site-header`/`.site-footer`/`.mobile-bottom-nav` on `/admin/*` + preserved public `/en/demo` chrome (`0` page errors, `0` console errors, `0` overflow); visually inspected rebuilt dark-mode screenshots (`overview-en-dark-1440.png`, `sellers-en-dark-1440.png`, `reports-en-dark-1440.png`, `mfa-en-dark.png`, `listings-en-dark-1440.png`).
  - Also verified prior to porting onto `main`: live Docker Supabase E2E (`node scripts/local-app.mjs test tests/e2e/admin.spec.ts tests/e2e/admin-sellers.spec.ts --workers=1`) passed **`4/4`** (`[desktop]` + `[mobile]`) against `supabase_db_padelhub-local`.

## Auth Sign-In & Registration Visual Decluttering — 2026-12-07

- Branch: `feat/withdraw-and-moderation-emails` (stacked on `main` commit `1758c04`, in isolated worktree `E:\projects\padelHub\.cache\kashier-policies-copy`; primary `E:\projects\padelHub` left untouched).
- **Calm Auth Card & Wrapper Cleanup (`src/features/auth/auth-page.tsx`, `forgot-password-page.tsx`, `reset-password-page.tsx`, `src/app/globals.css`)**:
  - Removed the redundant `.auth-brand-badge` box above headings, narrowed `.auth-page` (`440px`), and wrapped `/auth/*` content inside a single borderless `--surface` `.auth-card` with subtle `--canvas` input contrast (`--canvas` in both light `#f7f9ff` and dark `#0e1629` themes), compact `.auth-card .auth-header h1` heading size (`clamp(1.55rem, 3.5vw, 1.85rem)`), and compact mode-specific subtitles (`signInIntro` / `signUpIntro`).
- **Focused `AuthForm` & Recovery Forms UX (`src/features/auth/auth-form.tsx`, `forgot-password-form.tsx`, `reset-password-form.tsx`, `src/components/layout/mobile-bottom-nav.tsx`, `messages/{en,ar}.json`)**:
  - Hid the 8-character password hint on Sign In by default (only rendered on Sign Up or password validation error), moved `Forgot password?` inline onto the `Password` label row, added an accessible inline `Show`/`Hide` password toggle (`Eye`/`EyeOff`), aligned primary submit + resend buttons to full card width, collapsed empty `[aria-live]` containers so they add no phantom flex gap, grouped Forgot/Reset/MFA fields in `.auth-field`, muted the Sign Up legal footer (`12px`), split the bottom switch copy into muted prompt + bold link (`newAccountPrompt`/`newAccountAction`, `haveAccountPrompt`/`haveAccountAction`), and hid `.mobile-bottom-nav` on `/auth/*` routes.
- **Exact checks (after all edits & review fixes)**:
  - EN/AR `messages/{en,ar}.json` key parity: **`1,295 / 1,295`** matched (`missingAr: []`, `missingEn: []`).
  - `npm run check`: **passed** (`eslint` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`44/44` static pages**).
  - `npm run test:unit`: **`79 / 79` passed**.
  - Full CI Playwright Chrome run (`CI=true PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`): **`28 passed` (`37.4s`), `14 skipped`** (Supabase-gated specs requiring `PADELHUB_AUTH_E2E=1`).
  - Targeted Playwright Chrome UI audit across 9 EN/AR, light/dark, and desktop (`1440×900`) / mobile (`390×844`) views on `/auth/signin`, `/auth/signup`, and `/auth/forgot-password`: **9 / 9 passed** (`0` errors, `0` overflow, `.auth-brand-badge` count `0`, mobile nav hidden on `/auth/*`, `29.6px` desktop `h1`, `20px` field-to-submit spacing, `--canvas` input contrast, password visibility toggle, and inline `Forgot password?` verified).

## Homepage Hero Slogan & "Ad" Commercial Copy Update — 2026-12-07

- Branch: `feat/withdraw-and-moderation-emails` (off `main` at `59903f1`, in isolated worktree `E:\projects\padelHub\.cache\kashier-policies-copy`; **not** pushed or deployed; primary `E:\projects\padelHub` left untouched).
- **Homepage Hero Slogan (`messages/en.json`, `messages/ar.json`, `tests/e2e/foundation.spec.ts`)**:
  - Updated `market.title` to **`"Raketna, Rock Your Game."`** (AR: **`"راكتنا، عيش لعبتك."`**) and `market.intro` to **`"Buy, sell, and swap padel rackets, balls, shoes, and accessories across Egypt."`**.
- **Commercial Terminology (`listing` → `ad`, `messages/en.json`, unit & E2E tests)**:
  - Replaced all user-facing English `"listing"` / `"listings"` / `"relist"` wording across marketplace, seller dashboard, ad editor, photo uploader, buyer detail, admin console, legal policies, and plans copy with `"ad"` / `"ads"` / `"repost"` (`"My ads"`, `"Create racket ad"`, `"Ad details"`, `"Ad title"`, `"Repost for approval"`, `"Posted by"`, `"Reviewed ads"`, `"Featured Ad Boost"`, `"Extra Ad Slots (+5)"`), preserving all JSON keys (`1,287 / 1,287`), routes, CSS classes, and backend identifiers.
  - Updated affected UI copy assertions in `tests/unit/photos-admin-reports.test.ts`, `tests/e2e/foundation.spec.ts`, `tests/e2e/buyer-experience.spec.ts`, `tests/e2e/seller-experience.spec.ts`, `tests/e2e/account.spec.ts`, `tests/e2e/admin.spec.ts`, and `tests/e2e/admin-sellers.spec.ts`.
- **Exact checks (after all copy/test edits)**:
  - EN/AR `messages/{en,ar}.json` key parity: **`1,287 / 1,287`** matched (`missingAr: []`, `missingEn: []`), zero remaining `"listing"`/`"relist"` strings or `"a ad"` typos in `messages/en.json`.
  - `npm run check`: **passed** (`eslint` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`44/44` static pages**).
  - `npm run test:unit`: **`79 / 79` passed**.
  - Full CI Playwright Chrome run (`CI=true PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`): **`28 passed` (`37.5s`), `14 skipped`** (Supabase-gated specs requiring `PADELHUB_AUTH_E2E=1`).

## Seller Withdraw & Edit Listing Controls — 2026-12-07

- Branch: `feat/withdraw-and-moderation-emails` (off `main` at `59903f1`, in isolated worktree `E:\projects\padelHub\.cache\kashier-policies-copy`; **not** pushed or deployed; primary `E:\projects\padelHub` left untouched).
- **1-Click Withdraw (`pending`) & Edit Listing (`active`/`reserved`) Controls (`src/features/listings/listing-form.tsx`, `seller-listings-board.tsx`, `actions.ts`, `messages/{en,ar}.json`, `tests/e2e/account.spec.ts`, `tests/unit/listings-validation.test.ts`)**:
  - Exposed **Withdraw to edit** (`pending`) and **Edit listing** (`active`/`reserved` — with inline **Return to draft** confirm on the dashboard that navigates directly to the editor) wired to the existing `withdraw_listing` RPC (`intent="withdraw"`) and revalidating `/`, `/account/listings`, and `/account/listings/[id]`.
- **Automated moderation emails deferred**: Removed the earlier draft Resend Approve/Reject email integration per Ziad (manual/WhatsApp follow-up only for pilot launch).
- **Exact checks (after all code edits)**:
  - EN/AR `messages/{en,ar}.json` key parity: **`1,287 / 1,287`** matched (`missingAr: []`, `missingEn: []`).
  - `npm run check`: **passed** (`eslint` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`44/44` static pages**).
  - `npm run test:unit`: **`79 / 79` passed** (including `isListingWithdrawable` check in `tests/unit/listings-validation.test.ts`).
  - Full CI Playwright Chrome run (`CI=true PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`): **`28 passed` (`43.8s`), `14 skipped`** (Supabase-gated specs requiring `PADELHUB_AUTH_E2E=1`).
- **Limitations**:
  - Local Docker / Supabase (`127.0.0.1:54321`) was not running here, so auth-gated Playwright seller UI runs remain skipped locally.

## Borderless Listing Editor Redesign & Unified Submit Surface — 2026-12-07

- Branch: `feat/listing-editor-redesign` (off `main` at `6304043`, in isolated worktree `E:\projects\padelHub\.cache\kashier-policies-copy`; **not** pushed or deployed; primary `E:\projects\padelHub` left untouched).
- **Compact 1-Row Editor Header (`src/features/listings/editor-page.tsx`, `src/features/listings/listing-form.tsx`, `messages/{en,ar}.json`)**:
  - Replaced stacked header/status blocks with a single utility row (`← My listings` on the start, compact status pill + inline `Rackets · Change` button on the end) and a collapsible inline 4-category selector for drafts (backed by a permanent `<input type="hidden" name="category" />`), followed by a live dynamic `<h1>` (`New racket listing` when blank, or the listing title) and the rejection callout when `status === 'rejected'`.
- **Three Calm Borderless Sections (`src/features/photos/photo-form.tsx`, `src/features/listings/listing-form.tsx`, `src/app/globals.css`)**:
  - **Photos**: Simplified embedded `PhotoForm` to a borderless hairline section with `Photos` + `0 / 4` header (`is-ready` emerald at 3–4), one short muted hint, and a 2×2 slot grid; dropped `"Required"` badges and the 4-bar meter, keeping only a quiet muted `Optional` mark on slot 4. Standalone `/account/photos` remains unchanged.
  - **Details**: Consolidated Brand + Model (2-column desktop, stacked narrow mobile), category-specific inputs (Shoe EU quick chips / Balls packaging), a collapsible 1-line auto-title row (`Title: ...` + `Edit`, keeping `<input name="title">` mounted with `hidden` for `FormData`), compact 3-row `Description (Optional)`, and a hairline `Racket specs (Optional)` `<details>` accordion.
  - **Condition & price**: Merged Condition (`New` / `Used`), Offer & Price (`Sale` / `Swap` / `Sale or swap` for rackets + Price + Negotiable), and hairline Pickup summary (`Cairo · Maadi (from profile)` + `Change`) into one borderless section, followed only when `!accountDone` by the tinted `--surface-soft` WhatsApp/visibility box and a quiet bottom hairline `Delete draft` action.
- **Unified Submit Surface & Mobile Floating Island (`src/features/listings/listing-form.tsx`, `src/components/layout/mobile-bottom-nav.tsx`, `src/app/globals.css`)**:
  - **Desktop (`>= 960px`) & Tablet (`701px–959px`)**: Sticky right-hand `.editor-summary-panel` (`--surface`, `border-radius: 20px`) combining the interactive readiness checklist (clicking unchecked items scrolls and focuses the target field), inline status feedback, `Submit for review`, and `Save draft` via `form="listing-editor-form"`.
  - **Mobile (`<= 700px`)**: Hid `.mobile-bottom-nav` on `/account/listings/*` (`startsWith('/account/listings/')`) and added `.editor-mobile-island` (fixed glass bar matching mobile nav tokens, showing tappable missing-items micro-status or transient save feedback above `Save` + `Submit for review` buttons).
- **E2E Selector Alignment (`tests/e2e/seller-experience.spec.ts`, `tests/e2e/account.spec.ts`)**:
  - Aligned auth-gated seller/account E2E assertions with `"Submit for review"`, `.editor-status-pill`, `.editor-photo-count`, and collapsed auto-title `Edit` expansion.
- **Pre-deploy audit fix (`src/features/listings/listing-form.tsx`)**:
  - Guarded `decisionError` and `decision` rejection banners with `listing.status === 'rejected'` so resubmitting a rejected listing to `pending` clears the rejection callout immediately.
- **Exact checks (after all code/CSS edits)**:
  - EN/AR `messages/{en,ar}.json` key parity: **`1,283 / 1,283`** matched (`missingAr: []`, `missingEn: []`).
  - `npm run check`: **passed** (`eslint` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`44/44` static pages**).
  - `npm run test:unit`: **`78/78` passed**.
  - Full CI Playwright Chrome run (`CI=true PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`): **`28 passed` (`39.3s`), `14 skipped`** (Supabase-gated specs requiring `PADELHUB_AUTH_E2E=1`).
- **Limitations**:
  - Local Docker / Supabase (`127.0.0.1:54321`) was not running in this session, so auth-gated Playwright specs (`seller-experience.spec.ts`, `account.spec.ts`) were skipped and live browser screenshots of `/account/listings/[id]` must be verified when local/staging auth is running before deploy.

## Full-card tap navigation, instant scroll-to-top, true borderless detail & highlight pills — 2026-12-07

- Branch: `feat/detail-borderless-and-card-tap` (off `main` at `7c12087`, in isolated worktree `E:\projects\padelHub\.cache\kashier-policies-copy`; **not** pushed or deployed; primary `E:\projects\padelHub` left untouched).
- **Removed `InstallAppTip` (`src/app/[locale]/layout.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`, `tests/e2e/foundation.spec.ts`)**:
  - Deleted `src/components/layout/install-app-tip.tsx` and its UI/CSS/message entries while keeping `manifest.ts`, `appleWebApp`, and `public/icons/*.png` PWA installability intact.
- **Entire listing card tappable on mobile & desktop (`src/features/marketplace/public-card.tsx`, `listing-card.tsx`, `src/app/globals.css`)**:
  - Switched card photo links in `PublicCard` cleanly to a single stretched overlay `<Link className="listing-card-link">` (`::after { inset: 0; z-index: 1; }`) and moved mobile 2-line clamp onto `h3` so tapping any photo, text, price, or whitespace opens the listing detail page while keeping `.card-footer .seller-link` (`z-index: 2`) independently clickable for seller storefronts.
- **Instant scroll-to-top on Equipment Details (`src/components/navigation/scroll-to-top.tsx`, `public-detail.tsx`, `equipment-detail-view.tsx`)**:
  - Added `<ScrollToTop />` using `window.scrollTo({ top: 0, left: 0, behavior: 'instant' })` (+ `requestAnimationFrame` guard when `!window.location.hash`) so transitioning from any scrolled homepage position always opens equipment detail pages at the top of the screen.
- **True borderless Equipment Details + Condition/Offer highlight tokens (`src/app/globals.css`, `public-detail.tsx`, `equipment-detail-view.tsx`)**:
  - Removed remaining box fills across `.spec-tile`, `.detail-disclosure-item`, `.detail-demo-notice`, and `.detail-status-banner`, replacing them with transparent surfaces, soft hairline dividers, and logical accent-start accent bars (`border-inline-start`).
  - Added semantic theme-token highlight pills `.detail-offer-pill` and `.spec-value-pill` (`is-condition-new` green, `is-condition-used` amber, `is-offer` accent blue) for Condition and Offer type values across live and demo detail views.
- **Exact checks (after all edits)**:
  - EN/AR `messages/{en,ar}.json` key parity: **`1,259/1,259`** matched (`missingAr: []`, `missingEn: []`).
  - `npm run check`: **passed** (`eslint` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`44/44` static pages**).
  - `npm run test:unit`: **`78/78` passed**.
  - Full CI Playwright Chrome run (`CI=true PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`): **`28 passed` (`40.9s`), `14 skipped`** (Supabase-gated specs requiring `PADELHUB_AUTH_E2E=1`), verifying real `touchscreen.tap()` on mobile `.listing-card .price` opens `/en/demo/equipment/head-delta-motion` at `window.scrollY <= 4`, `.install-app-tip` is absent (`0`), `.spec-tile` background is transparent (`rgba(0, 0, 0, 0)`), and Condition/Offer highlight pills are visible.
  - Visual screenshot audit on local `next start` (`127.0.0.1:3111`): inspected `detail-truly-borderless-en-390.png`, `detail-truly-borderless-ar-390.png`, and `detail-truly-borderless-desktop-1440.png` — `0` overflow, `0` console/page errors.

## Mobile Polish Bundle C & Borderless Equipment Details (PC + Mobile) — 2026-12-07

- Branch: `feat/mobile-bundle-c-and-borderless-detail` → `main` (in isolated worktree `E:\projects\padelHub\.cache\kashier-policies-copy`; primary `E:\projects\padelHub` left untouched).
- **One-tap Quick-Filter Chips Rail (`src/features/marketplace/search-panel.tsx`, `src/features/marketplace/search-controls.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**:
  - Added horizontal snap-scroll quick-filter chips directly below the search bar (`New`, `Used`, `Swap`/`Sale` when valid for the category, and `Price: low to high`) so buyers can toggle common filters in one tap while preserving existing search state.
- **Tap-to-Fullscreen Photo Lightbox (`src/features/marketplace/product-gallery.tsx`, `src/app/globals.css`)**:
  - Added a fullscreen Radix Dialog photo viewer with a top expand button (`Maximize2`) and image-tap trigger, synced slide counter (`1 / N`), click/tap pan-scrollable zoom (`ZoomIn`/`ZoomOut` with `.gallery-lightbox-stage.is-zoomed`), `pinch-zoom pan-x pan-y` touch support, RTL-safe horizontal swipe navigation, and Escape / non-bubbling keyboard arrows (`stopPropagation`).
- **Optimistic Floating-Island Tab Feedback & Dismissible Install Tip (`src/components/layout/mobile-bottom-nav.tsx`, `src/components/layout/install-app-tip.tsx`, `src/app/[locale]/layout.tsx`, `src/app/globals.css`)**:
  - Added immediate `[data-pending-tab]` visual highlight when tapping Home, Sell, or Account on the floating bottom island, clearing cleanly once navigation resolves.
  - Added dismissible mobile `InstallAppTip` supporting Chromium `beforeinstallprompt` (Android Install CTA, guarded when dismissed/standalone) and iOS Safari 1-line *"Share → Add to Home Screen"* guide (`localStorage` persisted once dismissed, compact `320px` side insets, hidden inside standalone mode and `/equipment/` detail pages).
- **Borderless Equipment Details on PC & Mobile (`src/app/globals.css`)**:
  - Removed outer `1px` borders across `.gallery-stage`, `.detail-demo-stage .equipment-art`, `.gallery-nav-btn`, `.gallery-counter`, inactive `.gallery-thumb`, `.detail-badges .card-meta-tag`, `.detail-status-banner`, `.detail-price-card`, `.detail-seller-card`, `.detail-disclosure-item`, and `.spec-tile`, replacing stacked boxes with hairline dividers and subtle tonal `--surface` fills matching the homepage.
- **Exact checks (after all code/CSS edits)**:
  - EN/AR `messages/{en,ar}.json` key parity: **`1,263/1,263`** matched (`missingAr: []`, `missingEn: []`).
  - `npm run check`: **passed** (`eslint` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`44/44` static pages**).
  - `npm run test:unit`: **`78/78` passed**.
  - Full CI Playwright Chrome run (`CI=true PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`): **`30 passed` (`42.5s`), `14 skipped`** (Supabase-gated specs requiring `PADELHUB_AUTH_E2E=1`), verifying quick-filter toggles, category offer-rule gating, and iPhone Safari `.install-app-tip` rendering & persistent dismissal.
  - Visual screenshot audit on local `next start` (`127.0.0.1:3110`): inspected `bundle-c-quick-filters-390.png` (quick-filter rail + iOS install tip), `bundle-c-detail-mobile-en-390.png`, `bundle-c-detail-mobile-ar-390.png`, and `bundle-c-detail-desktop-1440.png` — `0` overflow, `0` console/page errors.
- **Post-launch roadmap (noted per Ziad)**:
  - **Service Worker (optional future phase)**: add a branded offline fallback screen when zero network is available and Web Push notifications (e.g., notifying sellers when a listing is approved).

## Mobile Polish Bundle B (PWA manifest, 2-column mobile listing grid & scroll perf) — 2026-12-07

- Branch: `feat/mobile-polish-bundle-b` → `main` (in isolated worktree `E:\projects\padelHub\.cache\kashier-policies-copy`; primary `E:\projects\padelHub` left untouched).
- **PWA App Manifest & Add to Home Screen (`src/app/manifest.ts`, `public/icons/icon-{192,512,maskable-512}.png`, `src/app/[locale]/layout.tsx`, `src/app/globals.css`)**:
  - Generated 192px, 512px, and safe-zone-padded 512px maskable PNG icons from `src/app/icon.svg` via `sharp` and inspected the generated 512px icons.
  - Added Next.js `MetadataRoute.Manifest` (`start_url: '/'`, `display: 'standalone'`, `theme_color: '#0e1629'`, `background_color: '#0e1629'`, all 3 PNG icons), `appleWebApp` (`capable: true`, `statusBarStyle: 'black'`, localized `title`) in `generateMetadata`, and `env(safe-area-inset-top)` padding on `.site-header`.
- **2-Column compact mobile grid & scroll performance (`src/app/globals.css`, `tests/e2e/foundation.spec.ts`)**:
  - Added `content-visibility: auto; contain-intrinsic-size: auto 320px` (and `270px` on compact mobile cards) to `.listing-card` for smoother scrolling on mid-range devices.
  - Switched `.listing-grid` below `700px` to `repeat(2, minmax(0, 1fr))` (`10px` gap) with compact card padding, 2-line title clamp, stacked location/seller footer, matching 2-column `.product-skeleton` styling, and `@media (max-width: 359px)` single-column fallback so `320px` screens never cramp or overflow.
- **Exact checks (after all edits)**:
  - `npm run check`: **passed** (`eslint` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`44/44` static pages** including `/manifest.webmanifest`).
  - `npm run test:unit`: **`78/78` passed**.
  - Full CI Playwright Chrome run (`CI=true PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`): **`28 passed` (`42.7s`), `14 skipped`**, verifying mobile 2-column `.listing-card` side-by-side placement, `/manifest.webmanifest` (`200`, `standalone`, `#0e1629`), and all 3 `/icons/*.png` (`200`, `image/png`).
  - Visual screenshot audit on local `next start` (`127.0.0.1:3109`): inspected `bundle-b-grid-en-390.png` (2 cols), `bundle-b-grid-ar-390.png` (2 cols RTL), `bundle-b-grid-en-320.png` (1 col fallback), and `bundle-b-grid-desktop-1440.png` (3 cols) — `0` overflow, `0` console/page errors.

## Mobile Polish Bundle A (floating WhatsApp bar, animated sheet, touch physics & swipe gallery) — 2026-12-07

- Branch: `feat/mobile-polish-bundle-a` → `main` (in isolated worktree `E:\projects\padelHub\.cache\kashier-policies-copy`; primary `E:\projects\padelHub` left untouched).
- **Floating-island WhatsApp contact bar (`src/features/marketplace/mobile-contact-bar.tsx`, `src/app/globals.css`)**:
  - Updated `.mobile-contact-bar` on listing detail pages below `769px` to match the dark translucent glass floating island (`max-inline-size: 460px`, `border-radius: 24px`, `inset-inline: 12px` / `8px` narrow, `backdrop-filter: blur(20px) saturate(1.35)`, hairline border, `mobile-island-enter` slide-up, pill CTA, and unified `calc(112px + env(safe-area-inset-bottom))` detail clearance across `<=768px` and `<=700px`).
- **Animated Filter bottom sheet (`src/components/ui/sheet.tsx`, `src/features/marketplace/search-controls.tsx`, `src/app/globals.css`)**:
  - Added mobile top grabber pill (`.sheet-grabber-wrap` / `.sheet-grabber`, hidden above `640px`), `top-6 sm:top-3` close button offset below the grabber, `rounded-t-[24px]` top corners, `overscroll-contain` / `overscroll-y-contain` scroll locking, backdrop fade, `16px` font-size on `.report-dialog-form` fields (prevents iOS auto-zoom), and Radix `data-state` slide-up / inline-end animations.
- **Touch physics & Home scroll-to-top (`src/components/layout/mobile-bottom-nav.tsx`, `src/app/globals.css`)**:
  - Added `touch-action: manipulation` on interactive controls, `.button:active:not(:disabled)` tactile scale press, `@media (hover: hover)` hover scoping + `:active` scale press on `.listing-card`, and smooth scroll-to-top when tapping the active Home tab while already on `/`.
- **Finger-following `scroll-snap` gallery (`src/features/marketplace/product-gallery.tsx`, `src/app/globals.css`)**:
  - Replaced single-image `touchend` swap with a native horizontal `scroll-snap-type: x mandatory` track (`.gallery-track` / `.gallery-slide`) synced with RTL-safe `getBoundingClientRect()` deltas across touch swipes, prev/next buttons, keyboard arrows, and thumbnails, plus decorative `.gallery-dots` alongside the `current / total` counter pill.
- **Exact checks (after final code/CSS edits)**:
  - `npm run check`: **passed** (`eslint` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`43/43` static pages**).
  - `npm run test:unit`: **`78/78` passed**.
  - Full CI Playwright Chrome run (`CI=true PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`): **`28 passed` (`36.7s`), `14 skipped`** (Supabase-gated specs requiring `PADELHUB_AUTH_E2E=1`), including mobile `.sheet-grabber` visibility, desktop `.sheet-grabber-wrap` hidden, and active Home tab scroll-to-top on `/en`.
  - Visual screenshot audit on local `next start` (`127.0.0.1:3108`): inspected `bundle-a-filter-sheet-390.png` (EN mobile sheet), `bundle-a-filter-sheet-ar-390.png` (AR RTL mobile sheet), `bundle-a-detail-en-390.png` (demo detail mobile), and re-verified `bundle-a-desktop-sheet-1440.png` (after fixing CSS cascade so grabber stays hidden on desktop) — `0` overflow, `0` console/page errors.
- **Limitations / follow-up**:
  - Live Supabase `/equipment/[id]` multi-photo `ProductGallery` + `MobileContactBar` runtime DOM states were compiled, typechecked, and inspected via CSS/component review (live Supabase database/storage isn't attached in local CI mode).

## Dark-only launch, single-row mobile header & floating-island bottom nav — 2026-12-07

- Branch: `feat/dark-launch-and-mobile-island` (off `main` at `a87949c`, in isolated worktree `E:\projects\padelHub\.cache\kashier-policies-copy`; **not** pushed or deployed; primary `E:\projects\padelHub` left untouched).
- **Dark-only launch (`src/app/[locale]/layout.tsx`, `src/app/global-not-found.tsx`, `src/components/providers/theme-provider.tsx`, `src/components/layout/preferences.tsx`)**:
  - Locked launch theme to dark (`data-theme="dark"` on `<html>`, `export const viewport: Viewport = { themeColor: '#0e1629', colorScheme: 'dark' }`, `ThemeProvider` `defaultTheme="dark" forcedTheme="dark" enableSystem={false}`).
  - Removed the theme-switch control from `Preferences` while preserving `:root` light tokens, `.theme-switch` CSS, and `messages/{en,ar}.json` theme labels so light mode can be re-enabled later in one edit.
- **Single-row mobile top bar & floating-island bottom nav (`src/app/globals.css`)**:
  - Hid `.site-nav` below `700px` (`display: none`), tightened `.header-inner` (`min-height: 56px; flex-wrap: nowrap`), lowered `--sticky-header-offset` from `128px` to `76px`, and styled the language toggle as a clean pill control.
  - Replaced the full-width bottom bar below `700px` with a centered floating glass island (`max-inline-size: 420px; border-radius: 26px`, translucent `backdrop-filter: blur(20px) saturate(1.35)`, hairline highlight & ambient elevation), concentric `20px` inner active pill highlights, `360px` narrow compact sizing, and `104px + safe-area-inset-bottom` footer clearance.
- **E2E tests & checks (`tests/e2e/preferences.spec.ts`, `tests/e2e/foundation.spec.ts`, `tests/e2e/shoe-search.spec.ts`, `tests/e2e/buyer-experience.spec.ts`)**:
  - Updated `preferences.spec.ts` to assert dark-only override even with `colorScheme: 'light'` and pre-seeded `localStorage.theme = 'light'`, plus RTL/query preservation.
  - Updated `foundation.spec.ts`, `shoe-search.spec.ts`, and `buyer-experience.spec.ts` (demo product/storefront responsive matrix) to verify single-row mobile header (`<= 68px`), `.site-nav` hidden on mobile, floating island geometry (`radius >= 20px`), `data-theme="dark"`, and `320px` EN/AR zero overflow.
  - `npm run test:unit`: **`78/78` passed**.
  - `npm run check`: **passed** (`eslint` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`43/43` static pages**).
  - Full CI Playwright Chrome run (`CI=true PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`): **`28 passed` (`35.1s`), `14 skipped`** (the 6 Supabase-gated test blocks requiring `PADELHUB_AUTH_E2E=1`).
  - Local `next start` (`127.0.0.1:3107`) visual screenshot audit: inspected all **`5/5`** captures (`390x844` EN/AR home, `390x844` `/en/plans` scrolled footer, `320x780` EN home, `1440x900` EN desktop) — `0` overflow, `0` console/page errors, clean footer clearance above island.
- **Limitations / follow-up**:
  - Light-mode tokens/styles remain intact in CSS/messages for future launch.
  - Six Supabase-backed E2E specs (`tests/e2e/account.spec.ts`, `admin.spec.ts`, `admin-sellers.spec.ts`, `buyer-experience.spec.ts`, `media-optimization.spec.ts`, `seller-experience.spec.ts`) were not run here (require hosted/local Supabase env) and still reference legacy `.theme-switch` toggles to update on next full E2E run.

## Copy-email buttons & `/plans` → `/about#support` routing — 2026-12-07

- Branch: `feat/kashier-policies-and-copy` → `main` (in isolated worktree `E:\projects\padelHub\.cache\kashier-policies-copy`; primary `E:\projects\padelHub` left untouched).
- **Reusable Copy Email button (`src/components/ui/copy-email-button.tsx`, `messages/{en,ar}.json`, `src/app/globals.css`)**:
  - Added client island `CopyEmailButton` using `navigator.clipboard.writeText` with `<textarea>` `execCommand('copy')` fallback, `aria-live="polite"`, localized EN/AR strings (`shell.copyEmail` / `shell.emailCopied` / `shell.copyEmailAria`), and `.copy-email-btn` / `.is-compact` / `.is-copied` styling so desktop visitors without a configured `mailto:` handler can copy `support@raketna.com` in one click.
  - Fixed `.plans-status-banner > svg` and `.plans-status-copy .copy-email-btn` alignment so the banner icon tint and compact button sizing behave cleanly inside the flex column layout.
- **`/plans` CTAs & Support/Legal integrations (`src/features/legal/plans-page.tsx`, `src/app/[locale]/about/page.tsx`, `src/features/legal/legal-page.tsx`, `tests/e2e/foundation.spec.ts`)**:
  - Routed **Starter** (`Inquire for Starter`) and **Pro** (`Inquire for Pro`) CTAs from raw `mailto:` links to `/about#support`.
  - Placed `CopyEmailButton` inside `.plans-status-copy` (compact), `/about#support` `.photo-upload-actions` (full-size), and `LegalPage` `.legal-contact-meta` (compact on `/privacy`, `/terms`, `/refund-policy`).
  - Updated `tests/e2e/foundation.spec.ts` to assert clicking `.plans-status-banner` Copy email toggles `Email copied`, clicking `Inquire for Starter` navigates to `/en/about#support`, and clicking `#support` Copy email toggles `Email copied`.
- **Exact checks (after all code/test edits)**:
  - EN/AR `messages/{en,ar}.json` key parity: **`1,254/1,254`** matched keys (`missingAr: []`, `missingEn: []`).
  - `npm run test:unit`: **`78/78` passed** (`0` failures).
  - `npm run check`: **passed** (`eslint` clean, `next typegen && tsc --noEmit` clean, `next build --webpack` **`43/43` static pages**).
  - Playwright Chrome E2E (`CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`): **`24/24` passed** (`33.7s`).

## Site-wide borderless refinement, `/about` spacing fix & `Personal`/`Starter`/`Pro` plan copy — 2026-12-07

- Branch: `feat/kashier-policies-and-copy` → `main` (in isolated worktree `E:\projects\padelHub\.cache\kashier-policies-copy`; primary `E:\projects\padelHub` left untouched).
- **Borderless design pass (`src/app/globals.css`, `src/app/[locale]/about/page.tsx`)**:
  - Added `.about-page` and `.about-footer-actions` (`margin-block-start: 28px`) so the **Back to gear** CTA sits with clean vertical breathing room below `#open-source-notices`.
  - Applied the homepage borderless aesthetic across `/`, `/about`, `/plans`, `/privacy`, `/terms`, `/refund-policy`, equipment detail, public storefronts, and seller/account headers: removed outer `1px` panel/card borders and shadows on editorial containers, legal clauses, FAQ items, features rows, community banner, detail panels, storefront/profile headers, add-ons, and plans trust summary, using subtle hairline dividers and `--surface`/`--surface-soft` tonal separation while preserving form input, button, dropzone, and marketplace `.listing-card` borders.
- **Plan naming & bullet clarity (`src/features/legal/plans-page.tsx`, `messages/{en,ar}.json`, `tests/e2e/foundation.spec.ts`)**:
  - Renamed paid plans cleanly to **`Starter`** and **`Pro`** across `/plans`, `/terms`, `/refund-policy`, and mailto subjects, paired with coach/shop badges.
  - Separated manual review onto its own bullet line under `Personal` (`Up to 5 active listings` + `Listings go through manual review before publishing (pending listings count toward your 5-listing cap)`), dropped `+ pending` jargon from `Starter` (`Up to 40 active listings`) and `Pro` (`Up to 100 active listings`), and highlighted `Priority listing review in moderation queue` on both `Starter` and `Pro`.
- **Exact checks (after final code/copy edits)**:
  - EN/AR `messages/{en,ar}.json` parity & copy audit: **`1,251/1,251` matched**, `0` ICU top-level mismatches, `0` hardcoded gateway-brand or old `Business Starter`/`Business Pro` strings.
  - `npm run test:unit`: **`78/78` passed**.
  - `npm run check`: **passed** (`eslint` `0` errors/warnings, `next typegen && tsc --noEmit` clean, **`43/43`** static pages built).
  - Playwright Chrome E2E (`CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`): **`24/24` passed** (`37.8s`) across desktop and mobile.
  - Local `next start` (`127.0.0.1:3106`) visual screenshot audit: **`6/6`** captures (`/en/about`, `/en/plans`, `/ar/plans` 390 dark, `/en/privacy`, `/en/demo/equipment/head-delta-motion`, `/en/demo/sellers/omar_padel`) passed with `0` horizontal overflow and `0` console/page errors; inspected all 6 via `read_file`.

## Vendor-neutral payment-gateway legal policies, EGP Plans page & EN/AR copy revalidation — 2026-12-07

- Branch: `feat/kashier-policies-and-copy` off `main` (`aec422c`) in isolated worktree `E:\projects\padelHub\.cache\kashier-policies-copy` (primary `E:\projects\padelHub` left untouched; **not** pushed or merged to `main`).
- **Refund & Cancellation Policy (`src/app/[locale]/refund-policy/{page,loading}.tsx`, `src/features/legal/legal-page.tsx`, `messages/{en,ar}.json`)**:
  - Added localized `/[locale]/refund-policy` covering digital service scope (first-party EGP plans/add-ons only; 0% commission & zero escrow on P2P gear deals), instant digital activation + verify-first Verified Shop Badge rules, cancel-anytime & gentle-freeze preservation (listings/photos never auto-deleted), 7–14 business day refunds to original payment method via our licensed payment gateway partner for billing errors/duplicates/failed activations, Starter ↔ Pro switch rules, and Egyptian Consumer Protection Law No. 181 of 2018.
  - Expanded `/[locale]/privacy` (`payments` section confirming licensed PCI-DSS payment-gateway tokenization and zero raw card/CVV storage; Law No. 151 of 2020 rights) and `/[locale]/terms` (zero P2P escrow, optional EGP digital services, IP, Arab Republic of Egypt governing law, and notices), plus a unified support contact strip (`support@raketna.com`, `Cairo, Egypt`, `1–2 business days`) on every legal page.
  - Replaced hardcoded gateway-brand names (`Kashier`) and developer jargon (`merchant onboarding`, `webhook notification`) with vendor-neutral, customer-facing wording (`"licensed, PCI-DSS compliant Egyptian payment gateway"`, `"Online checkout launching soon"`, `"payment confirmation"`) until gateway approval and integration complete.
- **EGP Plans & Services page (`src/features/legal/plans-page.tsx`, `src/app/[locale]/plans/{page,loading}.tsx`)**:
  - Added localized `/[locale]/plans` presenting `Personal` (0 EGP, 5 listings), `Business Starter` (349 EGP/mo; 299 EGP Founder 6 mo, 40 listings), `Business Pro` (599 EGP/mo; 499 EGP Founder 6 mo, 100 listings), optional add-ons (Featured Boost `49 EGP / 3d · 99 EGP / 7d`, `+5` Extra Slots `79 EGP / 30d`, Verified Shop Badge `699 EGP / yr · 349 EGP Founder yr 1`), an honest `"Online checkout launching soon"` banner (no fake checkout buttons), and billing/PCI-DSS boundary notes.
- **Footer, About, Profile, Auth & Copy Revalidation (`src/components/layout/site-footer.tsx`, `src/app/[locale]/about/page.tsx`, `src/features/profile/profile-form.tsx`, `src/features/auth/auth-form.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`, `tests/e2e/foundation.spec.ts`)**:
  - Updated `SiteFooter` to link `/plans` and `/refund-policy`, replaced `Explore the demo` in footer navigation, and updated signoff to localized `© 2026 Raketna · Cairo, Egypt`.
  - Added `generateMetadata` and structured support details (`Raketna`, `support@raketna.com`, `Cairo, Egypt`, `1–2 business days`) + `/plans` and `/refund-policy` actions on `/about`, linked `/plans` in `ProfileForm` `businessUpgradeHint` and `/refund-policy` in `AuthForm` signup legal notice.
  - Revalidated all EN/AR copy to eliminate `Controlled Pilot` / `pilot team` / `pilot operator` / contradictory `"Raketna does not take payments"` wording while keeping `/demo` routes intact and `libheif-js` LGPL-3.0 notices unchanged.
- **Exact checks (after final code/copy edits)**:
  - EN/AR `messages/{en,ar}.json` parity & copy audit: **`1,251/1,251` matched**, `0` ICU top-level mismatches, `0` hardcoded gateway-name/jargon hits, and `0` residual pilot/payment-contradiction copy strings.
  - `npm run test:unit`: **`78/78` passed** (`0` failures).
  - `npm run check`: **passed** (`eslint` `0` errors/warnings, `next typegen && tsc --noEmit` clean, `next build --webpack` **`43/43` static pages** built including `/[locale]/plans` and `/[locale]/refund-policy`).
  - Playwright Chrome E2E (`CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`): **`24/24` passed** (`38.3s`) across desktop and mobile (`320px` EN/AR light/dark `0` overflow across `privacy`, `terms`, `refund-policy`, `plans`, and `about`).
  - Prior visual screenshot audit on `next start` (`127.0.0.1:3105`): **`6/6`** captures (`en-plans` 1440 light, `ar-plans` 390 dark, `en-refund-policy` 1440 light, `ar-privacy` 390 dark, `en-terms` 1440 light, `en-about` 1440 light) passed with `0` horizontal overflow and `0` console/page errors; inspected screenshots via `read_file`.
- **Limitations & next steps**:
  - Owner should confirm inbound email delivery on `support@raketna.com` (Resend receiving was previously noted as off for `auth.raketna.com`).
  - Changes are committed on local branch `feat/kashier-policies-and-copy` only; review and authorize fast-forward/merge to `main` and deployment to `https://raketna.com` before payment-gateway onboarding review.

## 1-step public seller opt-in, mobile nav name & borderless `/account/listings` launcher — 2026-12-06

- Branch: `feat/profile-onboarding-and-email-templates` → `main` (worktree `E:\projects\padelHub\.cache\latest-main-audit` on top of `d8ded73`; primary repo `E:\projects\padelHub` left untouched).
- **1-step public profile + WhatsApp opt-in during Create Profile (`src/features/profile/{actions,profile-form}.tsx`, `messages/{en,ar}.json`, `docs/PRODUCT_PLAN.md`)**:
  - Updated Create Profile consent copy (`createPublicContactConsent` & `privateDefault`) so users who provide a WhatsApp number and check the box go public immediately in one submit (`saveProfile()` calls `update_seller_profile` with `is_public: true` followed by `update_my_contact`), while profiles without consent/phone stay private by default.
  - Recorded the owner-approved `Personal`-only signup and 1-step public opt-in rules in `docs/PRODUCT_PLAN.md`.
- **Mobile bottom nav account label (`src/app/[locale]/layout.tsx`, `src/components/layout/mobile-bottom-nav.tsx`)**:
  - Updated `MobileBottomAccountTabServer()` and `MobileBottomAccountTab` so authenticated users with a profile see their `displayName` inside `<bdi>` instead of `"My profile"` on the mobile floating bottom bar.
- **Borderless image-first `/account/listings` launcher (`src/features/listings/index-page.tsx`, `src/app/globals.css`)**:
  - Removed `.seller-create-head` boilerplate text (`launcherHeading` / `launcherHint`) and `.seller-launcher-sub` copy, made `.seller-hero` and `.seller-create-card` borderless/transparent (preserving `.seller-profile-hero` and `.photo-manager-header`), and redesigned `.seller-launcher-card` to showcase the `3:4` category sprite artwork prominently with a frosted-glass bottom label pill and an unboxed top-left green `+` icon (`background: transparent; color: var(--status-new-text);`).
- **Exact checks**:
  - `npm run test:unit`: **`78/78` passed**.
  - EN/AR `messages/{en,ar}.json` key parity: **`1,144/1,144` matched** (`0` missing).
  - `npm run check`: **passed** (`0` lint errors/warnings, clean TypeScript, `39/39` routes built).
  - Playwright Chrome E2E (`CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`): **`24/24` passed** (`29.1s`) across desktop and mobile.
  - `git diff --check`: **passed**.
- **Next steps**:
  - Verify authenticated onboarding, mobile bottom nav display name, and live `/account/listings` visual layout on `https://raketna.com`.

## Egyptian WhatsApp normalization & red invalid-field highlighting — 2026-12-06

- Branch: `feat/profile-onboarding-and-email-templates` (worktree `E:\projects\padelHub\.cache\latest-main-audit` on top of `d8ded73`; primary repo `E:\projects\padelHub` left untouched; not pushed).
- **Egyptian WhatsApp phone normalization (`src/lib/validation/shared.ts`, `src/features/profile/validation.ts`, `src/features/listings/actions.ts`, `src/features/profile/profile-form.tsx`, `messages/{en,ar}.json`, `tests/unit/profile-and-auth.test.ts`)**:
  - Added `normalizeEgyptWhatsappInput()` converting `01[0125]XXXXXXXX`, `1[0125]XXXXXXXX`, `201[0125]XXXXXXXX`, `0020...`, spaced/dashed/dotted inputs, and Arabic-Indic (`٠-٩`) / Extended Arabic-Indic (`۰-۹`) digits into E.164 `+20...` while still rejecting invalid numbers via `whatsappE164Schema`.
  - Wired normalization into `parseContactFields()` (profile creation/update) and `enableSellerVisibilityFromEditor()`, updated WhatsApp placeholder to `010XXXXXXXX`, and updated `phoneHint` in EN and AR.
- **Noticeable red/danger invalid-field highlighting (`src/app/globals.css`, `src/features/profile/profile-form.tsx`)**:
  - Updated `.field-error` to `color: var(--status-danger-text)` and styled `[aria-invalid="true"]` (and `.account-form` `input`/`select`/`textarea`) with `border-color: var(--status-danger-text)`, tinted `--status-danger-bg` background, soft danger ring shadow, and danger focus-visible outline across Light and Dark themes.
  - Added `aria-invalid` and inline `.field-error` rendering to `#governorate_slug` in `ProfileForm`.
- **Exact checks**:
  - `npm run test:unit`: **`78/78` passed**.
  - EN/AR `messages/{en,ar}.json` key parity: **`1,143/1,143` matched** (`0` missing).
  - `npm run check`: **passed** (`0` lint errors/warnings, clean TypeScript, `39/39` routes built).
  - `git diff --check`: **passed**.
- **Next steps**:
  - Commit and push to `main` when authorized.

## Resend confirmation email button & Spam/Junk inbox reminders — 2026-12-06

- Branch: `feat/profile-onboarding-and-email-templates` → `main` (worktree `E:\projects\padelHub\.cache\latest-main-audit` on top of `08e4e93`; primary repo `E:\projects\padelHub` left untouched).
- **Resend confirmation flow (`src/features/auth/{types,validation,actions,auth-notice,auth-form}.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`, `tests/unit/profile-and-auth.test.ts`)**:
  - Added `resendConfirmationEmail(locale, email)` Server Action (`client.auth.resend({ type: 'signup', ... })`) with `parseResendConfirmationEmail()` and `mapResendConfirmationError()` (`rateLimited` on `429` / `over_email_send_rate_limit`).
  - Rendered the secondary **Resend confirmation email** control in `AuthForm` when `checkEmail` or `confirmFirst` is shown, with a 60-second client cooldown timer and localized success/error `AuthNotice` feedback (`confirmationResent` mapped to `'success'`).
  - Updated `checkEmail`, `confirmFirst`, and `resetEmailSent` copy in both EN and AR to remind users to check Spam/Junk folders.
- **Exact checks**:
  - `npm run test:unit`: **`78/78` passed**.
  - EN/AR `messages/{en,ar}.json` key parity: **`1,143/1,143` matched** (`0` missing).
  - `npm run check`: **passed** (`0` lint errors/warnings, clean TypeScript, `39/39` routes built).
  - Playwright Chrome E2E (`CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`): **`24/24` passed** across desktop and mobile.
  - `git diff --check`: **passed**.
- **Next steps**:
  - Verify live resend confirmation flow against a real unconfirmed inbox on `https://raketna.com`.

## Profile onboarding UX & Auth email templates refresh — 2026-12-06

- Branch: `feat/profile-onboarding-and-email-templates` → `main` (worktree `E:\projects\padelHub\.cache\latest-main-audit` off `origin/main` `9cf9528`; primary repo `E:\projects\padelHub` left untouched).
- **Personal-only signup, optional WhatsApp on Create Profile & onboarding declutter (`src/features/profile/{validation,actions,profile-form,profile-page}.tsx`, `messages/{en,ar}.json`, `src/app/globals.css`, `tests/unit/profile-and-auth.test.ts`)**:
  - Removed the self-serve `account_type` selector from both Create Profile and Edit Profile; `parseProfileMutation()` and `saveProfile()` now always assign `'individual'` on creation and preserve the server's `profile.account_type` on edits, with a localized `businessUpgradeHint` (`support@raketna.com`) shown to personal accounts.
  - Added an optional WhatsApp contact section (`whatsapp_e164` + `public_contact_consent` checkbox) inside Create Profile; `saveProfile()` validates contact fields upfront and calls `update_my_contact` right after `create_seller_profile` when provided.
  - Hid `AccountDeletionCard` (`#account-deletion`) when `!profile` unless a deletion request is already `pending`.
  - Removed the top header `Sign out` button while `!profile && !isPendingDeletion`, replacing it with a subtle muted footer (`wrongEmailSignOutPrompt` + `inline-signout-button`).
- **Email templates (`supabase/templates/{confirmation,recovery,password_changed}.html`)**:
  - Replaced the legacy `raketna.` CSS/inline-`<svg>`/`data:image/png;base64` header with an email-safe `role="presentation"` table layout featuring the hosted Direction B single-`R` logo (`https://raketna.com/brand/raketna-logo.png`, `114×32`, styled bold navy `#14234B` `alt="Raketna"` fallback when images are blocked) and right-aligned `راكتنا`.
  - Removed all `data:image/` URIs and inline `<svg>` tags, updated bilingual EN/AR copy (`raketna.com` + `support@raketna.com`), and preserved exact Supabase placeholders (`{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=signup` / `recovery`).
- **DNS deliverability check**:
  - Verified live DNS for `auth.raketna.com` (`send.auth.raketna.com` CNAME → `send.forge.rmta.net` SPF/MX, `resend._domainkey.auth.raketna.com` DKIM, `_dmarc.raketna.com` = `v=DMARC1; p=none;`); confirmed `raketna.com` root currently has no `MX` records.
- **Exact checks**:
  - `npm run test:unit`: **`78/78` passed**.
  - EN/AR `messages/{en,ar}.json` key parity: **`1,138/1,138` matched** (`0` missing).
  - `npm run check`: **passed** (`0` lint errors/warnings, clean TypeScript, `39/39` routes built).
  - Playwright Chrome E2E (`CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`): **`24/24` passed** across desktop and mobile.
- **Limitations & next steps**:
  - Docker-backed `tests/e2e/account.spec.ts` (`PADELHUB_AUTH_E2E=1`) was not run; note that `pending deletion hides profile creation for accounts without a profile` in `account.spec.ts` previously assumed `#account-deletion` rendered before profile creation.
  - Review changes locally on `feat/profile-onboarding-and-email-templates`, add `MX` / email forwarding on `raketna.com` for `support@raketna.com` + iCloud/Proofpoint reputation, and authorize commit/push to `main` when ready.

## Borderless hero/workflow, hidden founders slot & listing card pills/timestamps — 2026-12-06

- Branch: `fix/ux-audit-improvements` → `main` (worktree `E:\projects\padelHub\.cache\latest-main-audit` off `82ec3ea`; primary repo `E:\projects\padelHub` left untouched).
- **Borderless upper fold & workflow (`src/app/globals.css`)**:
  - Removed box backgrounds, drop shadows, and section dividers from `.site-header`, `.hero`, `.hero-highlights`, `.section-heading`, and `.step-card` (including mobile `.step-card` padding) so they blend seamlessly onto the canvas while keeping `Shop by category` untouched and preserving card elevation on `.listing-card` ("mockup samples").
  - Updated `.header-sell-link.button` to selective stroke styling (`border-color: var(--text); color: var(--text);`).
- **Hidden founders logo strip (`src/features/marketplace/marketplace-page.tsx`)**:
  - Added `<section id="founders-strip" hidden aria-hidden="true" />` directly below `<CategoryShowcase ... />` as a placeholder for future founder logos.
- **Listing card two-pill overlay & relative posted timestamps (`src/lib/format.ts`, `src/features/marketplace/demo-data.ts`, `listing-card.tsx`, `public-card.tsx`, `messages/en.json`, `messages/ar.json`)**:
  - Added pure `formatRelativeHoursAgo()` and `formatRelativeTime()` helpers in `src/lib/format.ts` using `Intl.RelativeTimeFormat(locale, { numeric: 'always' })`.
  - Shortened `market.sale` (`"For sale"` → `"Sale"` in EN; `"للبيع"` → `"بيع"` in AR) and added `buyer.postedAgo` (`"Posted {time}"` / `"نُشر {time}"`).
  - Added stacked `.card-photo-badges` (`.is-primary` condition pill + `.is-secondary` offer-type pill) in `.listing-visual` and `.card-posted-time` below the photo on both `ListingCard` (`demoListings` with `postedHoursAgo`: `3`, `48`, `168`) and `PublicCard` (`listing.published_at`).
- **Checks**:
  - `npm run test:unit`: `78/78` passed.
  - EN/AR message key parity: `1,136/1,136` matched (`0` missing).
  - `npm run check`: passed (`0` lint errors/warnings, `39/39` routes built).
  - Playwright Chrome E2E (`foundation.spec.ts`, `preferences.spec.ts`, `shoe-search.spec.ts` desktop + mobile): `24/24` passed.
- **Next steps**:
  - Populate `#founders-strip` when founder logos are ready.

## Category Showcase blend, minimalistic Search Bar & Filter Sheet — 2026-12-06

- Branch: `fix/ux-audit-improvements` → `main` (worktree `E:\projects\padelHub\.cache\latest-main-audit` off `9b9d49b`; primary repo `E:\projects\padelHub` left untouched).
- **Category Showcase polish (`src/features/marketplace/category-showcase.tsx`, `category-showcase.module.css`)**:
  - Blended resting category surfaces directly with `--canvas` (`background: transparent; border: 1px solid transparent;`), removed the bottom `ArrowUpRight` icon, and centered each category label over the bottom of its artwork inside a frosted-glass pill (`backdrop-filter: blur(12px) saturate(140%)`) with smooth desktop hover lift and solid `--accent` selected fill.
- **Minimalistic Search Bar, Slide-Over Filter Sheet & Custom Sort Popover (`package.json`, `package-lock.json`, `src/components/ui/sheet.tsx`, `src/features/marketplace/{search-controls,search-panel}.tsx`, `messages/{en,ar}.json`, `src/app/globals.css`, `tests/e2e/foundation.spec.ts`)**:
  - Installed `@radix-ui/react-dialog` and added a reusable Tailwind v4 + shadcn `Sheet` primitive (`src/components/ui/sheet.tsx`) with RTL-safe logical slide-over positioning on desktop (`sm:end-0`) and a bottom sheet on mobile.
  - Replaced the inline `<details>` dropdown grid with a single elevated borderless search bar (`#marketplace-search`) featuring a clearable input, a custom borderless `Sort` popover (`aria-haspopup="listbox"`, visible on both desktop and mobile), a `ghost` `Filters` trigger with active count pill, and a single solid `Search` CTA, plus removable tonal active filter chips (`×`) below the bar.
  - Built the slide-over filter sheet with tonal borderless controls: 1-tap Category/Condition/Offer pills, `Min`/`Max` EGP inputs, category-aware EU Shoe Size (`shoes` only) and Offer pills (hidden on non-racket categories), dynamically category-filtered Brand + Governorate selects, `Sort by`, and a sticky `Clear filters` / `Apply filters` footer.
- Exact checks:
  - `npm run test:unit`: **`78/78` passed**.
  - EN/AR `messages/{en,ar}.json` key parity: **`1,135/1,135` matched** (`0` missing).
  - `npm run check`: **passed** (`0` lint errors/warnings, clean TypeScript, `39/39` routes built).
  - Playwright Chrome E2E (`CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`): **`24/24` passed** across desktop and mobile.
  - `git diff --check`: **passed**.
- Limitations & next steps:
  - Live Supabase authenticated/real-listing flows and physical mobile devices were not tested in this pass; `noindex` and seeding 15–30 real listings remain pre-launch gates.

## UX, discovery, navigation, listing-detail polish & hybrid Tailwind v4 + shadcn/ui foundation — 2026-12-06

- Branch: `fix/ux-audit-improvements` → `main` (isolated worktree `E:\projects\padelHub\.cache\latest-main-audit` branched from `origin/main` at `dfeec81`; primary repo `E:\projects\padelHub` left untouched).
- **Discovery & category-aware filters (`src/features/marketplace/marketplace-page.tsx`, `search-panel.tsx`)**:
  - Restored `SearchPanel` between `HeroSection` and `CategoryShowcase` on both `/` and `/demo`, added `#marketplace-search` / `#marketplace-search-input`, kept `<details className="filters">` collapsed by default, and scoped EU shoe size (`size`) to `shoes` / active `size` and `offer` (`sale`/`swap`/`both`) to `""` / `rackets` / active `offer`.
- **Navigation, guest sign-in label & mobile bottom bar (`src/features/profile/server.ts`, `src/components/layout/{site-header,site-nav-link,mobile-bottom-nav}.tsx`, `src/app/[locale]/layout.tsx`)**:
  - Added `fetchViewerHeaderState()` (preserving zero Supabase calls for anonymous visitors without `sb-*-auth-token` cookies); `SiteHeader` now shows `Sign in` / `تسجيل الدخول` (`/auth/signin`) for guests while keeping `My profile` for authenticated users without a profile and `displayName` once created; updated logo `aria-label` to `Raketna – home` / `راكتنا — الرئيسية`.
  - Added `SiteNavLink` active-route indicator (`aria-current="page"` + `.is-active`) and `MobileBottomNav` (`Home`, `Search`, `Sell`, `Account`/`Sign in` with only the account tab streamed inside `<Suspense>`, hidden on `/equipment/*` and `/demo/equipment/*` so it never collides with `MobileContactBar`).
- **Demo banner, listing-detail back/share/date, About & Footer (`src/app/[locale]/demo/layout.tsx`, `src/features/marketplace/{detail-back-link,share-listing-button,public-detail}.tsx`, `src/app/[locale]/about/page.tsx`, `src/components/layout/site-footer.tsx`, `messages/{en,ar}.json`, `src/app/globals.css`)**:
  - Added persistent `.demo-banner` on `/demo/*` with a link back to `/`.
  - Added history-preserving `DetailBackLink` (uses `router.back()` when coming from `/` or `/demo`), `ShareListingButton` (`navigator.share` + clipboard fallback), and `published_at` display on `PublicDetail`.
  - Aligned `/about` `<h1>` with `How Raketna works` / `إزاي راكتنا بتشتغل؟`, added `#safety-tips` and `#support` (`mailto:support@raketna.com`), separated footer links from `.footer-legal-row` + signoff, unified `gear` / `Sell gear` English wording, removed unbacked `"from players and shops"` hero copy, and smoothed `marketing.faq.q4` into Egyptian Arabic.
- **Hybrid Tailwind v4 + shadcn/ui foundation (`components.json`, `package.json`, `package-lock.json`, `src/lib/utils.ts`, `src/components/ui/button.tsx`, `src/app/globals.css`, `docs/ARCHITECTURE.md`)**:
  - Installed `clsx`, `tailwind-merge`, and `class-variance-authority`, added `cn()` and `Button` (`buttonVariants` with `44px` default touch height), configured `@custom-variant dark` for `[data-theme="dark"]`, mapped shadcn semantic tokens in `@theme inline` to existing Electric Cobalt variables, and wrapped bare-element resets in `@layer base` with zero cascade regressions.
- Exact checks:
  - `npm run test:unit`: **`78/78` passed**.
  - EN/AR `messages/{en,ar}.json` key parity: **`1,128/1,128` matched** (`0` missing).
  - `npm run check`: **passed** (`0` lint errors/warnings, clean TypeScript, `39/39` routes built).
  - Playwright Chrome E2E (`CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`): **`24/24` passed** across desktop and mobile.
  - `git diff --check`: **passed**.
- Limitations & next steps:
  - Live Supabase authenticated/real-listing flows, physical mobile devices, and screen readers were not run in this pass, and `noindex` + seeding 15–30 real listings remain pre-launch gates.
  - Next: build new interactive overlays (filter sheet/drawer, dialogs, future Business billing UI) using Tailwind v4 + shadcn/ui primitives under `src/components/ui/`.

## Direction B single-R Raketna logo & bilingual OG banners PR — 2026-12-04

- Branch: `feat/direction-b-logo-and-og-banners` (clean worktree from `origin/main` at `b6e0736`, leaving primary repo `E:\projects\padelHub` untouched).
- Replaced the legacy double-`R` (`R raketna.`) mark with the finalized **Direction B (Rebound `R`) single-`R` `Raketna`** identity matched to live `raketna.com` tokens (`#14234B` + `#2455D6` light; `#F3F6FF` + `#94B0FF` dark/on-cobalt):
  - Updated `src/components/layout/brand-logo.tsx` (`viewBox="0 0 114 32"` horizontal and `64×64` icon with theme-aware `.brand-wordmark` / `.brand-monogram` fills), `src/features/profile/qr-card.ts` (top QR card lockup), `src/app/globals.css` (`.brand-logo-tone-light .brand-monogram` luminous cobalt `#94b0ff`), `public/brand/{raketna-logo.svg,raketna-logo-light.svg,raketna-icon.svg,raketna-logo.png,raketna-avatar-512.png}`, `public/apple-touch-icon.png`, `src/app/apple-icon.png`, and `src/app/icon.svg`.
  - Added bilingual `1200×630` Open Graph / WhatsApp link preview banners `public/images/og/raketna-og-en.jpg` (`120 KB`) and `public/images/og/raketna-og-ar.jpg` (`125 KB`) featuring the Nox AT10 Luxury Genius 18K on `#0E1629` midnight-navy slate, and wired `metadataBase`, `openGraph.images`, and `twitter` (`summary_large_image`) in `src/app/[locale]/layout.tsx`.
- Exact checks:
  - `npm run test:unit`: **`78/78` passed**.
  - `npm run check`: **passed** (`0` lint errors/warnings, clean TypeScript, `39/39` routes built, zero `metadataBase` warnings).
  - `git diff --check`: **passed**.
  - Local `origin/main` dev preview (`http://localhost:3000/en` & `/ar`): visually verified Light mode (`#14234B` + `#2455D6`), Dark mode (`#F3F6FF` + `#94B0FF`), 4-category showcase, and `<meta property="og:image">` resolution.
- Next: review Vercel Preview & GitHub Actions checks on the PR, then merge onto `main` when ready (`src/app/favicon.ico` can be regenerated separately if desired).

## App-wide live loading skeletons, card photo placeholders & tap feedback — 2026-12-02

- Branch: `feat/profile-likes-and-category-basics` (worktree `E:\projects\padelHub\.cache\profile-and-editor-updates` rebased onto `main` at `9be4485`; primary repo `E:\projects\padelHub` left untouched).
- **Batch 1 — Buyer-facing responsiveness (`src/features/marketplace/listing-card-photo.tsx`, `public-card.tsx`, `src/components/navigation/navigation-link.tsx`, `category-showcase.module.css`, `src/app/globals.css`)**:
  - Added `ListingCardPhoto` leaf client component inside `PublicCard` so every live listing card on `/` and `/@username` shows a pulsing `SkeletonPhotoIcon` inside its `4:3` frame until `onLoad` or cached `img.complete`, then fades the photo in (`0.2s`, instant under `prefers-reduced-motion`).
  - Extended `NavigationLink`'s `useLinkStatus()` indicator to also emit a hidden `[data-link-pending]` marker while navigation is pending, powering zero-JS `:has([data-link-pending])` cobalt border/ring + gentle pulse feedback on tapped `.listing-card`s and `CategoryShowcase` cards without breaking real HTTP `404` on `/equipment/[id]` or `/@username`.
- **Batch 2 — Seller-facing route skeletons (`src/components/ui/route-skeletons.tsx`, `src/app/[locale]/account/{,listings/,listings/[id]/,photos/}loading.tsx`)**:
  - Replaced the generic centered spinner across `/account`, `/account/listings`, `/account/listings/[id]`, and `/account/photos` with layout-matched pulsing skeletons (`AccountProfileSkeleton`, `AccountListingsSkeleton`, `ListingEditorSkeleton`, `AccountPhotosSkeleton`) using Raketna's semantic tokens, `SkeletonPhotoIcon`, and a compact localized `role="status"` pill.
- **Batch 3 — Auth, Editorial & Admin polish (`src/app/[locale]/{auth,about,privacy,terms,admin}/loading.tsx`, `src/app/globals.css`)**:
  - Replaced generic spinners on `/auth/*`, `/about`, `/privacy`, `/terms`, and `/admin/*` with `AuthCardSkeleton`, `EditorialSkeleton`, and `AdminWorkspaceSkeleton` (4 pulsing KPI cards + 5 table-row skeletons), and upgraded `.admin-skeleton-card` to use `@keyframes skeleton-pulse` (disabled under `prefers-reduced-motion: reduce`).
- **Exact checks**:
  - `npm run test:unit`: **`78/78` passed**.
  - `npm run check`: **passed** (`eslint .` `0` errors/`0` warnings, `next typegen && tsc --noEmit` clean, `next build --webpack` `39/39` routes).
  - `PLAYWRIGHT_CHANNEL=chrome npm run test:loading`: **`15/15` passed** (`0` page errors).
  - `PLAYWRIGHT_CHANNEL=chrome node scripts/test-page-loading.mjs`: **`14/14` passed** across EN/AR × Light/Dark × `390`/`768`/`1440px` (account redirect, signin/signup skeletons, direct signin streaming, interrupted navigation, reduced-motion static ring, `0` overflow, `0` page errors); visually inspected EN Light (`1440px`) and AR Dark (`390px`) screenshots in `.cache/page-loading/`.
  - `CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`: **`24/24` passed** (desktop + mobile).
- **Limitations & next steps**:
  - Real-device Safari and screen-reader checks remain manual.

## README refresh with Goals section — 2026-12-02

- Updated `README.md` on clean `main` (`2b3cc63`) from the early local-demo-only placeholder to reflect the current Raketna (`https://raketna.com`) implementation (bilingual EN/AR RTL, 4 categories including Accessories & exact EU shoe-size search, `/@username` storefronts with profile likes & branded QR cards, express single-sheet listing editor with inline photo uploads & confirmed deletion, pulsing photo-icon skeletons, direct WhatsApp handoff, privacy-safe analytics, and TOTP MFA admin moderation), product boundaries, tech stack, local development/verification commands, canonical documentation links, and a new **Goals** section at the end. Preserved `E:\projects\padelHub`'s pre-existing working-tree files untouched.
- Exact checks:
  - `git diff --check` in `.cache/readme-main`: **passed**.
  - Documentation-only change (`README.md`, `docs/PROGRESS.md`); application code, routes, migrations, and dependencies unchanged from `2b3cc63`.

## Pulsing photo-icon skeletons for marketplace grid & product detail gallery — 2026-12-02

- Branch: `feat/profile-likes-and-category-basics` (worktree `E:\projects\padelHub\.cache\profile-and-editor-updates` off `main` at `4ae2f0b`; primary repo `E:\projects\padelHub` left untouched; not pushed or deployed).
- **Changes (`src/components/ui/skeleton-photo-icon.tsx`, `src/features/marketplace/product-grid-skeleton.tsx`, `src/features/marketplace/product-gallery.tsx`, `src/app/globals.css`, `docs/DESIGN_SPEC.md`)**:
  - Added shared `SkeletonPhotoIcon` SVG (`aria-hidden="true"`, `var(--muted)` at subtle `0.36` opacity) inspired by `uiverse.io/bundui/fat-jellyfish-70` and adapted to Raketna's semantic Light/Dark tokens (`--surface`, `--surface-soft`, `--border`, `--radius-card`, `--radius-pill`).
  - Upgraded `ProductGridSkeleton` (pure Server Component) with the centered photo icon inside the `4:3` `.product-skeleton-image`, pill-rounded `.product-skeleton-line` bars (tag, title, subtitle, price, 2-column footer), and a gentle GPU-composited `opacity` pulse (`@keyframes skeleton-pulse`) while preserving `role="group"`, `aria-busy="true"`, `aria-hidden="true"` on shapes, and localized `role="status"`.
  - Added the matching pulsing `SkeletonPhotoIcon` overlay inside `ProductGallery`'s `4:3` `.gallery-stage` (`aria-busy` while loading) and subtle loading pulse on `.gallery-thumb` while protected `/api/media/...` photos load (clearing on `onLoad` or cached `img.complete` and keeping prev/next/counter controls above the overlay). Intentionally did **not** add a top-level `src/app/[locale]/equipment/[id]/loading.tsx` so direct HTTP `GET /equipment/[id]` requests for missing/hidden listings continue returning real HTTP `404` per `docs/DESIGN_SPEC.md`.
  - Disabled `@keyframes skeleton-pulse` and gallery image opacity transitions under `@media (prefers-reduced-motion: reduce)`.
- **Exact checks**:
  - `npm run test:unit`: **`78/78` passed**.
  - `npm run check`: **passed** (`eslint .` `0` errors/`0` warnings, `next typegen && tsc --noEmit` clean, `next build --webpack` `39/39` routes).
  - `PLAYWRIGHT_CHANNEL=chrome npm run test:loading`: **`15/15` passed** across EN/AR × light/dark × `390`/`768`/`1440px`, empty/error transitions, and category navigation (`0` page errors).
  - Product detail gallery skeleton & HTTP 404 verification (Playwright + synthetic loopback backend): **passed** across EN/AR × light/dark × `390`/`1440px` (`gallery-skeleton-overlay` visible while `/api/media/**` pending, clears cleanly on load, `aria-busy` toggles `true → false`, `0` horizontal overflow, `0` page errors, real HTTP `404` preserved for unknown listing UUID).
  - `CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`: **`24/24` passed** across desktop and mobile.
  - Visually inspected desktop (`1440px`) and mobile (`390px`) EN light & AR dark screenshots of both the marketplace grid skeleton and product detail gallery skeleton in `.cache/skeletons/`.
- **Limitations & next steps**:
  - Local changes only; not committed, pushed, or deployed yet. Real-device Safari and screen-reader checks remain manual. Next: commit and push to `main` / deploy on owner authorization.

## Profile likes (`035`), summarized `/account` with unified edit, and category-matched `Equipment basics` (`036`) — 2026-12-02

- Branch: `feat/profile-likes-and-category-basics` (branched from `main` at `fbb4fc2` in isolated worktree `E:\projects\padelHub\.cache\profile-and-editor-updates` while leaving `E:\projects\padelHub`'s pre-existing working-tree files untouched; not pushed or applied to hosted databases pending owner authorization).
- **Database (`supabase/migrations/20261202113122_profile_likes.sql`, `supabase/migrations/20261202113221_category_curated_brands.sql`, `supabase/tests/{foundation,profile-likes,category-curated-brands}.test.sql`)**:
  - **Profile likes (`035`)**: Added cached `likes_count` on `public.seller_profiles` (never bumping `seller_profiles.version`, avoiding spurious `PT409` conflicts on concurrent profile edits/moderation), created `public.profile_likes (profile_user_id, liker_user_id, created_at)` (`ENABLE` + `FORCE ROW LEVEL SECURITY`, zero direct client grants, self-like check, FK index on `liker_user_id`, immutable row guard), added hosted-safe capability roles `padelhub_like_writer` and `padelhub_like_counter` (`NOLOGIN NOINHERIT NOBYPASSRLS`, zero `auth` schema `USAGE`) keeping `likes_count` in exact sync across both `public.toggle_profile_like(p_public_id)` (`READ COMMITTED`, `verified_profile_caller()`, `require_mutable_account()`, advisory lock + `30/min` rate limit) and `auth.users` cascade deletions, and extended `get_my_profile_bundle()` (`likes_count`) + `get_public_profile()` (`likes_count`, `viewer_has_liked`, `is_own_profile` via fail-closed `private.active_viewer_uid()`, performing `0` extra queries for anonymous visitors).
  - **Category-matched curated brands (`036`)**: Added `supports_shoes` and `supports_accessories` flags to `public.curated_brands`, seeded court-shoe brands (`asics`, `joma`, `mizuno`, `nike`), preserved `other` (`is_other = true`, `sort_order = 99`) across all four categories (`rackets`, `balls`, `shoes`, `accessories`), and added a `pg_restore`-safe deferred constraint trigger `private.check_brand_category()` owned by `padelhub_listing_guard` enforcing category-brand alignment on published/submitted listings while keeping `draft`/`rejected`/`archived`/`removed` flexible.
- **Application & UX (`src/features/profile/{types,validation,server,actions,like-profile-button,public-page,profile-form}.tsx`, `src/lib/domain/equipment.ts`, `src/features/listings/{validation,listing-form}.tsx`, `src/features/marketplace/search-panel.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`)**:
  - **Public profile likes (`LikeProfileButton` on `/[locale]/@[username]`)**: Anonymous visitors see a `44px` `Like` link to `/auth/signin` + tabular count with `0` auth calls; signed-in visitors get an optimistic `aria-pressed` Like/Unlike toggle backed by `toggleProfileLike`; profile owners viewing their own `/@username` see a read-only likes pill.
  - **Summarized `/account` + collapsible unified `Edit profile details` (`ProfileForm`)**: Existing accounts default to a compact `.profile-summary-card` (display name, governorate/district, tabular likes count, optional favorite racket & bio, and Storefront + WhatsApp readiness pills) plus collapsible `Public vs. private information`. Clicking `Edit profile details` expands one unified `<form>` (`intent="save"`) combining Profile Details, Public Visibility, and the visually distinct WhatsApp number + public-contact consent box, validating both up front, coordinating `update_seller_profile` + `update_my_contact` with optimistic `version` / `contact_version` checks, and collapsing back to the summary card automatically on clean save.
  - **Category-matched `Equipment basics` & clean `Condition` card (`ListingForm`, `equipment.ts`, `SearchPanel`)**: Filtered curated brand dropdowns per category while preserving `Other` (`brand_custom`) at the end of every category (`RACKET_BRANDS`, `BALL_BRANDS`, `SHOE_BRANDS`, `ACCESSORY_BRANDS`, automatically clearing incompatible brands on draft category switch); moved `shoe_size_eu` (with crisp-contrast quick EU size chips and `· EU {size}` auto-title) into **Padel shoe basics**, `balls_quantity_packaging` + `balls_availability_note` into **Ball pack basics**, `accessoriesCategoryHint` into **Accessory basics**, and collapsible optional `Racket specifications` into **Racket basics**; aligned `basics` vs. `condition` checklist readiness; and removed the preset quick-comment wear chips from **Condition** so Section 2 is strictly `New` / `Used` + plain disclosure textarea when `Used`.
- **Exact checks**:
  - `npm run test:unit`: **`78/78` passed** (including unified `save` profile mutation, profile likes DTO/error mapping, and category-curated brand / `Other` preservation tests).
  - Paired EN/AR ICU keys: **`1,113/1,113` (`match: true`, `0` missing)**.
  - `npm run check`: **passed** (`eslint .` `0` errors/`0` warnings, `next typegen && tsc --noEmit` clean, `next build --webpack` `39/39` routes).
  - `PLAYWRIGHT_CHANNEL=chrome node scripts/test-streamlined-editor.mjs`: **passed** across desktop (`1440×900`), mobile (`390×844`), and narrow (`320×780`) EN & AR light/dark (anonymous vs. signed-in vs. owner profile likes on `/@ali_court` & `/@omar_padel`, summarized `/account` -> unified `Edit profile details` + WhatsApp save -> auto-collapse, category-adaptive basics across `shoes`/`balls`/`accessories`/`rackets` with `Other` preserved, absence of Condition quick-chips, and confirmed listing deletion; `0` page errors, `0` horizontal overflow); visually inspected all rendered desktop/mobile EN & AR screenshots (and fixed `.editor-quick-chip.is-selected` mid-transition light-mode contrast).
  - `CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`: **`24/24` passed** across desktop and mobile (`Pixel 7`).
  - `PLAYWRIGHT_CHANNEL=chrome npm run test:loading`: **`15/15` passed** (`0` page errors).
- **Blocked / pending checks & next steps**:
  - Local Docker engine was stopped (`DOCKER_STOPPED`), so local scratch-DB `npm run test:db` (`profile-likes.test.sql` + `category-curated-brands.test.sql` + updated `foundation.test.sql` `24` tables) and Docker-backed `account.spec.ts` / `seller-experience.spec.ts` were not executed locally in this session.
  - Next: On owner authorization, apply forward migrations `20261202113122_profile_likes.sql` and `20261202113221_category_curated_brands.sql` to `padelhub-staging` and `padelhub-prod` (verifying `supabase db advisors --level error`), merge `feat/profile-likes-and-category-basics` to `main`, push to `origin/main`, and verify live on `https://raketna.com`.

## Confirmed seller listing deletion & unified single-card inline photo uploader (`034`) — 2026-12-02

- Branch: `feat/delete-listing-and-unified-photos` (branched from `origin/main` at `410fd13` in isolated worktree `E:\projects\padelHub\.cache\express-listing-flow` while leaving `E:\projects\padelHub`'s pre-existing working-tree files untouched; not pushed or applied to hosted databases pending owner authorization).
- **Database (`supabase/migrations/20261202051654_seller_delete_listing.sql`, `supabase/tests/seller-delete-listing.test.sql`)**:
  - Added nullable `seller_deleted_at timestamptz` + partial index `listings_seller_active_idx` on `public.listings`, granted `update(seller_deleted_at)` to `padelhub_listing_writer`, and added `public.delete_listing(p_listing_id uuid, p_expected_version integer)` (enforcing `verified_profile_caller()`, `require_mutable_account()`, `PT409` optimistic locking, blocking admin-`removed` listings, transitioning non-draft/non-rejected statuses to `'archived'` so deleted items never consume active/pending seller capacity or serve publicly, and recording `'listing.delete'` in `private.audit_logs` while preserving all attached `listing_media` / `media_assets` / Storage files and `private.abuse_reports`).
  - Filtered `seller_deleted_at is null` across owner read/mutation RPCs (`get_my_listing`, `get_my_listings`, `get_my_photo_drafts`, `update_listing_draft`, `submit_listing`, `withdraw_listing`, `change_listing_status`, `detach_listing_photo`, `save_listing_photo`).
- **Application & UX (`src/lib/domain/equipment.ts`, `src/features/listings/{types,server,actions,index-page,editor-page,listing-form,seller-listings-board}.tsx`, `src/features/photos/photo-form.tsx`, `src/features/profile/profile-page.tsx`, `src/features/admin/validation.ts`, `src/app/globals.css`, `messages/{en,ar}.json`, `docs/DESIGN_SPEC.md`)**:
  - **Replaced `Withdraw` with inline-confirmed `Delete listing`**: Added `isListingDeletable`, `deleteOwnerListing`, `'delete'` intent in `saveListing` (redirecting to `/account/listings?deleted=1`) and `runDashboardListingAction` (removing the card immediately from client state), inline 2-step `[Confirm delete] [Cancel]` accidental-tap protection across seller cards and the editor, and Admin A `'listing.delete'` audit label (`listingDeleted`).
  - **Unified Single-Card 4-Slot Photo Uploader + Per-Slot Progress + Zero-Cost Toast**: Eliminated the duplicate bottom/sidebar `Product photos` card on editable listings, removed redundant `Equipment photos` / `Manage photos` links across `/account`, `/account/listings`, and `/account/listings/[id]`, and merged the embedded `PhotoForm` into **one single `.photo-unified-card`** that shows instant local previews, per-slot status pills + live per-slot progress bars (`.photo-slot-progress-bar`) directly inside the `2×2` mobile / `4`-across desktop slots, auto-uploads immediately on file selection, and displays a zero-dependency GPU-composited (`transform`/`opacity`) bottom toast pill (`.photo-upload-toast`) when uploads complete (`prefers-reduced-motion` safe). Standalone `/account/photos` remains preserved.
- **Exact checks**:
  - `npm run test:unit`: **`77/77` passed** (including `delete` intent header parsing, `isListingDeletable` / `isListingArchivable` rules, and Admin A `listing.delete` translation mapping).
  - `npm run check`: **passed** (`eslint .` `0` errors/`0` warnings, `next typegen && tsc --noEmit` clean, `next build --webpack` `39/39` routes); paired EN/AR ICU keys **`1,088/1,088` (`match: true`)**.
  - `PLAYWRIGHT_CHANNEL=chrome node scripts/test-streamlined-editor.mjs`: **passed** across desktop (`1440px`), mobile (`390px`), and narrow (`320px`) EN & AR light/dark (single unified photo card with `0` duplicate photo sections/links, auto-upload with visible per-slot `.photo-slot-progress-bar` + `.photo-upload-toast` confirmation, live `5/5` checklist readiness, 1-tap `Submit for approval`, absence of `Withdraw`, and inline-confirmed `Delete listing` -> `/en/account/listings?deleted=1`; `0` page errors, `0` horizontal overflow); visually inspected mid-upload and completed EN/AR mobile screenshots.
  - `PLAYWRIGHT_CHANNEL=chrome npm run test:loading`: **`15/15` passed** (`0` page errors).
  - `CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`: **`24/24` passed** across desktop and mobile (`Pixel 7`).
- **Blocked / pending checks & next steps**:
  - Local Docker engine was stopped (`DOCKER_EXIT=1`), so local scratch-DB `npm run test:db` (`seller-delete-listing.test.sql`) and local Supabase Docker E2E did not run locally in this session.
  - Next: On owner authorization, apply forward migration `20261202051654_seller_delete_listing.sql` to `padelhub-staging` + `padelhub-prod` (verifying `supabase db advisors --level error`), merge `feat/delete-listing-and-unified-photos` into `main`, push to `origin/main`, and verify live on `https://raketna.com`.

## 4-card compact rectangle category launcher & Express Single-Sheet listing editor — 2026-12-01

- Branch: `feat/express-listing-flow` (branched from `main` at `3b3aa22` in isolated worktree `E:\projects\padelHub\.cache\express-listing-flow` while leaving `E:\projects\padelHub`'s pre-existing working-tree files untouched; zero database migrations required; not pushed or deployed pending owner authorization).
- **Selected UX direction**: Following interactive side-by-side HTML mockups (`listing_flow_mockups.html` + `category_launcher_comparison.html`), Ziad selected the **4-Card Compact Horizontal Rectangle `+` Category Launcher** on `/account/listings` paired with the **Express Single-Sheet Streamlined Listing Editor** (`Design A`), fitting every `public.listings` constraint (`033`), `3–4` photo rule, `PT409` optimistic lock, and RLS/ownership check with zero schema changes.
- **Changes (`src/features/listings/{index-page.tsx,listing-form.tsx,actions.ts,validation.ts,types.ts}`, `src/features/photos/photo-form.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`, `tests/unit/listings-validation.test.ts`, `tests/e2e/{seller-experience,account}.spec.ts`, `scripts/test-streamlined-editor.mjs`, `docs/DESIGN_SPEC.md`)**:
  - **4-Card Compact Rectangle `+` Launcher (`index-page.tsx`, `globals.css`)**: Replaced `<select id="category">` + `Create listing` button with 4 `<button type="submit" name="category" value={category}>` cards (`rackets`, `balls`, `shoes`, `accessories`) displaying a cobalt `+` badge, localized title + 1-line subtitle, and static resting-frame cutout artwork from cached `public/images/category-preview/{racket,balls,shoes,bags}.webp` (`4` across on desktop, `2×2` compact vertical cards on `<= 700px` mobile so English and Arabic titles never wrap mid-word).
  - **Photo-First Inline 4-Slot Uploader (`photo-form.tsx`, `listing-form.tsx`)**: Embedded `<PhotoForm embedded ... />` above `<form className="account-form editor-form">` on editable listings (`draft` and `rejected`) with live `{ version, media_ids }` synchronization (`effectiveVersion`, `effectiveMediaIds`) so uploading/replacing/detaching photos never resets unsaved form text or triggers stale-version `PT409` conflicts, interactive empty photo slots (`button.photo-empty-slot.is-interactive`), and coordinated `clearBannerToken` status clearing; standalone `/account/photos` remains preserved.
  - **1-Tap Atomic Save & Submit + Draft Category Switch (`actions.ts`, `validation.ts`, `types.ts`)**: Added `allowCategoryChange` (`listing.status === 'draft'`) to `buildListingDraftPatch` and `getListingFieldErrors` (clearing foreign category-specific fields on switch while blocking category changes once non-draft), added `isDraftPatchUnchanged`, and upgraded `saveListing` (`intent === 'submit'`) to atomically validate and save unsaved draft edits (`saveOwnerListingDraft`) before calling `submitOrWithdrawOwnerListing` (`submit_listing`) in a single click.
  - **Smart Boilerplate Reducers & Inline First-Time Seller Consent (`listing-form.tsx`, `actions.ts`)**: Added 4-pill Draft Category Switcher, Smart Auto-Title from `Brand + Model` (DOM event delegation with zero render-time ref closures), 1-tap `Condition` (`New` / `Used`) and `Offer type` (`Sale` / `Swap` / `Sale or swap`) segmented radio pills, 1-tap racket wear quick-chips (`+ No frame cracks or repairs`, etc.), 1-tap EU shoe size quick-chips (`38`–`45`), pre-filled Pickup Location from `profile.governorate_slug` + `profile.district_text` collapsed into a 1-line `From your profile` summary with `Change`, live client-side `Before you send for review` checklist updates (`syncLiveReadiness`), and inline `enableSellerVisibilityFromEditor` (`update_seller_profile` + `update_my_contact` with explicit checkbox consent and `whatsappE164Schema`) for private first-time sellers.
- **Exact checks**:
  - `npm run test:unit`: **`77/77` passed** (including new unit tests for draft category switching, foreign-field clearing, non-draft category lock, and `isDraftPatchUnchanged`).
  - `npm run check`: **passed** (`eslint .` `0` errors/`0` warnings, `next typegen && tsc --noEmit` clean, `next build --webpack` `39/39` routes); paired EN/AR ICU keys **`1,077/1,077` (`match: true`)**.
  - `PLAYWRIGHT_CHANNEL=chrome node scripts/test-streamlined-editor.mjs`: **passed** across desktop (`1440×900`), mobile (`390×844`), and narrow (`320×780`) EN & AR light/dark (4-card `+` launcher -> editor navigation, embedded 4-slot photo uploader, profile location pre-fill, draft category switcher, `Brand + Model` auto-title, `Used` wear quick-chips, `New` zero-disclosure hint, live `5/5` checklist ticks, and 1-tap atomic `Submit for approval`; `0` page errors, `0` horizontal overflow); visually inspected all 5 desktop/mobile EN & AR screenshots.
  - `PLAYWRIGHT_CHANNEL=chrome npm run test:loading`: **`15/15` passed** (`0` page errors).
  - `CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`: **`24/24` passed** across desktop and mobile (`Pixel 7`).
- **Blocked / pending checks & next steps**:
  - Local Docker engine was stopped (`DOCKER_EXIT=1`), so local Supabase Docker auth-gated E2E (`PADELHUB_AUTH_E2E=1` on `seller-experience.spec.ts` / `account.spec.ts`) did not run against a local scratch DB in this session (`seller-experience.spec.ts` and `account.spec.ts` selectors were updated in lockstep with the new launcher and segmented pills).
  - Next: On owner authorization, fast-forward/merge `feat/express-listing-flow` to `main`, push to `origin/main`, and verify live on `https://raketna.com`.

## Streamlined seller listing editor & optional fields (`033`) — 2026-12-01

- Branch: `feat/streamline-listing-editor` (branched from `origin/main` at `073e4fc` in an isolated worktree while leaving `E:\projects\padelHub`'s pre-existing working-tree files untouched; not pushed or applied to hosted databases pending owner authorization).
- **Database (`supabase/migrations/20261201071158_streamlined_listing_fields.sql`, `supabase/tests/streamlined-listing-fields.test.sql`)**:
  - Set `alter table public.listings alter column offer_type set default 'sale'` (requiring zero new `padelhub_listing_writer` column grants) and updated `listing_complete` so `description` is optional (`description is null or char_length(btrim(description)) >= 1`), `condition_disclosure` (`>= 3` chars) is required only when `condition = 'used'` (`condition = 'new'` requires zero wear/damage disclosures), and separate `racket_damage_repair_disclosure` is no longer required on rackets while preserving legacy values safely.
- **Application, Public Detail & UX (`src/features/listings/{listing-form.tsx,validation.ts}`, `src/features/marketplace/{public-detail.tsx,search.ts,types.ts}`, `src/app/globals.css`, `messages/{en,ar}.json`, `docs/DESIGN_SPEC.md`)**:
  - Marked `Description` as **Optional** (`rows: 3`) in `Equipment basics` and removed `descLen >= 10` from `getListingSubmissionReadiness`.
  - Hid `condition_disclosure` and `racket_damage_repair_disclosure` completely unless `Condition = Used`; when `Condition = New`, `buildListingDraftPatch` normalizes both disclosure fields to `null`. When `Condition = Used`, rendered a single unified `Condition details and wear` field (with a racket-specific cracks/repairs hint and automatic lossless pre-merge of any legacy draft `racket_damage_repair_disclosure` text).
  - Pre-selected `Sale` (`offer_type = 'sale'`) by default on rackets and wrapped Section 5 (`Optional racket specs`: `Year`, `Weight`, `Shape`) in a collapsed-by-default `<details className="seller-card editor-optional-specs">` panel that stays open while typing and auto-opens when existing values or field errors are present.
  - Updated `PublicListing` / `publicListingSchema` to accept nullable `description`, `condition_disclosure`, and `racket_damage_repair_disclosure`, and updated `PublicDetail` to omit empty `Description` and `Condition & inspection disclosures` cards when `null`.
- **Exact checks**:
  - `npm run test:unit`: **`75/75` passed** (including new unit assertions for `condition = 'new'` disclosure clearing, blank `description`, unified `Used` racket readiness, and `parsePublicListing` / `getPublicListingDetailSections` with `null` optional fields).
  - `npm run check`: **passed** (`eslint .` `0` errors/`0` warnings, `next typegen && tsc --noEmit`, `next build --webpack` `39/39` routes); paired EN/AR ICU keys **`1,042/1,042`**; `git diff --check`: **passed**.
  - `PLAYWRIGHT_CHANNEL=chrome npm run test:loading`: **`15/15` passed** (`0` page errors).
  - `CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`: **`24/24` passed** across desktop and mobile.
  - `PLAYWRIGHT_CHANNEL=chrome node scripts/test-streamlined-editor.mjs`: **passed** across EN & AR iPhone 14 (`390×844`) light/dark (`ListingForm` `New` vs `Used` disclosure visibility, blank `Description` readiness, default `Sale` offer, collapsible `Optional racket specs` typing stability, and `PublicDetail` omitting empty `Description`/disclosures panels); visually inspected all 3 mobile full-page screenshots (`0` overflow, `0` page errors).
- **Hosted staging & production rollout (`20261201071158_streamlined_listing_fields.sql`)**:
  - Applied forward migration `20261201071158_streamlined_listing_fields.sql` cleanly via `supabase db push` to both `padelhub-staging` (`sxghreukdkxclymysryp`) and `padelhub-prod` (`ernfqdooxvopxslotebs`): `33/33` migrations applied (`has_033 = true`, `offer_default = 'sale'`, `force_rls_tables = 23`, `unsafe_capability_roles = 0`), `0` `ERROR`-level Supabase Security Advisors on both projects.
- **Blocked / pending checks**:
  - Local Docker engine was stopped (`DOCKER_EXIT=1`), so local scratch-DB `npm run test:db` did not run in this session (`streamlined-listing-fields.test.sql` is committed and ready for the next Docker run).

## Compact courtside Hero refactor (no AI stock photo) — 2026-11-30

- Branch: `feat/refactor-hero` (branched from `origin/main` at `85f610a` in an isolated worktree while leaving `E:\projects\padelHub`'s pre-existing working-tree files untouched; ready to push/deploy on owner confirmation).
- **Changes (`src/components/sections/hero-section.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`, `tests/e2e/foundation.spec.ts`, `docs/DESIGN_SPEC.md`)**:
  - Removed the AI-generated `racket-court.webp` image frame and decoupled `HeroSection` completely from `demoListings` / `EquipmentArt` (also eliminating the `1200px` demo image preload on `/`).
  - Rebuilt `.hero` into a low-profile two-zone desktop (`padding: 28px 32px 22px`) / compact mobile (`padding: 18px`) courtside header band with a `flex: 1 1 130px` side-by-side CTA row (`>= 360px`, stacking cleanly at `320px`) and hairline-separated 3-item trust strip — bringing `Shop by category` (`CategoryShowcase`) immediately above the fold on both `1440×900` desktop and `390×844` iPhone viewports.
  - Tightened English and Egyptian Arabic hero copy (`Buy, sell, and swap padel gear.` / `بيع واشتري وبدّل معدات البادل.`, 1-line category/seller summary across rackets, balls, shoes, and accessories, `Browse gear` / `شوف المعدات`, `Sell your gear` / `اعرض معداتك`, and 2-word trust highlights `0% commission · Reviewed listings · Direct WhatsApp` / `بدون عمولة · مراجعة قبل النشر · تواصل على واتساب`). Kept `.hero-intro` and `.equipment-art` intact for `/about`, legal pages, and `/demo` detail views.
- **Exact checks**:
  - `npm run test:unit`: **`75/75` passed**; `npm run check`: **passed** (`0` lint errors/warnings, clean TypeScript, `39/39` routes); paired EN/AR ICU keys **`1,040/1,040`**; `git diff --check`: **passed**.
  - `PLAYWRIGHT_CHANNEL=chrome npm run test:loading`: **`15/15` passed** (`0` page errors).
  - `CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`: **`24/24` passed** across desktop and mobile (`Pixel 7`).
  - Visually inspected `1440×900` desktop (EN light, AR dark) and `390×844` iPhone 14 (EN light, AR dark) above-the-fold screenshots.
- **Next**: Review copy/visuals with owner, then push to `main` and verify live on `https://raketna.com` when authorized.

## Mobile `2×2` category showcase fix & touch/scroll verification — 2026-11-30

- Branch: `fix/mobile-category-showcase` (branched from `origin/main` at `cecde2e` in an isolated worktree while leaving `E:\projects\padelHub`'s pre-existing working-tree files untouched; ready to push/deploy on owner confirmation).
- **Root cause reproduced in Playwright iPhone 14 (`isMobile: true`, `hasTouch: true`, normal motion)**:
  - Earlier layout tests used `prefers-reduced-motion: reduce` or skipped real touch `tap()`, hiding three mobile defects: (1) an `IntersectionObserver` (`data-reveal`) hid `.surface` (`opacity: 0`) and jumped/scaled artwork outside the card (`translateY(-24px) scale(1.16)`), then snapped back 1.4s later mid-scroll; (2) tapping any card fired `onFocus` → `setActive`, leaving `data-active` stuck with a borderless/invisible `.surface` (even hiding the selected border); and (3) stacking 4 × `300px` cards vertically consumed `1,332px` (~2 full phone screens) with `top: -42px` artwork overlapping adjacent content.
- **Changes (`src/features/marketplace/category-showcase.tsx`, `category-showcase.module.css`, `tests/e2e/foundation.spec.ts`, `docs/DESIGN_SPEC.md`)**:
  - Removed the mobile `IntersectionObserver` / `1400ms` `data-reveal` timer completely and gated `setActive` strictly to `(hover: hover) and (pointer: fine) and (min-width: 1024px)` (and `:focus-visible` keyboard focus only), keeping selected card surfaces visible (`opacity: 1`) even on desktop hover.
  - Replaced the `1,332px` mobile vertical stack (`<= 767px`) and bleeding tablet cards (`768–1023px`) with a contained `2×2` touch grid (`176px` card height on mobile, `364px` total grid height, `overflow: hidden` per card, `.alternate` hidden below `1024px`, persistent `.surface` border + `--accent-soft` selected highlight, and tactile `:active` press).
  - Added a dedicated mobile touch + scroll Playwright E2E regression test (with normal motion enabled) asserting `2×2` row geometry (`<= 420px` height), `0` `data-active`/`data-reveal` attributes, and `surfaceOpacity === '1'` both during scroll and after real `tap()` across EN and AR.
- **Exact checks**:
  - `npm run test:unit`: **`75/75` passed**; `npm run check`: **passed** (`0` lint errors/warnings, clean TypeScript, `39/39` routes); `git diff --check`: **passed**.
  - `PLAYWRIGHT_CHANNEL=chrome npm run test:loading`: **`15/15` passed** (`0` page errors).
  - `CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`: **`24/24` passed** across desktop and mobile.
  - Visually inspected iPhone 14 (`390×844` EN light, EN tapped, AR dark) and narrow `320×700` screenshots.
- **Next**: Push `fix/mobile-category-showcase` to `main` and verify live on `https://raketna.com` once authorized.

## Simplified homepage category-first browse — 2026-11-30

- On explicit owner approval and push/deploy authorization, simplified `MarketplacePage` (`/` and `/demo`) onto `main` while leaving `E:\projects\padelHub`'s pre-existing working-tree files untouched:
  - Removed `<SearchPanel />`, the duplicate `<CategoryPills />` row, `<InspectionShowcase />`, and the `<FeaturesSection />` + `<FaqSection />` blocks already hosted on `/[locale]/about` (`How it works`), leaving a focused `HeroSection → CategoryShowcase → MarketplaceResults → HowItWorksSection → CommunityCtaSection` homepage flow (all unmounted section/search components remain preserved in the repository).
  - Updated `CategoryShowcase` (`src/features/marketplace/category-showcase.tsx`) so clicking the currently selected category card toggles the category filter off (`buildCategoryPillQuery('', ...)`).
  - Fixed `buildCategoryPillQuery` (`src/features/marketplace/search.ts`) and pagination `pageLink` (`src/features/marketplace/marketplace-results.tsx`) to omit empty/`undefined` query keys, eliminating polluted client `<Link>` URLs (`?q=&governorate=&...&size=`) when navigating via `CategoryShowcase`.
  - Updated `MarketplaceResults` (`src/features/marketplace/marketplace-results.tsx`, `src/app/globals.css`, `messages/{en,ar}.json`) to show a localized `All equipment` / `كل المعدات` reset pill in `.section-heading-meta` whenever any category or URL filter is active, plus contextual filtered vs. unfiltered empty states (and updated `filterDemoListings` in `src/features/marketplace/demo-data.ts` to filter all four `EQUIPMENT_CATEGORIES`).
- **Exact checks**:
  - `npm run test:unit`: **`75/75` passed** (`0` failed, `0` skipped).
  - `npm run check`: **passed** (`eslint .` `0` errors/`0` warnings, `next typegen && tsc --noEmit`, `next build --webpack` `39/39` routes); paired EN/AR ICU keys **`1,040/1,040`**; `git diff --check`: **passed**.
  - `PLAYWRIGHT_CHANNEL=chrome npm run test:loading`: **`15/15` passed** across EN/AR × `390`/`768`/`1440px` × light/dark + reduced motion, empty/error states, and `CategoryShowcase` Suspense reset (`0` page errors).
  - `CI=true PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts tests/e2e/shoe-search.spec.ts`: **`22/22` passed** across desktop and mobile (`Pixel 7`). Visually inspected `1440px` EN light and `390px` AR dark screenshots.

## Registered-email fix release preparation — 2026-11-30

- Owner authorized pushing the completed signup fix to main and deploying. Reusing unchanged application's successful74/74 unit tests, clean `npm run check`, and16/16 synthetic signup browser cases recorded below. Whitespace validation passed. Release includes localized error/recovery links, duplicate-response handling, tests and notes; no auth settings or database changes. Hosted Foundation and deployment verification follow the push.

## Registered-email sign-up feedback — 2026-11-30

- Owner requested a clear error when creating an account with an already registered email. Sign-up now maps Supabase `user_already_exists` / `email_exists` errors and successful obfuscated users with explicitly empty identities to `emailAlreadyRegistered`. Missing identities are not treated as proof; real/new or unconfirmed users retain confirmation behavior. No privileged account lookup, auth setting, database or password-reset behavior changed.
- EN/AR error notice provides Sign in and Forgot password links, marks email invalid and associates the input with the feedback. This explicitly reveals registered-email status on sign-up as requested; password recovery keeps its generic non-enumerating response. Existing rate limits remain in effect. Verified current Supabase docs/changelog; no relevant JS sign-up breaking change identified.
- Validation: `npm run test:unit`74/74 passed; `npm run check` passed (lint/typecheck/build39 routes). `node scripts/test-signup-duplicate.mjs` passed16 synthetic production-server browser cases: EN/AR × desktop/mobile/theme combinations × obfuscated duplicate/explicit duplicate/new/rate-limited responses, error styling and links, no success notice for duplicates, no overflow/page errors. Visually inspected Arabic mobile error. No real account/email mutations. Initial sandbox loopback readiness tests timed out; elevated loopback execution worked. Fixed the mock API-version header after the explicit-error test correctly exposed its absence. These are synthetic checks, not hosted signup verification.
- While finishing the prior PR request, discovered concurrent owner-session work had already merged identical preview commit151d4cc via PR17 and advanced main to187ee46. Closed redundant PR18 without merging; preserved latest homepage/Accessories changes. Earlier automatic approval-review usage-limit failure subsequently cleared. Signup changes remain uncommitted/undeployed on the current shared checkout; next: review/release this auth fix separately.

## Open-ended Accessories category replacing Bags (`032` + `raketna.com`) — 2026-11-30

- On explicit owner authorization, replaced the narrow `bags` category across PostgreSQL (`supabase/migrations/20261130003200_accessories_category.sql`), domain config (`src/lib/domain/equipment.ts`), seller validation/editor (`src/features/listings/{types,validation,listing-form}.tsx`), marketplace/admin search & detail (`src/features/marketplace/{types,search,public-detail,category-pills,category-showcase,category-preview}.tsx`, `src/features/admin/inventory.ts`), bilingual messages (`messages/{en,ar}.json`), tests, and docs with open-ended **`accessories`** (`Accessories` / `إكسسوارات`):
  - **Database (`032`)**: Converts any existing `category = 'bags'` rows to `'accessories'`, updates `listings_category_check`, `listing_accessories_sale`, `listing_accessories_fields`, and `listing_complete` (making `model` optional on `'accessories'` while keeping it required on `'rackets'`, `'balls'`, and `'shoes'`), reserves `'accessory'`, `'accessories'`, `'bag'`, `'bags'`, `'shoe'`, and `'shoes'` in `public.username_registry`, and updates `create_listing_draft`, `search_public_listings`, and `admin_listing_inventory` (normalizing legacy `p_category = 'bags'` to `'accessories'` with capability-role ownership and ACLs preserved).
  - **Application & UX**: `CATEGORY_CONFIG.accessories` sets `requiresModel: false` (marking `Model` optional in `ListingForm` and allowing submission readiness without a model name for overgrips, wristbands, bags, frame protectors, pressurizers, etc.), `PublicDetail` omits empty `model` metadata cleanly, and `normalizeLegacyCategoryInput` maps legacy `?category=bags` URLs to `'accessories'`.
- Checks:
  - `npm run test:unit`: **`73/73` passed**; `npm run check`: **passed** (`0` lint errors/warnings, clean TypeScript, `39/39` routes); paired EN/AR ICU keys **`1,037/1,037`**; `git diff --check`: **passed**.
  - Applied `032` to `padelhub-staging` (`sxghreukdkxclymysryp`, `32` migrations, `supabase db advisors --level error`: `No issues found`) and passed **`22/22`** Playwright Chrome E2E tests (`foundation.spec.ts`, `preferences.spec.ts`, `shoe-search.spec.ts`) against `padelhub-staging`, followed by `padelhub-prod` (`ernfqdooxvopxslotebs`) + `origin/main` deployment.

## Interactive 4-category showcase wired into live homepage — 2026-11-30

- On owner request and push authorization, integrated `CategoryShowcase` (`src/features/marketplace/category-showcase.tsx`, `src/features/marketplace/category-showcase.module.css`, `messages/{en,ar}.json`, `docs/DESIGN_SPEC.md`, `tests/e2e/foundation.spec.ts`) directly into `MarketplacePage` (`/` and `/demo`) immediately below `HeroSection`:
  - Renders semantic `<section aria-labelledby="shop-by-category-heading">` with `<h2>` (`Shop by category` / `اختار فئتك`) and four localized `<Link>` cards (`rackets`, `balls`, `shoes`, `bags`) backed by `buildCategoryPillQuery(..., hash: 'equipment-heading')` — preserving search/sort/filter query parameters, clearing shoe `size` on non-shoe shortcuts, marking `aria-current="true"` / `data-selected`, and jumping cleanly to `#equipment-heading` while retaining `CategoryPills` above results.
  - Preserves desktop (`>= 1024px`) hover/focus card expansion (`flex-grow: 1.9`) + faded `.surface` + paired-angle WebP crossfade, 2-column tablet grid (`768–1023px`), stacked mobile cards (`<= 767px`) with one-shot `IntersectionObserver` scroll reveal (`overflow-x: clip` preventing `320px` overflow), RTL arrow mirroring, and `prefers-reduced-motion: reduce` zero-transition behavior.
- Checks on clean `main` worktree (`770de8b` base):
  - `npm run test:unit`: **`73/73` passed**.
  - `npm run check`: **passed** (`0` lint errors/warnings, clean TypeScript, `39/39` routes built).
  - Paired EN/AR ICU keys: **`1,037/1,037` matched**.
  - Production-server Chrome verification: **`16/16`** EN/AR × light/dark × `320`/`390`/`768`/`1440px` + `prefers-reduced-motion` checks passed (`0` overflow, `0` page errors) and **`22/22`** Playwright Chrome E2E tests (`foundation.spec.ts`, `preferences.spec.ts`, `shoe-search.spec.ts` across desktop and mobile, including desktop hover expansion + URL query/anchor navigation on the homepage showcase) passed; visually inspected `1440px` EN light and `390px` AR dark homepage screenshots; `git diff --check` passed.
- Limitations & next: `/[locale]/preview/categories` remains gated behind `CATEGORY_PREVIEW=1`; physical-device touch/scroll and screen-reader verification remain manual post-deploy checks on `https://raketna.com`.

## Signed-in display name in header navigation — 2026-11-30

- On owner request and push authorization, swapped the top navigation `My profile` / `صفحتي` link in `src/components/layout/site-header.tsx` (`HeaderAccountLink` inside a non-blocking `<Suspense>` fallback) with the signed-in user's `<bdi>`-isolated `display_name` when a verified, non-recovery Supabase session and saved Raketna profile exist, while keeping `My profile` / `صفحتي` for anonymous visitors, recovery sessions, and newly registered accounts that have not created a profile yet (`SiteFooter` retains the static directory label).
- Added pure helpers `hasSupabaseAuthCookie()` (`src/features/auth/validation.ts`) and `resolveViewerDisplayName()` (`src/features/profile/validation.ts`) plus fail-closed `fetchViewerDisplayName()` (`src/features/profile/server.ts`), skipping all Supabase client/Auth/RPC calls when no `sb-*-auth-token` cookie is present.
- Updated `src/proxy.ts` to refresh sessions (and attach `Cache-Control: private, no-store`) on non-prefetch public navigations carrying an `sb-*-auth-token` cookie while skipping background `<Link>` prefetches (`next-router-prefetch` / `purpose: prefetch`), and added `revalidatePath('/', 'layout')` to `saveProfile` (`src/features/profile/actions.ts`) on `create_seller_profile` and `update_seller_profile` so the header label updates immediately on save.
- Added logical single-line ellipsis truncation rules (`.site-nav-account`, `.site-nav-account-name` across desktop, `<= 900px`, `<= 700px`, and `<= 380px` in `src/app/globals.css`) so up to `80`-character display names never overflow horizontally at `320px` or wrap `.site-header` beyond the `92px` desktop/tablet and `128px` mobile sticky-header anchor budgets. Preserved Electric cobalt tokens (`#2455d6` / `#94b0ff`) on `main` and left `E:\projects\padelHub`'s unrelated uncommitted files untouched.
- Exact checks on clean `main` worktree (`9b0c216` base):
  - `npm run test:unit`: **`73/73` passed**.
  - `npm run check`: **passed** (`0` lint errors, `0` lint warnings, clean TypeScript, `37/37` routes built).
  - `CI=true PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`: **`26/26` runnable Chrome E2E tests passed** (`14` pre-existing authenticated/DB-gated skips) across desktop and mobile against the production build.
  - Loopback mock-Supabase + production-server Chrome header verification (`5/5` scenarios + `16/16` EN/AR × light/dark × `320`/`390`/`768`/`1440px` layout/truncation/sticky-offset checks): **passed**.
  - `git diff --check`: **passed**.

## Category-preview PR preparation — 2026-11-30

- Owner requested a PR for the completed four-category preview. Preparing a `codex/` branch targeting main; no merge or production deployment requested. Preview remains disabled unless `CATEGORY_PREVIEW=1` is set, and existing marketplace routes/categories remain intact.
- Reused the completed checks on unchanged application code/assets: clean `npm run check`,12/12 browser matrix and keyboard/reduced-motion check; `git diff --check` passed during PR preparation. Review scope includes generated concept artwork, bilingual labels, responsive hover/reveal behavior, local browser harness and session notes. Hosted checks will run after the branch push.

## Premium shoes/bag and mixed accessory colors — 2026-11-30

- Replaced preview shoes with generated ASICS Solution Speed FF3 Padel Black/Vivid Coral concept artwork and bag with Babolat RH Pro Padel Technical White/Black/Red. Manufacturer references: https://www.asics.com/vn/en-vn/solution-speed-ff-3-padel/p/1041A496-001.html and https://www.babolat.com/us/rh-pro-padel-technical/759024.html . Visual references downloaded to ignored `.cache/category-references` from ASICS and Padel Parade. Artwork is illustrative, not exact official catalog photography.
- Bag colors preserved; accessories now turquoise/coral overgrips, yellow wristband and violet protector strip. Compressed transparent paired-view assets: shoes76,450 bytes, bags117,876 bytes; all four category images414,302 bytes (approximately405 KiB). No code, category behavior or branding changes.
- `npm run check` passed (lint/typecheck/build39 routes); browser matrix12/12 plus keyboard/reduced-motion passed against the updated assets. Inspected desktop EN light screenshot; no page errors/overflow. Local-only preview on3105, no commit/deployment. Physical-device and throttled performance measurements remain unperformed. Next: owner review.

## Four-category preview and premium product references — 2026-11-30

- Updated the local preview to Rackets, Balls, Shoes and Bags. Bags keeps its existing name for now, with an athletic padel bag, two grips, wristband and protector strip in the artwork; owner intends to rename it Accessories later. No production category/schema or homepage changes.
- Replaced generic racket/balls art with generated concept representations of Babolat Technical Viper3.0 and HEAD Padel Pro S+; checked manufacturer references at https://www.babolat.com/us/technical-viper-3.0/150175.html and https://www.head.com/sports/padel/balls. These are premium design references, not claims of universal superiority or exact catalog photography. Racket image reference from Express Padel was used for visual fidelity. Added generated court shoes and athletic bag/accessories paired views.
- Four served WebPs total407,288 bytes (approximately398 KiB): racket126,616; balls93,360; shoes92,580; bags94,732. Retired the unused accessories asset to ignored local cache. Existing transparency, two-view image swap and hidden hover surface retained. Four cards share a desktop row from1024px; tablets use stable two-column layout and mobile remains stacked.
- Checks: `npm run check` passed (lint/typecheck/build39 routes). Updated `node scripts/test-category-preview.mjs` passed12/12 locale/theme/width scenarios, verifying four labels and decoded artwork, desktop expansion/hidden surface, no overflow/page errors and selection response; keyboard/reduced-motion check passed. Inspected desktop EN light and mobile AR dark screenshots. `git diff --check` passed. No new dependency, commit or deployment. Same local preview URL/flag; no physical device or throttled performance measurement. Next: owner review before homepage integration; logo work and category rename remain separate.

## Local expanding-category preview — 2026-11-30

- Owner approved a local image-based preview of the category mockup, with the active card's rectangular surface/outline fading away. Added isolated `/en/preview/categories` and `/ar/preview/categories` behind server-only `CATEGORY_PREVIEW=1`; homepage, listing filters and current logo remain unchanged. No commit/push/deploy authorized for this preview.
- Three cards (Rackets, Balls, Accessories) expand on desktop hover/focus, crossfade to alternate product angles and lift/enlarge the product. Background and border fade to zero opacity; keyboard focus retains a visible outline. Mobile uses stable stacked cards and a once-per-mount viewport reveal. Reduced motion disables movement and preserves the still image. Buttons report selection locally rather than inventing an Accessories marketplace filter; current production categories still include shoes/bags. Category mapping requires approval before integration.
- Generated transparent concept artwork, compressed with existing Sharp to three paired-view WebP files: racket74,982 bytes, balls83,466 bytes, accessories85,274 bytes (243,722 bytes total / approximately238 KiB). Both views share one file per category to avoid a hover fetch delay; first category is eager and subsequent categories use native lazy loading. No video, 3D runtime or new dependency. CSS transitions used for this small approved preview rather than adding an animation library; flex expansion incurs bounded layout work and is not a measured performance guarantee.
- Checks: final `npm run check` passed (lint, TypeScript, production build39 routes). Browser harness `node scripts/test-category-preview.mjs` passed12/12 EN/AR × light/dark ×390/768/1440 scenarios: expansion, zero active surface opacity, image decode, no horizontal overflow or page errors, selection feedback; additional keyboard/reduced-motion check passed. Screenshot review found image stretching; corrected aspect ratio then repeated all scenarios successfully. Inspected final desktop light and mobile dark screenshots in `.cache/category-preview`. `git diff --check` passed.
- Preview server left running on loopback3105 with `CATEGORY_PREVIEW=1`; restart with `$env:CATEGORY_PREVIEW='1'; npm run dev -- --hostname 127.0.0.1 --port 3105`. Browser opening requested in Codex. No physical-device/Safari, Lighthouse or throttled-device performance measurement yet; browser tests used local Chrome. Next: owner reviews the interaction before homepage integration or release. Logo exploration remains a separate follow-up; no branding assets replaced.

## Foundation fix production verification — 2026-11-29

- Pushed `9b0c216` to main. GitHub Foundation run `46263402582`, job `141347895817`, completed successfully, including build, unit tests and browser tests. Vercel deployment `B3afyT2LM526tuC6sdx3ezQKzjq9` reported success.
- Re-ran `.cache/verify-loading-release.mjs` against raketna.com after deployment: EN desktop1440 light and AR mobile390 dark passed navigation progress, visible loading spinner, maximum one visible main, cleared email between sign-in/sign-up, zero overflow/page errors and branded HTTP404 checks.
- Post-release verification recorded locally; no application changes after the pushed fix. Physical-device/Safari and screen-reader checks remain manual. Existing14 environment-gated browser skips remain unchanged.

## Foundation CI production-server correction — 2026-11-29

- Loading release `7429a1b` deployed successfully (`AqTxdYYXXGAa8qY8jj3cfrovpKaA`) and its Foundation run46248866207 passed. Live EN1440 light / AR390 dark verified navigation progress, visible spinner, maximum one visible main throughout account→signin→signup, cleared email on mode switch, zero overflow/page errors and retained HTTP404. A subsequent owner QR-sharing release `5b3701d` was already present in this checkout and main; preserved it.
- Investigated failed Foundation run46258432973/job141332328409 on `5b3701d`: build and72 unit tests passed; browser suite had25 passes,14 existing gated skips and one desktop legal-page failure. Logs show Next development-server "Manifest file is empty" and destination-stream errors before privacy navigation stayed on `/en/demo`; retry aborted navigation. CI was launching `next dev` despite already creating a production build.
- Changed only Playwright server configuration: CI starts the existing production build on IPv4 loopback and uses the same base URL for readiness and tests; local interactive testing keeps dev-server behavior. No assertions removed, retry counts changed or application code modified.
- Validation: `npm run check` passed (0 lint errors/warnings, TypeScript clean,37 routes); unit tests72/72 passed; full `CI=true PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` passed26/26 runnable tests with14 pre-existing authenticated/database-gated skips, including the failed privacy/terms test on desktop/mobile. No hosted mutation or new dependency. Hosted CI verification follows the fix push.

## Branded Raketna QR card, native QR sharing, and CSP-safe email brand mark — 2026-11-29

- On owner request and push authorization, added client-side Raketna QR card generation (`src/features/profile/qr-card.ts`) and a `44×44px` SVG-only **Share QR code** (`Share2`) button alongside **Download** and **Enlarge** inside `ShareProfile` (`src/features/profile/share-profile.tsx`), plus CSP/DOMPurify/Gmail-safe zero-`<img>` brand marks in `supabase/templates/{confirmation,recovery,password_changed}.html` and brand PNG exports (`public/brand/raketna-logo.png`, `public/brand/raketna-avatar-512.png`):
  - **Branded `800×960` Raketna QR card PNG**: Lazily renders on HTML5 Canvas with zero external requests or storage usage, resolving `:root` light-theme tokens onto `#ffffff` paper across both light and dark themes (`R raketna.` horizontal vector lockup, `620×620` `margin: 4` QR targeting `${origin}/api/profiles/${publicId}` so private/hidden/suspended revocation stays immediate, `@username` pill, and `${host}/@${username}`).
  - **Native Web Share + desktop fallback (`shareProfileQrCard`)**: Synchronously packages `raketna-${username}-qr.png` into a `File` within the click gesture and invokes `navigator.share` with `files` + storefront link caption (or file-only fallback) for mobile sharing to WhatsApp, Instagram, Messages, and social apps; ignores `AbortError` dismissal silently; and falls back on desktop browsers to `ClipboardItem` PNG image copy, link share/copy, or manual copy input.
  - **Supabase email template brand mark**: Replaced the plain `<span>R</span>` header badge in `confirmation.html`, `recovery.html`, and `password_changed.html` with a zero-`<img>` 3-layer CSS/SVG badge (`483`-byte `2×` `data:image/png` outer CSS layer for Supabase Studio's CSP-restricted `Preview` iframe + live `https://raketna.com/apple-touch-icon.png` inner CSS layer for Gmail's image proxy + inline `<svg>` for Apple Mail / iOS Mail).
- Checks on clean `main` worktree (`7429a1b` base):
  - `npm run test:unit`: **`72/72` passed** (including `shareProfileQrCard`, `dataUrlToPngFile`, and `formatShareHostPath` unit tests).
  - `npm run check`: **passed** (`0` lint errors/warnings, clean TypeScript, `37/37` routes built).
  - `PLAYWRIGHT_CHANNEL=chrome node scripts/test-404-and-qr.mjs`: **`12/12`** EN/AR × light/dark × `390`/`768`/`1440px` scenarios passed (`44×44px` SVG-only `Share`/`Download`/`Enlarge` row with no visible button text, verified `navigator.share` PNG `File` payload + status notice, `jsQR` decode of downloaded `800×960` branded card to `${origin}/api/profiles/${publicId}`, modal enlargement + keyboard containment + `Escape`/Close focus restoration, `39` localized/unmatched `404` checks, `0` overflow, `0` browser errors); visually inspected `panel-en-1440-light.png`, `panel-ar-390-dark.png`, and `qr-en-1440-light.png`.
  - Production-server Playwright Chrome suite (`foundation.spec.ts` + `preferences.spec.ts`): **`20/20` passed**; paired EN/AR ICU keys **`1,023/1,023`**; `git diff --check` passed.
- Limitations & next: hosted Supabase Dashboard email templates still require re-pasting `confirmation.html` and `recovery.html` in `padelhub-prod` Dashboard (`Authentication → Emails → Templates`); physical iPhone/Android native share-sheet handoff into WhatsApp/Instagram/Messages and screen-reader testing remain manual checks after Vercel deployment completes.

## Page loading release preparation — 2026-11-29

- Owner authorized push to main and deployment. Release scope is the tested shared auth/page loading and localized-link progress implementation below, with its synthetic browser regression harness and documentation. Reusing completed checks on unchanged application files: clean build/lint/typecheck,20/20 foundation/preferences and12/12 delayed auth scenarios plus direct visit/cancellation. Production verification follows the push.

## Minimal page loading and consistent auth transitions — 2026-11-29

- Added reusable `PageLoading`: centered32px semantic cobalt ring, localized status, aria-busy and reduced-motion support. Shared auth-segment loading boundary covers sign-in/up/recovery forms; account/admin/about/privacy/terms reuse it. Header remains usable, no artificial loading durations. Public detail/profile existence checks are outside generic loading boundaries so public HTTP404 semantics remain intact; marketplace results retain skeletons.
- Shared localized Link now renders a nonblocking body-portaled3px progress line using Next.js `useLinkStatus`. It follows router pending state without intercepting clicks or patching history. Sign-in/up form keyed by mode to prevent stale form state reuse. No auth authorization/session logic or analytics changes.
- Checks: final `npm run check` passed (0 lint errors/warnings, TypeScript clean,37 routes). Removed prior ignored temporary release-check script which initially failed lint. Early per-leaf auth fallbacks showed a reproducible missing-signup-fallback condition under concurrent test load; replaced with a shared auth boundary, then final concurrent run passed **20/20** foundation/preferences E2E plus **12/12** delayed account→signin→signup/back scenarios across EN/AR, light/dark,390/768/1440, plus direct first-visit signin and interrupted navigation checks. Asserted one visible main/no old form while loading, completion cleanup, form-state reset, reduced motion and zero page errors/overflow. Visually inspected EN desktop light and AR mobile dark screenshots in `.cache/page-loading`.
- Regression checks on shared Link implementation before the auth-boundary consolidation: listing skeleton harness **12/12** matrices plus empty/error/category transitions passed; QR/404 harness **12/12** matrices plus39 missing-route checks passed; public routes and skeletons unchanged by the later auth-only consolidation. Locale key parity **1017/1017**; whitespace check passed. Browser tests used synthetic loopback endpoints only. Test servers stopped after validation.
- Limitations: no live deployment, physical-device/Safari or screen-reader test. Original reported production overlap was not independently reproduced; controlled slow-response tests now verify single visible content throughout auth navigation, including the fallback gap found during implementation. Generic feedback covers shared app Link navigation; native full-page/external links still use browser navigation. Server layout/session work can precede route loading on a direct visit. Protected route redirects after streaming can use Next.js client redirect semantics; auth callback/recovery Route Handlers retained their tested HTTP redirects.
- Next: review and release loading changes when requested, then verify first navigation on the actual device/network where overlap was observed. Seller metrics remain a separate pending scope decision.

## 404/QR production verification and seller activity discussion — 2026-11-29

- Pushed `d411e55..3b373e5` to origin/main; local main synchronized. Vercel deployment `JCPqZWnVqeBmP23izdwoAAbjohaM` reported success. Live Chrome verified EN desktop1440 light and AR mobile390 dark: nested and single-path missing URLs returned404 with branded content, zero overflow; public `@zouza` QR actions had no visible text and enlargement/Escape worked; zero page errors.
- User asked about seller account clicks. Source inspection confirmed existing seller Listing activity already shows approximate listing views for the last30 UTC calendar days. Profile visits are not currently tracked; WhatsApp clicks are admin-only by the 2026-11-19 product decision. Proposed adding profile visits and asked whether to additionally expose WhatsApp clicks. No analytics code/schema or visibility changes made; await selected scope. Counts must remain approximate and must not imply unique buyers or completed contact/sales.
- This post-deployment verification entry is local handoff documentation; release code and earlier validation notes are pushed in `3b373e5`. Next: choose seller metrics, then implement ownership-protected counts and suitable privacy wording as a separate change. Physical devices/screen readers remain untested.

## 404 and icon-only QR release preparation — 2026-11-29

- Owner requested push to main. Confirmed origin/main still matches release base `d411e55`; reviewed the scoped changes and whitespace check. Release includes branded localized 404 fallbacks and QR Download/Enlarge SVG controls below the code, plus documentation and synthetic browser regression script.
- Reused the completed checks on these unchanged application files: clean `npm run check`, 12/12 QR/responsive scenarios, 39 missing-route checks, and preceding 20/20 foundation/preferences tests. No additional product changes made during release preparation. Deployment outcome will be recorded after push.

## SVG-only QR actions below the code — 2026-11-29

- Owner refinement: Download then Enlarge now render only Lucide SVG icons in a centered row below the QR in desktop/mobile and account embedding. Removed visible button labels; retained localized aria-label/title, 44×44px targets, keyboard focus and RTL order. Preserved all pending 404/QR work.
- Checks: `npm run check` passed (0 lint errors/warnings, TypeScript clean, 37 routes). `PLAYWRIGHT_CHANNEL=chrome node scripts/test-404-and-qr.mjs` passed all 12 locale/theme/width combinations, confirming no visible action text, actions below image, PNG download/QR decode, enlargement, modal focus/Escape/Close, 36 localized404 checks plus3 unmatched-path checks, zero overflow/page errors. Visually inspected desktop EN light and mobile AR dark panel screenshots in `.cache/qr-404`. `git diff --check` passed before final documentation update.
- Local only; no commit/push/deploy. Physical devices and screen readers remain untested. Next: release combined 404/QR changes when requested and verify on the live domain.

## Branded 404 and minimal QR sharing — 2026-11-29

- Diagnosed public `/en/does-not-exist`, `/ar/missing/deep` and `/missing.png`: HTTP404 with Next.js default "This page could not be found" UI served by Vercel, not a missing Vercel deployment. Added localized, themed Raketna missing-page content with Browse equipment recovery; segment, root-layout and unmatched-route fallbacks cover all three routing cases. Enabled documented Next16 `experimental.globalNotFound` for the dynamic locale-root architecture. Root/global rendering uses request locale and theme provider; legal pages now render dynamically rather than static generation because the shared root fallback uses request context.
- Simplified shared profile QR panel to QR image and ordered Download/Enlarge actions. Removed visible title, duplicate handle and scan hint. Native modal enlargement retains white QR quiet zone, named close button, Escape close and trigger-focus restoration. Stable public-ID URL and PNG download filename remain unchanged. Shared component also covers account sharing; no profile authorization or database logic changed.
- Checks: final `npm run check` passed (0 lint errors/warnings, TypeScript clean, 37 routes generated; initial sandbox EPERM resolved by running outside sandbox). New `PLAYWRIGHT_CHANNEL=chrome node scripts/test-404-and-qr.mjs` passed **12/12** EN/AR × light/dark ×390/768/1440 combinations: actual PNG download decoded with jsQR to stable profile URL, larger QR size, modal keyboard containment/Escape/Close/focus restoration, zero overflow, localized HTTP404 for three paths each (**36 checks**), plus missing asset/dotted nested/unknown API paths (**3 checks**), zero page errors. Synthetic loopback backend only. Existing production-build foundation/preferences Chrome E2E **20/20 passed**; EN/AR key parity **1016/1016**; `git diff --check` passed. Visually inspected QR modal, inline panel and Arabic dark 404 screenshots in `.cache/qr-404`.
- Limitations: local implementation only; no push/deploy this session, no real-device Safari or screen-reader testing, authenticated account sharing not exercised end-to-end. Global-not-found remains an experimental framework feature. Next: review and release these changes when requested; confirm hosted missing URLs and QR behavior after deployment. Original unrelated checkout remains untouched.

## Rounder buttons release — 2026-11-29

- Owner authorized push to main and production deployment. Scoped release based on `8b875c8`: shared, header sell and hero buttons use 12px rather than 8px corners; Electric cobalt and all unrelated code preserved. Broader UX recommendations are not implemented in this release.
- Exact release checkout: `npm run check` passed (lint 0 errors/warnings, TypeScript clean, 37/37 routes built); production-build Chrome foundation/preferences tests 20/20 passed; `git diff --check` passed. Cross-drive dependency junction build failed initially; installing locked dependencies directly resolved it. Earlier local visual checks covered 12 EN/AR, light/dark and width combinations.
- Production verification follows the push; see next session entry for outcome. Original dirty staging checkout preserved.

## Auth UX port and delivery to main — 2026-11-28

- Ported the scoped 13-file Auth UX refinement onto `main` in an isolated worktree while preserving `812d6dd` Electric cobalt tokens (`#2455d6` light / `#94b0ff` dark) in `src/app/globals.css` and leaving `E:\projects\padelHub`'s working tree untouched: `src/features/auth/auth-notice.tsx` (new), `auth-form.tsx`, `auth-page.tsx`, `google-auth-button.tsx`, `forgot-password-form.tsx`, `forgot-password-page.tsx`, `reset-password-form.tsx`, `reset-password-page.tsx`, `messages/en.json`, `messages/ar.json`, `tests/unit/profile-and-auth.test.ts`, selective 57-line `.form-notice-rich` / `.auth-spinner` CSS insert in `src/app/globals.css`, and `docs/PROGRESS.md` (`supabase/templates/*` was already delivered on `main` in `ebd7f6c`).
- Checks in clean `main` worktree: `npm run test:unit` **71/71 passed**; `npm run check` **passed** (`0` lint errors/warnings, TypeScript clean, `37/37` routes built); paired EN/AR ICU keys **1,010/1,010**; Chrome AuthNotice semantic banner + Electric cobalt button token checks across EN/AR and light/dark **passed**; `PLAYWRIGHT_CHANNEL=chrome` `foundation.spec.ts` + `preferences.spec.ts` against built production server **20/20 passed**; `git diff --check` passed.

## Phase B production provisioning (`padelhub-prod` + `https://raketna.com`) — 2026-11-28

- On explicit owner Phase B instruction, provisioned and fully configured the isolated Free-tier Production Supabase project **`padelhub-prod`** (`ref: ernfqdooxvopxslotebs`, organization `Ziad's org` `szirscrrgswbwhhcgepe`, region `eu-central-1` Frankfurt, PostgreSQL `17.12.0.002`, \$0/mo; 2/2 Free project slots used alongside untouched `padelhub-staging` `sxghreukdkxclymysryp`):
  - Applied all **31/31** migrations (`20261116000100_foundation` through `20261126003100_pending_deletion_guards`) in exact sequence (`001–003` via Supabase MCP with canonical version alignment, followed by `004–005`, documented hosted `20261117000600` supersession repair, and `007–031` via `supabase db push` after a fail-closed check caught and prevented an initial staging DB URI in `.env.prod.local`).
  - Provisioned and verified the private `media-private` Storage bucket (`public = false`, `file_size_limit = 8388608` / 8 MiB, `allowed_mime_types = ['image/webp']`, `0` Storage policies) via both SQL and Storage Admin `getBucket`.
  - Verified all production schema invariants: `31` migration versions (`20261116000100`..`20261126003100`), **`23/23` tables in `public` and `private` with `ENABLE` + `FORCE ROW LEVEL SECURITY`** (`rls_failures = 0`), `0` direct `auth.*` policy references, `0` unsafe `padelhub_*` roles across all 8 capability roles, `0` direct `anon`/`authenticated`/`PUBLIC` table grants, `0` private helper client grants, `0` mutable `SECURITY DEFINER` search paths, exact seed counts (`platform_settings = 1`, `egypt_governorates = 27`, `curated_brands = 14`, `reserved_usernames = 71`), and pristine empty state (`auth_users = 0`, `active_admins = 0`, `sellers = 0`, `listings = 0`, `storage_objects = 0`, `13,301,427` bytes).
  - Executed Supabase Security, Performance, and Health Advisors post-`031`: **`0` `ERROR`-level issues** and `0` Health advisories (expected `WARN` on the `4` anonymous + `40` authenticated least-privilege `SECURITY DEFINER` RPCs and `2` `multiple_permissive_policies` on `padelhub_review_writer`; expected `INFO` on `7` deny-by-default `FORCE RLS` tables). Verified Auth provider flags (`mailer_autoconfirm = false`, `anonymous_users = false`, `email_enabled = true`, `google_enabled = false`).
- Connected **`https://raketna.com`**, configured all **4/4** Production variables in Vercel (`zeyadkhaled2s-projects/padel-hub`, `prj_CGv9Mpz4ZwJcg1oaVq40U6NotKar`), and deployed `main` (`ebd7f6c`) to Frankfurt (`fra1`):
  - Set **`raketna.com`** as the primary canonical HTTPS origin (`redirect: null`, verified) and **`www.raketna.com`** → `308 https://raketna.com` (fixing the initial default redirect to `www`), preserving all Resend (`auth.raketna.com`) and `_dmarc` DNS records.
  - Configured all **4/4** server-only `Production` environment variables (`PADELHUB_SUPABASE_URL`, `PADELHUB_SUPABASE_PUBLISHABLE_KEY`, `PADELHUB_APP_ORIGIN=https://raketna.com` as `Config`, and `PADELHUB_SUPABASE_SERVICE_ROLE_KEY` as `Secret` after verifying `200` on `padelhub-prod` / `401` on staging), keeping all 4 `Preview (staging)` variables completely isolated.
  - Committed ONLY the 3 redesigned bilingual email templates (`supabase/templates/confirmation.html`, `supabase/templates/recovery.html`, `supabase/templates/password_changed.html`) onto `main` (`ebd7f6c`, parent `2a1da78`) via a temporary Git index without disturbing `E:\projects\padelHub`'s uncommitted working tree, pushed `2a1da78..ebd7f6c` to `origin/main`, and redeployed Production (`dpl_5vtD6jmFUGkSfjXZQmUqx2UYrasn`, `READY` in `2m 53s`, functions in `[fra1]`).
- Checks:
  - `npm run test:unit`: **71/71 passed**; `npm run check`: **passed** (lint, TypeScript, production build; 37/37 routes).
  - Live HTTP, redirect, header & RPC checks on `https://raketna.com` (`dpl_5vtD6jmFUGkSfjXZQmUqx2UYrasn`): `http://raketna.com/en` → `308 https://raketna.com/en`, `https://www.raketna.com/en` → `308 https://raketna.com/en`, `200` on `/en`, `/ar`, `/en?category=shoes&size=42.5`, `/en/demo`, and `/en/auth/signin`, `404` on `/en/@nonexistent_seller`, `/api/profiles/<zero-uuid>`, `/api/contact/<zero-uuid>?locale=en` (`Referrer-Policy: no-referrer`), and `/api/media/<zero-uuid>?listing=<zero-uuid>&variant=card` (`Cache-Control: private, no-store`), `307 /en/auth/signin` on `/en/admin` and `/en/account`, and `307 /en/auth/signin?error=confirmation` on `/en/auth/callback` (`Referrer-Policy: no-referrer`), all served from `fra1::fra1::...` with HSTS + `X-Frame-Options: DENY` + `X-Content-Type-Options: nosniff` and `0` runtime errors in Vercel logs.
  - Playwright Chrome live checks on `https://raketna.com/en` (`1440×900`, `dir="ltr"`), `https://raketna.com/ar` (`390×844`, `dir="rtl"`), `/en/demo`, and `/ar/demo`: **passed** (`200`, live empty-marketplace state with zero unavailable/error fallbacks, `0` page errors, `0` horizontal overflow).
- Limitations & concrete next steps:
  - Production database remains intentionally empty (`0` users/admins/listings); real-inbox signup/recovery on `https://raketna.com`, physical iPhone Safari / Android Chrome QA, real admin signup + `private.admin_roles` SQL grant + TOTP MFA enrollment, encrypted DB/media backup & restore rehearsal, and Vercel Hobby commercial-eligibility review remain owner release gates before inviting real sellers. Ensure `padelhub-prod` Dashboard has Site URL `https://raketna.com`, the 4 exact Redirect URLs (`https://raketna.com/{en,ar}/auth/{callback,recovery}`), Resend Custom SMTP (`no-reply@auth.raketna.com`), and the 3 pasted HTML templates. Remove `.env.prod.local` when no longer needed locally.

## Auth loading states, semantic status banners, and copy refinement — 2026-11-28

- Owner verified live Resend + `auth.raketna.com` + Supabase email confirmation and password recovery end-to-end on PC against hosted Staging (`padel-hub-git-staging-zeyadkhaled2s-projects.vercel.app`); iPhone email redirect hit Vercel Deployment Protection login because Safari/mail webview was not authenticated to Vercel (expected Preview protection behavior; Production custom domains do not have Preview Deployment Protection).
- On owner request, refined Auth UX across sign-in, sign-up, forgot-password, and reset-password (`src/features/auth/auth-notice.tsx`, `auth-form.tsx`, `auth-page.tsx`, `google-auth-button.tsx`, `forgot-password-form.tsx`, `forgot-password-page.tsx`, `reset-password-form.tsx`, `reset-password-page.tsx`, `src/app/globals.css`, `messages/en.json`, `messages/ar.json`):
  - Replaced generic `"Saving…"` / `"جارٍ الحفظ…"` pending labels on auth forms with action-specific EN/AR labels (`Signing in…`, `Creating account…`, `Sending reset link…`, `Verifying…`, `Updating password…`), `aria-busy`, and a reduced-motion-safe `16×16` inline spinner (`AuthSpinner`). Preserved `"working"` for profile forms.
  - Added semantic `AuthNotice` callouts (`success` green `--status-new-bg`/`--status-new-text`, `warning` amber `--status-warn-bg`/`--status-warn-text`, `danger` red `--status-danger-bg`/`--status-danger-text`) with inline SVG icons and preserved ARIA `status` / `alert` roles; stale URL banner notices clear once a new form result arrives.
  - Rewrote stiff/outdated `checkEmail`, `resetEmailSent`, `confirmFirst`, and `callbackFailed` EN/AR strings (removing outdated "open in this browser" guidance while preserving anti-enumeration wording and existing E2E assertion substrings).
- Checks:
  - `npm run test:unit`: **71/71 passed** (including new `getAuthNoticeTone` unit test).
  - `npm run check`: **passed** (lint, TypeScript, production build; 37 routes).
  - ICU paired-key parity check: **1,010/1,010 paired EN/AR keys matched**.
  - Production-server browser & visual suite: **20/20 Chrome E2E tests passed** (`foundation.spec.ts` + `preferences.spec.ts` across desktop and mobile) plus **12/12** EN/AR × light/dark × `390`/`768`/`1440px` notice/overflow/target checks and in-flight spinner/success verification; visually inspected rendered screenshots; `git diff --check` passed.
- Limitations & next: changes remain local and uncommitted in `E:\projects\padelHub` (not yet pushed or deployed to `staging` or `main`). Authenticated local Docker Mailpit suite was not rerun. Next: commit/push if desired so hosted Preview shows the updated auth UI, complete physical-phone QA (sign into Vercel once in iPhone Safari or test after production provisioning), confirm 2FA + Vercel Hobby eligibility, and obtain explicit owner approval to provision `padelhub-prod` and attach `raketna.com`.

## Resend domain verification and DMARC DNS setup — 2026-11-28

- Owner purchased `raketna.com` on Vercel Domains and verified `auth.raketna.com` in Resend (`euw1` EU region) via Vercel Auto-configure (`resend._domainkey.auth` TXT, `rsend.auth` CNAME, and `send.auth` CNAME all verified; receiving off).
- On explicit owner confirmation, added `_dmarc.raketna.com` `TXT` `v=DMARC1; p=none;` (`rec_f5ee4f8e86eb3c25098115c7`) via Vercel DNS CLI under `zeyadkhaled2s-projects`, preserving all existing Resend, CAA, and ALIAS records.
- Redesigned `supabase/templates/confirmation.html`, `supabase/templates/recovery.html`, and `supabase/templates/password_changed.html` using table-free block `<div>` containers (`box-sizing:border-box; width:100%`) and the merged Electric cobalt light palette (`#2455D6` CTA buttons, `#F7F9FF` canvas, `#F8FAFF` header/footer strips, `#14234B` ink, `#2B3A63` body, `#53617D` muted copy, `#DBE3F3`/`#E4EBF7` borders): resolved a ~55px right-edge card gap caused by Supabase Studio's `Preview` pane CSS applying `display:block` to `<table>` elements while `<tbody>` shrunk to content width. Added a zero-image `R raketna.` / `راكتنا` brand header and security footer, explicit `dir="ltr"` left-aligned English block, and explicit `dir="rtl" lang="ar"` right-aligned Arabic block + `44px`-tall buttons, preserving zero external images, zero tracking, zero echoed user input, and exact `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=...` links.
- Checks: `vercel dns ls raketna.com` and `Resolve-DnsName -Name _dmarc.raketna.com -Type TXT -Server ns1.vercel-dns.com` verified `v=DMARC1; p=none;`; `npm run test:unit` passed (`70/70`); Playwright Chrome renders and bounding-box checks across all 3 templates (including injected `table { display: block !important }` Supabase Preview simulation at `860px` and mobile `390px`) verified `538/538px` (`100%`) header/footer fill inside the `540px` card, `0` overflow, `44px` button height, and exact `29px` left/right rails for EN/AR copy and buttons; `git diff --check` passed.
- Limitations & next: template HTML changes remain uncommitted in the local working tree and must be pasted into Supabase Dashboard → Authentication → Emails → Templates (real Outlook/Gmail/iOS Mail client rendering still needs real-inbox check). Resend Click/Open Tracking check, domain-restricted sending API key creation, Supabase Custom SMTP setup, staging Auth Redirect URLs correction, and real-inbox confirmation/recovery tests remain owner steps and are not yet verified. Production domain attachment remains separately gated.

## Foundation CI E2E assertion fix — 2026-11-28

- Fixed GitHub Actions `Foundation checks` (`npm run test:e2e`) failures introduced by content refactor `116328c` and inherited by `812d6dd`. Scanned all test and staging script assertions against the 214 EN/AR message keys changed in `116328c` (including ICU strings) and updated the five remaining stale copy assertions:
  - `tests/e2e/buyer-experience.spec.ts` (unauthenticated demo test): `Before you meet & buy` / `قبل المقابلة والشراء` → `Before you agree` / `قبل ما تتفق`.
  - `tests/e2e/buyer-experience.spec.ts` (authenticated report test): `Report received. Thank you.` → `Report received for review. Thank you for helping keep listings useful.`.
  - `tests/e2e/account.spec.ts` and `scripts/staging-app.mjs` (authenticated/staging password reset mismatch checks): `Passwords do not match.` → `The passwords do not match. Enter the same new password in both fields.`.
  - `tests/e2e/seller-experience.spec.ts` (authenticated profile sharing test): `Share this storefront` → `Share this seller’s profile`.
- Verified in a clean `main` worktree (`npm ci --prefer-offline`): `npm run check` passed (lint, typecheck, production build, 37/37 routes); `npm run test:unit` passed (`70/70`); `CI=1 PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` passed (`26 passed, 14 skipped` across desktop and mobile, including `buyer-experience.spec.ts` demo checks, `foundation.spec.ts`, `preferences.spec.ts`, `media-boundary.spec.ts`, and `shoe-search.spec.ts`). `git diff --check` passed.
- Limits: authenticated E2E suites (14 skipped tests requiring local Supabase Auth/Storage) and `scripts/staging-app.mjs` against hosted staging were not run in this session; only their text assertions were aligned with `messages/en.json`. No application code, copy, schema or dependency changes.
- Next: confirm the GitHub Actions `Foundation checks` run passes on `origin/main` after push, and verify the hosted Vercel preview (`padel-hub-beta.vercel.app`).

## Electric cobalt review branch and full project handoff — 2026-11-28

- Owner selected Electric cobalt and requested an isolated color branch for pre-merge review. Created managed worktree `C:\Users\COMPUMARTS\.codex\worktrees\color\padelHub`, branch `codex/color`, from local `origin/main` at `116328c`. Original checkout and unrelated staging edits remain intact. Used calm-nextjs-design and installed Next.js CSS/icon guides.
- Updated semantic light/dark palettes, focus, strong borders, selected/neutral surfaces, logo tones and all active Raketna static logo/favicon/Apple assets. Preserved geometry, content, RTL, marketplace behavior, status colors and product imagery. Light action `#2455D6`, dark action `#94B0FF`; button-label contrast 6.28:1 / 8.06:1. Updated DESIGN_SPEC.md and added PROJECT_HANDOFF.md covering the entire product, rules, architecture, existing capabilities, historical hosted blockers, workspace context and continuation instructions.
- Final `npm run check`: passed, lint/typecheck/production build, 37 routes. Initial cross-drive node_modules junction broke Next.js resolution; replaced with local dependency copies. Initial sandbox build EPERM was resolved by authorized execution. No dependency or lockfile change.
- Final `PLAYWRIGHT_CHANNEL=chrome npx playwright test --config .cache/color/playwright.config.ts tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts --workers=1`: 20/20 passed against production server at port 3135. Earlier runs were interrupted after loopback denial/timeouts; restarting server and browser checks with authorized execution resolved access.
- `.cache/color/visual.mjs`: 16/16 EN/AR × light/dark × 320/390/768/1440px marketplace cases plus 4/4 narrow sign-in layouts passed. No page errors/overflow; preference targets at least 44px; 19 semantic text/focus/strong-border contrast pairs checked per marketplace case. Inspected EN desktop light, AR mobile dark and Apple icon. Retook screenshots with animations disabled after noticing intermediate theme-transition colors. An initial standalone token diagnostic matched a later media-rule block and errored; final browser diagnostic reads resolved root tokens and passed.
- `git diff --check`: passed. Physical devices, Safari, authenticated seller/admin flows, full accessibility audit and hosted deployment remain untested. This color task does not resolve historical hosted Auth/email readiness blockers. No push, merge or publication. Next: owner reviews local `/en/demo` and `/ar/demo` on port 3135, then authorize merge/release separately. Full continuation guide: `docs/PROJECT_HANDOFF.md`.

## Content main delivery — 2026-11-28

- User authorized pushing the content refactor to main. Prepared a scoped 10-file commit on fetched origin/main, preserving unrelated staging and palette research. Validation remains npm run check passed, 20/20 browser tests, 16/16 responsive checks and 1,006 paired ICU messages verified. No application changes or new test runs during delivery. Hosted deployment unverified. Next: verify remote main after push and review hosted content.

## Marketplace content refactor — 2026-11-28

- User authorized a full content refinement and specified «راكت». Rewrote 98 English and 116 Arabic messages across discovery/metadata, buying guidance, FAQ, seller onboarding, account/privacy explanations, photos, listing editing, public profiles and reports. Arabic racket terminology now consistently uses «راكت» / «راكتات», including admin and policy references. Preserved precise security, legal obligations, validation limits and all existing translation keys. Brand remains Raketna / راكتنا.
- New lead: “Your next racket is waiting.” / «راكتك الجاي مستنيك.» Seller invitation emphasizes giving unused equipment another match; its CTA now points to `/account/listings` and preserves sign-in gating. Removed unsupported implications of guaranteed condition, performance inferred from photos, no surprises and faster approval. Clarified review versus physical inspection, all four equipment categories, sale-only categories and WhatsApp number visibility. No new services/features, publication or infrastructure changes.
- Documented voice/terminology in DESIGN_SPEC.md. Used Impeccable clarify and calm-nextjs-design guidance plus installed Next.js internationalization guide. Impeccable context launcher could not initialize its external cache; read repository context directly. Existing unrelated working changes preserved.
- `npm run check`: **passed** (lint, typecheck, production build; 37 routes). ICU AST parsing and variable parity: **1,006 paired keys passed**, with 98 EN / 116 AR changes compared with session-start copies. Initial regex-only interpolation check falsely treated a plural branch as a variable; replaced the diagnostic with the installed ICU parser. `git diff --check`: **passed**.
- `PLAYWRIGHT_CHANNEL=chrome npx playwright test --config .cache/content/playwright.config.ts tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts --workers=1`: **20/20 passed** against local production server on port 3125. Config only overrides local URL/test directory to avoid occupied port 3100. Initial sandbox browser attempt hit `ERR_NETWORK_ACCESS_DENIED`; authorized local browser execution passed. Adapted changed text assertions in foundation/account/admin/buyer/seller suites; authenticated suites were not run.
- `.cache/content/visual.mjs`: **16/16** EN/AR × light/dark × 320/390/768/1440px checks passed, no horizontal overflow or page errors, preference targets at least 44px. Inspected EN desktop light and AR mobile dark, including full-page Arabic content. `.cache/content/flows.mjs`: seller CTA → sign-in and about-page 200% zoom at 1280px passed in both locales. An exploratory 390px + CSS 200% zoom check overflowed on AR about (effective width 195px); this extreme-width limitation remains, while supported 320px layouts and desktop 200% zoom pass.
- Limits: no conversion uplift claimed; copy needs player feedback. Authenticated seller/admin flows, physical devices, Safari and screen-reader speech were not tested. No commit, push or deployment. Next: owner content review, player feedback on the buying/selling hooks, then release only when requested; existing hosted readiness blockers remain as documented below.


## Skeleton-loading main delivery — 2026-11-28

- User authorized pushing the verified product-grid skeleton changes to main. Prepared a scoped commit on fetched origin/main; unrelated staging changes excluded. Validation remains npm run check passed, 20/20 browser tests, and 15/15 delayed-response loading checks. No application changes during delivery; hosted deployment not verified.

## Product grid skeleton loading — 2026-11-28

- Added a query-keyed Suspense boundary around marketplace results. Extracted the existing search/cards/count/empty/error/pagination rendering into `marketplace-results.tsx` so product-data latency no longer holds back the search shell. `product-grid-skeleton.tsx` supplies six static placeholders matching the existing grid and 4:3 images, localized EN/AR status, a named busy group, and assistive-technology-hidden noninteractive shapes. Preserved demo/live separation and existing search validation. No artificial wait or animation.
- Used calm-nextjs-design/Impeccable guidance and the installed Next.js loading/Suspense documentation. Consulted the Supabase skill for the synthetic loopback test setup; no hosted data, credentials, schema, authentication or policy changes.
- Final `npm run check`: **passed** (lint/typecheck/production build; 37 routes). `PLAYWRIGHT_CHANNEL=chrome PADELHUB_AUTH_E2E=1 npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts --workers=1`: **20/20 passed** on local production server. `git diff --check`: passed.
- Added repeatable `npm run test:loading` / `scripts/test-product-grid-loading.mjs` after build. Final `PLAYWRIGHT_CHANNEL=chrome npm run test:loading`: **15 checks passed** — 12 EN/AR × light/dark × 390/768/1440px loading-to-products cases plus empty, error and category-transition checks. Actual upstream response held until skeleton visibility assertions complete; zero page errors/overflow, reduced-motion mode, no interactive placeholders. Initial harness assertion matched a temporary hidden React streaming copy; corrected it to assert the visible empty/error state and reran successfully.
- Visually inspected desktop EN light and mobile AR dark screenshots under `.cache/skeletons`. Documented architecture and test instructions. Application checks preceded a final semantic `role="group"` adjustment; the final build and loading harness include that adjustment. Physical devices/Safari, hosted streaming/proxy buffering and screen-reader announcements were not tested. No deployment or push in this session; earlier main commits and unrelated working edits preserved.
- Next: review local loading behavior under slow responses, then push/release when requested and verify streaming on hosted Preview. The shell can still wait on its own locale/layout work; skeletons specifically cover the product-results fetch.


## Direct theme and language controls — 2026-11-28

- User requested non-dropdown theme/language controls and current best-practice research, then authorized pushing the completed changes to main. Consulted GOV.UK select guidance and W3C radio/language-navigation guidance (linked in DESIGN_SPEC.md); used calm-nextjs-design/Impeccable refinement guidance.
- Replaced theme select with native System/Light/Dark radios presented as a compact icon segment group. Retained persistence, live system preference and hydration gating. Localized labels, title hints, visible keyboard focus, forced-colors checked indicator and 44px hit areas. Language remains direct native-name navigation, now unboxed with explicit language/direction/translation attributes; path/query preserved. Narrow headers fit without shrinking hit targets.
- Updated existing theme selectors in browser tests and staging smoke harness; added preferences regression covering arrow keys, persistence, OS-theme changes and language/query preservation. Authenticated and hosted suites were not run; only their selectors were adapted.
- `npm run check`: **passed**, lint/typecheck/production build, 37 routes. Initial lint found completed local CommonJS helper scripts in `.cache`; removed those session-created helpers and reran successfully. `git diff --check`: passed.
- Production-server browser run: `PLAYWRIGHT_CHANNEL=chrome PADELHUB_AUTH_E2E=1 npx playwright test tests/e2e/foundation.spec.ts tests/e2e/preferences.spec.ts --workers=1`: **20/20 passed**. Initial dev-server runs failed with unhydrated/disabled controls and blocked loopback HMR; stopped that run and verified the production build instead. Dev-server issue not claimed fixed.
- `.cache/preferences-visual.mjs`: **16/16** EN/AR × light/dark × 320/390/768/1440px checks passed, all preference hit areas at least 44px, no overflow or page errors. Inspected EN 320px light and AR 390px dark screenshots. Physical devices, Safari and assistive-technology announcements remain untested.
- Delivery: scoped main commit excludes unrelated staging work. Next: verify hosted build after push and complete physical-device/assistive-technology checks. No production configuration changes.


## UX main-branch delivery — 2026-11-28

- User requested pushing the completed search/control refinements to main. Prepared a scoped commit based on the fetched origin/main; unrelated staging commit and local edits are excluded. Latest application verification remains npm run check passed and 18/18 foundation browser tests passed, plus 12 control layout/keyboard combinations. No application changes during delivery.
- Physical device and authenticated admin-flow verification remain outstanding.

## Minimal buttons and selection controls — 2026-11-28

- User requested more minimalist buttons and radio controls. Shared buttons now use 8px corners, 600 weight, quieter transparent secondary surfaces and enabled-only hover styles. Hero/header/compact button targets are at least 44px. Category shortcuts use restrained rounded rectangles with accent-soft selected backgrounds rather than solid pills. Preserved brand colors, focus outlines, RTL and native behavior.
- Fixed `.account-form` text-field selector inadvertently applying 48px height and 12px padding to radio inputs. Radio and checkbox inputs now have consistent 20px geometry, a simple selected dot/check, semantic theme colors, disabled states and native appearance fallback in forced-colors mode. Narrowed the admin width rule so it cannot override choice-input sizing. No JavaScript or authorization changes.
- `npm run check`: **passed**, lint/typecheck/build, 37 generated routes. `PLAYWRIGHT_CHANNEL=chrome PADELHUB_AUTH_E2E=1 npx playwright test tests/e2e/foundation.spec.ts --workers=1`: **18/18 passed**. `git diff --check`: passed.
- `.cache/controls-verify.mjs`: **12/12** combinations of EN/AR, light/dark and 390/768/1440px passed exact radio dimensions, arrow-key selection, Space checkbox toggling, disabled-button and overflow checks; forced-colors native fallback passed; zero page errors. Captured real marketplace buttons and local visual fixtures using production form classes; inspected EN mobile light and AR mobile dark controls plus marketplace dark buttons. Repeated captures after correcting screenshot scroll position.
- Limits: choice controls were verified in a local DOM fixture, not an authenticated moderation flow. No admin actions, physical-device testing, Safari testing or deployment. Existing unrelated work preserved. Updated DESIGN_SPEC.md geometry guidance.
- Next: owner visual review in local preview and physical-device checks; separately scoped listing-detail/seller-editor UX remains future work.

## Marketplace UX refinement — 2026-11-28

- User authorized a focused modern UX refinement after the prior feature freeze. Applied calm-nextjs-design and Impeccable guidance, preserving the approved courtside identity, native controls, server rendering, localization and live/demo separation. Impeccable context launcher could not initialize its external cache; used canonical project docs and skill references directly instead. No dependencies, schema changes or deployment.
- Search/filter panel now has bottom Apply filters and Clear filters actions, native GET navigation to the results heading, localized screen-reader filter counts, 16px form text, full-width 44px disclosure target and 44px mobile category links. Removed the panel's redundant shadow. Corrected category aria-current to match its visual fallback selection. Documented the pattern in DESIGN_SPEC.md.
- Final `npm run check`: **passed** (lint, TypeScript, production build; 37 generated routes). Initial sandbox build failed with EPERM creating build output; authorized rerun passed, including a final rerun after accessibility markup changes.
- `PLAYWRIGHT_CHANNEL=chrome PADELHUB_AUTH_E2E=1 npx playwright test tests/e2e/foundation.spec.ts --workers=1`: **18/18 passed**, including a new filter apply/reset regression on desktop and mobile. Initial parallel run during other build/browser work had **13 passed / 3 navigation timeouts**; full serial rerun passed without weakening assertions.
- Local `.cache/ux-verify.mjs`: **12/12** EN/AR × light/dark × 390/768/1440px layout and apply/reset checks passed; no horizontal overflow or page errors. Inspected EN mobile light, EN desktop dark, AR mobile dark screenshots and the full live-search AR dark mobile filter panel. Foundation suite also covers 320px layouts and keyboard/anchor behavior. `git diff --check`: passed.
- Limits: Chrome desktop/emulation only; physical iPhone input zoom, Safari/Android hardware, Lighthouse and authenticated seller/admin flows were not tested in this UI-only session. Initial local browser networking failed until restarting this session's dev server with authorized access. Changes remain local and uncommitted; unrelated existing edits were preserved.
- Next: review this search refinement in the local preview, verify on physical mobile devices, then separately scope listing-detail and seller-editor UX refinements. Existing hosted Auth configuration blockers below remain unresolved.


Updated: 2026-11-27. Feature freeze active after PR #14 merge (`a977117`). Hosted `padelhub-staging` (`sxghreukdkxclymysryp`, `eu-central-1`, Free plan) is migrated through `031` and verified (`0` Security Advisor errors, `smoke` 25/25, `smoke-phase2b` 13/13, deletion guards 19/19, Admin C 16/16, Admin B removal + media idempotency, `verify-revoked-admin` 2/2); Vercel Hobby Preview staging env connection, Resend custom SMTP/domain, Vercel Hobby commercial-use eligibility, production provisioning, and physical device QA remain owner-gated.

## Completed locally
- Hosted Supabase staging foundation (Phase 2A): isolated project `padelhub-staging` (`sxghreukdkxclymysryp`, `eu-central-1`, Free plan, \$0/mo), forward-only hosted Auth-claim helpers (`migration 019`), private `media-private` bucket, fail-closed server-only env parsing (`src/server/supabase/env.ts`), `.env.example`, non-destructive staging verification scripts (`scripts/staging-app.mjs`), and runbook/readiness docs (`docs/STAGING_SETUP.md`, `docs/STAGING_READINESS_REPORT.md`).
- Optional racket specifications: model year (2010–2035), weight in grams (300–420 g), and racket shape (`round`, `teardrop`, `diamond`, `hybrid`) in racket listing drafts, public detail pages, and MFA-admin review, with EN/AR localization, blank-to-null clearing, stale-edit preservation, and non-racket exclusion. Reuses existing database schema/RPCs without new migrations.
- Exact EU shoe-size filter (20–55, half sizes), preserved in shared URLs/pagination/language changes. Non-shoe category shortcuts clear it. Migration 018 applied locally.
- Basic analytics: owner totals and MFA-admin marketplace totals for the last 30 UTC calendar days; owners see approximate listing views only; WhatsApp clicks are MFA-admin-only. Private daily counters, no visitor identifiers. Migration 016 applied locally.
- Reports/moderation: verified-account reports, duplicate protection and 5/day limit; MFA-admin queue, dismissal, listing removal and profile suspension with target/report version checks and audit records. Details and decision notes remain limited to 1,000 characters. Migration 015 applied locally.
- QR show/hide and PNG download, generated on demand in-browser. Permanent public-ID links resolve only public active profiles, then use visitor language. No external QR service or stored image.
- Categories: rackets, balls, padel shoes and bags. Shoes require EU size (20–55, half sizes) before submission; shoes/bags are sale-only with 1–6 photos. Category filters, owner/editor, admin review and public details updated.
- Public `/@username` profiles show opt-in profile details and approved active listings, with pagination and locale-neutral Copy profile link. Visitor language selection uses the existing locale cookie/browser preference. Usernames fixed after creation; migration 012 revokes rename API access while preserving public IDs and dormant alias data.
- Verified email accounts, private-by-default profiles and contact preferences. Everyone can buy and sell.
- Owner listing editor, protected photo upload/replacement, submission and withdrawal with stale-edit protection.
- Approved marketplace search/filters/sort/pagination, listing details and server-checked WhatsApp contact. Demo inventory is separate under `/demo`; EN/AR and light/dark supported.
- Admin authenticator enrollment/verification, 24-item pending queue, authorized full-size photo review, approve/reject and owner-visible rejection reasons. Decisions retain exact reviewed versions/media; snapshots are encrypted in action closures.
- Sold/traded, archive (published or pending listings), and relist-for-approval controls added. Migration 011 applied locally; ownership, expected versions and atomic submission checks enforced. Photos retained.
- Migration 010 applied locally. TOTP enabled in running Auth; previous Auth container retained stopped. User-selected verified account received local admin access; its authenticator setup is user-controlled.

## Verification
- Latest `npm run check`: lint, TypeScript and production build passed.
- Full browser suite: 16/16 passed, including downloaded QR PNG decoded independently, no-store ID redirect, visitor Arabic preference, shoe half-size persistence, bags, existing auth/admin/listing flows.
- Database: 554 assertions plus existing concurrency/isolation checks passed. Migrations 013–014 applied locally; no hosted migrations.
- Earlier 24 QR/profile and shoe-form locale/theme/width checks passed; mobile screenshots inspected. `git diff --check` passed.
- Earlier Vercel missing-module failure fixed by anchoring `/supabase/` in `.vercelignore`. Hosted backend remains unconfigured.

## Next
1. User completes authenticator setup at `/en/admin`. Minimal review UI works; refinement prompt is in [ADMIN_REVIEW.md](ADMIN_REVIEW.md).
2. Hosted auth/email, recovery including MFA recovery, backups/restore and deployment checks before launch.

## Latest scope decision
- 2026-11-20: user cancelled the v2 merge. In-progress merge aborted; original branch untouched. Review patch saved only in ignored .cache for possible later use.
- 2026-11-19: Ziad is still working on frontend `v2`. Review and merge are deferred until he explicitly says it is ready; continue functional work independently.
- Approved research priorities: shoe-size filtering, optional racket specifications, and a permissioned pilot with 5–10 sellers. Simple swap cash-difference preferences are a later improvement; escrow, financing, checkout bundles and comparison tools are deferred. Scrape/competitor claims have not been independently verified.
- Usernames fixed for MVP. Share `/@username` without language; permanent public profile IDs remain internal identities and QR targets. Username changes/alias policy deferred.
- 2026-11-18: reservation and available-again controls deferred until after MVP; sold/traded/archive/relist now implemented locally. Existing reservation schema support retained, with no reservation controls exposed.

## Latest reports verification
- Reports commit `87e5844` is on main. On 2026-11-19, clean isolated install and `npm run check` passed; both final admin browser tests passed (2/2), including 12 EN/AR theme/width report-queue checks. Arabic dark mobile screenshot inspected. Earlier full browser suite: 16/16; database: 521 assertions plus races. No new application changes were needed.
- Frontend branch `v2` is based on the old demo-only baseline; review/integrate it against current main before merging. Original `E:/projects/padelHub` remains on v2.

## Constraints and preview
- No checkout, automatic expiry or automatic deletion of saved photos. Keep implementation and notes small.
- Preview: http://127.0.0.1:3100/en ; admin: `/en/admin`; owner listings: `/en/account/listings`; demo: `/en/demo`.
- Hosted admin provisioning and production readiness remain unfinished. Docker service ports are not restricted to loopback; keep inventory synthetic until that is addressed.
- Run instructions: [LOCAL_ACCOUNTS.md](LOCAL_ACCOUNTS.md), [PHOTOS.md](PHOTOS.md). Remaining milestones: [FEATURE_ROADMAP.md](FEATURE_ROADMAP.md).

## Latest analytics verification — 2026-11-19
- `npm run check` passed; lint/typecheck also passed after final test edits. Database: 536 assertions plus existing races passed. Admin browser tests passed separately on desktop/mobile (2/2), including 8 owner-analytics locale/theme/width checks and existing admin/report layouts; Arabic dark mobile screenshot inspected.
- Tested view recording/reload deduplication, cross-origin rejection, owner isolation, admin MFA, 30-day boundary, hidden-content exclusion and WhatsApp redirect during disabled analytics writes. Browser testing caught and fixed the metrics RPC volatility setting required by admin role locking.
- Counts begin at activation; no backfill. Tab/day deduplication is best-effort; blocked storage/JS or network failures undercount, repeated clicks/bots/self-visits can inflate counts. Not unique people or verified sales. No hosted migration/deployment verification this session. Frontend v2 review/merge remains on hold.
- Next: shoe-size filter, then optional racket specifications. No new agents or dependencies.

## Admin-only WhatsApp counts — 2026-11-19
- Migration 017 applied locally: owner metrics responses omit the contacts key (including null/false flags). MFA-admin totals retain clicks. Seller dashboard renders only views; product/architecture/roadmap updated.
- Checks: npm run check passed; 539 database assertions plus existing concurrency checks passed; desktop/mobile admin browser tests 2/2 passed, including owner API/UI exclusion and admin visibility. Existing EN/AR theme/width checks passed; Arabic dark mobile screenshot inspected. git diff --check passed.
- Hosted backend still unconfigured; no hosted migration applied. Next: shoe-size filtering, then optional racket specifications. v2 remains untouched.

## Shoe-size search — 2026-11-20
- Migration 018 applied locally. Public search accepts exact EU size 20–55 in half steps; URL, pagination and language changes retain the filter. Non-shoe category shortcuts clear it; invalid sizes fail validation. No new dependencies or schema indexes.
- Database: 554 assertions plus existing races passed. Existing marketplace browser suite: 10/10 passed. Final npm run check passed; size-specific desktop/mobile tests 2/2 passed after explicit accessible label fix. Arabic dark mobile screenshot inspected; git diff --check passed.
- No v2 merge or hosted migration. Next: optional racket specifications.

## Phase 2 status review — 2026-11-20
- Read-only code/documentation review: hosted Supabase remains unconfigured; local auth/MFA, authorization tests and some upload/report limits exist. External email/recovery/Google login, full production security/abuse review, account deletion, backups/restore/monitoring and real-user pilot remain pending. v2 integration remains cancelled/on hold per latest decision.
- Current checkout is refactor/mvp-architecture with substantial in-progress edits; preserved all work. No tests rerun and no production settings inspected or changed in this status review; earlier recorded passes do not validate the current uncommitted refactor.

## Phase 1 architecture & code quality refactor — 2026-11-20
- Branch: `refactor/mvp-architecture` (branched from `main` at `e5509b2`). No database schema, migration, route, URL, API contract, or security-boundary changes; `v2` untouched; no new dependencies added.
- Completed:
  - Added shared domain configuration (`src/lib/domain/equipment.ts` with typed `CATEGORY_CONFIG`), centralized Zod validators (`src/lib/validation/shared.ts`), consistent Postgres SQLSTATE classification (`src/lib/errors/domain.ts`), and stateless Supabase client factories (`src/server/supabase/clients.ts`).
  - Replaced broad index signatures and `Record<string, unknown>` casts with explicit types and category-discriminated unions across listings, marketplace, profile, auth, photos, admin, reports, and analytics, with Zod boundary parsing on RPC responses (preserving raw `media_manifest` references for Postgres JSONB review equality).
  - Separated pure validation/normalization (`validation.ts` / `search.ts`), narrow server helpers (`server.ts` / `processing.ts`), and thin Server Actions (`actions.ts`) across all features; shared MFA admin gate (`src/features/admin/server.ts`) between admin review and reports queues.
  - Added zero-dependency Node unit test runner and 25 focused unit tests in `tests/unit/` (`npm run test:unit`).
- Verification:
  - `npm run lint`: passed.
  - `npm run typecheck`: passed.
  - `npm run build`: passed (23/23 routes).
  - `npm run test:unit`: 25/25 passed.
  - `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e -- --workers=1`: 14/14 runnable tests passed (desktop + mobile foundation, media-boundary, shoe-search); 4 skipped (`account.spec.ts` and `admin.spec.ts` require running local Docker/Supabase Auth & Storage). Note: parallel `--workers=2` against cold `next dev --webpack` on Windows hit a Next.js dev manifest race on `/en/demo`; `--workers=1` passed cleanly.
  - `npm run test:db`: blocked locally because Docker Desktop daemon is not running (`dockerDesktopLinuxEngine` pipe unavailable). No database migrations or SQL were modified.
  - `git diff --check`: passed.
- Next: Start Docker/local Supabase to run `npm run test:db` and `node scripts/local-app.mjs test --workers=1` against the PR branch before merging `refactor/mvp-architecture` into `main`.

## PR 1 review — 2026-11-21
- Reviewed architecture refactor at 5974e0e against e5509b2; local checkout matched PR head. No confirmed functional/security regression found in inspected changes, including RPC response schemas versus migrations, owner/server authority, review snapshot handling and protected photo delivery.
- Independent checks: 25/25 unit tests; lint and typecheck passed; production build passed after retry outside sandbox (initial EPERM mkdir); Chrome E2E with one worker 14 passed, 4 authenticated tests skipped. GitHub PR workflow 44824227575 succeeded. Docker daemon unavailable, so database/Auth/Storage integration tests were not rerun.
- Recommendation: worthwhile refactor, hold merge until full local Auth/Storage account/admin tests and database suite pass on PR head, and wire npm run test:unit into CI (currently absent from workflow and npm run check). No source fixes, PR comments, merge or deployment performed.

## PR 1 integration verification — 2026-11-21
- Closed both pre-merge testing gaps on `refactor/mvp-architecture` (HEAD `aec8fe4`, which wired `- run: npm run test:unit` into `.github/workflows/ci.yml`):
  - `npm run test:db`: passed — all 18 migrations applied cleanly to a disposable scratch database, 554/554 SQL assertions passed across 14 test files, plus all concurrent lock/race and fixed-snapshot isolation checks passed; scratch database removed.
  - `node scripts/local-app.mjs test --workers=1` against live local Supabase Auth/Mailpit/Storage/DB and `node scripts/local-app.mjs serve`: **18/18 passed (0 skipped)**, including desktop and mobile `account.spec.ts` (email verification, profile/contact RPCs, conflicts, session refresh, photo upload/replacement/EXIF stripping/hash verification/races, rackets/balls/shoes/bags drafts, `/@username`, QR PNG decode & redirect, WhatsApp redirect, sold/archive/relist/withdraw) and desktop and mobile `admin.spec.ts` (real TOTP enrollment/challenge, review photos, encrypted snapshot closure, rejection/approval, stale decision conflict, owner-vs-admin analytics isolation, reports removal/suspension, MFA re-challenge and role revocation).
  - `npm run test:unit` (25/25), `npm run lint`, and `npm run typecheck`: all passed.
- PR #1 (`https://github.com/zeyadkhaled2/padel-hub/pull/1`) remains open and unmerged for final user approval; `v2` remains untouched.

## Optional racket specifications (Phase 1.5) — 2026-11-21
- Branch: `feature/racket-specifications` (created cleanly from `origin/main` at `7627ddb`, after PR #1 was squash-merged). Ported and reconciled uncommitted work from the reference worktree (`C:\Users\COMPUMARTS\.codex\worktrees\backend-reports\padelHub`) onto the Phase 1 domain/validation architecture while leaving the reference worktree and `v2` untouched. No SQL migrations or new dependencies added.
- Completed:
  - Domain & shared validation: added `RACKET_YEAR_BOUNDS` (`2010..2035`), `RACKET_WEIGHT_BOUNDS` (`300..420`), and `hasRacketSpecs` on `CategoryConfig` (`src/lib/domain/equipment.ts`), plus `racketYearSchema`, `racketWeightGramsSchema`, and `parseOptionalBoundedInt` (`src/lib/validation/shared.ts`).
  - Listing lifecycle: added optional `racket_year`, `racket_weight_grams`, and `racket_shape` to `ListingDraftPatch`, `ListingFormFieldKey`, `ownerListingSchema`, `buildListingDraftPatch`, and `ListingForm` (`<fieldset>` shown only when `categoryConfig.hasRacketSpecs` is true). Blank inputs save as `null`; non-racket categories force `null`; `racket_purchase_date` is intentionally omitted from `ListingDraftPatch` so Postgres `jsonb_populate_record` preserves existing purchase dates.
  - Public detail & admin review: tightened `publicListingSchema` and `reviewListingSchema` bounds, added `getPublicRacketSpecRows` for localized public detail rendering, and localized `racket_shape` values in MFA-admin review (`AdminReviewPage`) and EN/AR message catalogs (`messages/en.json`, `messages/ar.json`).
  - Tests: expanded unit tests (`tests/unit/listings-validation.test.ts`, `tests/unit/marketplace-and-analytics.test.ts`, `tests/unit/photos-admin-reports.test.ts`) and authenticated E2E tests (`tests/e2e/account.spec.ts`, `tests/e2e/admin.spec.ts`) covering valid boundaries, blank-to-null, partial clearing, server-side invalid rejection with form retention, stale-edit conflict retention, non-racket exclusion, EN/AR public detail display, EN/AR light/dark narrow mobile layout, and EN/AR MFA-admin review & approval.
- Verification:
  - `npm run lint`: passed.
  - `npm run typecheck`: passed (`next typegen && tsc --noEmit`).
  - `npm run build`: passed (23/23 routes).
  - `npm run test:unit`: 27/27 passed.
  - `npm run test:db`: passed (18 migrations applied cleanly to scratch DB, 554/554 SQL assertions plus all concurrency/race and snapshot isolation checks passed; scratch DB removed).
  - `node scripts/local-app.mjs test --workers=1` (against `node scripts/local-app.mjs serve` and local Supabase Auth/Mailpit/Storage/DB): 18/18 passed (0 skipped) across desktop and mobile (`account.spec.ts`, `admin.spec.ts`, `foundation.spec.ts`, `media-boundary.spec.ts`, `shoe-search.spec.ts`).
  - Visually inspected `.cache/racket-specs-ar-dark.png` (390px Arabic dark RTL mobile racket specs section): clean alignment, labels, contrast, and zero overflow.
  - `git diff --check`: passed.
- Limitations & next: hosted backend remains unconfigured; no hosted migrations or deployments performed; PR opened into `main` without merging; next functional milestone is production readiness (recovery, external email, security/abuse checks).

## Hosted Supabase staging (Phase 2A) — 2026-11-21
- Branch: `chore/hosted-supabase-staging` (branched cleanly from `origin/main` at `f498f7a`, after PR #2 was squash-merged). Existing local Supabase (`padelhub-local`), `main`, `v2`, reference worktree (`C:\Users\COMPUMARTS\.codex\worktrees\backend-reports\padelHub`), and existing Vercel preview (`padel-hub-beta.vercel.app`) were left untouched. No production Supabase project exists or was altered.
- Provisioned & configured (owner-authorized, \$0/month):
  - Created isolated Supabase project `padelhub-staging` (`sxghreukdkxclymysryp`, `eu-central-1` / Frankfurt, `Ziad's org`, Free plan, PostgreSQL 17.12).
  - Verified Auth (`mailer_autoconfirm = false`, `anonymous_users = false`, `email = true`, free App Authenticator TOTP MFA enabled, `Site URL` = `http://127.0.0.1:3100`, exact EN/AR callback Redirect URLs configured).
  - Provisioned private `media-private` Storage bucket (`public = false`, `8 MiB`, `['image/webp']`, zero public/anon/authenticated Storage policies).
- Code, migrations & runbooks:
  - Added forward-only migration `20261121001900_hosted_auth_claim_helpers.sql` (`019`) removing runtime dependency of the three `NOLOGIN NOINHERIT NOBYPASSRLS` writer roles on direct `USAGE ON SCHEMA auth` (which `postgres` cannot delegate on hosted Supabase where `supabase_admin` owns `auth`) via parameterless, `postgres`-owned `SECURITY DEFINER` helpers in `private` (`auth_uid`, `auth_jwt`, `verified_auth_caller`) revoked from `public`/`anon`/`authenticated`/`service_role`, updating all 32 `public.*`/`private.*` policies without rewriting historical migrations `001`–`018`.
  - Applied migrations `001`–`005` to `padelhub-staging`, confirmed expected hosted `006` failure (`SQLSTATE P0001`), marked `20261117000600` superseded via `supabase migration repair --status applied`, and applied `007`–`019` cleanly via Supabase CLI (`19/19` migrations present; all 20 domain tables have `FORCE ROW LEVEL SECURITY`; 0 direct `anon`/`authenticated` table grants; 0 `ERROR`-level Supabase Security Advisors).
  - Hardened server-only env config (`src/server/supabase/env.ts`, `config.ts`, `clients.ts`, `src/features/photos/server.ts`) with strict origin normalization, HTTPS enforcement for remote Supabase URLs, fail-closed swapped/duplicate key rejection, and zero fallback to `NEXT_PUBLIC_*`/`SUPABASE_*`; added `.env.example`, `tests/unit/supabase-config.test.ts`, `supabase/tests/hosted-auth-helpers.test.sql`, non-destructive staging runner (`scripts/staging-env.mjs`, `scripts/staging-app.mjs`), `docs/STAGING_SETUP.md`, and `docs/STAGING_READINESS_REPORT.md`.
- Verification:
  - Hosted staging non-destructive smoke & security suite (`node scripts/staging-app.mjs smoke` + `verify-revoked-admin` against local production Next.js connected to `padelhub-staging`): **19/19 smoke checks + 1/1 immediate admin revocation check passed (0 failed, 0 skipped)** — covering Auth confirmation enforcement, unverified rejection, verified login/cookies/refresh/logout, open-redirect protection, direct DB/Storage denial, private photo upload/EXIF stripping/race `[201, 409]`/oversize `413`/replacement/hash-verified delivery, real hosted TOTP MFA (`aal2`) + EN/AR admin review/reject/approve, EN desktop & AR 390px mobile public detail, WhatsApp redirect, abuse reports, listing withdrawal media revocation, and immediate role revocation. Temporary test admins revoked; all synthetic listings withdrawn to `draft`.
  - `npm ci`: passed (438 packages).
  - `npm run check` (`lint`, `typecheck`, `build` 23/23 routes): passed.
  - `npm run test:unit`: **30/30 passed**.
  - `npm run test:db`: **574/574 SQL assertions** (15 files, including 20 hosted-mode assertions with zero writer `auth` schema USAGE) + **14 concurrency/lock/isolation races** passed; scratch DB removed; local Studio DB unchanged.
  - Local authenticated Playwright suite (`node scripts/local-app.mjs test --workers=1` against `node scripts/local-app.mjs serve`): **18/18 passed (0 failed, 0 skipped)** across desktop & mobile.
  - `git diff --check`: passed; full diff audited for zero secret leakage.
- Limitations & next: External transactional SMTP (Resend) is not yet configured (Free-tier built-in auth email ~2/hr is not claimed as external delivery); Vercel Hobby 4.5 MB serverless body cap vs. 8 MiB photo limit documented; hosted staging web preview left on local-connected verification per owner preference so Vercel `main` preview remains untouched; backups/restore drill belongs to Phase 2D. Next milestone: **Phase 2B (External transactional email & auth recovery)**.

## PR #3 review fixes — 2026-11-21
- Branch: `chore/hosted-supabase-staging` (PR #3 remains open and unmerged). No SQL migrations or schema changes.
- Addressed all three PR #3 review findings plus operational staging safeguards:
  1. **Pinned approved staging project ref & DB URL validation**: Independently pinned `APPROVED_STAGING_PROJECT_REF = 'sxghreukdkxclymysryp'` in `scripts/staging-env.mjs` (plus `scripts/staging-env.d.mts`), enforced it in `requireHostedStagingConfig` (including optional `PADELHUB_STAGING_PROJECT_REF`) and `validateStagingDbUrl`, and invoked `validateStagingDbUrl(cfg.dbUrl, APPROVED_STAGING_PROJECT_REF)` before `migrate`, `migrate-dry-run`, and `repair-006` in `scripts/staging-app.mjs` so mismatched or unapproved Supabase project refs fail fast without echoing credentials.
  2. **Explicit confirmation for migration-history repairs**: Added `requireMigrationRepairConfirmation` in `scripts/staging-env.mjs` so `repair-006` refuses to mutate `supabase_migrations.schema_migrations` unless `--confirm-repair=sxghreukdkxclymysryp:20261117000600` is explicitly passed.
  3. **Reject non-HTTPS hosted application origins**: Enforced `{ requireHttpsForRemote: true }` on `PADELHUB_APP_ORIGIN` in `src/server/supabase/env.ts` (`parseAuthEnv` / `parseServiceEnv`) and `validateHostedAppOrigin` in `scripts/staging-env.mjs`, allowing `http://` only for loopback hosts (`127.0.0.1`, `localhost`, `[::1]`).
  4. **Fail full staging smoke if admin MFA is skipped**: Added `requireSmokeAdminState` / `loadSmokeAdminState` in `scripts/staging-env.mjs`, removed the silent `SKIP:` branch in `scripts/staging-app.mjs` (`smoke` now fails fast with exit code 1 if `.cache/staging-admin-smoke.json` is missing/malformed, verifies `/en/admin` returns HTTP 200, and asserts `adminMfaVerified === true`), and hardened `verify-revoked-admin` to require complete MFA/browser state.
- Regression tests & verification:
  - Added regression coverage in `tests/unit/supabase-config.test.ts` and `tests/unit/staging-scripts.test.ts` (unit helper checks + isolated CLI subprocess tests for pinned project ref, DB URL mismatch, explicit `repair-006` confirmation, HTTPS hosted origin, `smoke`, and `verify-revoked-admin`).
  - `npm run test:unit`: **37/37 passed**.
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (23/23 routes) passed.
  - Hosted staging CLI & smoke rerun against `padelhub-staging` (`sxghreukdkxclymysryp`):
    - `node scripts/staging-app.mjs repair-006` without `--confirm-repair=sxghreukdkxclymysryp:20261117000600`: failed immediately with exit code 1.
    - `node scripts/staging-app.mjs smoke` without `.cache/staging-admin-smoke.json`: failed immediately with exit code 1 (no `SKIP:`).
    - `node scripts/staging-app.mjs migrate-dry-run`: passed pinned-ref and DB URL validation and confirmed `Remote database is up to date`.
    - Full hosted staging smoke (`prepare-smoke-admin` → `private.admin_roles` grant → `serve` → `smoke` → revoke → `verify-revoked-admin`): **19/19 smoke checks + 1/1 immediate revocation check passed (0 failed, 0 skipped)**; verified `active_admins = 0` and `visible_or_pending_listings = 0` on `padelhub-staging`.
  - Local Docker-dependent checks (`npm run test:db` and `node scripts/local-app.mjs test`) were not rerun in this follow-up because Docker Desktop daemon is currently stopped (`dockerDesktopLinuxEngine` unavailable); no SQL, migrations, or local database logic changed since the passing 574-assertion / 18-E2E run on this branch.
  - `git diff --check`: passed; full diff audited for zero secret leakage.

## Phase 2B: Authentication, Google Login & Account Recovery — 2026-11-21
- Branch: `feat/phase-2b-auth-recovery-google` (squash-merged into `main` at `f2169c4` via PR #4). `v2`, reference worktree, and production remain untouched.
- Completed:
  - **Forgot-password & reset-password (Task 2B-2)**: Added `/[locale]/auth/forgot-password`, `/[locale]/auth/recovery`, and `/[locale]/auth/reset-password` plus `Forgot password?` on sign-in, anti-enumeration email submission, fixed-destination recovery verification (`token_hash`+`type=recovery` and PKCE `code`), `httpOnly` `padelhub_recovery_uid` + JWT `amr` (`otp`/`recovery`) recovery gate (superseded by the server-side boundary below) (blocks `/account`, `/account/listings`, `/admin`, and `/api/*` mid-recovery), inline 6-digit TOTP verification when resetting password on an MFA-enrolled account (`insufficient_aal` protection), and `signOut({ scope: 'global' })` after password update.
  - **Continue with Google (Task 2B-3)**: Added calm, accessible, theme-aware EN/AR `Continue with Google` button (`.secondary` semantic border/surface styling verified in desktop light & 390px Arabic dark screenshots) to sign-in and sign-up, server-side `continueWithGoogle` Server Action (checks `auth/v1/settings` `external.google === true`, initiates PKCE with minimal `openid email profile` scopes, validates returned authorize URL origin matches `PADELHUB_SUPABASE_URL`), and hardened `/[locale]/auth/callback` (handles `access_denied` cancellation & OAuth errors via allowlisted query codes without echoing raw `error_description`, supports `token_hash` & PKCE `code`, rejects arbitrary `next`/`redirect_to`).
  - **Bilingual Auth email templates & SMTP preparation (Task 2B-1)**: Created clean EN/AR templates under `supabase/templates/` (`confirmation.html`, `recovery.html`, `password_changed.html`) using `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=...` with zero tracking/marketing content, added `/en/auth/recovery` & `/ar/auth/recovery` to `supabase/config.toml`, and documented complete Resend custom SMTP + SPF/DKIM/DMARC + link-tracking-off setup in `docs/AUTH_DEPLOYMENT_RUNBOOK.md`.
  - **Secure Admin MFA Recovery (Task 2B-4)**: Documented manual operator recovery procedures for all 7 scenarios (lost device, compromised authenticator, locked-out admin, compromised account, replacement provisioning, two-person approval/audit checklist, fresh re-enrollment) in `docs/AUTH_DEPLOYMENT_RUNBOOK.md` and `docs/ADMIN_REVIEW.md`, and verified lost-factor recovery (`auth.admin.mfa.listFactors` + `deleteFactor` + forced fresh re-enrollment + immediate revocation) against synthetic staging admins.
- Verification:
  - `npm run test:unit`: **38/38 passed** (including new recovery/OAuth validation, AMR, and redirect origin unit tests in `tests/unit/profile-and-auth.test.ts`).
  - `npm run lint`, `npm run typecheck`, and `npm run build` (27/27 routes): all passed.
  - Playwright E2E (`PLAYWRIGHT_CHANNEL=chrome npm run test:e2e -- --workers=1`): **16/16 non-Docker tests passed** (`foundation.spec.ts` 12/12 desktop+mobile including new auth recovery/OAuth callback & narrow EN/AR light/dark test, `media-boundary.spec.ts` 2/2, `shoe-search.spec.ts` 2/2); 4 local-Docker tests (`account.spec.ts`, `admin.spec.ts`) skipped because Docker Desktop daemon is currently stopped (`npm run test:db` likewise not rerun; no SQL/migrations changed).
  - Hosted staging verification against `padelhub-staging` (`sxghreukdkxclymysryp`):
    - `node scripts/staging-app.mjs auth-status`: confirmed `mailer_autoconfirm: false`, `email_enabled: true`, `google_enabled: false`, `anonymous_users: false`.
    - `node scripts/staging-app.mjs smoke-phase2b` + `verify-revoked-admin`: **7/7 Phase 2B checks + 1/1 immediate revocation check passed** (OAuth error/cancellation sanitization & open-redirect blocks, EN/AR light/dark 390px mobile auth UI with zero overflow, end-to-end EN desktop & AR mobile password recovery with mid-recovery isolation/reuse rejection/old-vs-new password/seller profile preservation, MFA-enrolled admin recovery TOTP enforcement + factor preservation, and operator `deleteFactor` lost-factor recovery + fresh re-enrollment).
    - Full regression `node scripts/staging-app.mjs smoke` + `verify-revoked-admin` with replacement synthetic admin: **19/19 checks + 1/1 revocation check passed**; verified `active_admins = 0` and `visible_or_pending_listings = 0` afterward.
  - Visual inspection: caught unstyled `.secondary` Google button in initial desktop/mobile screenshots, added semantic `.secondary` border/surface rules in `src/app/globals.css`, rebuilt, and verified clean light desktop & 390px Arabic dark RTL rendering.
  - `git diff --check` & secret scan: passed cleanly.
- **Explicitly blocked acceptance criteria (pending owner external service setup)**:
  1. **Real external transactional email delivery (Resend SMTP)**: Blocked pending owner domain verification (SPF/DKIM/DMARC DNS), Resend sending API key, disabling Resend link/open tracking, configuring Supabase Dashboard Custom SMTP, and executing a real inbox signup + password-reset delivery test.
  2. **Live Google Cloud OAuth login on staging**: Blocked pending owner Google Cloud Web OAuth Client ID & Secret (`openid email profile` scopes only), enabling Google provider + adding `/en/auth/recovery` & `/ar/auth/recovery` to Redirect URLs on `padelhub-staging`, and executing live Google OAuth sign-in tests (new user, existing verified email/password user, repeat user, and admin MFA check).

## PR #4 review fix: server-side recovery-session isolation — 2026-11-21
- Branch: `feat/phase-2b-auth-recovery-google` (merged into `main` at `f2169c4` via PR #4).
- Replaced the cookie-based recovery gate (`padelhub_recovery_uid`) with a server-side recovery-session boundary spanning Next.js pages, protected photo delivery/upload APIs, and direct PostgreSQL RPC access:
  - **PostgreSQL RPC boundary (`supabase/migrations/20261121002000_recovery_session_isolation.sql`, `20261121002100_force_rls_confirmed_signup_sessions.sql`, & `20261121002200_fail_closed_session_claims.sql`)**: Added `private.confirmed_signup_sessions` (`ENABLE` + `FORCE ROW LEVEL SECURITY`, zero direct grants), `private.is_active_account_session(uuid)`, `public.is_my_account_session_active()` (`authenticated`), and `public.approve_signup_confirmation_session(uuid, uuid)` (`service_role`-only), and updated `private.verified_auth_caller()` so every authenticated owner/profile/listing/photo-draft/report/analytics/admin RPC fails closed whenever `session_id` or `amr` is absent and enforces primary login `amr` (`password`/`oauth`/`sso/saml`/`webauthn`) or the user's single initial signup-confirmation session (refusing any user with `recovery_sent_at` set and revoking on `auth.sessions` deletion). Recovery sessions — including MFA-elevated `aal2` `[otp, totp]` sessions — are denied (`42501`) across all direct RPCs. All offline SQL test fixtures (`supabase/tests/*.sql`, `supabase/tests/run-foundation.mjs`, `tests/e2e/local-review.ts`) were updated to carry explicit `session_id` and `amr` claims.
  - **Next.js & photo API boundary (`src/server/supabase/server.ts`, `src/features/photos/server.ts`, `src/features/auth/server.ts`, `src/features/auth/validation.ts`, `src/app/[locale]/auth/callback/route.ts`)**: Removed `padelhub_recovery_uid`; `verifiedUserClient()` classifies verified session `amr` and checks `is_my_account_session_active()` for OTP signup candidates; `uploadPhoto` and `deliverPhoto` (owner private photos and admin review photos) now authenticate exclusively through `verifiedUserClient()`; `/[locale]/auth/callback` rejects `type=email` (preventing recovery `token_hash` cross-type replay) and revokes any unapproved OTP session; invalid/expired/reused `/[locale]/auth/recovery` requests immediately sign out any active restricted/recovery session.
- Verification:
  - `npm run lint`, `npm run typecheck`, `npm run build` (27/27 routes): passed.
  - `npm run test:unit`: **38/38 passed** (including `classifySessionAmr`, `extractJwtSessionId`, and `type=email` rejection tests).
  - `npm run test:db`: **608/608 SQL assertions** across 16 SQL test files (including 34 assertions in `supabase/tests/recovery-isolation.test.sql`) + all **14 concurrency/lock/isolation races** passed in disposable scratch DB; local Studio DB untouched.
  - Hosted staging migrations `020`–`022` pushed to `padelhub-staging` (`sxghreukdkxclymysryp`); 0 `ERROR`-level Security Advisors.
  - `node scripts/staging-app.mjs smoke-phase2b` + `verify-revoked-admin`: **13/13 Phase 2B security checks + 1/1 revocation check passed** (initial signup allowlist, cross-type `type=email`/`type=signup` replay rejection, recovery isolation across `/account`/`/admin`/private photo `404`/photo upload `401`/owner mutations/direct RPCs `42501`, cookie removal + `>15m` expiry simulation + token refresh, invalid `/auth/recovery` retry session invalidation, EN desktop & AR 390px mobile reset with profile/photo preservation, MFA-enrolled admin recovery blocked at both `aal1` and `aal2` across `/admin`/review photos/direct admin RPCs/refresh/invalid retry, factor preservation, and operator `deleteFactor` + fresh re-enrollment).
  - Full regression `node scripts/staging-app.mjs smoke` + `verify-revoked-admin`: **19/19 checks + 1/1 revocation check passed**; verified `active_admins = 0` and `visible_or_pending_listings = 0` afterward.
  - Real Resend custom SMTP delivery and live Google Cloud OAuth login remain explicitly marked **blocked** pending owner external credentials/DNS.

## Phase Admin A — Overview Dashboard — 2026-11-21
- Branch: `feat/admin-a-overview` (updated from `origin/main` @ `f2169c4` after PR #4 merged; integrates cleanly with migrations `020`–`022` and server-side recovery-session isolation). Production and `v2` were untouched.
- Completed:
  - Database (`supabase/migrations/20261121002300_admin_overview_dashboard.sql`, `supabase/tests/admin-overview.test.sql`):
    - Added column-level `SELECT(id, actor_role, action, target_type, target_id, reason, created_at)` grant and narrow RLS policy `review_audit_read` (`target_type = 'listing' or actor_role in ('admin', 'moderator')`) on `private.audit_logs` to `padelhub_review_writer`, strictly excluding `actor_user_id`, `before_state`, `after_state`, and owner profile-edit rows.
    - Added bounded read indexes `audit_logs_recent` on `private.audit_logs(created_at desc, id desc)` and `listing_daily_metrics_day` on `private.listing_daily_metrics(day)`.
    - Added `VOLATILE SECURITY DEFINER` RPC `public.admin_dashboard_overview()` owned by `padelhub_review_writer` (`set search_path = ''`, executable by `authenticated` only, enforcing active `private.admin_roles`, `aal2` MFA, and PR #4's active-session/recovery isolation via `private.verified_reviewer()`). Returns live aggregated KPIs, needs-attention queue summaries with oldest timestamps, genuine 7-day & 30-day UTC rolling trends, daily engagement series (<= 30 days), and max 12 privacy-safe recent audit entries.
  - Admin shell & overview UI (`src/features/admin/shell.tsx`, `overview-sections.tsx`, `pages.tsx`, `server.ts`, `types.ts`, `validation.ts`, `src/features/reports/admin-page.tsx`, `src/app/globals.css`, `messages/en.json`, `messages/ar.json`):
    - Built reusable `AdminShell` navigation sidebar covering Overview, Listings, Reports (live routes with count badges) and clearly labeled non-clickable Planned sections for Sellers, Analytics, Audit log, Settings, and Operations (Admin B–F; zero broken links), applied consistently across `/[locale]/admin`, `/[locale]/admin/listings/[id]`, and `/[locale]/admin/reports`.
    - Transformed `/en/admin` and `/ar/admin` into a live database-backed command center with Needs Attention, 11 grouped KPI cards (seller profiles total/active/suspended; listings total/active/pending/rejected/seller-reported sold+traded; open reports; 30d approximate views; 30d WhatsApp clicks explicitly caveated as clicks only, not purchases/revenue), genuine 7-day vs 30-day UTC trends + pure-CSS 7-day daily engagement bar breakdown with honest empty/limitation messaging, preserved pending review queue (`#pending-queue`), and bounded recent activity feed using exact PostgreSQL `audit_logs` action codes.
    - Kept loading `<Suspense>` fallback strictly inside `AdminPage` after `requireAdminAccess()` and `aal2` checks so unauthorized and revoked requests continue returning genuine HTTP `404` / `307` without streaming admin markup.
- Verification (post-merge integration with `origin/main` `f2169c4`):
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (**27/27 routes**) passed.
  - `npm run test:unit`: **39/39 passed** (including `parseAdminDashboardOverview`, exact audit action mapping, and `buildRecentEngagementSeries`).
  - `npm run test:db`: **648/648 SQL assertions** across all 17 files (`001`–`023`, including **40/40** in `admin-overview.test.sql` covering column-level least privilege, anon/seller/spoofed-metadata/`aal1`/recovery-`aal2`/missing-claims/revoked-admin denial, moderator access, exact KPIs & UTC windows, and zero phone leakage, plus **34/34** in `recovery-isolation.test.sql`) + **14 concurrency/lock races** passed in a disposable scratch DB.
  - Local Playwright E2E (`node scripts/local-app.mjs test` against `local-app.mjs serve` with migrations `019`–`023` applied to local Docker DB): **18/20 passed** — `admin.spec.ts` (2/2), `foundation.spec.ts` (12/12), `media-boundary.spec.ts` (2/2), `shoe-search.spec.ts` (2/2) all passed across desktop & mobile (including visual inspection of EN 1440px light & AR 390px dark screenshots); `account.spec.ts` (2/2) failed locally at PKCE signup confirmation because GoTrue emits `amr: [{"method": "email/signup"}]` on PKCE signup links, which PR #4's `classifySessionAmr` / migration `022` does not yet include alongside `'otp'` (tracked as a separate follow-up fix outside Admin A).
  - Hosted staging migration `023` + live Admin A dashboard verification against `padelhub-staging` (`sxghreukdkxclymysryp`):
    - Applied `20261121002300_admin_overview_dashboard.sql` (`023`) via `node scripts/staging-app.mjs migrate` (`23/23` migrations present; `0` `ERROR`-level Supabase Security Advisors).
    - Ran `node scripts/staging-app.mjs smoke` + `verify-revoked-admin` against production Next.js connected to `padelhub-staging`: **21/21 smoke checks + 1/1 immediate revocation check passed (0 failed, 0 skipped)** — verifying EN desktop Admin A overview (all 11 live DB KPIs, Needs Attention, Trends, Recent Activity, 5 non-link Planned nav items, zero phone/storage-key leaks, zero main alerts), AR 390px mobile RTL overview (`dir="rtl"`, zero horizontal overflow, live post-moderation Arabic audit activity feed), real hosted TOTP MFA enrollment/`aal2`, and immediate admin role revocation returning HTTP `404`. Confirmed `active_admins = 0` and `visible_or_pending_listings = 0` afterward.
- Limitations & next:
  - Historical daily snapshots of past total listing/seller counts are not stored in the schema and are honestly omitted; daily bars cover stored daily views/clicks counters only.
  - Sections for Sellers, full Listing Explorer, Analytics, Audit Log, Settings, and Operations remain labeled `Planned` until Phases Admin B–F.
  - Stop after PR #5 merge and hosted staging verification; do not start Phase Admin B until requested.

## Post-merge fix: GoTrue PKCE `email/signup` confirmation AMR — 2026-11-22
- Branch: `fix/pkce-signup-amr-confirmation` (branched cleanly from `main` @ `be8b946`; production and `v2` untouched).
- Root cause: Local (and modern hosted) Supabase GoTrue PKCE email-signup links (`/auth/v1/verify?token=pkce_...&type=signup` → `/[locale]/auth/callback?code=...`) emit JWT `amr = [{"method": "email/signup"}]`, whereas `classifySessionAmr` and migration `022` only recognized `'otp'` (emitted by `verifyOtp(token_hash)`) as an allowlistable signup-confirmation candidate.
- Completed:
  - **PostgreSQL (`supabase/migrations/20261122002400_allowlist_pkce_email_signup_amr.sql`, `supabase/tests/recovery-isolation.test.sql`)**: Updated `private.is_active_account_session(uuid)` so `'email/signup'` is accepted *only* through the existing single-use, server-approved `private.confirmed_signup_sessions` allowlist (requiring `recovery_sent_at is null`, matching confirmation window, and active `auth.sessions` row) while continuing to fail closed on unapproved `email/signup` (including `aal2` `[email/signup, totp]`), mixed claims (`password + email/signup`, `email/signup + otp`, `email/signup + recovery`), and all recovery sessions.
  - **TypeScript (`src/features/auth/validation.ts`, `src/app/[locale]/auth/callback/route.ts`, `src/server/supabase/server.ts`, `src/features/auth/server.ts`)**: Added dedicated `'signup_candidate'` AMR class for `'email/signup'` and `isSignupSessionCandidate(amrClass)` shared across callback approval, `verifiedUserClient()`, and `revokeRestrictedSessionIfPresent()`. Explicitly kept `hasRecoveryAmr()` returning `false` for `'email/signup'` so signup confirmation sessions can never open `/auth/reset-password` or `/auth/recovery`.
  - **Tests (`tests/unit/profile-and-auth.test.ts`, `supabase/tests/recovery-isolation.test.sql`, `tests/e2e/account.spec.ts`, `tests/e2e/admin.spec.ts`)**: Added unit and 11 new pgTAP regression assertions for PKCE `email/signup`, and eliminated three E2E test-assertion races (waiting for `Sign out` redirect before testing `/auth/callback?code=invalid`, allowing GoTrue's `#error=...` fragment after `?error=invalid` on reused recovery links, and scoping `WhatsApp clicks` to `main`).
- Verification:
  - `npm run check` (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` 27/27 routes): **PASSED**.
  - `npm run test:unit`: **39/39 PASSED**.
  - `npm run test:db` (`001`–`024`): **659/659 SQL assertions** across 17 files (`recovery-isolation.test.sql` **45/45**, `admin-overview.test.sql` **40/40**) + **14 concurrency/lock races PASSED** in a disposable scratch DB.
  - Local Playwright E2E (`node scripts/local-app.mjs test` against `local-app.mjs serve` after applying additive migration `024` to local Docker DB): **20/20 PASSED (0 failed, 0 skipped)** across desktop & mobile — including BOTH `account.spec.ts` PKCE email-signup & recovery tests and BOTH `admin.spec.ts` TOTP MFA & Admin A tests.
  - Hosted staging (`padelhub-staging`, `sxghreukdkxclymysryp`):
    - Applied `20261122002400_allowlist_pkce_email_signup_amr.sql` (`024`) via `node scripts/staging-app.mjs migrate` (`24/24` migrations; `0` `ERROR`-level Security Advisors).
    - `node scripts/staging-app.mjs smoke-phase2b` + `verify-revoked-admin`: **13/13 Phase 2B MFA/recovery-isolation checks + 1/1 revocation check PASSED**.
    - `node scripts/staging-app.mjs smoke` + `verify-revoked-admin`: **21/21 full staging + Admin A checks + 1/1 revocation check PASSED**.
    - Verified clean post-test staging state: `active_admins = 0`, `visible_or_pending_listings = 0`.
  - `git diff --check`: **PASSED**.
- Next: Review and merge the fix PR into `main` (not auto-merged); real Resend custom SMTP and live Google OAuth remain owner-blocked until external credentials/DNS are configured.

## Phase UI-A — Modern Minimal Design System, Global Shell & Marketplace — 2026-11-22
- Branch: `feat/ui-a-modern-foundation` (branched cleanly from `origin/main` @ `60bc1f7` after PR #6 merged). Production and `v2` were untouched.
- `v2` Branch Audit & Retirement Recommendation (read-only audit; neither local nor remote `v2` was modified or deleted):
  - `git merge-base main v2` is `9ff8760` (2026-11-16 demo-only baseline); `v2` has 12 commits (`34e134b..bcaaae5`, 54 files changed) and is missing all 24 database migrations (`001`–`024`), Supabase auth/sessions/MFA/recovery, profiles, private photo delivery, listing lifecycle, moderation, reports, analytics, and Admin A.
  - Confirmed `0` open pull requests and `0` git worktrees depend on `v2`.
  - Rejected `v2` additions NOT carried forward: 2.5D/3D floating racket/balls hero (`hero-stage.tsx`, `hero.css`, `public/images/hero/*.webp`), StockX/GOAT glow styling, heavy UI framework dependencies (`radix-ui`, `@base-ui/react`, `shadcn`, `class-variance-authority`, `clsx`, `tailwind-merge`), external Google Fonts (`Outfit`, `Plus_Jakarta_Sans`, `Cairo`), and removal of `images.localPatterns` in `next.config.ts` (which breaks `media-boundary.spec.ts` private photo protection).
  - Useful nonvisual ideas re-implemented cleanly in `main`'s zero-dependency architecture: active filter count badge on the search filter summary, category-specific icons on category pills, and compact schema-backed specification chips (`EU {size}` for shoes, `{weight} g` for rackets) on live marketplace product cards.
- Completed in Phase UI-A:
  - **Design-system foundation & official Canva H-monogram branding (`src/app/globals.css`, `docs/DESIGN_SPEC.md`, `src/components/layout/brand.tsx`, `public/brand/padelhub-logo.svg`, `public/brand/padelhub-logo-dark.svg`, `public/brand/padelhub-mark.svg`, `src/app/icon.svg`)**:
    - Replaced the legacy navy/cobalt/yellow-card palette with a restrained Modern Minimal Courtside Retail token system in both Light (`--canvas: #f7f7f5`, `--surface: #ffffff`, `--surface-soft: #eef2ef`, `--text: #121816`, `--muted: #525e58`, `--border: #dfe3de`, `--accent: #14533c`, `--brand-ink: #111617`, `--focus: #c85a32`) and Dark (`--canvas: #0c100f`, `--surface: #131917`, `--surface-soft: #1a2320`, `--text: #eef2f0`, `--muted: #9aa7a0`, `--border: #25302c`, `--accent: #4ec99b`, `--brand-ink: #eef2f0`, `--focus: #f08c69`) themes, plus semantic condition/status tokens (`--status-new-*`, `--status-used-*`, `--status-warn-*`, `--status-danger-*`).
    - Established a Soft Minimal / Premium Rounded (iOS-inspired) radius hierarchy with proportional nested geometry: `--radius-sm: 8px` (condition/category/spec chips & compact labels), `--radius-control: 12px` (buttons, search input wrapper, filter selects/inputs, header nav/preferences controls, step/feature icon badges), `--radius-card: 18px` (product cards `.listing-card`, step cards, FAQ items, and nested media stages inside `24px` containers), `--radius-panel: 20px` (`.search-panel`, `.features-list`, `.community-banner`, `.empty-state`, `.disclosure`, and mobile hero/inspection containers), `--radius-lg: 24px` (`.hero` and `.inspection-section`), and `--radius-pill: 999px` (`.category-link`, `.hero-badge`, `.result-count`, `.filters-count-pill`, `.card-negotiable-tag`).
    - Fixed sticky-header anchor scrolling (`--sticky-header-offset: 92px` on desktop/tablet `> 700px` and `128px` on mobile `<= 700px` accounting for the 2-row mobile header) via `scroll-margin-top` scoped exclusively to intended page/section anchors (`#equipment-heading`, `#main-content`, `#pending-queue`, `#inspection-heading`, `#features-heading`, `#how-it-works-heading`, `#faq-heading`) without redundant `scroll-padding-top` on `html`, plus `position: fixed` on `.skip-link` so keyboard skip navigation always renders above `.site-header`.
    - Integrated the approved Canva logo (`DAHbmvTuNN8` — `padelhub. — H Monogram Logo (Premium Rounded Variant)`), matched faithfully without a gold ball per owner confirmation: extracted exact vector H monogram + lowercase `padelhub.` wordmark paths into `public/brand/padelhub-logo.svg` (light), `public/brand/padelhub-logo-dark.svg` (dark adaptation), `public/brand/padelhub-mark.svg` (standalone rounded H icon), `src/app/icon.svg` (simplified high-contrast `#14533C` rounded-square badge with crisp white rounded H for `16px`/`32px` browser tabs), and theme-aware inline SVG in `src/components/layout/brand.tsx` with zero double wordmarks and locked LTR visual order across EN and AR.
    - Enforced `tabular-nums` on prices, counts, active-filter badges, spec chips, and step numbers, with zero letter-spacing and balanced line-height (`1.38`–`1.45`) in Arabic RTL (`[dir="rtl"]`).
  - **Global shell (`src/components/layout/site-header.tsx`, `site-footer.tsx`, `messages/en.json`, `messages/ar.json`)**:
    - Redesigned `SiteHeader` as a sticky, blurred (`backdrop-filter: blur(12px)`) minimal retail navigation bar with `Brand`, primary links (`Explore`, `How it works`, `My profile`), a desktop `"Sell equipment"` CTA (`/account/listings`), and `Preferences` (theme selector + `العربية` / `English` locale switcher preserving query params). On mobile (`<= 700px`), collapses cleanly into a 2-row header without horizontal overflow.
    - Redesigned `SiteFooter` with brand summary, safety/trust note (`Manual listing review · Direct WhatsApp coordination · 0% platform commission`), full navigation links, demo link, and signoff.
  - **Homepage & Marketplace browsing (`src/components/sections/hero-section.tsx`, `src/features/marketplace/search-panel.tsx`, `category-pills.tsx`, `listing-card.tsx`, `public-card.tsx`)**:
    - Redesigned `HeroSection` into a compact, 2D courtside retail banner with location pill badge, heading, intro, primary/secondary CTAs (`Browse equipment` → `#equipment-heading` and `List your gear` → `/account/listings`), 3 scannable trust highlights, and framed 2D equipment artwork.
    - Redesigned `SearchPanel` and `CategoryPills` into a unified marketplace command bar with bordered search input, primary submit button, collapsible filter drawer (`<details className="filters">`) with active-filter count badge (`.filters-count-pill`) that auto-expands when filters are active, and category shortcut pills with category-specific icons (`All equipment`, `Rackets`, `Balls`, `Padel shoes`, `Bags`).
    - Unified `ListingCard` (`/demo`) and `PublicCard` (`/` live marketplace and public seller profiles) around a `4:3` image container, semantic `New`/`Used` condition badge (`.condition.is-new` / `.condition.is-used`), category tag, schema-backed spec chip (`EU {size}` for shoes, `{weight} g` for rackets when present), offer type tag, title link, bold `tabular-nums` EGP price (plus `Negotiable` pill when `is_negotiable` is true), and hairline-separated footer with governorate location and seller link + avatar initial.
- `v2` Retirement Completed (owner-authorized): Created & pushed archival tag `archive/v2-final` pointing to `bcaaae5ba9e152a1d37704099271c25e370a2d61`, verified on `origin`, and deleted local and remote `v2` branches.
- Verification:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (**27/27 routes**) **PASSED**.
  - `npm run test:unit`: **39/39 PASSED**.
  - `npm run test:db`: **659/659 SQL assertions** across 17 SQL test files + **14 concurrency/lock races PASSED** in a disposable scratch DB.
  - Local Playwright E2E (`node scripts/local-app.mjs test` against `node scripts/local-app.mjs serve`): **22/22 PASSED (0 failed, 0 skipped)** across desktop (`1280x720`) and mobile (`Pixel 7`) covering `foundation.spec.ts` (14/14, including the strengthened sticky-header `#equipment-heading` exact-spacing `8px–36px` & `.skip-link` focus regression test in both LTR and RTL), `shoe-search.spec.ts` (2/2), `media-boundary.spec.ts` (2/2), `account.spec.ts` (2/2), and `admin.spec.ts` (2/2).
  - Responsive & visual screenshot inspection:
    - Verified **320px, 390px, 768px, 1024px, 1440px** across EN/AR and Light/Dark with zero horizontal overflow, tight `6px–40px` sticky-header anchor gap, non-empty crisp vector logo rendering, and zero duplicate wordmark text.
    - Captured and visually inspected all 8 UI-A screenshots plus 9 branding screenshots (`brand-1-desktop-header-light.png`, `brand-2-desktop-header-dark.png`, `brand-3-mobile-header-en-390.png`, `brand-3-mobile-header-en-320.png`, `brand-4-mobile-header-ar-390.png`, `brand-4-mobile-header-ar-320.png`, `brand-5-footer-logo-light.png`, `brand-5b-footer-logo-dark.png`, `brand-6-favicon-and-assets.png`).
- Next:
  - Merge PR #7 (`feat/ui-a-modern-foundation` → `main`) after GitHub Actions CI & Vercel preview checks pass; stop before Phase UI-B or UI-C.

## Phase UI-B — Premium Buyer Experience Redesign — 2026-11-22
- Branch: `feat/ui-b-buyer-experience` (branched cleanly from `origin/main` @ `d768083` after PR #7 merged). No database migrations, RLS policies, auth/MFA flows, privileged RPCs, or admin moderation logic were modified. Zero new npm dependencies added. Approved H-monogram + `padelhub.` logo preserved without a gold ball.
- Completed in Phase UI-B:
  - **Product detail pages & interactive gallery (`src/features/marketplace/public-detail.tsx`, `product-gallery.tsx`, `mobile-contact-bar.tsx`, `equipment-detail-view.tsx`)**:
    - Built a balanced two-column desktop / mobile-first retail product layout for `/[locale]/equipment/[id]` and `/[locale]/demo/equipment/[id]`, continuing the exact UI-A token system and Soft Minimal / Premium Rounded radius hierarchy (`8px` badges, `12px` controls, `18px` cards, `20px` panels, `24px` major surfaces, pill capsules).
    - Added lightweight, zero-dependency `ProductGallery` using the existing authorization-checked `/api/media/[mediaId]?listing=...&variant=full|thumb` proxy with `4:3` `object-fit: contain` staging, `dir="ltr"` tabular photo counter (`1 / N`), RTL-aware `44px` Prev/Next buttons, `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard navigation, touch swipe support, scrollable thumbnail navigation, and error fallback with retry.
    - Highlighted condition and racket structural damage/repair disclosures prominently (using clean buyer-facing headings without seller-form instructions), rendered only real non-null category-specific specifications (racket year/weight/shape, shoe EU half-size, ball quantity/packaging & availability note, swap preferences), linked the seller mini-card directly to `/@username`, added concise 3-point buyer inspection guidance + honest manual-review disclaimer, distinguished sold/traded/reserved states with unmistakable banners and disabled contact, and added an `IntersectionObserver`-driven `MobileContactBar` on active listings that appears on mobile (`<= 768px`) only after the inline WhatsApp CTA scrolls out of view.
  - **Public seller storefronts & QR sharing (`src/features/profile/public-page.tsx`, `share-profile.tsx`, `src/features/marketplace/seller-profile-view.tsx`)**:
    - Expanded `/[locale]/@username` from the narrow `760px` `.account-page` shell to the full `1240px` `.storefront-page` container with a polished seller hero header (initials avatar, display name, `@username`, Personal/Business pill with explicit non-verification notice on Business accounts, governorate/district, optional favorite racket, bio), UI-A 3-column `.listing-grid` of `<PublicCard>` items, polished empty storefront state, and clean pagination. Preserved `/[locale]/sellers/[username]` (`notFound()`) and `/api/profiles/[id]` (`no-store` 302 QR redirect).
    - Upgraded `ShareProfile` with accessible Copy link feedback + manual fallback input and a refined QR panel displaying the lazy-loaded high-contrast `#000`/`#fff` PNG (`margin: 4`) inside a crisp `#ffffff` quiet-zone frame in both light and dark modes with PNG download (`padelhub-{username}-qr.png`).
  - **Accessible buyer report dialog (`src/features/reports/forms.tsx`)**:
    - Replaced the inline `<details>` disclosure in `ReportForm` with a subtle trigger button opening a native HTML `<dialog>` (`showModal()`), supporting initial focus, inert background, Escape/backdrop close with focus restoration to the trigger button, controlled input retention across validation and unauthenticated responses, live character counter (`0 / 1,000`), localized validation/status states, and reporter privacy assurance. Kept `submitReport`, rate limits, moderation rules, and `ResolveForm` intact.
  - **Localization & styling (`messages/en.json`, `messages/ar.json`, `src/app/globals.css`)**:
    - Added full EN/AR translations for gallery controls, disclosures, specifications, trust guidance, storefront sharing/QR, and reporting; enforced logical CSS properties, RTL directional icon mirroring, dark-mode contrast parity, `44px` touch targets, and reduced-motion compliance.
- Verification:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (**27/27 routes**) **PASSED**.
  - `npm run test:unit`: **39/39 PASSED**.
  - `npm run test:db`: **659/659 SQL assertions** across 17 SQL test files + **14 concurrency/lock races PASSED** in a disposable scratch DB.
  - Local Playwright E2E (`node scripts/local-app.mjs test` against `node scripts/local-app.mjs serve`): **26/26 PASSED (0 failed, 0 skipped)** across desktop (`1280x720`) and mobile (`Pixel 7`), including new `tests/e2e/buyer-experience.spec.ts` covering demo + live used racket with disclosures, shoes with EU 43.5, swap-only racket, sold & traded states with disabled contact, public & empty business seller storefronts, QR PNG decode & redirect, copy link feedback, report dialog focus/Escape/validation/unauthenticated retention/submission, mobile gallery & sticky bar, EN/AR LTR/RTL, light/dark computed contrast, and zero horizontal overflow across `320px`, `390px`, `768px`, `1024px`, and `1440px`.
  - Visually inspected all 9 captured screenshots in `.cache/ui-b-screenshots/` (caught and fixed seller-form wording in public buyer/storefront labels, Arabic RTL gallery counter directionality, sold-state availability prompt, narrow-screen seller metadata wrapping, and verified crisp dark-mode contrast and fully loaded storefront images).
  - Post-PR #8 review polish: suppressed availability confirmation timestamp (`last_confirmed_available_at`) and active-inquiry meetup tips on inactive (`sold`/`traded`/`reserved`) detail pages, with explicit Playwright regression coverage when `last_confirmed_available_at` is populated.
- Next:
  - Visually verify the updated Vercel preview, confirm green CI/preview checks on PR #8, and merge PR #8 into `main` (stop before UI-C or Admin B–F).

## Brand Identity Update — PadelHub → Raketna (راكتنا) — 2026-11-22
- Branch: `feat/rebrand-raketna` (branched cleanly from merged `main` @ `262dfea` after PR #8 merged). Implemented and verified locally only; not pushed or deployed to production.
- **Approved Logo Source of Truth**: Canva design `DAHbnOJciG0` (*"Raketna — Approved Rounded R Logo (Original PadelHub Font)"*). Extracted exact vector geometry for the rounded deep forest green (`#14533C`) uppercase `R` monogram and exact lowercase `raketna.` (`#111617`, `GreycliffCF-Bold`) wordmark from the Canva vector PDF export without redesigning strokes, fonts, or spacing.
- **Completed**:
  - **Production logo & browser icon assets (original `public/brand/padelhub-*.svg` files retained untouched for rollback)**:
    - `public/brand/raketna-logo.svg`: Primary horizontal SVG (`viewBox="0 0 154 39"`, `#14533C` R + `#111617` `raketna.`, transparent background).
    - `public/brand/raketna-logo-light.svg`: Off-white (`#FAF9F6`) horizontal SVG (`viewBox="0 0 154 39"`, transparent background) for dark and brand-green backgrounds.
    - `public/brand/raketna-icon.svg`: Standalone rounded `R` monogram SVG (`viewBox="0 0 64 64"`, `#14533C`, optically centered).
    - `src/app/icon.svg` and `src/app/favicon.ico`: Crisp multi-size (`16x16`, `32x32`, `48x48`) and vector favicons (`#FAF9F6` rounded `R` on `#14533C` rounded-square badge, verified legible at `16px` and `32px`).
    - `src/app/apple-icon.png` and `public/apple-touch-icon.png`: `180x180` Apple touch icon (`#FAF9F6` rounded `R` on full-bleed `#14533C`).
  - **Reusable `BrandLogo` component & website branding surfaces**:
    - Added `src/components/layout/brand-logo.tsx` supporting `variant="horizontal" | "icon"`, `tone="auto" | "dark" | "light"`, optional `size="sm" | "md" | "lg"`, accessible `decorative`/`label` props, and locked `direction: ltr` visual order across EN and AR. Updated `src/components/layout/brand.tsx` to wrap/re-export `BrandLogo`.
    - Updated `SiteHeader`, `SiteFooter`, and auth screens (`AuthPage`, `ForgotPasswordPage`, `ResetPasswordPage`, adding a restrained rounded `R` emblem badge above auth headings).
    - Aligned semantic brand tokens in `src/app/globals.css` with the approved palette: Light `--canvas: #faf9f6`, `--text` / `--brand-ink: #111617`, `--accent: #14533c`; Dark `--canvas: #111617`, `--surface: #181f20`, `--surface-soft: #20292a`, `--text` / `--brand-ink: #faf9f6`, `--accent: #4ec99b` (preserving WCAG AA/AAA contrast and functional status/focus tokens).
    - Updated localized SEO/Open Graph metadata in `src/app/[locale]/layout.tsx` and `src/features/auth/metadata.ts` (keeping `robots: { index: false, follow: false }` intact), all visible EN/AR brand copy in `messages/en.json` and `messages/ar.json` (`Raketna` / `راكتنا`), QR download filename (`raketna-{username}-qr.png` in `src/features/profile/share-profile.tsx`), admin TOTP issuer label (`Raketna admin` in `src/features/admin/actions.ts`), section anchor `#why-raketna`, static HTML email templates in `supabase/templates/`, and `docs/DESIGN_SPEC.md`.
    - No Supabase schemas, migrations, RLS policies, auth/authorization logic, listing/search/dashboard logic, `PADELHUB_*` env vars, routes, package/repo names, or production domain were changed.
- **Verification**:
  - `npm run check`: `eslint .`, `next typegen && tsc --noEmit`, and `next build --webpack` (**29/29 routes** including `/icon.svg` and `/apple-icon.png`) **PASSED**.
  - `npm run test:unit`: **39/39 PASSED**.
  - `npm run test:db`: **659/659 SQL assertions** + **14 concurrency/lock races PASSED**.
  - Local Playwright E2E (`node scripts/local-app.mjs test` against `node scripts/local-app.mjs serve`): **26/26 PASSED (0 failed, 0 skipped)** across desktop (`1280x720`) and mobile (`Pixel 7`).
  - Verified HTTP `200` on all 7 new Raketna assets + all 3 preserved PadelHub rollback assets, verified `<head>` icon links and localized Open Graph/title metadata with `0` visible `PadelHub` strings across 9 routes, verified exact `#FAF9F6` / `#111617` computed colors and `0px` horizontal overflow across `1440px`, `390px`, and `320px` (EN LTR & AR RTL, Light & Dark), and visually inspected all captured desktop/mobile/auth/footer/asset screenshots.
- **Next**:
  - Review the local Raketna branding walkthrough and approve before creating a PR, deploying to staging/production, updating Supabase Cloud auth email templates, or changing domain/infrastructure identifiers.

## Phase UI-C — Premium Seller Experience & Uniform 3–4 Photo Rules — 2026-11-25
- Branch: `feat/ui-c-seller-experience` (branched cleanly from merged `main` @ `6ad10b2`, including PR #9 Raketna rebrand). Local verification only; hosted staging/production were not modified and no PR was auto-merged. Zero new npm dependencies added.
- **Completed**:
  - **Uniform 3–4 Listing Photo Rule across ALL Categories (`rackets`, `balls`, `shoes`, `bags`)**:
    - Updated `src/lib/domain/equipment.ts` (`MIN_LISTING_PHOTOS = 3`, `MAX_LISTING_PHOTOS = 4`, all four `CATEGORY_CONFIG` entries set to `minPhotos: 3, maxPhotos: 4`) and `src/features/photos/types.ts` (`PHOTO_LIMITS.minPerListing = 3`, `maxPerListing = 4`).
    - Added forward-only PostgreSQL migration `supabase/migrations/20261125002500_photo_rules_and_seller_dashboard.sql` (zero edits to previously applied migrations `001`–`024`):
      - `private.check_photo_count()`, `public.submit_listing()`, and `private.decide_listing()` enforce `3..4` photos for all new submissions and approvals across all four equipment categories.
      - `public.save_listing_photo()` rejects attaching a 5th photo (`PT409 'Four photos maximum'`) while preserving in-place photo replacement without consuming an extra slot, and `public.update_listing_draft()` caps `cardinality(p_media_ids) <= 4` while leaving attachments untouched on text-only edits.
      - **Legacy 5–6 photo compatibility**: `public.listing_media.sort_order check (sort_order between 0 and 5)` is preserved, zero photos are automatically deleted or detached, already-published (`active`, `reserved`, `sold`, `traded`) listings with 5–6 photos continue displaying/delivering all attached photos publicly and transitioning cleanly to `sold`/`traded`/`archived`/`withdrawn`, and pre-existing 5–6 photo drafts retain all photos during text edits and in-place replacements (including slots `4..5`) while blocking further additions and requiring 3–4 photos for fresh submission.
      - Extended `public.get_my_listings()` with backwards-compatible dashboard fields (`offer_type`, `price_egp`, `is_negotiable`, `condition`, `version`, `updated_at`, `cover_media_id`, `photo_count`, and owner-only `rejection_reason` gated to `status = 'rejected' and last_decision = 'rejected'`) and extended `public.get_my_photo_drafts()` with `status` and `photo_count` using existing `padelhub_listing_writer` RLS policies with zero new table grants.
  - **Seller Dashboard (`src/features/listings/index-page.tsx`, `seller-listings-board.tsx`, `actions.ts`, `src/features/analytics/summary.tsx`)**:
    - Built a full-width responsive `1240px` seller workspace displaying seller identity, Personal/Business designation, public profile & WhatsApp readiness indicators, a prominent **Create listing** card, real listing counts grouped across Total, Published, Waiting for approval, Needs correction, Draft, Sold / Traded, and Archived (zero invented revenue/sales/verification/engagement metrics), status filter tabs, preserved owner-only `Listing activity` views summary (excluding WhatsApp clicks), 3-step empty onboarding guide, and rich listing cards with `4:3` cover thumbnails, photo count badges (`X / 4`), semantic status/category/condition badges, EGP price/swap label, visible inline admin rejection feedback with `"Fix & resubmit"`, and optimistic-versioned lifecycle actions (`Mark as sold`, `Mark as traded`, `Archive listing`, `Relist for approval`, `Withdraw to edit`).
  - **Listing Creation & Editing (`src/features/listings/editor-page.tsx`, `listing-form.tsx`, `validation.ts`, `types.ts`)**:
    - Redesigned the mobile-first 4-category editor with a two-column desktop / single-column mobile workspace: 5 logical sections (Equipment basics, Condition & disclosures, Offer & pricing, Pickup location, and optional Racket specifications `<fieldset>`), clear Required/Optional badges, conditional `brand_custom` and `offer_type` price/swap fields, inline field-level validation (`getListingFieldErrors`) preserving all entered inputs, prominent top rejection-reason banner for rejected listings, and a sticky sidebar featuring **Product photos** progress/thumbnails and a live 5-item **Submission readiness** checklist (`getListingSubmissionReadiness`). Preserved racket sale/swap/both + damage/repair + optional year/weight/shape, shoe EU 20–55 half sizes, balls quantity/packaging/availability, and bags sale-only behavior.
  - **Photo Manager Redesign (`src/features/photos/photo-page.tsx`, `photo-form.tsx`)**:
    - Upgraded `/[locale]/account/photos` with a `3 required · 4 maximum` header and draft switcher (`X/4`), `X of 4 photos` counter with 4-segment visual meter, responsive `2x2` `.photo-grid` pairing saved photos (cover badge, slot index, `"Replace photo"`) with visual empty slots (`Slots 1–3 Required`, `Slot 4 Optional`), styled upload card with EXIF privacy notice, local image preview (`URL.createObjectURL`) with filename/size and clear button before upload, live XHR progress bar + percentage readout, replacement mode highlight banner, and clear return navigation to the listing editor. Preserved the entire synchronous Sharp WebP (`320`/`800`/`1600`) EXIF-stripped pipeline, private `media-private` bucket, SHA-256 manifest verification, and double-checked `/api/media/[mediaId]` delivery unchanged.
  - **Seller Profile Management (`src/features/profile/profile-page.tsx`, `profile-form.tsx`, `types.ts`, `validation.ts`)**:
    - Redesigned `/[locale]/account` with a seller identity hero, immutable `@username` notice, Personal/Business account type selector (with non-verification disclosure), character-counted bio (`0 / 500`, `dir="ltr"`), explicit opt-in cards for public visibility and WhatsApp consent saved via separate atomic versioned actions, a **Public vs. private information** guide, and embedded **Share this storefront** (`ShareProfile` copy link + lazy-loaded QR code + PNG download) when public and active.
  - **Localization, Styling & Docs (`messages/en.json`, `messages/ar.json`, `src/app/globals.css`, `docs/PHOTOS.md`, `docs/PRODUCT_PLAN.md`, `docs/DESIGN_SPEC.md`, `docs/ARCHITECTURE.md`)**:
    - Updated all EN and Egyptian Arabic copy for uniform 3–4 photo rules and UI-C surfaces, removed stale placeholder notes, added semantic light/dark token styles using logical CSS properties, `tabular-nums`, Soft Minimal / Premium Rounded radii, and `>= 44px` touch targets, and documented the 3–4 photo rule and legacy 5–6 photo compatibility across project docs.
- **Verification**:
  - `npm run check` (`eslint .`, `next typegen && tsc --noEmit`, `next build --webpack` **29/29 routes**): **PASSED**.
  - `npm run test:unit`: **42/42 PASSED** (including new tests for `MIN_LISTING_PHOTOS = 3` / `MAX_LISTING_PHOTOS = 4`, `getListingFieldErrors`, `getListingSubmissionReadiness`, `parseOwnerListingSummaries`, and `parsePhotoDraftSummaries`).
  - `npm run test:db` (`001`–`025`): **685/685 SQL assertions** across 18 test files (including **21/21** in new `supabase/tests/photo-rules-and-dashboard.test.sql` covering 0/1/2/3/4/5 photos + replacement + approval across all 4 categories, legacy 5–6 photo preservation/lifecycle/replacement compatibility, and enriched `get_my_listings` / `get_my_photo_drafts` isolation) + **16/16 concurrent lock/race & isolation checks PASSED** in a disposable scratch DB.
  - Local Playwright E2E (`node scripts/local-app.mjs test --workers=1` against `node scripts/local-app.mjs serve` after applying forward-only migration `025` to local Docker DB): **28/28 PASSED (0 failed, 0 skipped)** across desktop (`1280x720`) and mobile (`Pixel 7`), including new `tests/e2e/seller-experience.spec.ts` covering onboarding, profile editing & QR decode on `/account`, 4-category field validation & 0–5 photo enforcement + replacement, admin rejection → dashboard/editor visibility → correction → resubmission → approval → 4-photo buyer gallery, dashboard lifecycle transitions (`Mark as traded` → `Relist for approval` → `Archive listing`), zero `pageerror`s, and `0px` horizontal overflow across `320px`, `390px`, `768px`, `1024px`, and `1440px` in EN LTR & AR RTL and Light & Dark themes.
  - Visually inspected all captured UI-C desktop/mobile/EN/AR/light/dark screenshots in `.cache/ui-c-screenshots/`, catching and fixing three polish items (Arabic RTL bio counter directionality `dir="ltr"`, balanced mobile status-count grid with full-width Total card over a `2x3` grid, and eager thumbnail loading for top dashboard cards), then rebuilt and re-verified 28/28 E2E tests and re-inspected the updated screenshots.
- **Follow-up hardening & hosted staging verification (2026-11-25)**:
  - **Safe photo detachment without Storage deletion (`supabase/migrations/20261125002600_photo_detach_and_legacy_relist.sql`, `src/features/photos/actions.ts`, `photo-form.tsx`)**: Added `public.detach_listing_photo(p_listing_id, p_expected_version, p_media_id)` (owned by `padelhub_listing_writer`, zero new grants, deterministic `media_assets` lock order) and a **"Remove from draft"** action on every photo card in Photo Manager. Detaching removes only the `listing_media` link and compacts remaining `sort_order` to `0..N-1` while keeping `media_assets` and `media-private` Storage objects completely intact (owner still gets HTTP `200`; public/anonymous gets `404`), eliminating any dead end for legacy 5–6 photo drafts.
  - **Legacy `sold` / `traded` / `archived` relist workflow (`migration 026`, `src/features/listings/listing-form.tsx`, `seller-listings-board.tsx`)**: Extended `public.change_listing_status` with `'reopen'` (`sold`/`traded`/`archived` → private `draft`, retaining all photos and preserving atomic `'relist'` rollback behavior). On Seller Dashboard and Listing Editor, listings whose photo count falls outside 3–4 (either legacy 1–2 photos or legacy 5–6 photos) explain the exact photo requirement and promote **"Return to draft to edit"** so sellers can add or detach photos and submit cleanly for fresh manual admin approval.
  - **Local verification after migration `026`**:
    - `npm run check` (`eslint`, `next typegen && tsc --noEmit`, `next build --webpack` **29/29 routes**): **PASSED**.
    - `npm run test:unit`: **42/42 PASSED**.
    - `npm run test:db` (`001`–`026`): **700/700 SQL assertions** across 18 test files (`photo-rules-and-dashboard.test.sql` **36/36**, covering photo detachment, `sort_order` compaction, Storage/asset preservation, legacy 6-photo `sold` → `reopen` → detach twice → submit, and legacy 1-photo `archived` → `reopen` → add 2 photos → submit) + **16/16 concurrent lock/race & isolation checks PASSED**.
    - Local Playwright E2E (`node scripts/local-app.mjs test --workers=1`): **28/28 PASSED (0 failed, 0 skipped)** across desktop & mobile, including browser verification of UI photo detachment (preserving private `200` Storage access), legacy 5-photo draft trim-to-4-and-submit, and legacy 2-photo archived reopen-add-3rd-and-submit.
  - **Hosted staging verification (`padelhub-staging`, `sxghreukdkxclymysryp`, `eu-central-1`)**:
    - Applied forward-only migrations `025` and `026` via `node scripts/staging-app.mjs migrate` (`26/26` migrations present; `21/21` public/private tables with `ENABLE` + `FORCE ROW LEVEL SECURITY`; `0` direct `anon`/`authenticated`/`PUBLIC` table grants; `7/7` updated/new RPCs `SECURITY DEFINER` with `set search_path = ''`; `0` `ERROR`-level Supabase Security Advisors).
    - Ran live `node scripts/staging-app.mjs smoke` + immediate admin revocation + `node scripts/staging-app.mjs verify-revoked-admin` against production Next.js connected to `padelhub-staging`: **22/22 smoke checks + 1/1 immediate revocation check PASSED (0 failed, 0 skipped)** — covering uniform 3–4 photo enforcement, 2-photo submit rejection (`23514`), 5th photo upload rejection (`409 photoLimit`), safe UI photo detachment (`4 -> 3`) preserving private `200` owner Storage access (`404` anonymous), Seller Dashboard EN desktop & AR 390px mobile rejection visibility with `0px` overflow, real TOTP MFA admin review & Admin A overview, `sold` → `reopen` to private draft with immediate `404` public/WhatsApp/photo revocation, and post-smoke clean state (`active_admins = 0`, `visible_or_pending_listings = 0`).
- **Limitations & next**:
  - Hosted staging (`padelhub-staging`) is verified through migration `026`; production environment and external SMTP/Google OAuth remain intentionally untouched.
  - Admin B–F, checkout/reservations/chat, and domain/DNS changes remain intentionally out of scope.
  - Review PR `feat(ui): UI-C — Premium Seller Dashboard, Listing Editor & Photo Manager` on `feat/ui-c-seller-experience` before merging into `main`.

## Media Optimization V1 — Client-Side Image Optimization & Efficient Public Delivery — 2026-11-25
- Branch: `feat/media-optimization-v1` (branched cleanly from merged `main` @ `bb8afe2`, after PR #10 UI-C merged). Local verification only; hosted staging/production were not modified and no PR was auto-merged.
- **Completed**:
  - **Stage A — Client-side image preparation (`src/features/photos/client/`, `libheif-js@1.23.5`)**:
    - Built reusable client image pipeline (`constants.ts`, `format.ts`, `heic.ts`, `encode-canvas.ts`, `worker.ts`, `prepare-image.ts`) supporting JPEG, PNG, WebP, HEIC, and HEIF up to 50 MB / 65 MP (including 48 MP iPhone photos).
    - Implemented magic-byte sniffing, JPEG/PNG/WebP EXIF orientation & header dimension parsing, animated GIF/APNG/WebP rejection, upright pass-through skip (`<= 2000 px`, `<= 1 MB`), decode-time resizing (`createImageBitmap`), Web Worker + `OffscreenCanvas` with main-thread `<canvas>` fallback, feature-detected WebP encoding with alpha-safe JPEG white-compositing fallback, adaptive quality/dimension ladder guaranteeing outgoing payloads `<= 4,000,000` bytes, and explicit resource cleanup (canvas reset, `ImageBitmap.close()`, `ObjectURL` revocation, WASM handle `.free()`, worker termination).
    - Added single zero-transitive-dep HEIC fallback (`libheif-js@1.23.5`, LGPL-3.0) loaded lazily via dynamic `import('libheif-js/wasm-bundle.js')` ONLY when native browser decoding cannot decode HEIC (**0 bytes** on initial load; **711 KB gzipped** isolated async Webpack chunk), verified against a real `libx265` HEVC-encoded `.heic` fixture (`tests/fixtures/real-hevc-sample.heic`).
  - **Stage B — Bounded idempotency, server upload hardening & multi-photo seller queue**:
    - Added forward-only migration `supabase/migrations/20261125002700_photo_upload_idempotency.sql` (`private.photo_upload_idempotency` with `ENABLE` + `FORCE ROW LEVEL SECURITY` and zero client grants, service-only `get_photo_upload_receipt`, and backwards-compatible trailing `p_upload_key` on `save_listing_photo`) plus 18 pgTAP assertions in `supabase/tests/photo-idempotency.test.sql` (and updated `foundation.test.sql` table count 21 → 22).
    - Split pure photo handlers into `src/features/photos/handlers.ts`, reordered concurrency reservation (`maxConcurrent = 2`) BEFORE `consume_photo_upload` so saturated `503` responses never burn rate-limit allowance, aligned server upload body limit to `4,000,000` bytes (`maxUploadBytes`) while keeping `8 MiB` (`maxStoredBytes`) for stored manifests, added owner reconciliation endpoint `GET /api/listings/[listingId]/photos?uploadKey=...`, set `maxDuration = 60`, and added privacy-safe structured telemetry (`src/features/photos/telemetry.ts`).
    - Upgraded `PhotoForm` (`src/features/photos/photo-form.tsx`, `upload-transport.ts`, `messages/en.json`, `messages/ar.json`, `src/app/globals.css`) to a sequential multi-photo queue (1–4 photos within available slots, per-item previews/size deltas/progress/cancel/retry, direct plain-text/HTML `413` handling, `Retry-After` `429` handling, conflict pause + reconciliation, single `router.refresh()` per completed batch, preserved UI-C replacement & safe photo detachment).
  - **Stage C — Public delivery optimization & ETag revalidation**:
    - Updated `deliverPhoto` so approved public `?listing=` requests verify anonymous DB eligibility first (`get_photo_delivery(asset, null, listing)`) with **0** `verifiedUserClient()` / `auth.getUser()` / MFA calls, fail closed on DB outages (`503 private, no-store`) with no auth fallback, and return `Cache-Control: private, no-cache` + `ETag: "<selected-variant-sha256>"` with Storage-free `304 Not Modified` on matching `If-None-Match` (`GET` & `HEAD`). Revoked listings return `404 private, no-store` even with a prior `ETag`; owner previews and admin review photos remain `private, no-store` without ETags.
    - Audited buyer image tags (`PublicCard` `decoding="async"`, `ProductGallery` `fetchPriority="high"` on first slide) and updated `scripts/staging-app.mjs` checks for the 4 MB limit and public ETag/304 + revocation behavior.
  - **Stage D — Benchmarks & capacity analysis**:
    - Measured Option B double-compression visual quality vs. server-only across representative equipment scenes (racket carbon/crack/text: `5,419 KB → 748 KB`, `-86.2%`, 36.35 dB full / 40.97 dB card PSNR; live Chromium E2E 12.34 MB noisy JPEG: `12,340,547 B → 792,282 B`, `-93.6%`, stored `377,476 B`, `257 ms` server Sharp, `3,432 ms` E2E, visually verified crisp cracks/scratches/text).
    - Benchmarked Sharp pipelines & Storage uploads and adopted single-decode `1600 px` sRGB raw + bounded parallel WebP encoding (`372.7 ms → 235.3 ms` `-36.9%` wall, `-18.2%` CPU, `-68.3%` peak RSS delta on 12 MP raw) and bounded-parallel 3-variant Storage uploads (`159.4 ms → 65.3 ms` local `-59.0%`).
    - Verified Supabase Free tier storage/egress capacity tables in `docs/PHOTOS.md` and confirmed live Vercel preview runs functions in `iad1` (`X-Vercel-Id: fra1::iad1::...`) vs. Supabase `eu-central-1` (Frankfurt).
- **Pre-PR review hardening (2026-11-25)**:
  - **Single-flight client preparation scheduler (`src/features/photos/client/prep-scheduler.ts`, `prepare-image.ts`)**: Replaced direct `prepareItem()` calls from the upload path with a dedicated single-flight `PreparationScheduler` enforcing strictly `<= 1` concurrent decode/resize/encode operation across file selection, upload start, cancellation, and retries, plus worker-level mutex & exact-worker-instance termination guards in `prepare-image.ts` so cancelling one large photo can never race or kill another job's worker.
  - **Cancelled-upload retry, abortable backoff, pre-retry reconciliation & retry gates (`src/features/photos/client/queue-controller.ts`, `upload-transport.ts`, `photo-form.tsx`)**:
    - Fixed cancelled-upload and cancelled-replacement retries (`cancelled` items retain prepared blob, preview thumbnail, `uploadKey`, and `replaceTargetId`, and transition cleanly out of `cancelled` on Retry).
    - Bound one per-attempt `AbortController` across pre-retry reconciliation, XHR upload, post-failure reconciliation, and `sleepWithSignal` backoff delays so clicking **Cancel** during retry backoff immediately aborts and sends zero further automatic requests.
    - Treated cancelled and interrupted in-flight uploads as potentially committed (`needsReconcile = true`), reconciling `GET /api/listings/{id}/photos?uploadKey=...` before any retry POST so already-committed uploads and replacements resolve directly to `saved` with zero duplicate POSTs or attachments.
    - Enforced unresolved conflict (`hasConflict`) and live `Retry-After` cooldown gates on both batch Upload and individual Retry buttons (UI + controller guard) so individual retries cannot bypass explicit Reload draft reconciliation or server retry timing restrictions.
  - **LGPL-3.0 HEIC decoder compliance (`scripts/sync-heic-assets.mjs`, `src/features/photos/client/heic.ts`, `THIRD_PARTY_NOTICES.md`, `public/licenses/`, `site-footer.tsx`, `about/page.tsx`)**:
    - Switched from Webpack bundling of `libheif-js` to staging the unmodified upstream ES module `/vendor/libheif/libheif-bundle.mjs` + `/vendor/libheif/LICENSE.txt` at install/build time (gitignored binary, `0` Webpack warnings, `0` bytes bundled into app chunks, LGPL-3.0 §4(d)(1) standalone runtime replaceability).
    - Committed `THIRD_PARTY_NOTICES.md`, `public/licenses/libheif-js-NOTICE.txt`, and verbatim `public/licenses/libheif-js-LICENSE.txt` (full LGPL-3.0 + GPL-3.0 + MIT), and added localized EN/AR runtime notice links in `SiteFooter` and `/[locale]/about#open-source-notices`.
  - **Separate checklists**: Added `docs/MEDIA_PHYSICAL_DEVICE_CHECKLIST.md` and `docs/MEDIA_STAGING_MIGRATION_RUNBOOK.md`.
  - **Reconciliation snapshot consistency & non-regressing idempotent replays**:
    - Added bounded re-fetch + fail-closed (`503 private, no-store`) consistency check `ensureConsistentListingForReceipt()` in `src/features/photos/handlers.ts` for both `reconcileListingPhotos()` and `uploadPhoto()` early idempotent replays so returned listing snapshots can never predate a concurrently committed upload receipt, and early replays always return `Math.max(listing.version, receipt.version)`.
    - Updated `public.save_listing_photo` in `supabase/migrations/20261125002700_photo_upload_idempotency.sql` (unmerged local-only migration `027`) so row-locked idempotent replays return `greatest(l.version, existing_receipt.resulting_version)` and authoritative `media_ids`.
    - Enforced strict client-side monotonic snapshot updates (`applyAuthoritativeSnapshot`) and defensive receipt consistency validation (`isConsistentReconcileData`) in `src/features/photos/client/queue-controller.ts` and `src/features/photos/photo-form.tsx` so delayed idempotent replays can never regress the client's confirmed listing version.
- **Verification**:
  - `npm run check` (`eslint .` 0 errors/0 warnings, `next typegen && tsc --noEmit`, `node scripts/sync-heic-assets.mjs && next build --webpack` **29/29 routes**, **0 Webpack warnings**): **PASSED**.
  - `npm run test:unit`: **59/59 PASSED** (including new handler tests in `tests/unit/photos-delivery-and-upload.test.ts` for interleaved-commit bounded re-fetch, persistent-stale fail-closed `503`, and non-regressing advanced-version replay, plus client monotonicity & inconsistent-reconcile rejection tests in `tests/unit/photo-queue-and-scheduler.test.ts`).
  - `npm run test:db` (`001`–`027`): **720/720 SQL assertions** across 19 test files (including **20/20** in `supabase/tests/photo-idempotency.test.sql` covering delayed replay after version `2 → 3 → 4` returning `version = 4` + authoritative `media_ids`, and `22/22` FORCE RLS tables in `foundation.test.sql`) + **16/16 concurrent lock/race & isolation checks PASSED** in a disposable scratch DB.
  - Local Playwright E2E (`node scripts/local-app.mjs test`): **6/6 PASSED** across desktop & mobile on final commit (`media-optimization.spec.ts`, `seller-experience.spec.ts`, `account.spec.ts`), following full **30/30 PASSED** desktop & mobile suite on the prior commit (`f01b7b7`).
  - `git diff --check`: **PASSED**.
- **Limitations & physical device gaps**:
  - Automated browser tests ran in Chromium (Desktop 1280/1440px + Playwright Pixel 7 mobile emulation at 390px). Desktop Safari/WebKit, Firefox, and **physical iPhone (iOS Safari / Chrome on iOS) and physical Android Chrome devices** remain unverified locally — follow [MEDIA_PHYSICAL_DEVICE_CHECKLIST.md](MEDIA_PHYSICAL_DEVICE_CHECKLIST.md).
  - Migration `027` was applied and verified locally only; hosted `padelhub-staging`, production, and Vercel region (`iad1` → `fra1`) remain untouched pending owner approval — follow [MEDIA_STAGING_MIGRATION_RUNBOOK.md](MEDIA_STAGING_MIGRATION_RUNBOOK.md).


## Phase Admin B — Listing Management — 2026-11-26

- Branch: `feat/admin-b-listing-management`, based on latest `origin/main` at `4dd0357` (merged PR #11). Preserved pre-existing `.gitignore`/`.vercelignore` edits outside this feature. `v2` untouched.
- Implemented the dedicated `/[locale]/admin/listings` workspace with server-side literal search, all nine lifecycle statuses, category/account-type/governorate filters, deterministic creation/update/oldest-pending sorting, 24-row pagination, global status counts and exact filtered totals. URL validation bounds search/page values, resets pagination on filter submission, and validates internal return links.
- Reused AdminShell, Admin A overview, verified admin/MFA gate, domain enums, review parsers/forms, encrypted snapshots, approval/rejection RPCs, public eligibility predicate and private photo proxy. Inventory uses protected thumb variants; inspection uses card/full variants and graceful unavailable-photo fallbacks. Lifecycle status and public eligibility are displayed separately. Loading begins after authorization so unauthorized responses retain 404 semantics.
- Migration `028` adds inventory and inspection RPCs plus reason-required, version/content/profile/manifest-checked direct removal with atomic audit, existing lock ordering and READ COMMITTED enforcement. The existing review capability/RLS policies are reused with no new tables, table grants, indexes, dependencies or infrastructure. Admin photo inspection now covers current ready attachments across lifecycle states; MFA, revocation, pre/post-download checks and no-store remain intact. Historical/saved photos are retained.
- Extended EN/AR, RTL, light/dark responsive table/stacked-row presentation; pending controls are absent in inspection mode. Removed listings retain an authorized inspection view and latest moderation reason, without restoration controls.
- Checks:
  - `npm run check`: passed, lint 0 errors/0 warnings, type generation/TypeScript passed, production build 31 generated routes. Initial sandbox EPERM was resolved by the normal approved execution path.
  - `npm run test:unit`: 63/63 passed, including four inventory URL/DTO tests and unavailable-draft-media parsing assertions.
  - `npm run test:db`: 798/798 SQL assertions across 20 files (78 new inventory assertions), all existing races/isolation checks plus two new observed-lock removal races and two fixed-snapshot removal rejection attempts passed. Scratch database removed.
  - Full local Chromium run: 28/30 passed initially; failures were confined to the expanded admin scenario. Corrected hidden streaming selectors, report fixture pagination, and the anonymous-vs-owner media assertion. Final targeted reruns passed: mobile 1/1 and desktop 1/1. All 30 distinct regression scenarios therefore passed across the full run and targeted reruns (not claimed as one clean 30/30 run).
  - Layout matrix: 320/390/768/1440px × EN/AR × light/dark for overview, review and inventory, with content-ready waits and zero horizontal overflow. Desktop EN light and mobile AR dark inventory screenshots inspected; all inventory/account names and photos are synthetic. No physical-device claims.
  - `git diff --check`: passed.
- Migration 028 applied only to local Supabase after confirming 027. Hosted 027 verification and physical-device media tests remain separate release gates; hosted 028 migration/smoke tests require owner authorization. No hosted migrations, deployment command, billing, service provisioning, or merge performed. No Admin C work.
- Decisions: direct removal applies only when the existing shared predicate confirms a public detail page (including eligible reserved/sold/traded states); pending approval/rejection remains unchanged. No additional indexes are justified for the pilot; inventory matching is bounded and server-side. Nonpublic incomplete-media inspection is read-only and never substitutes a decision snapshot.
- Next: review the focused Admin B PR; authorize hosted migration verification separately, then complete outstanding pilot release gates. Stop before Admin C.


## PR #12 final pre-merge validation — 2026-11-26

- Final implementation commit: `4f9955354bf55fccfe94a22965d505b06ac6bf84`. Added `listing.removed` → `listingRemoved` to Admin A's existing activity mapping with EN “Removed listing” and AR “إزالة الإعلان”. Added one targeted unit test with five assertions covering the mapping, both labels, and distinction from report-based removal.
- `npm run check`: passed — lint 0 errors/0 warnings, TypeScript and production build (31 generated routes).
- `npm run test:unit`: **64/64 passed**, 0 failed, 0 skipped.
- `node scripts/local-app.mjs test --workers=1`: **30/30 passed in one clean run (4.5 minutes)**, 0 failed, 0 skipped, no retries. Ran against the rebuilt production app with local Supabase and synthetic fixtures, covering desktop/mobile accounts, admin approvals/rejections/removal/revocation, buyer/seller/report workflows, EN/AR/RTL/themes/layouts, and Media Optimization V1. This supersedes the earlier combined-run result.
- `git diff --check`: passed. Database contracts are unchanged by this follow-up; the previous 798/798 SQL assertions and concurrency/isolation passes remain the database evidence, not a newly rerun DB suite.
- Remote checks on the final implementation: [GitHub Foundation checks #99](https://github.com/zeyadkhaled2/padel-hub/actions/runs/45788783946) **success**; [Vercel preview](https://vercel.com/zeyadkhaled2s-projects/padel-hub/7rb7kM3VtkWoeXaxhwP5GNbr4jAR) **success**. PR description records the latest documentation-only head checks as well.
- [PR #12](https://github.com/zeyadkhaled2/padel-hub/pull/12) remains open and unmerged. No dependencies, hosted migrations, infrastructure changes or Admin C work. Hosted migration 027 verification, authorized hosted 028 rollout and physical-device media testing remain separate release gates. Pre-existing ignore-file edits remain untouched.

## PR #12 Merge & Phase Admin C — Seller Management — 2026-11-26

- **PR #12 merged into `main`**: Verified head SHA remained `6758ee90ce9be53bdad465d613fde2e71d422664`, GitHub CI (`check`) and Vercel preview checks succeeded, zero merge conflicts, and live Vercel preview (`padel-hub-beta.vercel.app`) has no connected production database (only isolated `padelhub-staging` exists). Squash-merged PR #12 into `main` (`23f5decf1a7b011ea363f126e9fbe56527b1567e`), synchronized local `main`, and created `feat/admin-c-seller-management` preserving pre-existing `.gitignore`/`.vercelignore` edits outside this feature. `v2` untouched.
- **Database (`supabase/migrations/20261126002900_admin_seller_management.sql`, migration `029`)**:
  - Preserved defense-in-depth capability separation so **neither** admin capability role can reactivate a suspended/hidden seller to `active`: `padelhub_review_writer` retains `moderation_profile_update` restricted to `account_status in ('suspended', 'hidden')` (cannot restore `active`), while a new hosted-safe least-privilege capability role `padelhub_seller_admin` (`NOLOGIN NOINHERIT NOBYPASSRLS`, zero `auth` schema `USAGE`, zero direct `account_status` or `seller_contacts` grants) owns account-type and listing-allowance updates (`UPDATE(account_type, listing_limit_override, version, updated_at)` only). Zero new tables, zero direct `anon`/`authenticated` table grants, zero policies referencing `auth.*`.
  - Added MFA-enforced (`private.verified_reviewer()`: verified email, active non-recovery session, `aal2`, active `private.admin_roles` `FOR SHARE` lock) RPCs keyed by immutable `seller_profiles.public_id` (never exposing auth `user_id` or private WhatsApp numbers):
    - `admin_seller_inventory(query, account_type, account_status, governorate, visibility, sort, page)`: global seller profile counts (distinct from total auth users), dynamic defaults read from `public.platform_settings`, bounded literal search (display name, username/`@username`, exact `public_id`), combined filters, deterministic `newest`/`updated`/`activity` sorting with `public_id` tie-breaker, and 24-row pagination.
    - `admin_seller_detail(seller_public_id)`: profile details, visibility/contact-consent indicators (no phone number), dynamic defaults/override/effective allowance/usage/remaining capacity, full 9-status listing counts + `public_visible` count, open report count, 30-day UTC approximate views & WhatsApp clicks, and bounded (12) recent admin/moderator profile + listing audit activity.
    - `admin_update_seller_account_type`, `admin_update_seller_listing_limit` (0..500 override including valid `0`, or `NULL` reset to default), and `admin_moderate_seller_status` (`hidden` / `suspended` only; no reactivation): all enforce `READ COMMITTED`, mandatory 1–1,000-char reason, expected profile `version`, deterministic lock ordering (`platform_settings FOR SHARE` → `seller_profiles FOR UPDATE`), transactional active+pending capacity checks (rejecting reductions/downgrades below current usage rather than auto-unpublishing), atomic audit records (`profile.account_type_updated`, `profile.listing_limit_updated`, `profile.listing_limit_reset`, `profile.hidden`, `profile.suspended`), and full preservation of saved listings, lifecycle statuses, contact consent, and historical photos.
  - Extended Admin B's `admin_listing_inventory` with backwards-compatible optional trailing `p_seller_public_id uuid default null` (plus `seller_public_id` / `filtered_seller`) and added `seller_public_id` to `admin_listing_inspection` for exact seller-scoped listing navigation.
- **Application & UI (`src/app/[locale]/admin/sellers/`, `src/features/admin/sellers*.ts(x)`, `actions.ts`, `shell.tsx`, `inventory*.ts(x)`, `pages.tsx`, `overview-sections.tsx`, `validation.ts`, `messages/en.json`, `messages/ar.json`, `src/app/globals.css`)**:
  - Activated **Sellers** in `AdminShell` (4 remaining planned sections) and linked Admin A's Suspended sellers attention card to `/admin/sellers?status=suspended`.
  - Built `/[locale]/admin/sellers` and `/[locale]/admin/sellers/[id]` reusing Raketna's semantic tokens, `AdminShell`, `AdminA` activity styling, and post-auth `<Suspense>` loading (preserving 404/307 semantics for unauthorized/revoked callers).
  - Registered all 5 new Admin C audit actions with distinct EN/AR labels in Admin A (`validation.ts` + `messages/*.json`).
  - Fixed a pre-existing `getTranslations('profile')` → `getTranslations('account')` namespace mismatch across Admin B/C so account types and governorates always display localized text, balanced the 6-card seller summary into a 3×2 desktop / 2×3 mobile grid, fixed dark-mode contrast on the moderation action button, locked LTR `@username` display in Arabic RTL, and eliminated 320px `<fieldset>`/`<code>` overflow.
- **Verification (exact results on final implementation)**:
  - `npm run check`: **PASSED** — `eslint .` (0 errors, 0 warnings), `next typegen && tsc --noEmit`, `next build --webpack` (33/33 routes).
  - `npm run test:unit`: **68/68 PASSED** (0 failed, 0 skipped), including 4 new Admin C unit test suites in `tests/unit/admin-sellers.test.ts` and Admin B `?seller=` filter assertions in `tests/unit/admin-inventory.test.ts`.
  - `npm run test:db`: **949/949 SQL assertions PASSED** across 21 test files (including **151/151** in `supabase/tests/admin-sellers.test.sql`, 78/78 in `admin-inventory.test.sql`, 66/66 in `review.test.sql`, 20/20 in `hosted-auth-helpers.test.sql`) + **23/23 concurrency, lock-wait, and fixed-snapshot isolation checks PASSED** (including 5 new Admin C races: allowance cap vs submission, submission vs allowance reduction, account-type change vs approval, allowance reset vs account-type change, and suspension vs submission) in a disposable scratch database; scratch database removed.
  - Full local Playwright E2E (`node scripts/local-app.mjs test --workers=1` against rebuilt production app + local Supabase with migration `029` applied locally): **32/32 PASSED in one clean run (5.1m, 0 failed, 0 skipped, 0 retries)** across desktop (`1280x720`) and mobile (`Pixel 7`), including new `tests/e2e/admin-sellers.spec.ts` covering anonymous/seller/`aal1`/direct-RPC/revoked denial, search/filters/no-results/invalid-filters, Admin B exact seller navigation, account-type change, stale-version conflict, allowance validation (`0`, custom, over-usage rejection, reset), hiding & suspension with immediate 404/`no-store` revocation across `/@username`, `/api/profiles/[id]`, `/equipment/[id]`, `/api/contact/[id]`, and conditional `If-None-Match` `/api/media/[mediaId]`, retention of saved listings/photos, EN/AR Admin A & seller audit labels, and 320/390/768/1440px × EN/AR × light/dark zero-overflow matrix.
  - Visually inspected all 4 captured screenshots (`docs/screenshots/admin-c/sellers-desktop-en-light.png`, `sellers-mobile-ar-dark.png`, `detail-desktop-en-light.png`, `detail-mobile-ar-dark.png`) using synthetic fixtures only.
  - `git diff --check`: **PASSED**.
- **Limitations & feature freeze**:
  - Migration `029` was applied to local Docker Supabase only; hosted `padelhub-staging` migrations `027`–`029`, physical-device media checks, external Resend SMTP, Google OAuth staging credentials, backups/restore drill, and production deployment remain separate owner-authorized release gates.
  - Seller restoration and appeal workflows remain intentionally deferred (manual operator procedure documented in `docs/ADMIN_REVIEW.md`; any future UI restoration control requires explicit owner approval).
  - **Feature freeze active**: Feature development stops after Admin C. Do not start Admin D; the next milestone is production readiness for the December 2–5, 2026 controlled pilot.

## Final MVP Launch Readiness Pass — 2026-11-26

- **Admin C merged & feature freeze enforced**:
  - Verified PR #13 head remained `479a403face7270221811da5f22b68338ccc98b0`, GitHub CI (`check` x2) and Vercel checks passed, `mergeable_state = "clean"`, and live Vercel preview (`padel-hub-beta.vercel.app`) has no connected database (`0` Vercel env vars; only isolated `padelhub-staging` exists).
  - Squash-merged PR #13 into `main` (`2b78c5c092f2d9809a1e53c277a6ea71f9328c9e`), synchronized local `main`, and created `chore/mvp-launch-readiness` preserving pre-existing `.gitignore`/`.vercelignore` edits. Feature development is officially frozen (no Admin D–F).
- **Hosted infrastructure inspection & dry-run (read-only; no hosted mutations performed)**:
  - Inspected `padelhub-staging` (`sxghreukdkxclymysryp`, `eu-central-1`, PostgreSQL 17.12, `ACTIVE_HEALTHY`, Free plan): migrations `001`–`026` applied, `0` `ERROR`-level Security Advisors, `mailer_autoconfirm = false`, `anonymous_users = false`, `email_enabled = true`, `google_enabled = false`.
  - Inspected Vercel (`zeyadkhaled2s-projects/padel-hub`, Hobby plan): `0` env vars configured, no Raketna custom domain, functions in `iad1` vs Frankfurt DB, owner Vercel 2FA not yet enabled, and **Vercel Hobby Terms prohibit commercial use** (Railway Hobby \$5/mo or Vercel Pro \$20/mo required for commercial pilot).
  - Executed `node scripts/staging-app.mjs migrate-dry-run` cleanly: queued `027 -> 028 -> 029 -> 030` in order against `padelhub-staging` (`dryRun: true`, zero mutations pending owner approval).
- **Security, auth, legal & account deletion hardening**:
  - **Hide nonfunctional Google OAuth**: `AuthPage` (`src/features/auth/auth-page.tsx`) checks `/auth/v1/settings` server-side and hides `<GoogleAuthButton />` whenever `external.google !== true` (`continueWithGoogle` remains fail-closed and activates automatically if Google is enabled later).
  - **Baseline HTTP security headers (`next.config.ts`)**: Added `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(), geolocation=(), browsing-topics=()` globally, with explicit `Referrer-Policy: no-referrer` override preserved on `/(en|ar)/auth/(callback|recovery)` and `/api/contact/:path*`.
  - **Admin photo proxy denial status (`src/features/photos/handlers.ts`)**: Mapped Postgres `42501` in `readAuthorizedManifest` to HTTP `404 private, no-store` instead of noisy `503` while preserving `503` for genuine database outages.
  - **Bilingual Privacy Policy & Terms of Use**: Added `/[locale]/privacy` and `/[locale]/terms` (`src/features/legal/legal-page.tsx`, EN & AR messages) accurately documenting real Raketna behavior, linked in `SiteFooter` and signup.
  - **Authenticated account deletion request (`supabase/migrations/20261126003000_account_deletion_requests.sql`, migration `030`, `src/features/profile/account-deletion-card.tsx`)**: Added `private.account_deletion_requests` (`ENABLE` + `FORCE ROW LEVEL SECURITY`, zero direct grants) and verified-session RPCs `get_my_account_deletion_request()` and `request_account_deletion(reason)` owned by `padelhub_profile_writer`. Submitting takes any public profile, `/@username`, QR redirect, listings, and WhatsApp contact offline immediately without auto-deleting photos, queueing the account for the SQL-tested manual operator deletion procedure in `docs/OPERATIONS_AND_BACKUPS.md` (which clears all three `ON DELETE RESTRICT` FKs — `avatar_media_id`, `photo_upload_idempotency`, `listing_media` — before deleting `auth.users` and `media-private` Storage objects).
  - **Manual seller restoration runbook fixed (`docs/ADMIN_REVIEW.md`)**: Updated pre-restoration review to cover **all four potentially public listing statuses (`active`, `reserved`, `sold`, `traded`)** and replaced plain `UPDATE; INSERT` with a fail-closed PL/pgSQL `DO $$ ... $$` transaction that aborts and rolls back with zero `profile.restored` audit entry if the profile update fails or version is stale. No restoration UI added.
- **Practical backups, recovery drill & monitoring (`scripts/backup-supabase.mjs`, `docs/OPERATIONS_AND_BACKUPS.md`, `docs/LAUNCH_READINESS.md`, `scripts/staging-app.mjs`)**:
  - Built zero-dependency backup/verify helper (`media-backup`, `media-verify`, `db-drill-local`) and updated `scripts/staging-app.mjs` for Admin B/C, legal pages, security headers, `404` `aal1` admin photo, hidden Google button, and authenticated account deletion verification once hosted migrations `027`–`030` are approved.
  - Documented daily encrypted `pg_dump` + separate private `media-private` backup strategy (7 daily copies, zero auto-deletion of live photos), built-in Supabase + Vercel/Railway log/quota monitoring, P0/P1/P2 launch checklist, and short physical iPhone Safari / Android Chrome launch QA checklist.
- **Exact verification results**:
  - `npm run check`: **PASSED** (`eslint .` 0 errors/0 warnings, `next typegen && tsc --noEmit`, `next build --webpack` **37/37 routes** including static `/en/privacy`, `/ar/privacy`, `/en/terms`, `/ar/terms`).
  - `npm run test:unit`: **70/70 PASSED** (0 failed, 0 skipped; added `42501 -> 404` photo delivery and account-deletion validator tests).
  - `npm run test:db`: **999/999 SQL assertions PASSED** across all **22** SQL test files (`account-deletion.test.sql`: **45/45** testing migration `030`, manual operator account deletion SQL across all `ON DELETE RESTRICT` FKs/triggers, and fail-closed manual seller restoration across `active`/`reserved`/`sold`/`traded`; `foundation.test.sql`: **159/159** with **23/23** `FORCE RLS` tables) + **23/23 concurrency, lock-wait, and fixed-snapshot isolation checks PASSED** in disposable scratch DB.
  - **Isolated PostgreSQL backup & restoration drill** (`node scripts/backup-supabase.mjs db-drill-local`): **PASSED** — dumped `1,651,592` B (`auth`/`public`/`private`), restored into a fresh disposable DB, verified exact parity across `23/23` `FORCE RLS` tables, `790` `auth.users`, `27` governorates, `14` brands, `334` profiles, `724` listings, and `1,698` `media_assets`, then dropped scratch DB cleanly.
  - **Read-only hosted Storage backup & SHA-256 verification drill** (`node scripts/backup-supabase.mjs media-backup --staging` + `media-verify` against `padelhub-staging`): **PASSED** — backed up and SHA-256 verified **207/207** private Storage objects (`61,070` bytes) without mutating live data.
  - **Local Playwright E2E regression** (against rebuilt production app + local Supabase with migration `030` applied locally): **34/34 distinct scenarios PASSED** across desktop & mobile (**32/34** passed on initial full run, with only `account.spec.ts` failing on an unscoped create-profile checkbox assertion after adding `#account-deletion`; scoped selector to create-profile form and reran `account.spec.ts` desktop + mobile **2/2 PASSED**). Visually inspected desktop EN light Privacy Policy, Sign-in (Google hidden), and mobile 390px AR dark Terms of Use screenshots.
  - `node scripts/staging-app.mjs migrate-dry-run`: **PASSED** (`027`–`030` pending cleanly, zero hosted writes).
- **Remaining P0 owner-blocked launch gates** (detailed in `docs/LAUNCH_READINESS.md`):
  1. Owner approval to apply migrations `027`–`030` on `padelhub-staging` and execute full hosted launch smoke test.
  2. Production hosting selection/provisioning (Railway Hobby \$5/mo recommended for commercial compliance vs Vercel Pro \$20/mo) + dedicated production Supabase project (`001`–`030`).
  3. Custom domain + Resend Custom SMTP DNS (SPF/DKIM/MX/DMARC, link/open tracking OFF) + real inbox signup/recovery test.
  4. Owner 2FA on Vercel/Supabase/GitHub/Resend + production admin TOTP MFA enrollment + initial production backup/restore check.
  5. Physical iPhone Safari & Android Chrome device QA (including HEIC camera uploads and WhatsApp tap-to-chat).

## PR #14 final readiness corrections — 2026-11-26

Scope: only pending-deletion enforcement and backup-restoration permissions. Existing unrelated `.gitignore` / `.vercelignore` edits preserved and excluded from this correction.

Changes:
- Added forward migration `031`: owner profile/contact/listing and service photo mutation RPCs lock the Auth account row before domain rows and reject pending deletion. Includes profile-less accounts and fixed-snapshot concurrency; request/status reads and sign-out remain accessible. Saved records are not automatically deleted.
- Manual permanent-removal SQL takes the same account lock first. Runbook requires pausing/draining uploads and persisting/reopening a durable Storage-key manifest before database deletion; failed Storage removal is retried from that manifest.
- Recovery now fails explicitly on pg_restore errors, preserves owners/ACLs, checks normalized schema/table/column/function/default grants, function ownership/security-definer settings, RLS policies/flags, capability-role attributes/memberships and row counts. It also reconstructs the disposable DB from vendor schema/default privileges plus existing migrations and archive data, then checks the same permission model. Hosted instructions preserve the vendor schema and reconstruct app permissions via matching migrations; no blanket no-owner/no-privileges restore.

Exact completed checks:
- `npm run test:db`: **1,022/1,022 SQL assertions**, **23 test files**, migrations **001–031**; all existing concurrency/isolation checks plus **4 new deletion races** passed. `account-deletion.test.sql`: **56/56**, `recovery-authorization.test.sql`: **12/12**. Races cover deletion-before-profile creation, fixed-snapshot creation (40001), operator removal vs account request, and publication-before-deletion (deletion waits, then hides the committed profile).
- `node supabase/tests/storage-deletion-retry.mjs`: **passed** with newly generated local synthetic account/object only. Database removed; deliberately failed Storage authorization leaves object intact; persisted-manifest retry succeeds; repeated removal succeeds; exact prefix has zero remaining objects.
- `node scripts/backup-supabase.mjs db-drill-local --out .cache/backups/correction-drill`: **passed both restore paths**; **12/12 authorization assertions per path**, exact permission-catalog parity. Dump **1,793,166 bytes**, SHA-256 `4ee41855629862b827957fb41d376bb632ac293b347c5ee53109bf149067e265`; **23 tables / 23 FORCE RLS**, **860 auth users**, **27 governorates**, **14 brands**, **366 profiles**, **796 listings**, **1,926 media assets**. Initial attempted restore as local postgres correctly failed nonzero on vendor Auth ownership; corrected full restore uses the local vendor owner. Reconstruction explicitly recreates the vendor public-schema/default-ACL baseline before migrations.
- `npm run test:unit`: **70/70 passed**, no skips/failures.
- `npm run check`: **passed** final lint, typecheck and production build (**37/37 routes**). First sandboxed build hit Windows EPERM creating `.next` output; rerun with local filesystem access passed, as did the final check after recovery-tool edits.
- `node scripts/local-app.mjs test --workers=1`: **34/34 passed**, no skips, desktop/mobile against local production app and migration 031. Additional pending-deletion sign-out assertion status is recorded below.

Limitations and decisions:
- Migration 031 applied **locally only**. No hosted migrations, production deployment, purchases, new backup infrastructure or merge.
- Local full-archive restoration uses existing cluster roles. Migration reconstruction tests the repository's capability ownership/grants on the existing local platform; a separate hosted replacement still needs its own authorized rehearsal, including provider version/default-privilege compatibility and actual production backups/media.
- Genuine remaining owner launch actions: authorize staging 027–031 + hosted smoke; choose/provision the production host and dedicated Supabase; configure domain/SMTP/DNS and verify real signup/recovery; enable operator 2FA and production admin TOTP; assign daily encrypted backup/deletion operations and rehearse production recovery; complete physical iPhone/Android camera/WhatsApp QA. Optional Google OAuth/indexing are not launch blockers.
- Final targeted account rerun: `node scripts/local-app.mjs test tests/e2e/account.spec.ts --workers=1` **2/2 passed** (desktop 47.4s, mobile 49.3s), including persistent pending status, hidden public profile/QR and successful sign-out. An earlier targeted attempt failed before reaching the new assertion during recovery/signup; the Docker engine was then confirmed unavailable. Restarted the existing local Docker installation/services and reran successfully. No application workaround was introduced. Final disposable-database query returned zero leftover scratch databases; `git diff --check` passed.

## Pending-deletion profile editor UX — 2026-11-27

- ProfilePage now omits profile creation/editing when the authenticated deletion request is pending. Existing localized deletion status and sign-out remain available. A deletion-status read failure also hides the editor and shows the existing reload error. No database authorization changes.
- Browser regression coverage checks immediate action revalidation and reload for existing sellers and accounts without a profile, successful sign-out, and EN/AR light/dark layouts on desktop/mobile. Arabic dark screenshots were visually inspected at both sizes.
- Checks: `npm run check` passed (lint, TypeScript, production build, 37 routes); initial sandbox build failed with EPERM and the authorized filesystem-access rerun passed. `npm run test:unit`: 70/70 passed. `node scripts/local-app.mjs test tests/e2e/account.spec.ts --workers=1`: 4/4 passed, no skips, against local production app/Supabase. Initial browser run counted hidden Next.js sign-out action inputs; corrected selector excludes hidden fields and the full targeted rerun passed. Final targeted ESLint and `git diff --check` passed.
- Existing local Docker was started for verification. No hosted migrations or production configuration changes; database suite and full browser suite were not rerun for this rendering-only change. Pre-existing .gitignore/.vercelignore edits preserved outside this fix.
- Next: push the fix to PR #14, verify remote checks, then perform the user-authorized merge. Previously documented hosted migration and launch gates remain outstanding.

## Hosted Staging Verification & Free-Tier Launch Preparation — 2026-11-27

- **Branch & PR #14 status**: PR #14 (`chore(launch): MVP launch readiness, legal pages, account deletion and backup drills`) is squash-merged into `main` at `a977117` (`dpl_DQoNKB7Xvfk6wTBHebKA3CGxCVav`, `READY` / `PROMOTED` on Vercel Hobby with `0` env vars). Local `main` and working branch `codex/hosted-staging-verification` are synced at `a977117`. Pre-existing unrelated `.gitignore`/`.vercelignore` edits (`/research-story-bank/`) preserved outside commits. Feature freeze maintained (no Admin D–F, payments, chat, or new dependencies).
- **Hosted Supabase staging (`padelhub-staging`, `sxghreukdkxclymysryp`, `eu-central-1`, Free plan)**:
  - Pre-migration logical archive saved to gitignored `.cache/backups/staging-pre-027-031` (`496,760` B, SHA-256 `ebd4682030436047dc728187b96bb36a2ef85d24c2a72e44f913232eb240607d`, archive TOC readable + permission snapshot captured) and separate Storage backup verified (`207/207` objects, `61,070` B, SHA-256 verified).
  - Applied migrations `027–031` sequentially without altering historical migrations (`31/31` versions present, latest `20261126003100`).
  - Verified post-migration schema invariants: `23/23` `public`/`private` tables enforce `ENABLE` + `FORCE ROW LEVEL SECURITY`, `0` unsafe `padelhub_*` capability roles, `0` direct `anon`/`authenticated`/`PUBLIC` table grants, `0` `private.*` client execute grants, `0` mutable `SECURITY DEFINER` search paths, private `media-private` bucket (`8,388,608` B, `image/webp`, `0` Storage policies).
  - Ran live **Supabase Security & Performance Advisors** via Management API: **0 `ERROR`-level security advisors**, 0 mutable-search-path warnings, 0 exposed private helpers (`WARN`: 4+40 intentionally scoped least-privilege `SECURITY DEFINER` RPCs + 1 plan-gated `auth_leaked_password_protection` HIBP disabled; `INFO`: 7 deny-by-default tables with `FORCE RLS` and no policies; Performance `WARN`: 2 `multiple_permissive_policies` on `padelhub_review_writer`, `INFO`: 11 `unindexed_foreign_keys`, 7 `unused_index`).
- **Pending-deletion read-only UX polish (`src/features/profile/mutation-notice.tsx`, `profile-page.tsx`, `actions.ts`, `src/features/listings/index-page.tsx`, `seller-listings-board.tsx`, `editor-page.tsx`, `listing-form.tsx`, `src/features/photos/photo-page.tsx`, `messages/en.json`, `messages/ar.json`, `tests/e2e/account.spec.ts`)**:
  - Extended pending-deletion (and deletion-status load-error fail-closed) read-only protection across `/account`, `/account/listings`, `/account/listings/[id]`, and `/account/photos`, plus `revalidatePath('/<locale>/account', 'layout')`.
  - Added semantic bilingual `MutationNotice` (`is-info`/`is-error`, icon, `/account#account-deletion` link on subroutes), hid creation/upload/relist/edit/profile-setup prompts while preserving saved reads, deletion status, and sign-out, rendered read-only `.photo-grid` (with empty fallback), and disabled all listing editor inputs/selects/textareas/buttons via `<fieldset disabled>`.
  - Visually inspected 390px mobile Arabic dark RTL screenshots (`pending-deletion-ar-dark.png`, `pending-editor-ar-dark.png`, `pending-photos-ar-dark.png`) — clean contrast, alignment, and zero horizontal overflow.
- **Vercel Hobby inspection & performance (`vercel.json`, `docs/FREE_TIER_LAUNCH.md`, `docs/LAUNCH_READINESS.md`, `docs/STAGING_SETUP.md`, `docs/OPERATIONS_AND_BACKUPS.md`, `docs/AUTH_DEPLOYMENT_RUNBOOK.md`, `docs/FEATURE_ROADMAP.md`, `docs/PRODUCT_PLAN.md`)**:
  - Inspected `zeyadkhaled2s-projects/padel-hub` (`prj_CGv9Mpz4ZwJcg1oaVq40U6NotKar`) via Vercel CLI: Hobby plan, Fluid Compute `true`, Node `26.x`, `2048 MB` memory, `300s` default timeout (`60s` on photo uploads), `0` env vars, currently deployed to **`iad1`**. Prepared `"regions": ["fra1"]` in `vercel.json` for Frankfurt colocation verification on the PR Preview deployment.
  - Audited server query counts: browse (`search_public_listings`), detail (`get_public_listing`), and storefront (`get_public_profile`) each run **1 anonymous RPC** with zero N+1 queries; public photo proxy uses anonymous public-first path (`1` RPC on `304`, `2` RPCs pre/post-download on `200`, `0` auth calls).
  - Measured local production Next.js → hosted Frankfurt Supabase (`sxghreukdkxclymysryp`): browse `/en` `106 ms` first / `107 ms` warm p50, filtered browse `106 ms` / `113 ms`, detail `124 ms` / `103 ms`, storefront `103 ms` / `105 ms`, media `200` proxy `487 ms` / `345 ms`, media `304` `If-None-Match` `122 ms` / `101 ms` (71% faster, 0 Storage egress), JPEG/PNG/WebP uploads `737–1,117 ms` total (`26–30 ms` Sharp server time). Compared against current un-colocated `iad1` Vercel Hobby `/en` (`500 ms` first, previous cold `2,505 ms`, `338 ms` warm p50).
  - Documented 50% / 70% / 90% free-tier quota thresholds, Resend Free `auth.<domain>` SMTP/DNS runbook, exact owner dashboard steps, and isolated production checklist in `docs/FREE_TIER_LAUNCH.md` and updated runbooks.
- **Exact verification results**:
  - **Local checks**:
    - `npm run check`: **PASSED** (`eslint .` 0 errors/0 warnings, `next typegen && tsc --noEmit`, `next build --webpack` 37/37 routes).
    - `npm run test:unit`: **70/70 PASSED** (0 failed, 0 skipped).
    - `npm run test:db` (`001–031`): **1,022/1,022 SQL assertions PASSED** across 23 files + **27/27 concurrency/lock/isolation checks PASSED**; disposable scratch DB removed.
    - Local isolated backup/restore drill (`db-drill-local`): **PASSED** (`1,825,369` B dump, permission catalog parity + migration reconstruction parity, `12/12` + `12/12` authorization assertions).
    - Full local Playwright E2E (`node scripts/local-app.mjs test --workers=1` against rebuilt production app + local Supabase): **36/36 PASSED in 5.5m** (0 failed, 0 skipped, 0 retries across desktop & mobile, including existing-seller & profile-less pending-deletion direct-route EN/AR checks).
  - **Hosted staging checks** (local production Next.js connected to hosted `padelhub-staging` `eu-central-1`, synthetic fixtures only):
    - `node scripts/staging-app.mjs auth-status`: `mailer_autoconfirm: false`, `email_enabled: true`, `google_enabled: false`, `anonymous_users: false`.
    - `node scripts/staging-app.mjs smoke`: **25/25 PASSED** (updated Admin B/C redirect assertions + pending-deletion direct EN/AR checks).
    - `node scripts/staging-app.mjs smoke-phase2b`: **13/13 PASSED** (fresh synthetic admin; signup allowlist, recovery isolation at `aal1`/`aal2`, MFA preservation, operator `deleteFactor` re-enrollment).
    - Hosted pending-deletion DB/service guards: **19/19 PASSED** (profile & profile-less).
    - Hosted Admin C moderation & allowance checks: **16/16 PASSED** (Personal→Business, 0 override, stale `PT409`, default reset, hide & suspend with immediate `404` storefront/QR revocation).
    - Hosted media formats/idempotency + Admin B direct removal: **PASSED** (JPEG/PNG/WebP uploads, idempotent replay `200`, GET reconcile, `admin_remove_listing` revoking detail/contact/conditional `If-None-Match` media immediately to `404 private, no-store`).
    - `node scripts/staging-app.mjs verify-revoked-admin`: **2/2 PASSED** (both temporary synthetic admins revoked and immediately denied on API `aal2` + live browser `aal2` cookies).
    - Final staging state verified: `active_admins = 0`, `visible_or_pending_listings = 0`, DB `16,127,667` B, Storage `384` objects / `123,896` B.
- **Clearly separated remaining owner-dependent / unverified gates**:
  - Not yet verified on a **hosted HTTPS Vercel Preview** connected to `padelhub-staging` (Vercel still has 0 env vars; `fra1` deployment & hosted Runtime Logs telemetry will be verified after PR deployment & isolated Preview env setup).
  - Real external inbox delivery via Resend custom SMTP + DNS (`auth.<domain>`), Vercel Hobby commercial-use eligibility decision, operator 2FA on GitHub/Vercel/Supabase/Resend, separate production Supabase/Vercel provisioning (requires explicit owner approval), hosted replacement restore rehearsal, and physical iPhone Safari / Android Chrome QA (real camera HEIC + WhatsApp handoff).
- **Next**: Open dedicated PR from `codex/hosted-staging-verification` into `main` (do not auto-merge), confirm CI + Vercel Preview (`fra1`) checks pass, then follow owner dashboard steps in `docs/FREE_TIER_LAUNCH.md`.

## 2026-12-28 | Local profile and moderation review

- Restored Raketna-local.patch, then ran git apply --check and git apply successfully on 102fdf9. Preserved unrelated work. Profile buyer preview spans the row above Copy and QR. Community has more tab width. EN/AR submissions distinguish immediate publication from review.
- Local Supabase had both listing triggers enabled but clean ads went pending with publication_error. The postgres trigger owner lacked EXECUTE on private.review_media_manifest(uuid). Added a forward migration for that function alone. Verified unchanged role membership and no access for anon, authenticated or service_role. Kept manual queue regressions meaningful with flagged data.
- Community screens new short EN/AR product requests. Unknown formats, spam, contact details, links, recent same-author duplicates and screening errors stay under review. Added Arabic request forms and blocked prize/DM spam. Admin is still required for the 150-point award. No paid services.
- npm run check passed (lint, typecheck, optimized build). npm run test:unit passed 194/194. git diff --check passed. Loopback Chromium with synthetic signed-in RPC responses passed public and pending feedback, feed refresh, Profile and Community layout at 360 and 390 CSS pixels in EN/AR light/dark. Screenshots in .cache/profile-review.
- PostgreSQL 17.11 over local Supabase on 127.0.0.1:54322, rollback only. Community and rewards passed 119/119 on the populated local DB plus four-category clean/flagged submissions and four MFA admin removals. The blank local pgTAP database used its existing fixture helpers and suffixed role names for the nine-suite run (408 assertions including those 119). Categories 14, curated brands 8, review 66, listings 96, streamlined fields 11, seller deletion 12, admin inventory 78, owner listings 4, community and rewards 119. No publication trigger disabled for final tests.
- No persistent database or hosted changes. The populated local migration history lacks the unrelated homepage pin migration. No physical-device or hosted verification. Before release, confirm target migration history and trigger permissions, then verify signed-in submission and removal with a real session on staging after approval.

### 2026-12-28 | Community submissions layout and web release

- Replaced the jump link and lower submissions card with one expandable history control above the composer. Checked open and closed states using local signed-in Chromium fixtures at 360, 390 and 1366 px in English and Arabic. No test suite rerun requested.
- Promoted the reviewed web snapshot (local 102fdf9 plus the Profile and Community changes) through Vercel CLI, deployment dpl_BtsGNyDqYrHuCwFE871zCubnhtWq. Confirmed raketna.com resolves to this ready deployment and both community URLs returned HTTP 200. No Git push.
- Production database changes require separate explicit approval. Neither migration was applied with the web promotion.
