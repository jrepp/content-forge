---
name: content-generation-pipeline
description: >-
  Plan, route, execute, seal, and verify Content Forge asset generation across
  all 10 producer lanes and 7 pipeline stages. Use when draining consumer demand
  queues, resolving open generation directives, replacing placeholder recipes,
  choosing a producer method, or sealing pack provenance and 3D cohort evidence.
---

# Content Generation Pipeline

Operate Content Forge's end-to-end generation pipeline without breaking producer
lineage, pinned inputs, or evidence boundaries. For lane-by-lane details, read
[producer-lanes.md](./references/producer-lanes.md).

## 1. Inspect Readiness & Route Targets

Always inspect current pipeline state and route targets to their authoritative
producer lane before writing files:

```sh
npm run pipeline -- status
npm run pipeline -- route assets/minecraft/models/item/crossbow.json
npm run pipeline -- plan --include-placeholders --limit 40
npm run generate -- --plan --limit 40
```

Never invent ad-hoc scripts when one of the 10 registered lanes owns the target:

- `construction-compiler`: 9 structural wood/foliage block families (`recipes/construction.json`).
- `model-special-items`: 21 stateful predicate, `layer0`+`layer1` tint, & 3D voxel equipment items (`producers/model/special-items.mjs`).
- `model-static-remainder`: Cutout coral-fan inventory items, empty `map`, & rotated torch templates (`producers/model/static-remainder.mjs`).
- `model-taxonomy`: Flattened block/item JSON synthesis, candidate borrows, & bounded missing-model snapshots (`scripts/missing-models.mjs`).
- `blockbench-families` / `blockbench-characters`: Retained `.bbmodel` static families & animated GeckoLib entities — **activate the `blockbench-automation` skill**.
- `raster-artwork` / `raster-procedural` / `raster-ml-pilot`: 16×16 sprites, tiles, PBR `_n`/`_s` companions, & ML experiments — **activate the `texture-and-material-authoring` skill**.
- `mod-pack-worldgen`: Multi-mod packs (`packs/*`), NBT structures, datapack worldgen, & behavior probes — **activate the `modpack-and-worldgen-authoring` skill**.

## 2. Read Design Briefs & Pinned Inputs Before Authoring

1. Check retained design guidance (`silhouette`, `material`, `palette`, `behavior`, `references`, `guidance`):
   ```sh
   npm run design:brief -- block minecraft:oak_stairs
   ```
2. Check pinned construction inputs in `work/construction/queue.json` (`plan.inputs` pins `work/construction/demand.json`, `recipes/construction.json`, `db/visual-feedback.json`, and `db/design-properties.json`). Do not mutate pinned inputs unless intentionally re-running `construction:plan` and `construction:assemble`.
3. Preserve existing hand-authored or `imagegen-artwork` outputs in `out/`. Never let stateful/tint/entity items fall through to generic single-layer sprites.

## 3. Execute Producer Lane & Stamp Lineage

Every file written under `out/assets/**` MUST have an entry `{ "producer": "<name>", "recipe": "<recipe>" }` in `out/.producers.json` (otherwise `audit.mjs` fails with `missing-lineage`).

For deterministic in-repo lanes, run via the pipeline runner (supports `--dry-run` and `--seal`):

```sh
npm run pipeline -- run --lane construction-compiler --dry-run
npm run pipeline -- run --lane model-special-items --seal
```

## 4. Seal Provenance, Audit References, & Rebuild Index

After any producer writes or updates `out/`, always run the 3-step seal:

```sh
npm run pipeline -- seal
```

`seal` runs `scripts/publish.mjs` → `scripts/audit.mjs` → `scripts/db.mjs index` and verifies:
- `issueCounts` is `{}` (`0` broken model/blockstate/override/texture references, `0` `stale-provenance`, `0` `missing-lineage`, `0` `untracked-asset`).
- `db/asset-index.db` reflects current `published` targets.

## 5. Build 3D Studio Evidence & Respect Evidence Ceilings

1. Build or refresh a bounded 1–12 entry 3D cohort sheet in `review/cohorts/<id>.json` → `work/reviews/<id>.html` (never overwrite pinned construction gallery sheets in `work/construction/gallery.json`):
   ```sh
   npm run review:cohort -- --cohort review/cohorts/items-special-stateful.json
   ```
2. Run verification checks:
   ```sh
   npm run construction:verify
   npm run structure
   npm test
   ```
3. Maintain strict separation across Content Forge's 7 evidence tiers:
   - Producer outputs (`candidate`) and 3D sheets (`studio`) do **not** establish Minosoft rendering (`consumer`), catalog batch assessment (`grade`), or human release sign-off (`approved` / `release` in `db/reviews.json`).
   - Never fabricate `db/reviews.json` approvals or transition `db/visual-feedback.json` to `verified` without an actual post-candidate Minosoft consumer recapture.
