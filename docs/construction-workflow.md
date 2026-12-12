<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Property-guided construction production

Consumer demand is grouped into logical assets, shared material roles, geometry
families and state contracts before any generation. The construction catalog is
an authoring contract, not a quality approval or an instruction to emit the whole
queue. Work follows the [queue](../contract/queue.md), [handoff](../contract/handoff.md),
[feedback](../contract/visual-feedback.md) and [asset standard](asset-style-standards.md).

```mermaid
flowchart LR
    D[Consumer queue and feedback] --> P[Property and dependency plan]
    C[Mounted content] --> I[State selection and solid occupancy checks]
    I --> P
    P --> G[Shared canonical geometry]
    P --> M[Cached material sets]
    G --> B[Cheap material bindings and block items]
    M --> B
    B --> S[Bounded candidate and retained inputs]
    S --> O[Consumer composition and property checks]
    O --> R[Native and shader captures and explicit review]
```

## Properties and relationships

[`recipes/construction.json`](../recipes/construction.json) defines nine families:
planks, stairs, slabs, trapdoors, fences, gates, logs, leaves and doors. Each has
a silhouette, geometry/material role, visual and non-visual property domains,
item relationship, tool method and review requirements. The eleven wood plank
palette profiles are grounded in the retained `WOODS` recipe table. They are
unapproved profiles, not eleven newly generated or visually accepted materials.

Geometry, material and simulation ownership are distinct:

- Planks, stairs, slabs and fences share a wood's plank material. Canonical geometry is
  emitted once; inexpensive child models bind materials. Double slabs reference
  the full material cube. Left/right stair states rotate common corner forms;
  upper stairs mirror height without accidentally reversing facing.
- `waterlogged` does not duplicate solid geometry or textures. Fluid simulation
  and fluid geometry belong to the consumer. Both flag values still select a
  solid model, including the registry's double-slab combinations.
- Bark/end grain, foliage, trapdoor panels and door panels are separate material
  roles. A shared species or palette does not authorize substituting planks.
  Missing role contracts remain explicit blockers.
- A block item can inherit an existing block model. When a slab cohort already
  needs that material cube, its missing plank item adds one small JSON binding
  and no new geometry or raster work.
- Fences and gates have different structural behavior. Doors need coordinated
  halves, hinges and open states. Unsupported producers never fall back to cubes.

Seven representative design briefs are retained in `db/design-properties.json`,
using the existing versioned property API. Other queue entries inherit shared
catalog properties instead of copying dozens of prose records. Structured
catalog parameters are interpreted by the compiler; design prose remains
versioned review guidance. The provenance explicitly records this boundary.

## Repeatable tools

Refresh the audit and JSON/CSV queue in the exact consumer checkout, then retain
the demand snapshot. The planner accepts the mounted composed pack so file
coverage can be checked against state/geometry properties:

```sh
npm run construction:plan -- \
  --queue work/construction/demand.json --pack /path/to/composed-consumer-pack

npm run construction:build -- --family slab \
  --members oak_slab,spruce_slab --limit 2 --with-related-items

npm run construction:status

# Offline composition only; pass the exact checkout and baseline explicitly.
npm run construction:compose -- \
  --consumer /path/to/isolated-consumer --baseline /path/to/composed-consumer-pack

npm test
```

The planner merges blockstate, block-model, item and feedback targets by logical
asset, exposes blockers and produces a dependency graph with a stable topological
order. Unclassified/out-of-scope demand remains listed. An existing candidate
awaiting review becomes review work, not a fresh generation request. A complete
consumer model becomes an item-inheritance task where appropriate.

The builder selects 1–6 explicit demanded assets and rejects stale input hashes,
unsupported methods and mismatched identities. Material-cache keys contain the
functional recipe, declared palette, channel parameters, seed, core/encoder and
toolchain versions. Review prose does not rerun raster generation. A declared
palette that disagrees with the named retained recipe fails rather than being
silently ignored. Cache bytes are hash-checked. Candidate inputs and editable
sources are archived beside the pack; reuse rejects changed file inventories.

