<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Architectural domain model and composable interaction model

Content Forge shares one isomorphic domain kernel ([`scripts/domain.js`](../scripts/domain.js)) across:

- **Workspace services & HTTP endpoints** ([`scripts/workspace/domain-service.mjs`](../scripts/workspace/domain-service.mjs), `/api/domain*`)
- **Unified composable CLI** ([`scripts/forge.mjs`](../scripts/forge.mjs), `npm run forge -- ...`)
- **Reactive browser surfaces** ([`scripts/workspace/platform.js`](../scripts/workspace/platform.js), [`scripts/workspace/interaction-bar.js`](../scripts/workspace/interaction-bar.js)) across Studio (`/`), Asset Workspace (`/assets`), and 3D Cohort Review Sheets (`/reviews/*.html`)

## 1. Canonical entity types and `ForgeRef` grammar

Every domain object resolves to a canonical `forge:<kind>/<scope>` URI while accepting ergonomic shorthands in the UI Command Palette (`⌘K`) and CLI:

| Kind | Canonical `ForgeRef` URI | Accepted Shorthands | Backing Store / Source |
| --- | --- | --- | --- |
| `pack` | `forge:pack/core` | `core`, `pack:seven_kettles` | `content-pack.json`, `out/` |
| `asset` | `forge:asset/core/assets/minecraft/textures/block/bedrock.png` | `assets/minecraft/...`, `seven_kettles:assets/...` | `db/asset-index.db`, `catalog.sqlite` |
| `design` | `forge:design/block:minecraft:crimson_nylium` | `block:minecraft:crimson_nylium`, `minecraft:crimson_nylium` | `db/design-properties.json` |
| `family` | `forge:family/ingots` (or `@<revision>`) | `ingots`, `family:wizard` | `workspace.sqlite` (`families`, `revisions`) |
| `candidate` | `forge:candidate/<sha256>` | — | `workspace.sqlite` (`workspace_candidates`) |
| `cohort` | `forge:cohort/artwork-models-001` | `artwork-models-001`, `cohort:survival-stone`, `/reviews/artwork-models-001.html` | `work/reviews/*.html` + `.json` |
| `cohort-entry` | `forge:cohort/artwork-models-001#minecraft:crimson_nylium` | `artwork-models-001#minecraft:crimson_nylium` | `work/reviews/*.json`, `cohort_decisions` |
| `stack-slot` | `forge:stack-slot/enigmatica2-minosoft/core_vanilla_replacement` | `slot:core_vanilla_replacement` | `stack-targets.json` |
| `directive` | `forge:directive/dir-8a4c12f0` | `dir-8a4c12f0` | `workspace.sqlite` (`agent_directives`) |
| `reference` | `forge:reference/enigmatica2/thermalexpansion` | `e2:thermalexpansion` | `.forge-workspace/enigmatica2-1.79-index.json` |
| `runtime` | `forge:runtime/minosoft` | `minosoft`, `runtime:minecraft-server` | `RuntimeController` |
| `job` | `forge:job/<uuid>` | `job:<uuid>` | `workspace.sqlite` (`workspace_jobs`) |
| `actor` | `forge:actor/seven_kettles/glass_widow` | `actor:seven_kettles/glass_widow`, `/journey#pack=...&id=...` | `packs/*/source/sources.json`, `character_drafts` |
| `clip` | `forge:clip/seven_kettles/glass_widow#animation.glass_widow.walk` | `clip:seven_kettles/glass_widow#...`, `/journey#pack=...&id=...&clip=...` | `character-sheets`, `clip_events`, `clip_assignments` |
| `world-biome` | `forge:world-biome/seven_kettles:desecrated_swamp` | `biome:seven_kettles:desecrated_swamp`, `biome:swamp` | `data/*/worldgen/biome/*.json`, `world-ecology.mjs` |
| `world-scene` | `forge:world-scene/enigmatica_2_179/forge_machinery:foundry_outpost` | `world:enigmatica_2_179`, `scene:forge_machinery:foundry_outpost` | `data/*/structures/*.nbt`, `world-ecology.mjs` |
| `corner` | `forge:corner/corner-foundry-smeltery` | `corner:corner-foundry-smeltery`, `corner-foundry-smeltery` | `review/corners/*.json`, `work/corners/*`, `asset-corners.mjs` |
| `story`, `passage`, `subject`, `lore` | `forge:passage/seven_kettles/ferryman` (or `@<revision>`) | `passage:seven_kettles/ferryman` | `workspace.sqlite` (`documents`, `document_revisions`), signed-in people only |

