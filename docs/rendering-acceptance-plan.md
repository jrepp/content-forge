<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Whole-scene rendering acceptance plan

Status: active roadmap with an executed cross-sectional checkpoint, 2026-12-08. The goal is a coherent, visually reviewed
scene with predictable shader cost across native rendering and explicitly
supported shader profiles. This plan connects existing entity and far-terrain
acceptance to the next rendering contracts; it does not declare new passes.

Work progresses cross-sectionally: each pass exercises the composed scene
across materials, entities, terrain, shadows, transparency, atmosphere, temporal
behavior, lifecycle, and performance. Deep acceptance closes remaining gaps
after this shared baseline is useful. Existing acceptance specifications remain
the completion criteria throughout.

Execution is tracked in the [cross-sectional progress record](rendering-acceptance-progress.md),
which separates completed work from remaining acceptance gates.

## Existing acceptance and evidence

| Workstream | Acceptance specification or tests | Current scope |
| --- | --- | --- |
| GeckoLib entities | [Content Forge acceptance and generation loop](geckolib-acceptance.md); [Minosoft coverage ledger](../../Minosoft-lantern-5-far-terrain/doc/agents/acceptance/geckolib-coverage.md); [reference-client harness](../../Minosoft-lantern-5-far-terrain/acceptance/geckolib-reference-client/README.md) | Designed compatibility surface with implemented diagnostic and reference lanes. Consult the ledger for individual results; isolated native captures do not establish full shader-pack or whole-scene parity. |
| Far terrain and environment | [Environmental rendering acceptance matrix](../../Minosoft-lantern-5-far-terrain/doc/agents/acceptance/environmental-rendering.md); [basic validation report](../../Minosoft-lantern-5-far-terrain/doc/agents/evidence/2026-12-08-far-terrain-basic-validation.md); [initial checkpoint](../../Minosoft-lantern-5-far-terrain/doc/agents/evidence/2026-12-07-far-terrain-basic-acceptance.md) | Basic validation passed: 426 JVM checks, 11 verifier tests, and 12 final live scenario runs. Full environmental acceptance remains incomplete; human visual acceptance is unreviewed. |
| Shader and material semantics | [Minosoft shader contract map](../../Minosoft-lantern-5-far-terrain/doc/rendering/ShaderContracts.md); [material coverage requirements](agent-review-journeys.md#material-contract-coverage) | Existing ABI, runtime, and profile sources are indexed. A complete executable material registry and rendered coverage remain planned. |
| Authored scene content | [Small-survival material profile and scenario](small-survival.md); [asset quality standard](asset-style-standards.md); [item-family review](item-family-review.md) | Provides representative content and review rules. Diagnostic captures, studio previews, and deterministic generation do not grant artistic approval. |
| Lifecycle and live scenarios | [Scenario guidance](../../Minosoft-lantern-5-far-terrain/doc/agents/acceptance/scenarios.md); [hot-reload acceptance](../../Minosoft-lantern-5-far-terrain/doc/agents/acceptance/hot-reload.md) | Reuse existing execution and restoration requirements for reload, transition, and failure cases. |

Cross-repository links currently target the isolated
`Minosoft-lantern-5-far-terrain` sibling worktree containing the acceptance work.
Its changes are uncommitted at this checkpoint. These are local review links,
not immutable publication references; replace them with retained repository
revision links when the consumer changes are committed. The validation report
records the source base and working-patch identity. No runtime restart is needed
to review this plan.

The far-terrain checkpoint fixed shared native near/far projection and fog
consistency, bounded terrain arena migration, and preserved translucent draw
order. Native shared depth and Iris's separate depth domains remain distinct.
Atmosphere, exact-pack water effects, temporal fidelity, far precision, additional
backends/drivers, and sustained performance still require the environmental
matrix's evidence. The owned runtime was restored and stopped; the main Minosoft
worktree was untouched by that validation.

## Rendering contracts to develop

These are concurrent coverage dimensions, not sequential work packages. Each
scene pass samples every applicable dimension. Frame-cost measurement and
frame-graph ownership apply from the first pass onward.

| Contract | Required behavior and acceptance scope | Quality and cost evidence |
| --- | --- | --- |
| Materials and lighting inputs | Define color spaces, normals/tangents, lightmaps, AO, tint, emission, material-channel meanings, animation, and missing-map fallbacks for terrain, entities, block entities, and held items. Pin pack/version/options and identify authored, derived, unsupported, or unknown properties. | Render known stone, foliage, water, metal, emissive, and neutral swatches in native and supported pack profiles. Verify representative encoded values and fallbacks; measure sampling and material-pass cost. |
| Temporal stability | Define previous transforms, jitter, reprojection, history ownership/rejection, and reset conditions for teleport, resize, reload, shader switches, and world changes. Include animated entities, foliage, particles, near/far reveals, and disocclusion. | Capture repeatable motion sequences with bounded ghosting, shimmer, trails, and convergence time. Measure history memory and temporal-pass GPU time. A successful teleport recovery alone does not prove temporal pixel fidelity. |
| Shadows and contact | Define casting/receiving behavior across near/far terrain and entity paths, alpha-cutout shadows, shadow selection, filtering, bias, and distance transitions. | Moving sun/camera and contact scenes expose acne, detached shadows, light leaks, and unstable transitions. Measure shadow resolution/distance/filter tiers and animated-caster cost. |
| Transparency and media | Define blending, ordering, alpha thresholds, depth reads/writes, refraction inputs, fog application, and underwater transitions for water, glass, vegetation, particles, weather, and translucent entities. | Compose overlapping contributors with isolated controls and phase-bound depth evidence. Stress transparency-heavy scenes for overdraw and pass cost; preserve the existing translucent-order guarantees. |
| Atmosphere, exposure, and output color | Make sky, clouds, near/far terrain, entities, and fog coherent through daylight, night, weather, cave exits, and media changes. Define exposure adaptation, bloom, tone mapping, and output encoding. | Matched transition sequences and material swatches bound clipping, exposure pumping, fog seams, double fogging, and loss of contrast. Measure atmospheric and fullscreen-effect cost per quality tier. |
| Visibility, LOD, and streaming | Define conservative visible/shadow bounds for animated geometry, foliage, and terrain; near/far handoff; arrival readiness; upload queues; and resource residency. | Traverse seams, caves, occluders, and large-coordinate boundaries without missing surfaces or unacceptable popping. Separate cold arrival, warm arrival, stationary cost, upload pressure, and traversal hitches. |
| Frame graph and shader interoperability | Declare each pass's inputs/outputs, formats, depth domain, clear/lifetime rules, synchronization, and state restoration. Define supported profile capabilities, fallback, and reload/resize behavior. | Inspect same-frame buffers and program inventories; use missing/stale-input controls. Verify first/settled frames and resource baselines across valid/invalid reloads and shader switches. Measure attachment memory, copies, and redundant passes. |

The material registry should be versioned executable code or a runtime-consumed
asset, shared with review tooling. Tests should detect unregistered programs,
properties, or profile changes. A property that loads successfully is not
automatically consumed correctly by every shader.

## Shared scene and test strategy

Start with a compact diagnostic scene containing reference material swatches,
foliage, an emissive surface, water/glass, an animated GeckoLib entity, a block
entity, a held item, particles/weather, and a near/far terrain boundary. Fix
camera poses and repeatable paths. Use an independently specified geometry and
depth fixture for numeric controls alongside a representative natural-world
scene for composed appearance from the first pass. The diagnostic composition now has a [runnable consumer workload](../../Minosoft-lantern-1-whole-scene/doc/agents/acceptance/whole-scene.md);
a [bounded independent cube oracle and native depth probe](../../Minosoft-lantern-1-whole-scene/doc/rendering/SceneProbes.md)
now have fixture and consumer evidence. The full numeric, material and natural-world matrix remains open.

Reuse the environmental scene IDs rather than duplicating their definitions:

- **ENV-S01 vista, S02 seam, S03 arrival:** visibility, LOD, streaming, far
  precision, and temporal handoff.
- **ENV-S04 water, S07 composition:** transparency, media, depth ownership,
  foreground, entities, particles, and complete-frame integration.
- **ENV-S05 light, S06 atmosphere:** material response, shadows, sky, fog,
  exposure, weather, and restricted media/effects.
- **ENV-S08 lifecycle:** resize, reload, profile/world transitions, history
  resets, resource ownership, and restoration.

Run native first and then exact supported shader profiles. Record actual near
and distant providers. Use DH on/off and isolated contributors as diagnostic
controls; only combined scenes establish scene composition. Bliss and
Complementary candidates need exact pack bytes/options, and another driver or
backend needs its own evidence. Native and pack images need their own intended
appearance; acceptance does not require unrelated shader styles to match pixels.

Use layered evidence: static/CPU contracts, actual production GPU execution,
live composed frames, contiguous temporal sequences, performance runs, and
human visual review. A passing lower layer cannot close an untested higher one.
Known visible controls and removed/disabled negative controls must distinguish
correct output from blank, stale, hidden, or incorrectly framed captures.

## Performance contract across every workstream

Set budgets after measuring target hardware and selecting a product frame-rate
and quality target. Do not invent universal FPS or draw-count thresholds.

- Pin hardware, driver, runtime/build, resolution/render scale, distances,
  content hashes, shader version/options, camera path, and warm-up/cache policy.
- Record CPU and GPU frame times separately, per-pass GPU time, frame-time
  p50/p95/p99, hitch counts and duration, and measurement overhead. Define the
  hitch threshold and sample window before each run.
- Track render-target and resident resource memory, growth after lifecycle
  cycles, upload volume, logical commands versus physical draws, and overdraw
  or bandwidth counters where the platform supports them. Missing counters
  remain explicit limitations.
- Cover stationary views, traversal/arrival, entity crowds, dense foliage,
  transparency-heavy weather, and reload/transition workloads. Keep cold and
  warm results separate and repeat comparable runs to expose variation.
- Compare quality tiers against reviewed captures. An optimization must preserve
  its contract's appearance and correctness within declared tolerances.
- Complete the environmental matrix's named 30-minute performance gate;
  short recovery or allocator-pressure runs do not establish sustained cost.

Use measurements to identify CPU, GPU, synchronization, or streaming bottlenecks
before choosing optimizations. Optimize the expensive passes and redundant
work, then rerun their correctness controls and the affected composed scenes.

## Cross-sectional delivery passes

The unit of progress is an improved composed scene with measured cost. Keep a
coverage board with contracts as rows and passes/profiles as columns. For each
cell, record the observed defect, evidence, cost, and next action; mark missing
coverage explicitly. Work across rows within each pass rather than completing
one row's exhaustive matrix before touching the others.

| Pass | Scope across the scene | Reviewable result |
| --- | --- | --- |
| 1 — Establish the whole-scene baseline | Assemble a representative scene and short camera path with near/far terrain, animated entity, foliage, water/glass, shadows, sky/fog, and foreground. Capture native and one pinned shader profile at fixed daylight, during motion, and across one reload. Sample frame time and resource use. Inventory existing tests and gaps as the scene requires them. | A coverage board, matched stills, short motion sequences, and a measured baseline covering every applicable contract. Missing contributors and unavailable measurements remain explicit. |
| 2 — Correct the largest scene defects | Select the highest-impact issues across the board: material response, lighting/shadow contact, fog seams, transparent ordering, missing geometry, ghosting, and expensive passes. Fix a bounded batch across affected contracts, then repeat the shared scene. Add registry entries and focused controls for the paths changed. | Visible improvement to the combined frame with before/after evidence, focused regression checks, and cost deltas. No requirement to finish the entire material registry or any one contract before advancing. |
| 3 — Broaden scene conditions | Run the same contributors through dusk/night, rain, cave exit, underwater views, seam traversal, arrival, disocclusion, and resize/reload. Add another pinned profile and representative content where supported. Revisit every contract under these conditions. | A broader integrated coverage board identifying interactions and regressions, with comparable quality and frame-cost evidence. Existing ENV-S01–S08 recipes supply the cases. |
| 4 — Balance quality and cost | Measure stationary, traversal, entity-crowd, foliage, and transparency-heavy workloads. Tune measured bottlenecks across geometry, shadows, materials, fullscreen effects, uploads, and history; compare quality tiers. | A useful whole-scene quality/performance balance on target hardware, with declared budgets and remaining outliers. Recheck affected appearance and lifecycle behavior after each optimization. |
| 5 — Close acceptance gaps | Use the coverage board to target remaining deep numeric, negative-control, temporal, failure, profile/backend/driver, and sustained-performance cases. Complete the material registry and required coverage, the environmental matrix, and the named 30-minute gate. | All required evidence tied to the exact candidate, with human visual review and explicit supported scope. |

Each pass should produce a bounded, reviewable increment. Use short repeatable
runs for iteration and reserve broad or long-running suites for changes that
affect their contracts and for final closure. Run repository-required checks
and focused correctness controls when their implementation changes. Stop to
resolve corrupt evidence, invalid depth ownership, lost geometry, unsafe
resource lifetime, or another issue that prevents meaningful scene comparison;
otherwise retain scoped gaps and keep advancing the shared scene.

The immediate deliverable is **pass 1: a whole-scene baseline and coverage
board**, followed by a ranked batch of cross-contract improvements. Existing
GeckoLib and far-terrain evidence seeds that board without rerunning their full
deep acceptance solely to start this work. New or changed inputs still require
the applicable results to be refreshed.

## Acceptance and completion

A delivery pass can be complete while full acceptance remains incomplete.
Report scene progress, contract coverage, performance, and human review
separately; breadth of progress does not convert untested gates into passes.

Each contract row records `PASS`, `FAIL`, `INCOMPLETE`, or `NOT APPLICABLE` with
scope and rationale. Record human visual review separately. Every result binds
the source revision/dirty patch, contract version, assets, pack/options,
hardware, world/camera/frame state, commands, tolerances, raw measurements,
artifact hashes, and verifier identity. Preserve historical failures. Invalidate
affected acceptance when those inputs or the applicable contract change.

Full acceptance requires all applicable required rows to pass, declared budgets
to hold, runtime state to be restored, and human visual approval to be recorded.
Fixture exports and studio previews remain separate from consumer evidence and
approval. Route scene defects through the existing [visual feedback contract](../contract/visual-feedback.md)
and verify fixes with matching consumer recaptures.


## Consumer-driven content coverage

Before attributing missing world geometry to submission or shader defects, check
loaded-world identity, asset resolution, built geometry, residency, selection and
production depth separately. Missing models become content-forge demand and
explicit model/state feedback targets. Use bounded cohorts under the queue,
handoff, visual-feedback and asset-quality contracts; preserve source/queue/tool
hashes and distinguish candidate publication, consumer coverage, reviewed fidelity
and release. The first [wood-structure cohort](wood-structure-coverage.md) exercises
this path. A truncated registry audit cannot establish complete content coverage.
