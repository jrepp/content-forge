<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Cross-sectional rendering execution

Execution date: 2026-12-08. Status: bounded cross-sectional checkpoint complete; full acceptance incomplete and
human visual review unreviewed. This records execution of the
[whole-scene roadmap](rendering-acceptance-plan.md), with the original
[GeckoLib acceptance](geckolib-acceptance.md) and
[far-terrain validation](../../Minosoft-lantern-5-far-terrain/doc/agents/evidence/2026-12-08-far-terrain-basic-validation.md)
retaining their own scope.

Consumer work is isolated in sibling worktree `Minosoft-lantern-1-whole-scene`,
branch `lantern-1-whole-scene`, based on the existing far-terrain patch without
committing or modifying that original worktree's source. Changes are uncommitted.
The [runnable workload and evidence rules](../../Minosoft-lantern-1-whole-scene/doc/agents/acceptance/whole-scene.md)
describe the producer controls, commands, timing interpretation and cleanup.

| Roadmap pass | Work performed | Acceptance boundary |
| --- | --- | --- |
| 1 — Whole-scene baseline | Built a pinned acceptance pack and restoring runner combining materials, foliage, water/glass, a Naturalist Gecko entity, chest, particle, foreground and native/far terrain. | Diagnostic scene established. Native/Bliss natural forest/water captures at day, dusk and night form a separate lane; human approval remains unreviewed. |
| 2 — Cross-contract defects | Fixed metadata-only fixture composition, duplicate legacy skeletal bridge declarations, and motion completion tied to frozen world age. Added diagnostic geometry and a held-glass model for missing standalone definitions. | Source fixes have focused tests and live execution. Diagnostic models do not approve or repair ordinary asset coverage. |
| 3 — Broader conditions | Ran native/Bliss day, dusk, night, rain, motion, underwater and vista probes, entity/particle controls, and a shader/resource transition scenario. | Earlier probes exposed missing foreground despite successful setup. The strengthened verifier requires physical foreground draws; final results must use this fixture revision and verifier. |
| 4 — Quality and cost | Interleaved shader tiers, retained full shadow quality, and completed a qualified 30-minute workload with restoration and producer checks. | Early tier comparisons lacked foreground and are diagnostic only. 215,827 frames; mean 8.340 ms; worst rolling p95 24.092 ms; 32/180 windows exceed 16.667 ms. Managed GPU object delta zero. The sampled 60 FPS gate failed; global p99/hitches and driver VRAM remain incomplete. |
| 5 — Close gaps | Passed 159 selected JVM checks, eight verifier unit tests, 11 live report corruption controls and structural/compliance guardrails. Verified cancellation restoration. | This is bounded closure of discovered defects and evidence tooling. Full environmental, material, temporal, platform and human acceptance remains open. |

The runner distinguishes requested content, retained geometry/controllers,
physical producer execution, captured pixels, performance measurements and human
approval. A canary reporting successful setup does not establish visible output.
The original held-item omission now has a specific negative control.

The shader tier comparison did not establish a reliable gain from reducing
shadow resolution/filter samples, so no lower-quality default was promoted.
Authored material options remain version/profile-specific. Native shared depth
and Iris's separate depth domains retain the earlier contracts.

Required follow-up gates include the complete material registry and channel
semantics, continuous temporal/reveal and independent depth/snapshot-content
oracles, natural capstone scenes across the environmental matrix, additional
shader/backend/driver lanes, complete frame-tail/hitch and driver-memory
measurements, ordinary content coverage, and explicit visual review of exact
candidate bytes. Successful synthetic execution cannot close those by inference.

