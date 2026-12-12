<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Tracked construction production completion

The requested objective was to complete all family methods, serve all tracked
assets, remove production blockers and fill all missing material-role profiles.
The original scope is the nine-family, 93-logical-asset construction queue, with
167 requested file targets. The source import remains truncated at 2,048 targets;
1,881 targets are outside this classifier. Production completion here does not
claim full registry coverage, live gameplay acceptance or human art approval.

| Family | Tracked and produced | State combinations verified |
| --- | ---: | ---: |
| Planks | 11 | 11 |
| Stairs | 11 | 880 |
| Slabs | 11 | 66 |
| Trapdoors | 11 | 704 |
| Fences | 11 | 352 |
| Fence gates | 11 | 352 |
| Logs | 8 | 24 |
| Leaves | 8 | 224 |
| Doors | 11 | 704 |
| Total | 93 | 3,317 |

## Evidence and completion criteria

The [completion audit](../work/construction/completion-audit.json) re-reads the
current plan, catalog, receipts, full package and composed consumer files. It
checks every originally tracked asset and requested target, source hashes,
property/state contracts, material/design briefs and browser review coverage.
It reports nine implemented methods, 93 validated produced assets, zero blocked
assets and zero missing role profiles. All 49 material-role profiles are defined;
93 block briefs and 36 unique material briefs have all six required fields.
Existing design records and their history are preserved.

The [production ledger](../work/construction/production.json) accumulates bounded
cohorts and verifies their complete file inventories, references and properties.
Older catalog/queue/brief snapshots remain retained evidence. They cannot count
as current production. Altered artifacts fail validation. Each candidate stays
unapproved; receipts do not grant release or visual acceptance.

The [assembly report](../work/construction/assembly.json) identifies a complete
candidate with 622 asset files, all 167 requested targets and no missing targets.
It archives every contributing cohort, source and export. Explicit ownership
resolves four retained-dependency conflicts: member-owned models take precedence,
then produced shared materials, then retained dependencies. Same-priority
conflicts reject assembly. All 3,317 state checks run again against the merged
package, so combining individually valid cohorts cannot hide broken references
or changed geometry.

The [consumer composition](../work/construction/full-stack-validation/composition.json)
checks the candidate after the final `fixture:whole-scene-materials` layer in an
isolated, offline stack. That fixture previously replaced oak's axis-aware states
with an upright catch-all. The explicit submission boundary makes all 622
candidate asset bytes win; 589 assets differ from the baseline and zero unrelated
assets change. All 93 assets and 3,317 state combinations pass again in the
composed output. The default loose-content insertion behavior remains available.
No active profile, camera, shader, server world or mounted pack was changed.

The [browser report](../work/construction/browser-verification.json) covers all
88 current state/item/material sheets and 93 assets in an isolated software
renderer. It exercises 1,377 selectable visual states, plus the single-view
assets, with no script, render or WebGL errors. Rotated UV-locked models now have
explicit per-corner UV coordinates in studio evidence. Illustrative foliage
tints are distinguished from the consumer's real biome/item colors. The gallery
route supports fingerprint-based IDs and verifies every served sheet hash.
The [dashboard check](../work/construction/dashboard-verification.json) records
all nine family groups and 93 production rows.

All [90 checks](../work/construction/full-tests.log) pass. Temporary fixture Git
commits run with signing disabled only in the test process; the user's repository
and global signing configuration remain unchanged.

## Reuse and content relationships

Gate sources contain four shared opening/wall-height forms. Doors have paired
halves, hinge transforms and a full-height item model. Hatch and door joinery is
chosen explicitly by species: solid inset, lattice/window, quartered openings,
slats, woven grid, paper-backed shoji, rounded opening or narrow openings.
Shared joinery does not require a unique model generation for every material.
Blockbench editable projects, raw exports and original author drivers are
retained under `producers/blockbench/construction/` with hashes and runtime data.
The larger door authoring pass resumed its preserved project after hitting the
host request limit; protocol calls are now paced. The owned editor was stopped
only after observing no active project.

Bark, end grain and foliage stay separate from plank roles. Birch lenticels,
cherry bands, jungle scales, mangrove fibres and dark-oak furrows are named
surface recipes. Leaves retain binary cutouts; green species use grayscale
carriers with consumer foliage tint, while cherry retains authored blossom
color. Normal/specular companions remain non-emissive and preserve cutout alpha.
Cherry paper is one material reused by its hatch and door joinery.

The final production run contains 28 cohorts: 88 assets instantiated through
family methods and five qualified existing assets retained with derived block
items. The final refreshed build creates zero new raster sets and reuses all 97
material requests. It uses 59 shared geometry templates, reconciled against the
catalog estimates. The complete catalog has 36 unique material definitions. No per-state
raster generation or generic-cube substitution is used for unsupported shapes.

Facing and hinge reference rotations are pinned in
[the 1.20.4 state fixture](../tests/fixtures/construction/state-rotations-1.20.4.json),
with source hashes and links to the reference
[door](https://raw.githubusercontent.com/InventivetalentDev/minecraft-assets/1.20.4/assets/minecraft/blockstates/oak_door.json)
and [gate](https://raw.githubusercontent.com/InventivetalentDev/minecraft-assets/1.20.4/assets/minecraft/blockstates/oak_fence_gate.json)
state data. These are mechanical compatibility references, not borrowed artwork.

## Repeatable commands and remaining acceptance

```sh
npm run construction:coverage
npm run construction:batch -- all
npm run construction:assemble
JAVA_HOME=/opt/homebrew/opt/openjdk@25/libexec/openjdk.jdk/Contents/Home \
  npm run construction:compose -- \
  --consumer /Users/jrepp/d/Minosoft-lantern-1-whole-scene \
  --baseline /Users/jrepp/Library/Caches/Minosoft/modpacks/content-stacks/whole-scene/9d08b88a29e2872128a2315231382c1a5b4b0e0fa1b92e1613be1cb8d6e968e7 \
  --candidate-pointer work/construction/assembled-latest.json \
  --candidate-after fixture:whole-scene-materials \
  --output work/construction/full-stack-validation
npm run construction:verify
```

The local [workspace](http://127.0.0.1:8770/) groups current production reviews by
family and retains earlier snapshots separately. The
[quality gate](../work/construction/full-release-gate.json) remains held: native
and Bliss gameplay recaptures, neighbor/fluid behavior, consumer inventory/held
views and explicit current-byte human visual decisions remain open. These
production artifacts have not been committed, published or mounted into the
running game. The acceptance gate has not been weakened or auto-approved.
