<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Agent user guide

Use this guide to operate the current Content Forge CLI, local workspace, and
review interfaces. Run commands from the repository root. Workflow-specific
documents below supply deeper context; checked-out source defines the actual API.
The wider journeys in [agent review journeys](agent-review-journeys.md) are design
proposals, including the `forge review ...` commands, rather than installed tools.

## Choose an interface

| Task | Interface | Context |
| --- | --- | --- |
| Compose cross-domain queries, graph inspection, and batch actions (CLI & UI `⌘K`) | `npm run forge -- ...`; `/api/domain*`; UI Selection Tray & `⌘K` | [Domain & interaction model](domain-and-interaction-model.md) |
| Find targets, filter properties/tags, export grading batches | `npm run catalog -- ...`; workspace asset sheet | [Browse and grade](#browse-and-grade-assets) |
| Orchestrate target mod stacks, trace dependencies, and pull agent task queues | `npm run directives -- ...`; `npm run enigmatica -- ...`; **Brief → Stack parity** (`/#area=stack`), **Home → Agent tasks** | [Multi-mod author journeys](multi-mod-author-journeys.md) |
| Manage local Minosoft, Minecraft Java, and Fabric/NeoForge servers | `npm run runtimes -- ...`; **In-game → Runtimes** (`/#area=stack&sub=runtimes`) | [Multi-mod author journeys](multi-mod-author-journeys.md) |
| Audit mod inventories, assign work, compare builds and tune generation | [Mod audits and world generation](mod-audits.md) |
| Edit retained families, save drafts, export candidates | `npm run workspace`; hosted Blockbench editor | [Local workspace](local-workspace.md) |
| Inspect rendered models, states, tiling, and design briefs | `review:cohort`; **Studio → Grades & cohorts** (`/#area=quality`) & `/reviews/ID.html` | [Cohorts and properties](#review-cohorts-and-design-properties) |
| Plan production from consumer demand | `npm run pipeline -- ...`; `npm run generate -- ...`; `pull-queue`; `triage`; construction tools | [Content generation pipeline](content-generation-pipeline.md) |
| Track defects seen in Minosoft | `npm run feedback -- ...` | [Visual feedback contract](../contract/visual-feedback.md) |
| Select an approved workspace pack | Workspace candidate review and pack-build actions | [Workspace editing and review](#edit-and-review-retained-families) |
| Check or write the global release manifest | `gate`; `release` | [Global quality checks](#check-global-quality-and-release) |

An asset target is a pack-relative path, such as
`assets/minecraft/textures/block/oak_planks.png`. A logical asset ID is a resource
name such as `minecraft:oak_planks`. An editable family ID such as `ingots`
identifies a retained source and member set. Use the exact identifier expected
by the command; catalog family tags are not necessarily editable family IDs.

## Prepare the environment

Inspect existing configuration and work before making changes:

```sh
git status --short
npm run config
```

Use the pinned Node and npm versions in package.json and run `uv sync --locked`. See [structure checks](structure.md). Install the
locked dependencies with `npm ci` when needed. Tests use the retained raster
core and do not require a sibling Blockbench checkout. Interactive editing and
Minosoft captures require the configured editor/consumer checkouts and their
own prerequisites.

If configuration is absent, copy `forge.config.example.json` to the ignored
`forge.config.json` and set the local paths. Relative configuration paths resolve
against this repo. Environment overrides are `MINOSOFT_ROOT`, `FORGE_STACK`,
`BLOCKBENCH_ROOT`, `BLOCKBENCH_CDP_PORT`, and `FORGE_CONFIG`; precedence is
environment, then local config, then sibling-directory defaults. The `out` field
selects the resource-pack root, normally `out/`.

Preserve existing source and workspace edits. Before Blockbench-driven authoring,
export, or validation, follow the
[Blockbench automation skill](../.agents/skills/blockbench-automation/SKILL.md).
It requires discovery of the checked-out runtime, a dedicated project/session,
revision checks, retained editable inputs, and validation of staged exports.

## Select core or mod content

Core remains the default. Use `npm run packs -- list`, the asset sheet's Content
pack selector, or `npm run catalog -- list --pack seven_kettles` for a mod's
separate resources, source ownership, model metrics, budgets and grading store.
`npm run packs -- requests --pack seven_kettles` lists its outstanding work,
including audio fallbacks. See [content packs and model budgets](content-packs.md).

## Browse and grade assets

### Find a bounded selection

The full catalog is built from `db/asset-index.db`, plus retained design
properties and local grades. Rebuild the derived index after pipeline outputs
change; rebuilding does not generate content or grant approval:

```sh
npm run db -- index
npm run catalog -- list --kind textures --q oak --limit 60
npm run catalog -- list --tag published --property material=oak --grade ungraded
```

For machine-readable stdout without npm's command banner, invoke Node directly:

```sh
node scripts/catalog.mjs list --kind textures --limit 60 > /tmp/forge-assets.json
node scripts/catalog.mjs --help
```

`list` returns `schema`, `total`, `limit`, `offset`, `assets`, and `facets`.
Each asset includes indexed metadata, tags, design properties, and its current
grading record when present. Facet counts describe the filtered matching set.

| Filter | Behavior |
| --- | --- |
| `--q TEXT` | Case-insensitive substring search; whitespace-separated words combine with AND. Searches indexed metadata/properties and recorded grading data. |
| `--kind`, `--status`, `--category`, `--family`, `--producer` | Exact indexed values. Inspect facets rather than inventing values. |
| `--tag TAG` | Exact built-in or grading tag; repeat to require every tag. |
| `--property key=value` | Exact design-property key with case-insensitive substring matching on its value; repeat to combine properties. |
| `--classification VALUE` | Exact grading classification. |
| `--grade VALUE` | `ungraded`, `pass`, `needs-work`, or `reject`. |
| `--limit N`, `--offset N` | Stable target ordering; limit 1–1000, default 120; nonnegative offset, default 0. |

The workspace provides a visual sheet of the same catalog with search, filters,
60–480 assets per page, adjustable tile sizes, lazy image loading, and property
inspection. Its URL hash retains filters; it also displays the corresponding
export command. The CLI/API additionally support repeated tags/properties and
category/producer filters.

Supported mod models and blockstates have textured studio previews. Generated
structures have exterior and cutaway views. Other assets may show a source
texture. Inspect [mod audits and world generation](mod-audits.md) for grading,
dependency tracking, snapshot comparisons and datapack settings. Use consumer
captures for actual placement, lighting, particles and in-game assessment.

### Export evidence and assess it

Choose a new directory for each batch:

```sh
npm run catalog -- export --kind textures --tag published --grade ungraded \
  --limit 60 --offset 0 --output work/grading/batch-01
```

The command reports the batch ID, exported count, matching total, and next offset.
It writes:

| File | Use |
| --- | --- |
| `manifest.json` | Exact targets, catalog metadata, design properties, tags, input fingerprints, grade versions, dependency hashes, source-image paths, and evidence issues. |
| `files/` | Selected asset bytes and recursively discovered model, parent, blockstate, override, texture, and animation-metadata dependencies. |
| `sheet.html` | Offline source-image sheet with properties and evidence issues. |
| `grades.json` | Editable result template referencing this batch. |

Read the manifest and inspect the actual images. Use available image-viewing
tools on the exported PNGs and compare the relevant retained guidance. Record
findings only for the views you can assess. Exporting source textures does not
capture Minosoft or establish shader/material compatibility. A dependency walk
also does not evaluate every runtime model predicate or render state.

Set `by` to the actual reviewing agent/operator identity. For each submitted row,
provide `grade`, `classification`, `tags`, and `note`. Preserve the exported batch
ID and exact target. An illustrative result is:

```json
{
  "schema": 1,
  "batch": "REPLACE_WITH_EXPORTED_BATCH_ID",
  "by": "Reviewing agent identity",
  "entries": [
    {
      "target": "assets/minecraft/textures/block/oak_planks.png",
      "grade": "needs-work",
      "classification": "wood-construction",
      "tags": ["oak", "repetition"],
      "note": "Illustrative finding: repeated dark joints dominate the tiled surface."
    }
  ]
}
```

Use `pass`, `needs-work`, or `reject`. Classification is free text up to 200
characters; note is text up to 4000 characters. Both may be empty. Supply a tags
array, even if empty; at most 50 tags are allowed, each 1–80 characters drawn
from letters, digits, `_`, `.`, `:`, `/`, and `-`. Use consistent tags so later
filters find the same issue or material class. These grades do not change
workflow status or release approval.

### Validate, import, and continue

```sh
npm run catalog -- import --input work/grading/batch-01/grades.json --dry-run
npm run catalog -- import --input work/grading/batch-01/grades.json
npm run catalog -- list --grade needs-work --tag repetition
```

All submitted rows validate in one transaction. A failure leaves their grades
unchanged. Import rejects changed asset/dependency bytes, changed properties or
built-in tags, incomplete evidence, duplicate/unknown targets, invalid results,
and competing grades written since export. Fix the cause or export a new batch;
do not rewrite fingerprints or versions to bypass a stale-input check.

You may remove rows you cannot assess before import; they remain unchanged.
A batch accepts one result payload. An identical retry is idempotent; a different
second payload fails. Export another batch to submit additional or revised grades.
Import into the local catalog that exported the batch: copying its files alone
to a different workspace does not register the batch there.

When repeatedly selecting `--grade ungraded`, use `--offset 0` after each import:
the selection shrinks. Use `nextOffset` only while paging an unchanged selection.
`ungraded` means no recorded grade, not a stale grade. Existing grades whose
inputs change remain filterable; inspect `grading.stale` and export them again
for reassessment.

## Edit and review retained families

Start the workspace; the editor build is needed for hosted editing, not browsing:

```sh
npm run workspace:init
npm run workspace:editor-build
npm run workspace -- --author "Author identity" --port 8767
```

`init` imports retained families without replacing existing drafts. The server
binds to `http://127.0.0.1:8767` and prints a single-use author invitation lasting
15 minutes (unless durable passwordless loopback access is enabled via
`node scripts/workspace.mjs dev-access --mode enable`, `forge.config.json`
`workspace.devAuth: true`, or `FORGE_DEV_AUTH=1`). Sign in to receive a 12-hour
session. Use `127.0.0.1`, not `localhost`: the service checks the exact host and origin.

For a separate reviewer or headless CLI/HTTP agent identity:

```sh
node scripts/workspace.mjs invite --author "Reviewer identity" --role reviewer
node scripts/workspace.mjs agent-token --author "Generation Agent 1" --role author --hours 168
node scripts/workspace.mjs revoke-person --person PERSON_ID
```

Use the family UI to open the pinned Blockbench editor, save a shared source
revision, and build a review candidate from that saved revision. Keep the browser
profile until pending/offline saves are acknowledged. Saves require the expected
revision and a stable request ID; retry the same request after a lost response.
A stale save returns a preserved conflict draft, not an overwritten family head.
Compare and deliberately reconcile both drafts. Workspace saves do not edit the
repository's checked-in `.bbmodel` automatically.

Inspect supported actions in the family capabilities. Animated sources support
[APNG reviews](animation-review.md); the wizard's separate
[character exporter](character-export.md) supports consumer development tests.
Do not route animated entities through the static item export workflow.

For a static item candidate:

1. Inspect its portable review sheet, source, textures, and display transforms.
2. Start **Validate in Minosoft** and follow job progress. Review the resulting
   consumer images and errors. Only one capture job runs at a time.
3. Have an eligible reviewer record findings against the exact candidate snapshot
   and sheet hash. Approval requires the current family revision and matching
   consumer evidence for every family member. An export author cannot review
   their own export through this workflow. Only a person who signed in with an
   invitation can approve; agents and passwordless access may record the other decisions.
4. Select 1–12 current approved candidates, one per family, to build the ZIP.
   Their profiles must agree, output ownership must not overlap, and dependencies
   and evidence must remain intact.

Later source edits or a later `needs-work` review hold future builds. Existing
artifacts and historical builds remain retained. Workspace-approved pack builds
and the global release manifest are separate workflows.

See [the workspace guide](local-workspace.md) for source limits, editor binding,
capture prerequisites, storage, and deterministic pack details.

## Use the workspace HTTP interface

The workspace authenticates either via browser cookie (`forge_login`, or durable
loopback `localDev` override on `127.0.0.1`) or via scoped per-agent Bearer token
(`Authorization: Bearer cf_...` minted with `workspace.mjs agent-token` or
`POST /api/invitations/agent-token`).
`POST /api/login` accepts `{"token":"INVITATION"}` and sets the HttpOnly
`forge_login` cookie. Browser cookie mutations require `Content-Type: application/json`
and an `Origin` matching `http://127.0.0.1:PORT`; headless clients authenticating
with a valid `Authorization: Bearer` header only need `Host: 127.0.0.1:PORT` and
`Content-Type: application/json`. Binary asset routes emit SHA-256 `ETag` headers
and support `If-None-Match` (`304 Not Modified`). Keep invitations, Bearer tokens,
and cookies out of committed files and diagnostic output.

These local endpoints are implemented in
[`scripts/workspace/server.mjs`](../scripts/workspace/server.mjs):

| Method and route | Purpose / input |
| --- | --- |
| `GET /api/identity` | Current person, authentication requirement, pinned editor ID. |
| `POST /api/invitations/agent-token` | For a signed-in author or passwordless local access, not for agents: mint a revocable CLI/HTTP `Bearer` token (`name`, `role`, `expiresInHours`). |
| `POST /api/logout` | Send `{}`; clears the client cookie. |
| `GET /api/events` | Real-time Server-Sent Events (`text/event-stream`) for job progress and multi-user invalidations (`job:updated`, `directive:updated`, `design:updated`, `catalog:updated`, `family:updated`, `registry:updated`, `audit:updated`). |
| `GET /api/assets` | Full asset query; CLI filter names as query parameters, repeated `tag`/`property` supported. |
| `GET /api/asset-thumbnail?target=...` | Studio preview or first source PNG (`ETag` + `304 Not Modified`). |
| `GET /api/asset-images?target=...` | Exact indexed PNG bytes (`ETag` + `304 Not Modified`). |
| `GET /api/catalog` | Retained editable families, heads, history, capabilities, conflicts, candidate state. |
| `GET /api/families/FAMILY/revisions/REVISION/source` | Exact `.bbmodel` bytes; use `family` or `provenance` instead of `source` for those downloads. |
| `POST /api/families/FAMILY/revisions` | Manual save: `expectedRevision`, canonical `sourceBase64`, stable `requestId`; authenticated author identity is applied by the server. |
| `POST /api/families/FAMILY/editor-sessions` | Launch pinned editor using `{"revision":"REVISION"}`. |
| `GET /api/candidates` | Candidate identities, artifacts, reviews, and attached evidence. |
| `GET /api/candidates/CANDIDATE/artifacts/PATH` | Retained candidate artifact, including `review.html`. |
| `POST /api/candidates/CANDIDATE/captures` | Send `{}`; returns a tracked job with HTTP 202. |
| `GET /api/jobs` | Durable job history (`minosoft-capture`, `registry-scan`, `mod-audit-scan`, `enigmatica-index`) with startup crash recovery (`interrupted`). |
| `POST /api/jobs` | Author-only: enqueue non-blocking background job (`kind`: `registry-scan`, `mod-audit-scan`, or `enigmatica-index`), returning HTTP 202. |
| `POST /api/jobs/cancel` | Author-only: cancel an in-flight background job (`{"id":"JOB_ID"}`). |
| `POST /api/candidates/CANDIDATE/evidence` | Attach a producer-generated Minosoft evidence bundle; schema and hashes are validated. |
| `POST /api/candidates/CANDIDATE/reviews` | `snapshot`, `sheetSha256`, `decision`, nonempty `note`, and evidence IDs for approval. Decisions: `needs-work`, `reviewed`, `approved`. |
| `POST /api/pack-builds` | `{"selection":["CANDIDATE_ID"]}`; validates approval and returns build metadata. |
| `GET /api/pack-builds` | Retained builds. |
| `GET /api/pack-builds/BUILD.zip` | Exact selected resource-pack archive. |
| `GET /api/construction` | Construction execution dashboard. |
| `GET /api/pipeline` / `/api/pipeline/route` / `/api/pipeline/plan` | Unified 10-lane content generation pipeline readiness, deterministic target-to-lane router, and lane-grouped work planner (`pack`, `lane`, `placeholders`, `limit`). |
| `GET /api/construction/reviews/ID` | Retained construction report HTML. |
| `GET /api/reviews` | List retained 3D Three.js cohort sheets (`q`, `group`, `issues`, `limit`, `offset`). |
| `GET /reviews/ID.html` / `ID.json` | Validated 3D cohort review sheet and evidence sidecar served directly by the workspace. |
| `GET/PUT /api/reviews/ID/design` | Read or save versioned `db/design-properties.json` briefs for cohort members. |
| `GET/POST /api/asset-design` | Inspect or update cohort membership and `db/design-properties.json` for an asset target. |
| `GET /api/enigmatica` / `/api/enigmatica/mod` / `/api/enigmatica/asset` | Query the 239-mod Enigmatica 2 (1.79) reference index and stream JAR textures/models on demand. |
| `GET /api/animation-reviews/ID/manifest.json` | Retained animation review manifest; other manifest-listed files use the same prefix. |
| `GET /api/multi-mod` | Unified package readiness, target stacks (`stack-targets.json`), dependency edges, cross-pack worldgen summary, and directive counts. |
| `GET /api/directives` | Filterable agent directives (`status`, `pack`, `role`, `priority`, `scope`, `q`, or `id` for event history). |
| `GET /api/directives.json` | Exportable agent work brief JSON with pack paths and verification commands. |
| `POST /api/directives` | Queue an agent directive (`pack`, `scope`, `target`, `agentRole`, `priority`, `finding`, `note`). |
| `POST /api/directives/update` | Update directive `status`, `priority`, `note`, or `resolutionNote` with optimistic `version` check. |
| `GET /api/runtimes` | Inspect live Java/Gradle toolchains, integrated 3D cohort sheets, Blockbench editor/CDP, Minosoft trajectory readiness, and local Fabric/NeoForge Minecraft server instances. |
| `GET /api/runtimes/logs` | Read tail of managed runtime logs (`?id=...&lines=120`). |
| `POST /api/runtimes/control` | Author-only start/stop/compose/queue/diagnose controls for `minosoft`, `minecraft-server`, and `minecraft-java`. |
| `POST /api/runtimes/rcon` | Author-only loopback RCON commands against a discovered Minecraft server (`id`, `command`). |
| `GET /api/paint/inspect` / `POST /api/paint/apply` | Automated Pixel Painter telemetry (`asciiMap`, `bounds`, `eyeRow`, `tileSeamScore`, `frameMotion`) and deterministic JSON raster/flipbook operation runner with dry-run or LabPBR-synced pack commit. |
| `GET /api/animation/inspect` / `POST /api/animation/edit` | Structured `.bbmodel` bone/keyframe/loop-seam/motion-cue diagnostics and non-destructive `@draft` keyframe authoring (`setKeyframe`, `offsetBone`, `closeLoopSeam`, `scaleTiming`, `cloneClip`). |
| `GET /api/clip-pose.png` | Cropped `256×256` single-renderer or `512×256` paired Blockbench-vs-Minosoft pose frame PNG (`pack`, `id`, `clip`, `backend`, `track`, `pose`). |

For example, in an authenticated browser on the workspace origin:

```js
const params = new URLSearchParams({kind: 'textures', limit: '60'});
params.append('tag', 'published');
params.append('property', 'material=oak');
const response = await fetch('/api/assets?' + params);
const result = await response.json();
if (!response.ok) throw new Error(result.error);
// Inspect result.assets, result.facets, and result.total.
```

There is no HTTP batch-grade import/export endpoint; use the catalog CLI against
this workspace's local store. Let the hosted extension handle editor-session
`attach`, `ready`, `save`, and `export` binding. Those routes require the actual
build, instance, attachment generation, project, and revision; a launch ID alone
is insufficient. See [sessions](../scripts/workspace/sessions.mjs) and
[workflow validation](../scripts/workspace/workflow.mjs) before integrating them.

Check both HTTP status and the returned body. HTTP 409 on a source save is a
retained conflict; 401 means sign-in is needed; 403 commonly indicates the wrong
host/origin. Validation failures usually return 400 with `error`. A successful
capture submission means the job started; poll until completion and inspect its
evidence before claiming validation.

### Read a story

Agents can read stories, passages, subjects and lore, but not save them: `inspect passage:PACK/NAME`, `query documents --pack PACK` and
`act document.check`. Secrets are left out, and `withheld` says how many. A block with `withheld: true` has lines you were not given.
Do not guess at them; tell a writer if you need them. [The rules](documents-tables-and-writing.md#what-works-today) say what is missing and why.

## Review cohorts and design properties

Large grading batches and rendered review cohorts serve different purposes.
Cohorts contain 1–12 entries and provide model views, selected states, texture
inspection, and portable snapshot notes:

```sh
npm run review:cohort -- --cohort review/cohorts/survival-plants.json
npm run review:cohort -- --cohort review/cohorts/survival-plants.json \
  --pack /path/to/pack --out work/reviews/survival-plants.html
npm run design:brief -- block minecraft:oak_stairs
```

Pass `--pack` repeatedly for layered inputs; later roots win. Without explicit
roots the cohort command uses its configured defaults, so inspect the returned
sidecar before interpreting the sheet as evidence of a particular composition.
The HTML and JSON sidecar retain matching sheet hashes and snapshot identities.
Studio decisions such as `looks-good` remain portable review notes, separate
from catalog grades and workspace approval.

All 3D cohort sheets are served directly by the unified workspace server (`/#area=quality` and `/reviews/ID.html`) via [`scripts/workspace/cohort-reviews.mjs`](../scripts/workspace/cohort-reviews.mjs); a separate Vite review server on `:8766` is no longer needed:

| Method and route | Purpose |
| --- | --- |
| `GET /api/reviews` | List retained cohort sheets, snapshots, counts, and issues. |
| `GET /reviews/ID.html` / `ID.json` | Validated sheet and evidence sidecar. |
| `GET /api/reviews/ID/captures` | Matching discovered consumer captures. |
| `GET /api/reviews/ID/design` | Versioned design records for cohort entries. |
| `PUT /api/reviews/ID/design` | Save one member's design properties with optimistic version checking and matching local Origin or Bearer token. |

A design PUT body contains `key` (for example `block:minecraft:oak_stairs`),
`version` (the current version, or 0 for a new record), and `properties`.
Allowed properties are `silhouette`, `material`, `palette`, `behavior`,
`references`, and `guidance`, each text up to 2000 characters. Omitted fields
become empty strings: preserve fields you intend to keep. A 409 means another
writer changed the record; read the current version and reconcile it. The entry
must belong to the named cohort. Properties are retained in
`db/design-properties.json` and are guidance; generators do not automatically
interpret all prose as executable recipe parameters.

## Plan and produce content

Minosoft drives demand. Refresh/export the queue in the configured consumer,
then pull its snapshot into this repository:

```sh
# In the configured Minosoft checkout, using the selected stack:
./play.sh content queue --stack standalone --json

# Back in Content Forge:
npm run pull-queue
npm run triage
npm run pipeline -- status
npm run pipeline -- route assets/minecraft/models/item/crossbow.json
npm run generate -- --plan --limit 25
npm run pipeline -- plan --include-placeholders --limit 25
```

All 10 producer lanes are cataloged in [`producers/index.mjs`](../producers/index.mjs)
and orchestrated through [`scripts/pipeline.mjs`](../scripts/pipeline.mjs)
(`npm run pipeline`) and [`scripts/generate.mjs`](../scripts/generate.mjs)
(`npm run generate`). Follow [Content generation pipeline](content-generation-pipeline.md)
and the matching workspace skill in `.agents/skills/`:

- [Construction](construction-workflow.md) (`construction-compiler`): `construction:plan`,
  bounded `construction:build`, `construction:assemble`, `construction:promote`,
  and offline `construction:compose`. Property checks and mounted source order
  matter; file presence alone does not establish state behavior.
- [Special, static, & taxonomy models](content-generation-pipeline.md#the-10-producer-lanes)
  (`model-special-items`, `model-static-remainder`, `model-taxonomy`): dedicated
  stateful predicate/tint/3D items (`npm run special-items`), cutout coral/torch
  templates, and flattened taxonomy synthesis (`missing-models.mjs`, `synth.mjs`).
- [Item families](item-family-review.md) (`blockbench-families`): retained `.bbmodel`
  sources and explicit family exports through isolated Blockbench automation
  ([skill](../.agents/skills/blockbench-automation/SKILL.md)).
- [Raster & artwork producers](../producers/raster/README.md) (`raster-procedural`,
  `raster-artwork`, `raster-ml-pilot`): deterministic `texture-core.mjs` synthesis,
  retained imagegen sampling (`import-artwork.mjs`), and local ML evaluation
  ([skill](../.agents/skills/texture-and-material-authoring/SKILL.md)).
- [Animation](animation-review.md), [characters](character-export.md), and
  [GeckoLib acceptance](geckolib-acceptance.md) (`blockbench-characters`): use the
  format-specific workflow and keep synthetic fixtures separate from production
  candidates.
- [Multi-mod & worldgen packs](mod-audits.md) (`mod-pack-worldgen`): `packs/*`
  Python/Gradle generators, `.nbt` structures, model budgets, and runtime probes
  ([skill](../.agents/skills/modpack-and-worldgen-authoring/SKILL.md)).

After producing or updating assets under `out/`, run `npm run pipeline -- seal`
(`publish` → `audit` → `db index`) to seal `out/provenance.json`, verify zero
reference or lineage issues, and update `db/asset-index.db`. Sealing does not
generate missing content or approve it. Preserve authoring inputs,
producer lineage, and staging outputs before publication. Follow the
[queue](../contract/queue.md) and [handoff](../contract/handoff.md) contracts when
mounting the candidate in the consumer. Exported candidates under `work/` do not
necessarily appear in the full output index until integrated by their workflow.

For consumer-visible defects, import the real capture, plan revisions, and
attach a later consumer recapture:

```sh
npm run feedback -- inspect /path/to/capture.json --json
npm run feedback -- ingest /path/to/capture.json \
  --issue repetition --note "Describe the observed defect" --severity high
npm run feedback -- plan --json
npm run feedback -- candidate FEEDBACK_ID --note "Describe the changed producer inputs"
npm run feedback -- verify FEEDBACK_ID /path/to/recapture.json \
  --note "Describe what the consumer recapture establishes"
```

`open` and `candidate` feedback hold the release gate. A producer candidate is
not a verified fix. Use the actual composed consumer baseline and candidate pack
when collecting hashes; see the [feedback contract](../contract/visual-feedback.md)
for explicit geometry targets, scene attribution, and supported evidence types.

## Check global quality and release

```sh
npm run audit
npm run gate
npm test
```

`audit` reports references/provenance and quality issues. `gate` evaluates current
asset, review, evidence, and feedback bytes; a held gate exits nonzero. Neither
a clean structural audit nor a passing synthetic fixture establishes artistic
quality. Apply the [asset style standard](asset-style-standards.md).

When release is part of the assigned task, `npm run release` runs the same gate
and atomically writes `db/release-manifest.json` only on success. A held release
preserves the earlier manifest. Global reviews in `db/reviews.json`, workspace
candidate approvals, and catalog batch grades are independent. Never substitute
a catalog `pass` or a historical indexed `approved` status for current evidence.
For hosted review artifacts, follow [hosting](hosting.md); `review:build` alone
is not a deployment.

## Preserve state and report results

| Location | Ownership / durability |
| --- | --- |
| `db/asset-index.db` | Derived index; rebuild with `db index`. |
| `db/design-properties.json` | Retained versioned design guidance. |
| `db/reviews.json`, `db/visual-feedback.json`, `db/conversions.json` | Durable global decisions, feedback, and lineage. |
| `.forge-workspace/catalog.sqlite` | Local grading batches, current grades, history, and derived search mirror. |
| `.forge-workspace/workspace.sqlite` | Local source revisions, people/sessions, candidates, reviews, evidence, and pack builds. |
| `producers/blockbench/**` | Retained editable production sources and family definitions. |
| `work/`, `out/`, `.forge-workspace/validation/` | Workflow-specific outputs and evidence; inspect the relevant manifest and retention rules. |

Back up local SQLite state with a SQLite-aware backup or while the workspace is
stopped. Rebuilding the derived index cannot recover lost drafts or grades.
Keep exported manifests and result payloads with their batch evidence.

When handing work back, identify the exact targets/families, source/candidate or
batch IDs, output paths, checks run, findings, and unresolved blockers. Distinguish
source-image inspection, studio previews, consumer captures, fixture validation,
and human approval. Report unsupported or absent evidence explicitly.

Use `npm run workspace:browser-check` for workspace UI changes and the relevant
editor/consumer acceptance checks for deeper integration work; see
[workspace acceptance](workspace-acceptance.md). Do not run authoring or capture
commands merely to validate documentation examples.