`status` checks staged asset/provenance bytes and creates an execution view
without modifying the pinned build plan or granting approval. Offline composition
inserts the candidate after the last `loose-content` source, preserves subsequent
source priority, rejects unrelated asset changes and checks the composed state
matrix. This is not a live framebuffer or artistic acceptance result.

## Current execution — 2026-12-09

Demand fingerprint:
`6c8afd75b252c4b73b00883effdcdcd5473e16855ffb11d011b1dfe77356401e`.
It comes from a truncated 2,048-target audit, not a complete registry inventory.
The wood-construction subset has **93 logical assets**: 27 ready, 60 blocked,
three earlier candidates awaiting consumer review and three newly staged assets
awaiting review. There are 38 missing bark/foliage/panel role profiles among the
blocked work; all eleven plank profiles are defined. The 1,881 remaining target
rows stay unclassified or outside this construction scope.

The property inspector found that the mounted `oak_slab` had a file but was a
full cube with one catch-all variant. The slab candidate corrects this and
supplies `spruce_slab`; a related `oak_planks` item reuses the cube already needed
for double slabs. **Three canonical solids and two material sets** serve this
cohort. The final build reuses both material sets and performs zero new raster
generations. The material-cache regression independently checks cold 2 → warm 0
generations, guidance-only changes, stale inputs and altered-cache rejection.

Candidate fingerprint:
`62d282f39b8c6ded0b9421c3626e33771f15cced8d0b48951f0731a87442ef90`.
It contains 20 assets. Offline composition passes all six state combinations for
each slab plus the material cube, with no unrelated asset changes. Seventeen
candidate assets win exactly; the higher-priority oak plank model and both plank
diffuse textures remain supplied by the existing stack. The slab pass completed with **68 tests passing**.

Artifacts:

- [Construction execution queue](../work/construction/progress/index.html)
  and [pinned plan/dependency graph](../work/construction/queue.json).
- [Slab state review](../work/reviews/construction-slabs.html) and
  [block-item review](../work/reviews/construction-slab-items.html).
- [Latest selected candidate](../work/construction/latest.json),
  [composition evidence](../work/construction/composition.json) and
  [release gate](../work/construction/release-gate.json).

The running game still uses the preceding wood cohort. The slab cohort is staged
and checked offline; live native/Bliss, water boundaries, inventory/held views
and current-byte visual approval remain open. Release is held. Next work should
finish the representative review, then implement a complete missing family/role
contract (such as paired door/trapdoor panels or bark/end-grain columns) and
reuse it across compatible materials in small review sets.


## Fence method and local workspace follow-up

The next bounded cohort adds oak and spruce fences. Three shared canonical
models provide a centered post, a north rail pair rotated for each connection,
and a dedicated two-post inventory silhouette. Rail end faces against posts are
omitted. Rail UVs rotate with the geometry; these models do not require the
studio's unsupported rotated UV-lock approximation. Waterlogging changes no
solid geometry. An independent half-unit sampling grid verifies the union of
parts in all **32 states per wood**; regression controls remove a connection and
alter rail height to ensure broken geometry fails.

Candidate `f4bace86c4517e88a391252ccdaf370f362cbe911187f7b589ec9bfee8622b98`
contains 19 assets, reuses both cached materials, and generates zero new raster
sets. Offline consumer composition passes 64 state checks: 13 changed assets,
zero unrelated changes, and 17 of 19 candidate assets winning. The two diffuse
textures retain their higher-priority stack sources. Both studio block and item
sheets resolve without issues. **71 tests pass**. This is a candidate, with
native/Bliss gameplay, fluid boundaries, consumer inventory/held views and human
visual approval still required. The running game was not reconfigured.

The local workspace runs at <http://127.0.0.1:8770/> and now displays the
construction queue, status filters and authenticated links to retained slab and
fence studio snapshots. Review HTML is served from a fixed allowlist after
checking its recorded hash. Template-produced cohorts stay separate from the
workspace's editable Blockbench families. The site keeps its existing database
and login sessions.