`projectAssetTarget(target, pack)` in [`scripts/domain.js`](../scripts/domain.js) performs deterministic projection between pack-relative paths (`assets/minecraft/models/block/crimson_nylium.json`), logical IDs (`minecraft:crimson_nylium`), design keys (`block:minecraft:crimson_nylium`), and 3D cohort entry specs.

## 2. Seven-tier evidence and authority ladder

Operations and inspections tag their inputs and outputs with an explicit tier from `EVIDENCE_TIERS`. Only Tier 7 grants release approval:

1. **`fixture-synthetic`** (`diagnostic-only`): automated codec/structure tests.
2. **`design-guidance`** (`authoring-guidance`): versioned `db/design-properties.json` briefs.
3. **`directive-task`** (`task-orchestration-only`): `agent_directives` work queue items.
4. **`studio-preview`** (`studio-inspection-only`): 3D Three.js cohort sheets and `cohort_decisions`.
5. **`catalog-grade`** (`triage-assessment-only`): fingerprint-verified `catalog.sqlite` grades (`pass`, `needs-work`, `reject`).
6. **`consumer-evidence`** (`consumer-verification`): same-composition Minosoft runtime captures matching exact dependency SHA-256 hashes.
7. **`human-approval`** (`release-gate`, `grantsReleaseApproval: true`): independent reviewer sign-off on current source + consumer evidence, or `db/release-manifest.json`.

## 3. Composable interaction model (`Selection × Commands × Dispatch`)

Interactions compose across views and tools through three shared primitives:

1. **Normalized Selection (`ForgeSelection`)**: an ordered, deduplicated array of `ForgeRef` items (`ContentForge.selection` persisted in `sessionStorage` in the browser; `--ref` or piped `--stdin` JSON/lines in the CLI).
2. **Applicable Command Derivation (`applicableCommands(selection, { role })`)**: filters `FORGE_COMMANDS` by entity kind compatibility, selection cardinality (`minSelection`..`maxSelection`), and actor role (`reviewer` vs `author`).
3. **Symmetric Execution & CLI Projection (`executeDomainCommand` / `formatCliCommand`)**: every UI action in the Command Palette (`⌘K`) or Selection Tray displays its exact equivalent `npm run forge -- act ...` CLI command and executes through `POST /api/domain/act`.

### Registered composable commands

