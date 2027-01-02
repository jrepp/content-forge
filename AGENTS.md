# Content Forge agent guidance

Isomorphic domain kernel (`scripts/domain.js`) shared across CLI (`node scripts/forge.mjs`, use `node` directly for banner-free JSON; add `--remote URL --token cf_...` for live HTTP), `/api/*`, and UI (`⌘K`, `ContentForge`).

## Agent CLI
Start with `./forge check plan`, then `./forge find <term>` or `./forge lab --help`. Use `./forge lab next [mods] [--shard 1/3]` for a read-only assignment and `./forge lab textures [mods]` to locate generated or unresolved preview faces. Use `--compact` for single-line domain JSON and `--refs-only` for a URI stream from query, commands or parse. Keep one writer per private lab. See [agent commands](docs/mod-acceptance.md#agent-cli).

## Trajectory & evidence ceiling
`01 Brief` (`T2 design-guidance`) → `02 Author` (`T3 directive-task`, drafts) → `03 Studio` (`T4 studio-preview`, `T5 catalog-grade`) → `04 In-Game & Release` (`T6 consumer-evidence` in Minosoft, `T7 human-approval` in `db/release-manifest.json`). Only `T7` grants release approval; `T1 fixture-synthetic` is diagnostic only. The browser header is these four stages between Home and Docs, each with one row of views ([navigation](docs/workspace-navigation.md)); `/#area=...&sub=...` addresses are stable.

## High-level journey map

| Journey | CLI (`node scripts/...`) | HTTP / UI & Browser Hook | Skill / Doc |
| --- | --- | --- | --- |
| **Inspect & compose** | `forge.mjs inspect <ref>` · `query <kind>` · `act <cmd> [--stdin]` · `batch [--file\|--stdin]` | `/api/domain*` · `⌘K` / Journey Inspector | [Domain model](docs/domain-and-interaction-model.md) |
| **Work queue & game reports** | `forge.mjs act directive.queue\|claim-next\|message\|transition\|focus` · `act board.motd` · `workspace.mjs game-token` | Home → Work, `/#area=stack&sub=directives` · `/api/game/*` for game servers | [Work queue](docs/work-queue.md) |
| **Trajectory & drift** | `forge.mjs query trajectory` · `act trajectory.plan\|pack.reconcile\|directive.claim-next` | `/api/trajectory` · `/#area=stack&sub=trajectory` | [Domain model](docs/domain-and-interaction-model.md) |
| **Demand → seal** | `pipeline.mjs status\|route\|plan\|run\|seal` · `db.mjs index` | `out/provenance.json` · `.producers.json` | [Pipeline skill](.agents/skills/content-generation-pipeline/SKILL.md) |
| **Browse & grade (`T5`)** | `catalog.mjs list\|export\|import` · `forge.mjs act asset.grade` | `/assets` · `/api/catalog*` | [Agent guide](docs/agent-user-guide.md) |
| **Pixel paint & PBR (`T4`)** | `forge.mjs act paint.inspect\|paint.apply` · `texture-validation.mjs` | `/api/paint/*` · `/paint` (`window.ForgePaint`) | [Texture skill](.agents/skills/texture-and-material-authoring/SKILL.md) |
| **3D models & cohorts (`T4`)** | `review-sheet.mjs` · `forge.mjs act cohort.build\|rebuild\|decide` | `/reviews/<id>.html` · `/#area=quality` | [Blockbench skill](.agents/skills/blockbench-automation/SKILL.md) |
| **Asset corners (`T4`)** | `forge.mjs query corners [--size 1x..4x]` · `act corner.compose\|corner.audit [--param size=3x]` | `/api/corners*` · `/reviews/asset-corners-005.html` · `/#area=stack&sub=corners` | [Domain model](docs/domain-and-interaction-model.md) |
| **Actors & clips (`T4`)** | `forge.mjs query clips --paired true` · `act actor.edit-animation\|clip.decide\|clip.assign` | `/api/animation/*` · `/api/clip-pose.png` · `/journey` (`window.ForgeAnimation`) | [Blockbench skill](.agents/skills/blockbench-automation/SKILL.md) |
| **World ecology & shaders** | `forge.mjs inspect world:enigmatica_2_179` · `query world-biomes\|world-scenes\|world-gaps` · `act world.sync-pbr\|world.author-variants\|world.grade-harmony` | `/api/world-ecology*` · `/#area=stack&sub=ecology` (`ContentForge.colorTheory`) | [Modpack skill](.agents/skills/modpack-and-worldgen-authoring/SKILL.md) |
| **Packs, tasks & runtimes** | `packs.mjs list\|stack\|headers` · `forge-mod-scaffold.mjs` · `runtimes.mjs compose [--stack enigmatica_2_179]` · `mod-audit.mjs` | `/api/runtimes/*` · `/#area=stack` | [Modpack skill](.agents/skills/modpack-and-worldgen-authoring/SKILL.md) |
| **E2 agent reviews** | `agent-check.mjs plan\|lab\|e2\|full` · `mod-lab.mjs brief all 1/3` | `/#area=stack&sub=lab` | [Parallel reviews](docs/mod-acceptance.md#parallel-agent-reviews) |
| **Verify & release (`T1`/`T7`)** | `npm run structure` · `npm test` · `db.mjs gate` · `release.mjs` | `npm run workspace:{paint,journey,browser}-check` | [Pipeline doc](docs/content-generation-pipeline.md) · [README](README.md) |

## `ForgeRef` shorthands
- `pack`: `core`, `pack:seven_kettles` · `asset`: `assets/minecraft/...`, `seven_kettles:assets/...` · `design`: `block:minecraft:stone`
- `cohort` / `cohort-entry` / `corner`: `artwork-models-001`, `artwork-models-001#minecraft:crimson_nylium`, `corner:corner-foundry-smeltery` · `family`: `family:ingots`
- `actor` / `clip`: `actor:seven_kettles/glass_widow`, `clip:seven_kettles/glass_widow#animation.glass_widow.walk`
- `world-scene` / `world-biome`: `world:enigmatica_2_179`, `scene:forge_machinery:foundry_outpost`, `biome:seven_kettles:desecrated_swamp`
- `story` / `passage` / `subject` / `lore`: `passage:seven_kettles/ferryman` (signed-in people only, see [documents](docs/documents-tables-and-writing.md#what-works-today))
- `directive`: `dir-<id>` · `stack-slot`: `slot:<id>` · `reference`: `e2:<mod>` · `runtime`: `minosoft` · `job`: `job:<uuid>`

## Guardrails
- Activate the matching `.agents/skills/*/SKILL.md` before generating, editing, or validating content.
- Preserve existing source, `.bbmodel` files, SQLite state, and graded asset fingerprints (adding `.mcmeta` changes PNG fingerprints; animation edits write immutable `@draft` revisions).
- Keep module & OverTruss CSS boundaries clean (`npm run structure`: browser `.js` never imports Node/`.mjs`; `producers/` never imports `scripts/workspace/` or `node:sqlite`).
- Never conflate fixture output, studio previews, catalog grades, consumer captures, and human release approval.