The updated plan has 93 assets: 39 ready, 49 blocked, three awaiting review, and
two staged in the latest fence selection. Enabling the reusable fence method
removes producer blockers for all eleven woods; it does not generate eleven
fence packs. Staging counts currently describe only the latest selected cohort.
The previous slab candidate and its review sheets remain retained, unapproved
artifacts; selecting fences does not approve or discard them. The queue remains
bounded by the imported, truncated consumer demand, rather than a claim of full
core coverage. Gates, panels, bark/end grain and foliage need their own methods
or material contracts.

Evidence: [fence state sheet](../work/reviews/construction-fences.html),
[item sheet](../work/reviews/construction-fence-items.html),
[fence verification](../work/construction/fence-verification.json),
[current composition](../work/construction/composition.json) and
[tests](../work/construction/test-results.log).


## Axis columns and multi-slot material production

The log pass adds a shared axial cube with bark on longitudinal faces and
separate end grain on the two cut faces. State transforms orient the column on
X, Y and Z; the item inherits the upright model. Multi-slot material requests
now flow through the existing content-addressed raster cache. Plank materials
are never substituted for bark. Explicit oak, acacia and spruce bark/end-grain
profiles reuse retained species palettes and `wood`/`log_top` recipes. Other
species remain blocked until their role profiles are defined. Versioned block
and texture briefs retain review guidance separately from mechanically consumed
catalog fields.

Inspection found that the mounted oak log uses one upright catch-all state,
which puts cut faces on the wrong world axis for horizontal logs. The existing
spruce block model passes all three axes and stays routed to block-model reuse;
we did not regenerate it. Oak and missing acacia logs form the two-member cohort.

Candidate `74414c25af6ceb64b9f21667bc7f42bc9125ef59d612654e8300286147eb81e8`
contains 19 assets: one shared geometry model, two material bindings, two state
files, two items and four three-channel material sets. Cold generation creates
four raster sets, not one per axis; the final repeat build reuses all four and
creates zero new raster sets. Cache tests verify identical candidate bytes.
The independent inspector checks occupied volume and the world-axis assignment
of bark/end-grain faces. Wrong texture bindings and a missing axis rotation both
fail regression controls. **74 tests pass**.

Consumer composition exposed a source-priority defect: the final
`fixture:whole-scene-materials` layer overrides oak's state and model with the
upright-only fixture. The original loose-content insertion fails, and an
initial repair after `survival-authored` also fails because the fixture follows
it. Both failed reports are retained. An explicit, bounded geometry repair
copies only oak's blockstate/model pair after the final fixture. It preserves
all four diffuse log textures from their existing stack sources. The repaired
offline composition passes six axis checks, changes 15 candidate assets, and
changes zero unrelated assets. The default insertion policy is unchanged;
the repair requires explicit members and boundary options:

```sh
JAVA_HOME=/opt/homebrew/opt/openjdk@25/libexec/openjdk.jdk/Contents/Home \
  npm run construction:compose -- \
  --consumer /Users/jrepp/d/Minosoft-lantern-1-whole-scene \
  --baseline /Users/jrepp/Library/Caches/Minosoft/modpacks/content-stacks/whole-scene/9d08b88a29e2872128a2315231382c1a5b4b0e0fa1b92e1613be1cb8d6e968e7 \
  --output work/construction/log-final-validation \
  --geometry-repair-after fixture:whole-scene-materials \
  --geometry-repair-members minecraft:oak_log
```

The repair is staged evidence, not a live change or a permanent fixture-producer
fix. That producer fix remains pending. Native/Bliss gameplay, inventory/held
rendering, stacked bark tiling and current-byte human art approval remain open.
The release gate is held with 19 unapproved assets and two active feedback
records. The current queue contains 93 assets: 42 ready, 46 blocked, three
awaiting review and two staged in the latest selection. Thirty-five demanded
material-role profiles remain missing. These counts cover the imported truncated
queue, not the whole registry.