| Command ID | Accepts | Role | Evidence Tier | Purpose |
| --- | --- | --- | --- | --- |
| `entity.inspect` | Any (1) | Any | `studio-preview` | Inspect 7-tier evidence ladder, graph neighbors, routes, and next commands. |
| `cohort.build` | `asset`, `design`, `cohort-entry` (1–12) | `author` | `studio-preview` | Build an interactive Three.js 3D cohort sheet from live assets. |
| `cohort.rebuild` | `cohort`, `cohort-entry` (1–6) | `author` | `studio-preview` | Re-bake Three.js models and textures from current `out/` files. |
| `cohort.decide` | `cohort-entry` (1–64) | `reviewer` | `studio-preview` | Record shared studio status (`looks-good`, `needs-work`, `in-game-check`), rating, and note. |
| `cohort.sync-grades` | `cohort`, `cohort-entry` (1–64) | `reviewer` | `catalog-grade` | Promote cohort decisions to `catalog.sqlite` grades when live bytes match. |
| `asset.grade` | `asset` (1–64) | `reviewer` | `catalog-grade` | Record fingerprint-bound `pass` / `needs-work` / `reject` grades. |
| `design.update` | `asset`, `design`, `cohort-entry` (1–12) | `author` | `design-guidance` | Update `material`, `palette`, `silhouette`, or `guidance` in `db/design-properties.json`. |
| `directive.queue` | `asset`, `pack`, `cohort`, `cohort-entry`, `design`, `family`, `reference` (1–64) | `reviewer` | `directive-task` | Queue task directives for generation, testing, worldgen, integration, or audit agents. |
| `directive.transition` | `directive` (1–32) | `reviewer` | `directive-task` | Claim, mark `candidate-ready`, verify, or dismiss directives. |
| `directive.message` | `directive` (1) | `reviewer` | `directive-task` | Write in the thread of a work item. Changes no status; renews the writer's claim. See [the work queue](work-queue.md). |
| `directive.focus` | `directive` (1) | `author`, a person | `directive-task` | Give an item a title for players and ask them to test it until a date. |
| `board.motd` | none | `author`, a person | `directive-task` | Set the one line that game servers show players. |
| `runtime.control` | `runtime` (1–4) | `author` | `consumer-evidence` | Diagnose, compose, refresh queue, start, or stop Minosoft / server runtimes. |
| `job.enqueue` | Global / any (0–16) | `author` | `fixture-synthetic` | Enqueue async `mod-audit-scan`, `registry-scan`, or `enigmatica-index` jobs. |
| `paint.inspect` | `asset` (1–8) | Any | `studio-preview` | Read ASCII pixel coordinates, palette histogram, bounds, eyeRow, tile seam score, and flipbook motion. |
| `paint.apply` | `asset` (1–16) | `author` | `studio-preview` | Execute deterministic JSON pixel/OKLCH/flipbook ops (`rect`, `line`, `flood`, `replace`, `outline`, `grade`, `shift`, `tweenShift`) across 1–16 textures with dry-run telemetry or pack + LabPBR commit. |
| `clip.decide` | `clip` (1–16) | `reviewer` | `studio-preview` | Record pose-pinned `Pass clip` (when paired), `Needs work`, or `Defer` decisions with archived proof PNGs. |
| `clip.assign` | `clip` (1–16) | `author` | `directive-task` | Assign a pose-pinned animation question to an active workspace person or minted agent identity. |
| `actor.edit-animation` | `actor`, `clip` (1) | `author` | `studio-preview` | Programmatically edit `.bbmodel` keyframes (`setKeyframe`, `offsetBone`, `closeLoopSeam`, `scaleTiming`, `cloneClip`) into an immutable `@draft` revision. |
| `actor.render` | `actor`, `clip` (1) | `author` | `studio-preview` | Launch isolated Blockbench or Minosoft character sheet renders. |
| `world.analyze` | `pack`, `world-biome`, `world-scene`, `stack-slot` (1–8) | Any | `studio-preview` | Inspect 3D `.nbt` voxel adjacencies, 60–30–10 OKLCH color-theory palettes, Bliss/LabPBR shader grading profiles, and content gaps. |
| `world.sync-pbr` | `pack`, `world-scene`, `world-biome` (1–16) | `author` | `studio-preview` | Material-classify modded block textures and generate missing LabPBR 1.3 `_n.png` / `_s.png` normal, metallic F0, and emissive maps. |
| `world.author-variants` | `pack`, `asset`, `world-scene` (1–8) | `author` | `studio-preview` | Author self-contained 3D `_slab` and `_stairs` transition blockstates, models, recipes, loot tables, and `en_us.json` entries. |
| `world.grade-harmony` | `world-scene`, `pack`, `asset` (1–16) | `author` | `studio-preview` | Solve and apply minimal OKLCH lightness shifts on modded textures to resolve 3D voxel `palette-value-collapse` pairs while respecting JAR-pinned guards. |
| `pack.reconcile` | `pack` (1–16) | `author` | `studio-preview` | Reconcile post-authoring pack drift: refresh catalog, render `.nbt` exterior/cutaway studio previews, repair/rebuild drifted 3D cohorts, report/flag stale `T5` grades, and run scoped `mod-audit`. |
| `trajectory.plan` | Any (0–16) | Any | `directive-task` | Synthesize the 4-stage `01 Brief (T2) → 02 Author (T3) → 03 Studio (T4/T5) → 04 In-Game & Release (T6/T7)` blocker matrix and executable `batchSpec` playbook. |
| `directive.claim-next` | `pack`, `directive` (0–4) | `reviewer` | `directive-task` | Atomically claim (or peek) the highest-priority open directive for an `agentRole` and return its inspected entity graph and trajectory playbook. |
| `corner.compose` | `corner`, `pack`, `world-scene`, `world-biome`, `asset` (0–16) | `author` | `studio-preview` | Assemble co-located blocks, transition stairs/slabs, machines, lighting, and item props into a 4×3×4 L-corner with isometric/exploded/contact PNG proofs, Three.js WebGL sheet (`Assembled`, `Cutaway`, `Exploded`), and bug/polish evaluation. |
| `corner.audit` | `corner`, `pack` (0–16) | Any | `studio-preview` | Evaluate assembled Asset Corners for coplanar Z-fighting, internal buried faces, cutout-on-full-cube regressions, missing UV-lock, tiling grid seams, OKLCH value collapses, and LabPBR shader discontinuities. |

