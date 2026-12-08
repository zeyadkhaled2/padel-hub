# Blue palette exploration — 2026-11-28

Status: recommendation for review, not an approved replacement or implemented theme. Existing Raketna geometry, bilingual marketplace behavior and logo silhouette remain the baseline.

## Recommendation

Choose **Court blue**: a slightly softened medium blue, pale blue backgrounds and navy typography. This is my design judgment for the approved sporty, friendly brief, not evidence that blue increases trust or conversion. Use blue mainly on primary actions, selected controls and the monogram; keep product photography and prices dominant. Avoid giving every card a blue fill.

Compared directions (custom proposals, not copied design-system palettes):

- **Court blue — recommended:** primary `#1764A6`, pale `#E7F1FA`, ink `#142B3D`, dark accent `#75B9F0`. Balanced, approachable and sufficiently distinct from the current forest green. Needs equipment imagery and existing typography to carry the sport identity.
- **Electric cobalt:** primary `#2455D6`, pale `#EDF2FF`, ink `#14234B`, dark accent `#94B0FF`. More energetic; extensive saturated surfaces could make browsing feel visually busy. Best if the desired direction becomes more competitive and assertive.
- **Atlantic blue:** primary `#176B80`, pale `#E6F3F6`, ink `#15333D`, dark accent `#77C9DA`. Quieter and closer to the current green family. Comfortable, but less clearly the blue direction requested.

These impressions are hypotheses, not user-test findings. Court blue is the strongest starting point for an in-product comparison.

## Proposed Court blue roles

Light theme:

- Canvas `#F6F9FC`; card/elevated surface `#FFFFFF`; soft surface/selected background `#E7F1FA`.
- Main text/wordmark `#142B3D`; secondary text `#526779`.
- Primary/link/selected foreground `#1764A6`; hover `#12518A`; primary button label `#FFFFFF`.
- Decorative separator `#D8E3EC`; meaningful input outline `#75899B`.
- Focus `#1764A6`, with an offset that exposes the neutral surrounding surface. A focus ring inside a filled blue control needs a contrasting inner gap/ring.
- Hero `#123D61` with light text `#EDF5FC`; keep the rest of the page mostly neutral.

Dark theme:

- Canvas `#0C1824`; card `#132333`; elevated surface `#192D40`; soft surface/selected background `#1B354C`.
- Main text/wordmark `#EDF5FC`; secondary text `#A9BDCE`.
- Primary/link/selected foreground `#75B9F0`; hover `#93CAF5`; primary button label `#0C1824`.
- Decorative separator `#294155`; meaningful input outline `#638099`.
- Focus `#75B9F0` with a neutral offset; hero `#102B40` with `#EDF5FC` text.

Dark mode deliberately uses a lighter action blue and a dark button label. Merely changing the page background while keeping the light-theme button treatment is not the proposed design.

Retain separate green success, amber warning and red error roles, each with text/icons. Do not recolor every semantic state blue. Keep WhatsApp recognizable through its label/icon; it need not dictate the brand palette. QR codes stay black on white.

## Research and evidence

1. [Radix Colors: understanding the scale](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale) separates backgrounds, interactive fills, borders, solid actions and text into distinct roles. This supports using a family of blues with semantic tokens instead of one color everywhere. It also explicitly distinguishes light colors that require dark foreground text. No Radix dependency is proposed.
2. [Radix Themes: color](https://www.radix-ui.com/themes/docs/theme/color) provides light/dark variants and configurable accents. The useful principle here is maintaining role consistency across themes, not adopting its widgets or exact colors.
3. [W3C WCAG 2.2 text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) specifies at least 4.5:1 for ordinary text, with exceptions including large text at 3:1.
4. [W3C WCAG 2.2 non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) specifies 3:1 for visual information necessary to identify controls and states against adjacent colors. Decorative card separators need not be treated as control boundaries.

No source establishes a universal best brand color. The aesthetic recommendation follows the project brief; accessibility constraints are evidence-based.

## Computed contrast spot checks

Calculated locally using WCAG sRGB relative luminance: linearize each channel, calculate `0.2126 R + 0.7152 G + 0.0722 B`, then `(lighter + 0.05) / (darker + 0.05)`. Values below are rounded for display; the source colors are opaque.

- Light primary label: white / `#1764A6` = **6.16:1**.
- Light body: `#142B3D` / `#F6F9FC` = **13.78:1**.
- Light metadata: `#526779` / white = **5.87:1**.
- Light selected text: `#1764A6` / `#E7F1FA` = **5.38:1**.
- Dark primary label: `#0C1824` / `#75B9F0` = **8.50:1**.
- Dark body: `#EDF5FC` / `#132333` = **14.49:1**.
- Dark metadata: `#A9BDCE` / `#132333` = **8.25:1**.
- Dark selected text: `#75B9F0` / `#1B354C` = **6.00:1**.
- Light meaningful outline: `#75899B` / white = **3.62:1**.
- Dark meaningful outline: `#638099` / `#132333` = **3.86:1**.
- Rejected pairing: white / `#75B9F0` = **2.11:1**, insufficient for ordinary button text.

These are token-pair spot checks, not certification of the actual application. Translucent headers, hover/focus/disabled states, images and all adjacent surfaces need validation during implementation. Cobalt and Atlantic are visual alternatives, not fully audited token sets.

## Implementation follow-through

If this direction is selected, map all existing semantic CSS tokens, including hero, header, brand ink and legacy `--mint`/`--color-coral` aliases. Review hardcoded colors in demo artwork and brand assets. Preserve the approved rounded R geometry and wordmark; update static SVG logos, favicon and touch icons consistently with the theme-aware inline logo. Do not recolor real seller photography.

Verify actual search, forms, cards, loading placeholders and moderation statuses in English/Arabic, light/dark, 390/768/1440px; include keyboard focus, selected controls and mobile readability. Compare actual product imagery before finalizing saturation. No app colors, logo assets, dependencies or deployment were changed for this research.