The local gallery includes separate [candidate log models](../work/reviews/construction-logs.html),
[items](../work/reviews/construction-log-items.html),
[bark/end-grain textures](../work/reviews/construction-log-textures.html), and
[composed models with retained stack textures](../work/reviews/construction-logs-composed.html).
The [verification record](../work/construction/log-verification.json) links all
three composition runs, source hashes, tests and the held release gate. The
running game and its mounted pack were not reconfigured or relaunched.


## Authored trapdoor cohort and explicit coverage reporting

The next cohort authors two distinct panel designs through the isolated
Blockbench protocol-v1 runtime. Oak has a perimeter frame and cross bars around
four real openings. Spruce has a raised frame around a solid, two-unit inset.
The editable `.bbmodel`, host exports, texture seeds, runtime/bundle versions,
source hashes and author driver remain under
`producers/blockbench/construction/trapdoors/`. Authoring refuses to overwrite an
existing source and leaves failed projects available for diagnosis. The owned
author runtime was stopped after observing no active project. Other editor and
game sessions were untouched.

The construction compiler consumes those hash-bound exports and retains them
inside the candidate's source archive. Frame/panel material roles explicitly
reuse each species' plank material; duplicate slots share a single cache
request. Open/closed, half and facing states reuse the two authored shapes.
Powered/waterlogged flags add no solid geometry. Independent occupancy checks
verify holes, inset thickness and wall occupancy for all 64 states per wood.
Controls fill the oak openings and misrotate an open state; both fail.

Candidate `2f6eab2109229d5c2773226357b6a2c6c72df4579cacf0eae52a5ace3c8f4d3c`
contains 14 assets. The final build reuses two cached material sets and generates
zero new raster sets. Repeated builds reproduce the same candidate bytes.
Offline composition passes **128 state checks**, changes eight candidate assets
and zero unrelated assets. Twelve candidate assets win; the stack keeps its
higher-priority oak/spruce diffuse textures. No repair overlay is needed for
this cohort. **77 tests pass**.

The authenticated workspace includes [trapdoor states](../work/reviews/construction-trapdoors.html),
[items](../work/reviews/construction-trapdoor-items.html), and
[reused materials](../work/reviews/construction-trapdoor-textures.html). All 32
visible state buttons render in the browser without errors. The two closed
studio views are retained as [oak](../work/reviews/trapdoor-oak-studio.png) and
[spruce](../work/reviews/trapdoor-spruce-studio.png). These are studio renders,
not gameplay captures or art approvals. Hinge/wall alignment, native/Bliss,
fluid boundaries, inventory/held views and explicit current-byte human review
remain open. The gate is held with 14 unapproved assets and two active feedback
records.

`node scripts/construction-coverage.mjs` now produces a repeatable
[coverage report](../work/construction/coverage.json), also shown by the site.
It separates production routes from created and accepted content. Current
construction coverage is **six of nine family methods** and **49 of 93 assets
routable**, with **44 blocked** and **33 missing material-role profiles**.
The remaining methods are doors, fence gates and leaves. Nine trapdoor woods
and five log woods still lack complete role profiles. Earlier cohort reviews
remain retained snapshots; staging counts still describe the latest selected
cohort. The report explicitly leaves overall acceptance coverage unknown:
1,881 targets in the truncated 2,048-target import are outside this construction
classifier. These numbers do not establish total core-content coverage.

[Trapdoor verification](../work/construction/trapdoor-verification.json) links
the source, export, composition, review, test and held-gate records. No candidate
was committed, published, art-approved or mounted into the running game.

## Complete tracked production

The [completion report](construction-completion.md) supersedes the earlier
per-cohort coverage snapshots: all nine methods are implemented, all 93 tracked
assets are produced, and no production blockers or missing material-role
profiles remain. It links the complete 622-file candidate, 3,317-state
standalone/composed checks, 88 studio sheets, 90 tests and the separate held
acceptance gate. The production ledger now accumulates current cohorts instead
of counting only the latest selection.
