<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Content Forge visual system

Open [Visual language](http://127.0.0.1:8767/docs#visual-language) on the local workspace to see the shared stage links and status labels.

## Extending a journey

The header has two rows. The first has six places: Home, the four production stages and Docs. The second has the views of the open place and, for a stage, the most its evidence can show. A screen adds no menu of its own. The selected pack travels with the links of both rows. Captures belong to the Enigmatica stack. See [workspace navigation](workspace-navigation.md) for the reasons and the full map.

1. Add a view as one line of `PLACES` in `scripts/workspace/journey-navigation.js`, in the stage of the strongest evidence it records. Stage IDs and numbers come from `JOURNEY_STAGES` in the domain kernel. Keep status and evidence out of the location mapping. When a screen is folded into another, add its old address to `movedRoute`.
2. Load `/design-system.css` last. Register new shell templates in `scripts/design-sync.mjs`. Keep page-specific controls inside the header's actions comments. The guides work without JavaScript.
3. Use `ContentForge.createUI()` for interactive controls. Use `ui.badge({label,tone})` or a `cf-badge` span with `data-tone`. Neutral identifies metadata, mint highlights a positive result, gold calls for attention and danger signals a blocker. Always provide a text label. Use `cf-kicker` for a short section label.
4. Use palette variables and approved utilities. Change scales, roles and palette entries in `scripts/workspace/design-tokens.mjs`. A local alias such as `--panel: var(--tile)` can express a tool-specific role.
5. Run `npm run design:sync` and review the generated header, theme and policy changes. Run `npm run structure` and `node --test tests/design-system.test.mjs`. Check the active place, view, focus outlines and pack links on desktop and mobile.

## Forms and domain icons

All workspace forms use the shared stylesheet in `scripts/workspace/form-controls.css`. Semantic controls retain their labels, validation, keyboard handling and form values. Browsers with customizable select support render the card picker. Older browsers keep the system menu with a themed trigger. File and color dialogs remain OS-managed.

Use `ui.select({domain:'pack', options:[{value:'core', label:'Core content', detail:'Base resources'}]})` for reactive controls. For DOM builders use `ContentForge.createPicker('pack')`. In templates use `<select data-domain="pack">` with a visible label. Add optional `data-detail` to an option to show a second line. The detail never changes the submitted value.

Each entity in `ENTITY_TYPES` needs a glyph and palette token in `scripts/workspace/domain-visuals.js`. Use `data-domain` on a text label or button for its decorative SVG. Mint represents packs, blue represents assets and runtimes, gold represents plans and references, lilac represents review and motion, and green represents world content. Status badges use a separate vocabulary. Always keep text visible.

## Enforcement

`npm run design:check` checks generated files for drift and scans workspace CSS for palette or control appearance overrides. It checks picker declarations, domain coverage and the emitted control selectors. These application-specific checks run alongside the OverTruss rules. It runs OverTruss Web on repository sources and again on compiled Tailwind CSS. Both reports must include passing checks for type size, weight, defined tokens, spacing, color, corner radius and grid proportions. CI runs this gate through `npm run structure`.

Inspect `.overtruss/audit.json`, `.overtruss/tailwind-audit.json` and `.overtruss/workspace-design-system.css` when debugging. The contract tests inject deliberately invalid styles for all seven checks.

The gate checks visual conventions. Reviewers still judge composition, legibility and content quality. Release approval requires a recorded human decision.
