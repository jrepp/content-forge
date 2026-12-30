---
name: blockbench-automation
description: Author, export, inspect, or validate Content Forge assets and acceptance fixtures using the local Blockbench automation runtime. Use for Blockbench-driven model, texture, or animation workflows, not generic image editing.
---

# Blockbench automation

Read `producers/blockbench/README.md` and the relevant Content Forge workflow
(`docs/character-export.md`, `docs/animation-review.md`, or
`docs/item-family-review.md`). For cross-consumer acceptance work read
`docs/geckolib-acceptance.md`. Locate the configured Blockbench checkout via
`scripts/config.mjs`; inspect its `AGENTS.md`, `docs/architecture.md`,
`docs/automation/README.md`, current runtime source and relevant tests. Source
wins when guides disagree. The automation runtime is in-process and gated;
CDP-driven evaluation is not a general remote API. Discover actual methods and
format/export availability in the checked-out revision before relying on them.

Use a dedicated project and isolated editor profile/session for automated work.
Observe the active project and revision before edits; use the automation
protocol and its undo/validation paths, respect format rules, and check each
response and exported artifact. Never mutate an unrelated open project. Preserve
editable source, texture and animation inputs and record editor/plugin versions,
configuration, hashes and output format. Export to a staging location and check
that outputs are complete, parseable and reproducible at the appropriate level.
Report unsupported features; do not silently flatten or drop them.

Keep synthetic acceptance fixtures isolated from production assets. Compare
Blockbench evidence with independent expected transforms and, where relevant,
a pinned reference GeckoLib/Minecraft environment and Minosoft. Blockbench
previews and successful exports do not prove consumer fidelity, general GeckoLib
compatibility or artistic approval. Keep any consumer captures and review
records bound to the exact source, export, environment and profile.

When promoting staged production exports into `out/`, record `{producer, recipe}`
lineage in `out/.producers.json`, run `npm run pipeline -- seal` (`publish` →
`audit` → `db index`), and build or refresh a 3D cohort review sheet (`npm run
review:cohort`) following `.agents/skills/content-generation-pipeline/SKILL.md`.