The [consumer checkpoint](../../Minosoft-lantern-1-whole-scene/doc/agents/evidence/2026-12-08-whole-scene-cross-sectional.md)
contains scope, pinned identities, source corrections, measurements and remaining
gates. The [local evidence gallery](../../Minosoft-lantern-1-whole-scene/.run/acceptance/whole-scene-20261208/index.html)
links exact captured bytes and verifications. Artifacts are local and ignored;
changes remain uncommitted. The owned client/server are stopped; final status confirms no PIDs,
listening port or debug roles. Original source/main worktrees remain untouched.

The natural-world lane exposed an incomplete shader test configuration: a missing
production vertex define hid a duplicate tint declaration in unused variants.
The final source removes it and the real GL test uses that define. Earlier
long-duration evidence remains bound to its earlier source, with a separate final
compile and live native/Bliss day check rather than an implied rerun of the soak.
That final live check passed with all twelve compensations restored.

## Independent visibility probes and retained GPU geometry

The [scene-probe implementation and evidence](../../Minosoft-lantern-1-whole-scene/doc/agents/evidence/2026-12-08-scene-probes.md)
adds independent expected visibility, GPU ID/normal/depth replay, same-frame
native opaque-depth reconstruction, and missing-mesh/suppressed-draw/corrupt-depth
controls. The [new gallery](../../Minosoft-lantern-1-whole-scene/.run/acceptance/scene-probes/index.html)
keeps fixture controls separate from annotated consumer captures.

The final native run matches 34 qualified world/cache/replay samples and 24
qualified production-depth samples. Other samples remain incomplete. Thirteen
cached meshes use 496,928 bytes; repeated queries upload no additional geometry.
All 17 compensations restored. 282 JVM checks and four Python verifier tests
pass. The [submission contract](../../Minosoft-lantern-1-whole-scene/doc/rendering/SceneProbes.md)
records revision updates, coordinate normalization, GPU residency, candidate
budgets, lifetime and future arena-sharing requirements. Current probes keep a
derived geometry copy; production lighting, animated/alpha-material adapters,
shader-pack depth domains and full environmental/visual acceptance remain open.

Changes remain uncommitted in the existing isolated worktree. Owned runtimes
are stopped and main/original worktrees remain untouched. Historical failed
attempts remain retained; human visual approval is still unreviewed.

## OpenGL submission retention and user acceptance session

OpenGL remains active. The probe device contract and residency metrics now live
in `render-contracts`, with terrain capture consuming a backend-neutral device.
The OpenGL realization caches shader parameter locations and retains separate
ray/raster target storage. Real GPU controls show 15 initialization lookups,
no later lookups, no target reallocation during warm alternating requests and
zero geometry uploads during reuse. These are bounded diagnostic submission
improvements, not a measured whole-world FPS improvement.

The natural Terralith/Tectonic world copy is now intentionally running for user
acceptance with Bliss, distant terrain, Naturalist/GeckoLib and composed resources.
The user reports popping geometry, holes, blur and bloom. These remain open UAT
failures; the first captured feedback frame contains the pause menu at night.
Read-only checks rule out camera embedding in blocks and identify 75% world
render scale. No camera/shader changes were made for the feedback capture.
See [the submission/UAT record](../../Minosoft-lantern-1-whole-scene/doc/agents/evidence/2026-12-08-opengl-submission-uat.md).


### Gameplay follow-up: surface dependencies

Gameplay controls reproduced missing ground after shader reload: visible sections
fell from 65 to 2. The consumer fix retains hidden resident sections during
replacement and explicitly builds heightmap surface dependencies when canopy
sections are culled. Retention alone failed cold-load testing; that intermediate
failure is retained. Final fixed-camera bloom/TAA reload controls keep 68 visible
sections and 211 resident columns with the ground present. Five new terrain
regressions, target-scale controls and related checks total 66 passing checks;
structural/compliance guardrails pass.

Bloom-off removes the selection/hand halo. A reversible resolution comparison
confirms 75% rendering versus full framebuffer resolution; movement sharpness and
preferred effects still need user acceptance. All diagnostic overrides and shader
options are restored. The patched client and isolated server remain running;
changes are uncommitted and full acceptance remains incomplete. See the
[gameplay gallery](../../Minosoft-lantern-1-whole-scene/.run/acceptance/opengl-submission-20261208/uat/index.html)
and the linked submission/UAT record above.


