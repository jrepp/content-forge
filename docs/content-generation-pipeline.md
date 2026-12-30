<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Content generation pipeline, methods, and skills

Content Forge routes all asset production through **10 authoritative producer
lanes** registered in [`producers/index.mjs`](../producers/index.mjs) and
orchestrated by [`scripts/pipeline.mjs`](../scripts/pipeline.mjs) (`npm run pipeline`)
and [`scripts/generate.mjs`](../scripts/generate.mjs) (`npm run generate`).

Producing bytes never grants artistic or consumer sign-off on its own; every lane
terminates at an explicit ceiling on the 7-tier evidence ladder defined in
[Domain & interaction model](domain-and-interaction-model.md).

## Workspace skills (`.agents/skills/`)

Activate the matching workspace skill before authoring, exporting, or validating
content:

| Skill | Path | When to activate |
| --- | --- | --- |
| `content-generation-pipeline` | [SKILL.md](../.agents/skills/content-generation-pipeline/SKILL.md) | Routing targets, draining demand queues or agent directives, replacing `placeholder-recipe` assets, running producer lanes, sealing `out/provenance.json`, or building 3D cohort sheets. |
| `texture-and-material-authoring` | [SKILL.md](../.agents/skills/texture-and-material-authoring/SKILL.md) | Authoring or upgrading 16×16 sprites/tiles, neutral `_n`/`_s` PBR channels, grayscale `tintindex` masks, `misc/shadow.png`, `import-artwork.mjs` batches, Pixel Painter (`/paint`), or `texture-validation.mjs` runs. |
| `blockbench-automation` | [SKILL.md](../.agents/skills/blockbench-automation/SKILL.md) | Authoring, exporting, or validating retained `.bbmodel` projects, item families, animated `free`/GeckoLib characters, or APNG motion reviews via isolated Blockbench CDP automation. |
| `modpack-and-worldgen-authoring` | [SKILL.md](../.agents/skills/modpack-and-worldgen-authoring/SKILL.md) | Generating or auditing multi-mod packs (`seven_kettles`, `lantern_road`, `ashen_winter`, `veilstone`), Enigmatica 2 (1.79) stack replacements, `.nbt` structures, worldgen JSON, model budgets, or RCON behavior probes. |

## The 7-stage generation pipeline

```mermaid
flowchart LR
    S1["1. Demand\npull-queue / packs / directives"] --> S2["2. Brief\ndesign-properties & references"]
    S2 --> S3["3. Produce\n10 routed producer lanes"]
    S3 --> S4["4. Seal\npublish + audit + db index"]
    S4 --> S5["5. Studio Verify\n3D cohorts & mod-audit"]
    S5 --> S6["6. Consumer Verify\nMinosoft / Fabric runtime"]
    S6 --> S7["7. Govern\ncatalog grade & human gate"]
```

| Stage | CLI entrypoints | Durable artifact / state | Evidence ceiling |
| --- | --- | --- | --- |
| **1. Demand** | `npm run pull-queue`, `npm run triage`, `npm run pipeline -- status`, `npm run packs -- requests --pack ID`, `npm run directives -- list` | `work/queue.json`, `packs/*/requests/`, `.forge-workspace/workspace.sqlite` | `none` |
| **2. Brief** | `npm run design:brief -- <kind> <id>`, `npm run enigmatica -- search --q <term>`, `npm run pipeline -- route <target>` | `db/design-properties.json`, `.forge-workspace/enigmatica-index.sqlite` | `none` |
| **3. Produce** | `npm run pipeline -- run --lane <id>`, `npm run generate` | `out/assets/**`, `out/.producers.json`, `work/**`, `packs/*/src/main/resources/**` | `candidate` |
| **4. Seal** | `npm run pipeline -- seal` (`publish` → `audit` → `db index`) | `out/provenance.json`, `work/quality-audit.json`, `db/asset-index.db` | `candidate` |
| **5. Studio verify** | `npm run review:cohort -- --cohort <json>`, `npm run construction:verify`, `npm run mod-audit` | `work/reviews/<id>.html` + `.json`, `.forge-workspace/mod-audit.sqlite` | `studio` |
| **6. Consumer verify** | `npm run construction:compose`, `npm run runtimes -- status`, `npm run feedback -- verify <id> <capture>`, `npm run witches:trace` | `.forge-workspace/validation/**`, `db/visual-feedback.json` | `consumer` |
| **7. Govern** | `npm run catalog -- import`, `npm run db -- approve`, `npm run gate`, `npm run release` | `.forge-workspace/catalog.sqlite`, `db/reviews.json`, `db/release-manifest.json` | `grade` / `approved` / `release` |

## The 10 producer lanes

