# Raketna — Phase 2 Homepage, Marketplace & Product Discovery Report

Date: 16 December 2026

## 1. Research Findings

Marketplace pattern analysis across Vinted, StockX, Airbnb, Decathlon, and OLX / Dubizzle identified four priorities for Raketna:
- **Condition & spec clarity upfront:** Padel players need condition, racket shape, weight, shoe EU size, and swap terms visible without deep clicks.
- **Sport-specific & bilingual search:** Egyptian buyers search in English, Arabic, and mixed brand spellings (`Babolat` / `بابولات`, `Adidas` / `اديداس`, `Head` / `هيد`).
- **Low-friction discovery above the fold:** Avoid oversized marketing heroes between visitors and live inventory; surface categories, budget/swap presets, and products immediately.
- **Zero-friction WhatsApp bridge:** Keep direct WhatsApp contact one tap away without checkout or forced sign-in.

## 2. Design Exploration & Selected Direction

Three distinct interactive prototypes were built and rendered at Desktop (`1440 × 900`) and Mobile (`390 × 844`) in English (LTR) and Arabic (RTL):
- **Direction A — Premium Sports Marketplace:** Technical spec rail + 3-column/2-column comparison grid.
- **Direction B — Social Equipment Discovery:** Feed-first 3-column social stream with full-width WhatsApp CTAs.
- **Direction C — Intelligent Hybrid Marketplace *(Selected)*:** Combines compact illustrated category chips, smart budget/swap/condition presets, bilingual search autocomplete + recent searches, adaptive Grid/Feed switching, and side-by-side equipment comparison.

## 3. Creative Discovery Opportunities

Evaluated 7 core ideas (Recently viewed, Quick preview, Compare rackets, Find my racket, Budget presets, Local discovery, Smart collections) plus 5 original Raketna-specific concepts (Bilingual Arabizi/brand alias search helper, Arm-friendly/control indicator, Swap "Looking for..." preview, Editable bilingual WhatsApp opener, Club-zone quick chips).

**Selected for Phase 2 implementation:**
- Direction C layout refinements (Compact illustrated category chip bar)
- Bilingual Search Autocomplete + Recent Searches
- Compare Rackets (2–3 items) tray and comparison dialog
- Swap Match Indicator (`Wants: ...` / `مطلوب: ...` preview on Feed and Grid cards)

## 4. Implemented Changes

- **Compact Illustrated Category Chip Bar (`src/features/marketplace/search-controls.tsx`, `src/app/globals.css`)**:
  - Added horizontal scrollable category chips (`All gear`, `Rackets`, `Balls`, `Shoes`, `Accessories`) reusing `public/images/category-preview/{racket,balls,shoes,bags}.webp`, preserving URL filter semantics (`size` cleared on non-shoe categories) and hiding on ultra-short/narrow screens (`<= 350px` width or `<= 620px` height) to preserve Phase 1's above-the-fold product price visibility.
- **Bilingual Search Autocomplete + Recent Searches (`src/features/marketplace/search-autocomplete.ts`, `src/features/marketplace/search-controls.tsx`, `src/app/globals.css`)**:
  - Added `localStorage`-backed recent searches (`raketna_recent_searches`, max 5, individual remove + Clear all) and bilingual brand/term suggestions (`Babolat / بابولات`, `Bullpadel / بولبادل`, `Adidas Metalbone / أديداس ميتالبون`, `Head / هيد`, `NOX AT10 / نوكس`, `Asics shoes`, `Padel balls`) with `ArrowDown`/`ArrowUp`/`Enter`/`Escape` keyboard navigation.
- **Compare Rackets (2–3 items) (`src/features/marketplace/compare-store.ts`, `src/features/marketplace/compare-toggle-button.tsx`, `src/features/marketplace/compare-tray.tsx`, `src/features/marketplace/feed-post-card.tsx`, `src/features/marketplace/public-card.tsx`, `src/features/marketplace/feed-store.ts`, `src/features/marketplace/marketplace-results.tsx`, `src/features/marketplace/marketplace-feed-shell.tsx`)**:
  - Added `sessionStorage`-backed `useSyncExternalStore` compare state (`raketna_compare_items`, up to 3 items), `CompareToggleButton` on both Feed and Grid cards, floating `CompareTray` (clearing `.mobile-bottom-nav` on mobile), and an accessible Radix Dialog side-by-side comparison table marking missing specs honestly as `Not specified` / `غير محدد` with direct WhatsApp and View ad actions.
- **Localization (`messages/en.json`, `messages/ar.json`)**:
  - Added bilingual EN/AR keys for search suggestions, recent searches, and equipment comparison.

## 5. Verification Results

- `npm run check`: **passed** (ESLint, `next typegen && tsc --noEmit`, `next build --webpack` 50/50 routes).
- `npm run test:unit`: **125 / 125 passed**.
- `node .cache/verify-phase2.mjs`: **passed**:
  - Verified 5 category chips, Arabic query `بابولات` → `Babolat` autocomplete + `Recent searches` persistence, `Compare (2/3)` tray + comparison dialog, `0` axe-core WCAG 2.2 AA violations on Feed EN/AR (`390×844` & `1440×900`, dark & light) and Compare Dialog open, and `0px` horizontal overflow across all **19 widths** (`320–2560px`, EN/AR).
- `node scripts/test-feed-saves.mjs`, `node scripts/test-admin-detail-ui.mjs`, `node scripts/test-mobile-my-ads.mjs`: **all passed**.
- Visual captures saved under `.gemini/antigravity/brain/.../phase2-after/` (`desktop-autocomplete.png`, `desktop-compare-tray.png`, `desktop-compare-dialog.png`, `mobile-ar-feed.png`).

## 6. Remaining Limitations

- Automated browser checks used `next start` with loopback synthetic Supabase mocks rather than live production data or physical mobile devices.
- Lighthouse CLI was unavailable in this environment.
- Light mode remains disabled in production per policy and was tested via temporary `data-theme="light"` DOM preview only.

## 7. Recommended Phase 3 Improvements

1. Quick Product Preview drawer & Recently Viewed strip (deferred from Phase 2 scope).
2. Guided "Find my racket" 3-step helper mapping playing style/budget to URL filters.
3. Preserving guest save intent across sign-in and adding Lighthouse CI + physical iOS/Android verification.