### Additional gameplay holes and underwater diagnosis

A second hole was missing mossy-cobblestone blockstate/model coverage, confirmed
by 16 independent world-to-GPU geometry mismatches. Adapter version 11 adds
known natural cube models only when their matching mapped textures exist.
Thirteen adapter/composer tests and guardrails pass. The recomposed live pack
converts all 16 failures to passes: 47 qualified matches, zero failures, 17
unqualified foliage rays. The exact pose/projection was preserved for the check.
See the [second-hole evidence](../../Minosoft-lantern-1-whole-scene/.run/acceptance/opengl-submission-20261208/uat/hole-2/index.html).

The subsequent underwater view exposes another asset coverage gap: spruce-plank,
stair/trapdoor and aquatic plant models are missing. Three bright-patch screen
rays enter spruce-plank voxels with zero block light; block planes persist with
reflections disabled. Missing opaque geometry exposing water boundaries is the
leading explanation, with exact fluid-pixel attribution still unqualified.
The GPU probe has zero qualified samples in that water view (including 34
numeric-boundary exits), so it is explicitly incomplete. All diagnostic settings
are restored; no underwater fix was applied. The updated game remains running.
See the [underwater evidence](../../Minosoft-lantern-1-whole-scene/.run/acceptance/opengl-submission-20261208/uat/water-bright-1/index.html).


### Content-forge production cohort

Coverage production now follows the Forge queue, handoff, feedback and asset
standards. A fresh whole-scene demand snapshot drives the bounded spruce-plank /
oak-stair / spruce-stair cohort. Retained standard templates and pinned raster
inputs publish 26 assets plus pack metadata into an immutable development
candidate. All 59 Forge tests pass, including 160 stair state combinations,
face/volume checks, material channels and configured feedback baseline hashes.
The feedback CLI was corrected to honor the configured pack instead of always
reading the unmounted producer out/ catalog; superseded imports retain reasons.

The candidate is mounted only through loose-content in the isolated consumer.
All three requested blockstates leave the live missing inventory; 23/26 asset
hashes win exactly, with three existing higher-priority overrides recorded.
Fixed-camera native/Bliss captures complete all seven restoration entries. The
user's changed camera pose was preserved. Feedback stays candidate and release
is held for current-byte visual approval. Trapdoor/slab/aquatic coverage and
underwater pixel closure remain open. See [cohort sources, review sheets and
execution evidence](wood-structure-coverage.md).


### Property-guided construction — 2026-12-09

Construction demand is now organized into a typed catalog, shared material roles,
state contracts and a dependency graph rather than independent per-target jobs.
Nine families and eleven retained plank-palette profiles are defined, with seven
versioned representative design briefs. Bark/end-grain, foliage and door/trapdoor
panels stay separate roles; unsupported methods never substitute cubes.

The current wood subset contains 93 logical assets: 27 ready, 60 blocked,
three earlier candidates awaiting review and three newly staged candidates.
Unclassified/out-of-scope demand is retained. A property inspector detects the
mounted oak slab's full-cube placeholder even though its file exists.
The new oak/spruce slab cohort and derived oak-plank item reuse three canonical
solids and two material sets. Repeat builds perform zero new raster generations;
review-guidance changes do not invalidate functional material-cache keys.

All 68 tests pass. Offline consumer composition preserves source priority,
changes no unrelated assets and passes thirteen state/solid checks. Seventeen of
twenty candidate assets win; higher-priority plank assets remain recorded.
The existing game stays running with the preceding wood cohort; these slabs are
staged, not live visually accepted. Release remains held for explicit review.
See [construction methods, queue and evidence](construction-workflow.md).