| Lane ID | Mode | Primary entrypoint | `.producers.json` producer(s) | Owned scope |
| --- | --- | --- | --- | --- |
| `construction-compiler` | `deterministic-in-repo` | [`scripts/construction.mjs`](../scripts/construction.mjs), [`scripts/construction-promote.mjs`](../scripts/construction-promote.mjs) | `content-forge` | 9 structural wood/foliage block families (`planks`, `stairs`, `slab`, `trapdoor`, `fence`, `fence_gate`, `log`, `leaves`, `door` — 93 blocks, 3,317 states) + canonical `assets/content_forge/models/block/construction/*`. |
| `model-special-items` | `deterministic-in-repo` | [`producers/model/special-items.mjs`](../producers/model/special-items.mjs) | `special-items` | 21 stateful predicate weapons/dials (`bow`, `crossbow`, `fishing_rod`, `bundle`, `clock`, `compass`, `recovery_compass`), `layer0`+`layer1` tintable items (`*potion`, `tipped_arrow`, `firework_star`, `filled_map`, `leather_*`), and 3D voxel `shield`, `trident`, `spyglass`. |
| `model-static-remainder` | `deterministic-in-repo` | [`scripts/generate-static-remainder.mjs`](../scripts/generate-static-remainder.mjs) | `static-remainder` | Cutout `*_coral_fan` inventory sprites, static empty `map`, and compiled rotated `template_torch*` geometry. |
| `model-taxonomy` | `deterministic-in-repo` | [`scripts/missing-models.mjs`](../scripts/missing-models.mjs), [`producers/model/synth.mjs`](../producers/model/synth.mjs) | `missing-models`, `borrow-resolver`, `blockstates` | Flattened self-contained block/item JSON synthesis, block-inheriting item models (`resolve-candidates.mjs`), and bounded missing-status snapshots. |
| `blockbench-families` | `isolated-blockbench-cdp` | [`producers/blockbench/item-family.mjs`](../producers/blockbench/item-family.mjs), [`producers/blockbench/export-projects.mjs`](../producers/blockbench/export-projects.mjs) | `blockbench` | Retained static `java_block` `.bbmodel` projects (`producers/blockbench/sources/*.bbmodel`) and multi-member item families (`producers/blockbench/items/*/family.json`). |
| `blockbench-characters` | `isolated-blockbench-cdp` | [`producers/blockbench/character-export.mjs`](../producers/blockbench/character-export.mjs) | `character-export` | Animated `free` / GeckoLib characters, `.geo.json`, `.animation.json`, APNG motion reviews, and cross-consumer GeckoLib acceptance. |
| `raster-artwork` | `staged-artwork-import` | [`scripts/import-artwork.mjs`](../scripts/import-artwork.mjs) | `imagegen-artwork` | Retained high-resolution artwork originals (`producers/raster/artwork/**/originals/*.png`) mechanically sampled to 16×16 diffuse + neutral `_n` / `_s` companions and contact sheets. |
| `raster-procedural` | `deterministic-in-repo` | [`producers/raster/synth-textures.mjs`](../producers/raster/synth-textures.mjs), [`producers/raster/reference-closure.mjs`](../producers/raster/reference-closure.mjs) | `texture-gen` | Deterministic FNV-1a → LCG 16×16 family textures (`texture-core.mjs`), 64×64 `misc/shadow.png` (`shadow-mask.mjs`), and model-texture reference closure. |
| `raster-ml-pilot` | `isolated-ml-workers` | [`scripts/texture-validation.mjs`](../scripts/texture-validation.mjs) | *(staged in `work/texture-validation/`)* | Experimental RD Flow 64 generation + canary-gated Qwen3-VL-8B advisory comparisons; never auto-promoted to `out/`. |
| `mod-pack-worldgen` | `pack-scoped-python-gradle` | [`scripts/packs.mjs`](../scripts/packs.mjs), `packs/*/tools/*` | `mod-pack` | Multi-mod Fabric/datapack packs (`seven_kettles`, `lantern_road`, `ashen_winter`, `veilstone`), `.nbt` structures, worldgen biomes/template pools, model budgets, and RCON probes. |

## Operating the unified CLI and HTTP API

```sh
# 1. Inspect live pipeline readiness (core or specific mod pack)
npm run pipeline -- status
npm run pipeline -- status --pack seven_kettles

# 2. List registered lanes or stages
npm run pipeline -- lanes
npm run pipeline -- stages

# 3. Route any asset target or ForgeRef to its owning producer lane & skill
npm run pipeline -- route \
  assets/minecraft/blockstates/oak_fence_gate.json \
  assets/minecraft/models/item/crossbow.json \
  assets/seven_kettles/geo/reedwife.geo.json

# 4. Plan open work (missing demand + open directives + optional placeholder upgrades)
npm run pipeline -- plan --include-placeholders --limit 40
npm run generate -- --plan --limit 40

# 5. Execute a deterministic in-repo lane and atomically seal provenance + audit + index
npm run pipeline -- run --lane model-special-items --seal
npm run pipeline -- seal
```

On the running workspace server (`http://127.0.0.1:8771`), the same read-only
introspection is available over HTTP:

- `GET /api/pipeline?pack=core` — live producer counts, demand closure, placeholder backlog, open directives, lanes, and stages.
- `GET /api/pipeline/route?target=assets/minecraft/models/item/crossbow.json` — deterministic producer lane, retained source, design brief key, and skill lookup.
- `GET /api/pipeline/plan?pack=core&placeholders=1&limit=40` — lane-grouped work plan.
