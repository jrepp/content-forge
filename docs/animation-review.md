<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Animated source and APNG review

See the [live review journey](content-forge-design.md#try-the-workspace)
for the paired viewer, practice exercises, clip history and recheck rules.

The wizard's `.bbmodel` is the editable authority. Importing, editing and building
previews never regenerate or overwrite the repository source. Workspace saves
retain complete source revisions, parent lineage and embedded texture hashes.
The original retained source remains at
[`producers/blockbench/entities/wizard/source.bbmodel`](../producers/blockbench/entities/wizard/source.bbmodel).

## Generate a review

```sh
npm run workspace:init
npm run workspace:editor-build
npm run workspace:animation-review -- --family wizard
npm run workspace
```

The build reads the current saved wizard revision. Use `--revision REVISION_ID`
to reproduce an earlier revision and `--output DIRECTORY` to choose the exported
bundle directory. The default export directory is `work/reviews/animations/ID/`.
The authenticated catalog links to **Review animations**. Refresh the catalog
after a CLI build. If the server predates this feature, restart it to load the
new routes and editor build; source revisions remain in the database.

Each build renders `idle`, `walk`, `look_at`, `fidget` and `work_table` into looping
APNGs, with static PNG posters and a portable HTML review sheet. The `.png`
extension allows static viewers to display the first frame. The original five
clips produce 36, 12, 48, 24 and 12 frames at 12 fps, respectively. Encoding follows
the [PNG animation specification](https://www.w3.org/TR/png-3/#apng-chunks), using
full RGBA frames with explicit replacement blending and infinite playback.

The renderer launches a disposable Chrome profile and authenticated temporary
workspace. It loads the exact saved bytes into the pinned Blockbench web build,
selects each animation independently, advances the timeline at fixed intervals,
and captures a fixed 384×384 camera view without editor gizmos. It does not use
the artist's open editor or create test accounts in the durable workspace.

## Retention and review identity

The manifest records the saved revision and lineage, exact source/family/provenance
hashes, editor build, generator input hashes, browser/renderer environment, camera,
frame timing, pixel hashes and output hashes. The bundle contains the exact
source, family and provenance files used to render it. Its ID hashes the manifest.
Animation reviews and all their files are retained immutably in the workspace
database; the exported directory is a convenient copy. Downloads verify hashes.
Saving a newer source marks the old review as stale and retains its original inputs.
Back up `.forge-workspace/` as described in the [workspace guide](local-workspace.md).

Repeated renders are checked for identical bytes in the same pinned environment.
Browser or graphics changes can produce different pixels and therefore a new
review ID; cross-platform byte identity is not assumed. Animation lengths must
be positive and no more than ten seconds, with at most twenty clips per source.
Lengths that fall between frame intervals round up to the next interval.

## Validation and remaining work

```sh
npm test
npm run workspace:wizard-check
```

The browser check opens the real wizard, changes one cube, saves and reopens it,
and compares rig hierarchy, groups, geometry, animations and textures against the
original source. Only the intended edit and editor selection state may differ.
It then renders twice, checks identical review IDs, independently decodes every
APNG frame with Chrome, checks frame timing and motion, and loads the review sheet.
Tests use an isolated database. Receipts and screenshots go under `work/reviews/`.
CI builds a web editor from the pinned public Blockbench commit and generates a
review from the committed source as the `wizard-animation-review` artifact on
PRs and main pushes. The edited test project and its receipts are uploaded as
`wizard-acceptance-evidence`.

These images show Blockbench rendering. Texture flipbooks are sampled with its
frame-stepping API; smooth interpolation is not simulated. The source's interpolation,
additive and emissive settings remain intact for the [development character exporter](character-export.md).
APNG creation does not constitute Minosoft validation or artistic approval and
does not add the wizard to an approved resource pack. The next slice is an
extended animated-entity export support and consumer checks for rig motion,
texture timing, transparency, emissive materials and frame interpolation.

## Character sheets and Minosoft Serve

Open [the Lantern Road wizard](http://127.0.0.1:8771/#pack=lantern_road&kind=geometries&character=wizard) or [Seven Kettles](http://127.0.0.1:8771/#pack=seven_kettles&kind=geometries). Select any retained character geometry or animation. Choose **Turnaround** or a clip in **Character previews**. Switching **Renderer** preserves a shared clip name. Open the full-resolution PNG for pixel review.

Authors can request a fresh render. The panel polls while a job runs and keeps the last verified sheets available. Each workspace server accepts one render at a time. A new manifest becomes current only after all sheet hashes and current inputs validate. Mod inventory scans retain sheet names, hashes, source identity and counts for the selected character at scan time.

| Renderer | Inputs and interpretation |
| --- | --- |
| Blockbench | Retained editable project with embedded textures, isolated pinned browser build, eight views of the idle pose and eight timed samples per animation. |
| Minosoft | Published Gecko geometry, animation and one static PNG atlas, eight neutral yaws and eight timed samples per animation. An orthographic native skeletal shader capture checks the exported character. |

The two renderers use different cameras and poses. Neither provides live gameplay, controller transitions, emissive layers, shader-pack fidelity or human approval. For example, identical tiles can reveal zero-motion animation clips. Refresh the source export when a receipt differs. The original core wizard remains a separate Blockbench-only subject. Its retained project and a saved workspace revision may differ.

### Paired timings

For exported mod characters, both renderers sample at fractions 0/8 through 7/8 of each clip duration, including one-shot actions. The final timestamp is before the endpoint. If older sheets show different times, rerender Blockbench using the commands below. Standalone one-shot studies retain their endpoint. The paired review checks all eight times within one millisecond. Core and imported drafts remain studio-only.

### Batch rendering

From the Content Forge repository with the pinned tools installed, run one of the following.

```sh
node scripts/character-previews.mjs lantern_road wizard both
node scripts/character-previews.mjs lantern_road all minosoft
node scripts/character-previews.mjs seven_kettles all blockbench
node scripts/character-previews.mjs core wizard blockbench
```

The character inventory uses source/sources.json under each pack. Set nativeFront to 180 for a positive-Z authored front or 0 for negative Z. The default is 0. The native path requires a published rig receipt with source and individual export hashes. Generated images and manifests live in .forge-workspace/character-sheets/PACK/ID. The per-renderer .current pointer selects the verified version. Raw Minosoft captures and logs live under .forge-workspace/native-spool/JOB. The stable endpoints are GET /api/character-sheets with pack and id, POST /api/character-sheets with pack, id and backend, and GET /api/character-sheet.png with pack, id, backend, sheet and sha256. Existing workspace authentication applies.

Content Forge launches the configured Minosoft checkout's `./play.sh serve SPOOL` on demand. Use Java 25, the checkout's populated offline Gradle cache and a working OpenGL display. The private standard-input and output protocol needs no network port. Keep a single spool per checkout and avoid unrelated Gradle builds while rendering. The process stays available between requests, while each job starts an isolated capture worker. See Minosoft's doc/agents/guides/content-serve.md for the FORGE-12 service contract.