## 4. User Journey Projection (`projectToJourney`)

While the CLI and HTTP `/api/domain*` layer expose the full 7-tier `EVIDENCE_TIERS` ladder and canonical `ForgeRef` URIs, `projectToJourney(graph)` in [`scripts/domain.js`](../scripts/domain.js) projects any entity into a simplified **4-Stage Authoring Trajectory** for the browser UI:

1. **`01 · Brief & Reference`** — Design intent (`db/design-properties.json`) & upstream Enigmatica 2 reference.
2. **`02 · Author & Produce`** — Blockbench, Pixel Painter, or assigned agent tasks.
3. **`03 · Studio Review`** — Three.js 3D cohort sheet inspection & catalog grades.
4. **`04 · In-Game & Approval`** — Minosoft runtime capture & independent reviewer release approval.

Each inspected entity surfaces **one synthesized `stagePill`** (`Ready for review`, `Needs rework`, `Agent assigned`, `Studio pass`, `In-game verified`, `Verified & approved`) and **one `nextStep` recommendation**, while tucking raw `ForgeRef` URIs, `T1..T7` technical rows, and copyable `npm run forge` CLI commands inside a collapsible disclosure.

### CLI composition examples

```sh
# Inspect full 7-tier evidence ladder and connected entities for a 3D cohort card
npm run forge -- inspect artwork-models-001#minecraft:crimson_nylium

# Pipe a filtered asset query into a dynamic 3D Three.js cohort build
node scripts/forge.mjs query assets --pack core --kind models --q nylium --limit 4 \
  | node scripts/forge.mjs act cohort.build --stdin --param title="Nylium 3D Study"

# Pipe cohort entries marked needs-work into generation agent directives over live HTTP + Bearer auth
node scripts/forge.mjs query cohort-entries --cohort artwork-models-001 --decision needs-work \
  --remote http://127.0.0.1:8771 --token cf_YOUR_TOKEN \
  | node scripts/forge.mjs act directive.queue --stdin --param agentRole=generation \
    --remote http://127.0.0.1:8771 --token cf_YOUR_TOKEN

# Audit 4-stage trajectory readiness & execute a multi-step batch playbook with $prev reference piping
node scripts/forge.mjs query trajectory --pack forge_machinery
node scripts/forge.mjs act pack.reconcile --ref forge_machinery --ref forge_reactors
node scripts/forge.mjs batch --stdin <<'EOF'
{
  "steps": [
    { "id": "find", "op": "query", "domain": "assets", "params": { "pack": "forge_machinery", "kind": "textures", "q": "casing", "limit": "2" } },
    { "id": "inspect-px", "op": "act", "command": "paint.inspect", "selection": "$prev" }
  ]
}
EOF
```
