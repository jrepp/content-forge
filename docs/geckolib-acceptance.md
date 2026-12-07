<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Proposed GeckoLib acceptance and asset generation loop

Status: design, not an implemented compatibility claim. Related Minosoft program
work includes FORGE-4, FORGE-11 and FORGE-12. Minosoft's `doc/Assets.md`
describes its source-native GeckoLib 4.4.4 adapter and current gaps. Its wizard
character lab uses a separate free-format/item-display export path; success there
does not establish GeckoLib compatibility.

## Scope of a compatibility claim

Define a versioned matrix: exact Minecraft, loader and GeckoLib versions, host
platform/driver, entity, block entity, item and armor paths, native and pinned
shader profiles, supported content format and API surface. Distinguish:

- **Content compatibility:** correctly load and render specified geometry,
  animation, texture and material files.
- **Behavioral compatibility:** match controller state, timing, events, data,
  reload and lifecycle semantics in the declared environments.
- **Binary/mod compatibility:** load and execute unchanged third-party GeckoLib
  and Minecraft-targeted mod binaries with their API, mappings, loader and
  runtime dependencies. A source-native adapter is not this bridge.

An unqualified claim of full GeckoLib and Mojang compatibility is not a useful
finite test target. Claim full coverage only against an explicitly defined,
versioned compatibility surface with no open applicable failures. Broad binary
compatibility would require a substantial Minecraft/loader/runtime API bridge
or a compatible execution environment, dependency and licensing review,
version strategy, and real third-party mod testing; generated models alone
cannot demonstrate it. Unsupported versions and paths must be visible.

## Acceptance suite in Minosoft

Maintain isolated, small, deterministic fixtures with editable `.bbmodel` source,
exported geometry/animation/textures, a feature manifest, hashes, expected
results, and a named reference version. Use Blockbench automation to author and
export cases when its actual installed format and plugin support permit it.
The existing `test/acceptance/step_animation.js` exercises Bedrock animation
commands and `persist_model.mjs` captures format exports; neither by itself
proves a complete GeckoLib export pipeline. Probe and pin the required codec or
plugin before depending on it. Supplement generated fixtures with independently
hand-authored, upstream, and real-mod cases, including constructs the editor
cannot author; check redistribution rights.

Cover nested pivots, transforms and hierarchy, UV layouts, mirrors and inflation;
rotation/translation/scale keys, interpolation and easing, loop/hold/once,
Molang expressions and query context; controllers, transitions, layering,
triggers, speed, tracked data and event timing; sound, particle and custom
keyframes; material layers, textures, transparency and emissive behavior;
entity, block entity, item, GUI, held and armor paths; multiple instances,
missing/invalid inputs, reload, failure recovery and resource ownership.
Track every row as supported, unsupported, failed or untested, with links to
checks and scoped versions. Add boundary cases and negative fixtures.

Test in layers:

1. **Static/parse:** schemas, hashes, dependency resolution, unsupported and
   malformed input diagnostics; deterministic export under pinned tools.
2. **Pose and behavior:** independent expected matrices and time-sampled poses,
   controller transitions and event logs; compare with a pinned upstream
   GeckoLib/Minecraft reference on identical inputs and time steps. Do not use
   only the same implementation to produce and judge expected output.
3. **Real rendering:** matched camera, lighting, time and assets in reference and
   Minosoft, with image tolerances and targeted pixel/pose checks. Include native
   and relevant shader profiles and real supported render paths. Document driver
   variability; failures remain visible and baseline updates require review.
4. **Integration:** selected unmodified real mod binaries in a reference runtime;
   Minosoft can claim binary compatibility only when it actually executes them
   through the claimed path. Exercise network state, events, reload, and cleanup.

Pin editor/codec/plugin, fixture source, generator, reference game/loader/library,
consumer, assets, shader options, timestamps and captures in a result manifest.
Run fast headless checks on changes, real rendering in a suitable acceptance
lane, and upstream/reference and real-mod tests on scheduled or release lanes.
Each row records evidence and limitations, not merely pass/fail totals.

## Feeding new Content Forge assets through the suite

A producer submits source and exact exports with an immutable manifest. The
suite detects features actually used and selects the relevant contract rows and
reference cases. It then returns a per-feature supported/failed/unknown report,
pose and render evidence, and links to the review queue. Record the tested
Minosoft build, versioned profile and exact hashes; invalidate results when an
input or applicable contract changes. Unknown features fail closed for a claim of
compatibility. Successful checks establish only the tested scope; artistic
approval and consumer approval still require the existing human workflow.

For an existing report and the current candidate export, check the retained
selected inputs from the Content Forge root:

```sh
npm run acceptance:gecko:verify -- --report work/reviews/REPORT --candidate work/reviews/CANDIDATE
```

The command uses the configured Minosoft checkout. Exit code 0 means the
selected source inventory and candidate bytes match; exit code 2 means they
are stale or cannot be checked. Omit `--candidate` only for a report produced
without one. This checks selected inputs rather than every source, generated
image, reference artifact, or compatibility claim.

## First useful increment

The editor export, retained two-bone fixture, fixed-time pose and trigger tests,
and candidate preflight below are implemented. A bounded native-shader OpenGL capture is implemented; a full Minosoft game
scene and upstream render comparison are still outstanding. The preflight is not yet
the complete candidate acceptance runner or durable workspace review record.

## Implemented first lane

The pinned Content Forge editor build can now generate the two-bone synthetic
fixture or export an existing Bedrock Entity project in an isolated browser:

```sh
npm run workspace:editor-build
npm run acceptance:gecko:fixture -- /absolute/new/output
npm run acceptance:gecko:fixture -- /absolute/new/output --source /path/to/source.bbmodel
```

The output directory must not exist. It contains the exact source, Bedrock
geometry and animation exports and their hashes and editor identity. Only the
Bedrock Entity format is accepted. It exports up to 32 PNG textures but does not
prove that all source features were preserved or that materials render correctly. Every animation name must be
present in the export. Two synthetic runs using the same editor produced the
same geometry and animation bytes, though their editable source UUIDs differed.
Reopening one source and exporting it again reproduced both exports and retained
its source bytes.

In Minosoft, run the fixed integration fixture or preflight an exported candidate:

```sh
./gradlew :integrationTest --tests '*BlockbenchGeckoAcceptanceTest'
./gradlew :geckoCandidateTest -PgeckoCandidate=/absolute/output -PgeckoReport=/absolute/new/report.json
```

Use Java 25. The preflight verifies manifest hashes, loads the real Minosoft
content pipeline, rejects clips naming unknown bones, binds the geometry,
decodes exported PNG textures, and samples each clip at time zero. It writes a new report on success with hashes,
consumer revision, worktree-dirty status, detected features, path-specific
findings, and explicit unassessed areas. Findings change the status to
`preflight-needs-review`; otherwise the status is `preflight-incomplete`. Every
detected feature remains `unverified` and the overall compatibility assessment
remains `incomplete`. It is not the full
acceptance suite and does not approve a candidate. Failed runs
return a failing Gradle test and do not emit a success report. The fixed fixture
also checks timed samples, trigger/resume and a nested retained transform; see
Minosoft's `src/integration-test/resources/content_fidelity/blockbench-gecko/README.md`.

Minosoft also has opt-in reference lanes for built-in easing and animation-stage
construction, geometry deserialization, and linear animation keyframes and
samples. They run actual pinned GeckoLib 4.4.4 code; geometry and animation also
require the exact Minecraft 1.20.4 intermediary and dependent artifacts listed
in Minosoft's fixture README. The comparisons found and fixed an interior
step-boundary mismatch. This is narrow upstream evidence, not a full Minecraft
runtime, controller, or rendered parity claim.

The Minosoft `:geckoRenderTest` lane renders the retained fixture in an isolated
OpenGL context with both a diagnostic shader and the native skeletal shaders.
It tests two animated poses, texture color, native static texture-array upload,
shader face shading and resource cleanup. Optional output contains PNGs and
provenance; it does not yet exercise the full game texture manager, a full scene, shader packs or upstream rendering.

Minosoft's `:geckoEvidence` aggregates the implemented core, fixture, reference
and OpenGL lanes, and can include candidate preflight. See its fixture README
for the required pinned reference jars and optional artifact destinations. The
separate Minosoft coverage ledger tracks remaining behavior; a passing aggregate
does not mean full GeckoLib or Minecraft binary compatibility.

The Blockbench fixture generator also accepts `--ladder` to create an isolated
off-center cube with six colored, corner-marked atlas regions. Two independent
generations reproduced its exported geometry, animation and PNG bytes. Minosoft
retains that source and runs a diagnostic four-yaw render. Its experimental
upstream baked-geometry ladder currently reports facing UV differences and an
off-center Z-position difference; these are unresolved and do not establish
matched game-render parity. See Minosoft's fixture README for the exact test
commands and artifact scope.

The experimental Minosoft ladder also executes GeckoLib's real recursive bone
renderer against Minecraft's matrix stack. At standing-entity yaw zero, its
currently passing translation/scale cases and failing Z translation and X/Z
rotation cases are recorded separately; see the fixture README. They remain
vertex comparisons, not an upstream game framebuffer or compatibility claim.

Minosoft's optional reference-vertex capture and diagnostic OpenGL lane now
produce static side-by-side views and controlled translation, rotation and
scale poses using the same fixture, camera, texture and shader. The upstream side runs actual GeckoLib recursive vertex emission but
does not capture a Minecraft framebuffer. The result manifest records input
and output hashes and pixel differences for review; it is not an acceptance
threshold. See the Minosoft fixture README for both commands and pinned jars.

Minosoft's experimental upstream controller lane executes the pinned GeckoLib
controller and processor on the exported clips. The sampled active-trigger,
predicate-suppression and speed cases agree, but the completion/resumption
boundary differs across several polling cadences and sampled bone values are
one update ahead locally. Synthetic sound, particle and instruction events have
matching identity over two loops, but delivery timing, skipped-frame ordering
and loop-boundary behavior differ. The lane remains red and does not yet cover
remote state or arbitrary controller behavior.

For a consolidated, fail-closed review, run `npm run acceptance:gecko --`
with a new output directory, the nine pinned reference jars and an optional
candidate. The runner retains per-lane results, the candidate preflight and
side-by-side visual evidence even when reference comparisons fail. See
Minosoft's fixture README for the full command and exit codes. The report reads
open work from the coverage ledger and does not claim full compatibility.

Set `JAVA_HOME` to the Java version required by the Minosoft build (currently
Java 25). When enabling the Minecraft client lanes, `--minecraftClientJava`
selects the game executable and `--minecraftGradleJavaHome` optionally selects
the JDK for the Minecraft reference build. The latter does not change the JDK
used for Minosoft's native capture, geometry ladder, world comparison, or fog
comparison. For example, the game and its reference build can use Java 21 while
Minosoft continues to build with Java 25.

When a candidate is supplied to the consolidated runner, it retains a bounded,
hash-checked snapshot and compares that candidate's baked cube geometry and
zero-yaw face UVs with pinned GeckoLib. These are candidate-specific checks;
separate visual sheets show the diagnostic fixture and the supplied candidate. The runner also compares candidate animation structure and, where applicable, constant keyframes and quarter-segment and internal-boundary samples for linear and selected verified easing against upstream. Single arguments 2, 3, and 4 are covered for step and back easing. Unsupported interpolation, easing, arguments or expressions are shown as skipped with a reason. Controller
timing, materials and full rendered parity remain unverified.

### Candidate native-shader views

When a candidate is supplied to `npm run acceptance:gecko`, its report links
four neutral views and up to four time samples per clip rendered by Minosoft's native skeletal shader in an isolated OpenGL context. A shared camera is
fitted across all sampled bounds to keep translation visible. The capture manifest records the exact
candidate and image hashes, GPU, and view bounds. This lane currently requires
one geometry, one material, one static texture, and at most 16 clips; unsupported cases are skipped
and reported as unassessed. It does not establish animation parity or controller timing, shader pack
behavior, upstream framebuffer parity, or artistic approval.

When the candidate is within the reference capture limits, its visual sheet
also pairs Minosoft images with GeckoLib-emitted vertices and normals rendered
through the same Minosoft native shader, texture and camera. The report retains
the reference capture, image hashes and pixel difference counts. These are
isolated diagnostic comparisons, not matched game-framebuffer captures.

The candidate report includes a strict diagnostic pixel gate over the paired
images. It verifies candidate and artifact hashes and fails on any differing
pixel; missing upstream capture is reported as skipped. This exact same-driver
gate is conservative and does not claim Minecraft framebuffer parity or
artistic approval.

## Retained rotation diagnostic

Generate the isolated rotation diagnostic with `npm run acceptance:gecko:fixture -- NEW_DIRECTORY --rotation-ladder`. It uses rotated parent and child bones plus two rotated cubes with off-center pivots, retains editable source and export hashes, and is checked by Minosoft's candidate audit. The newer retained fixture is in `src/integration-test/resources/content_fidelity/blockbench-gecko-bone-rotation-ladder` in the Minosoft checkout; the earlier cube-only fixture remains in `blockbench-gecko-rotation-ladder`. Its successful export alone does not establish consumer rendering parity.

## Retained scale diagnostic

Generate an isolated two-bone, two-cube fixture with `npm run acceptance:gecko:fixture -- NEW_DIRECTORY --scale-ladder`. It contains 14 named two-second scale clips spanning positive, negative, tiny and zero scales, including separately reflected parent and child bones. The generator verifies every exported midpoint and endpoint keyframe. Two independent builds reproduced the geometry, animation and PNG, and reopening the retained editable source reproduced all three. The retained fixture is in Minosoft at `src/integration-test/resources/content_fidelity/blockbench-gecko-scale-ladder` and is synthetic acceptance data. The pinned GeckoLib candidate reference checks compare sampled poses and animation structure; negative and zero scales remain review findings and their rendered shading is not approved.

When the Minecraft client lanes are enabled, the report also compares 68
unshaded game and Minosoft views of this ladder with repeat captures and a
shared fitted camera. The latest pinned run has 11 differing pairs and two
empty pairs marked unassessed; it is a failing diagnostic gate. These images
do not assess lighting, world rendering, production materials or artistic
approval.

## Retained cutout diagnostic

Generate an isolated Blockbench fixture with `npm run acceptance:gecko:fixture -- NEW_DIRECTORY --cutout`. The retained copy is in Minosoft at `src/integration-test/resources/content_fidelity/blockbench-gecko-cutout`; it includes the editable project, geometry, animation, PNG and hashes. Run `npm run acceptance:gecko -- --candidate /absolute/path/to/blockbench-gecko-cutout --output NEW_REPORT` with the documented pinned reference-jar arguments. The report inventories alpha values, flags the material mode for review, and links the paired static images. Its native GPU lane checks transparent-depth behavior. These diagnostics do not establish the Minecraft framebuffer, partial-alpha blending, shader-pack or artistic parity.

## Blockbench mirrored box UV export regression

The local Blockbench Bedrock exporter now explicitly emits `mirror: true` on
mirrored box-UV cubes even when the owning bone is also mirrored. Bedrock would
otherwise inherit the bone flag, while pinned GeckoLib 4.4.4 reads the cube
flag. Explicit `false` continues to override a mirrored bone. This changes new
exports; it does not repair existing JSON or imply that other GeckoLib versions
interpret every Bedrock feature identically.

After building the current editor (`npm run workspace:editor-build`), run
`npm run acceptance:gecko:mirror-check` to export all four bone/cube mirror
combinations from isolated editor projects and check both flag interpretations.
The old synthetic source/export pair remains in Minosoft's
`blockbench-gecko-inherited-mirror` fixture; its re-export is retained as
`blockbench-gecko-explicit-mirror`, with the same source, animation and texture.
The candidate suite can compare either exact export with pinned GeckoLib.

### Optional live world review

A separate exploratory command launches the disposable Minecraft fixture and a
Minosoft client on loopback, using an integration-test-only bootstrap for the
server-observed entity definitions:

```sh
npm run acceptance:gecko:live -- \
  --gecko-jar "$GECKO_JAR" --gradle-java-home "$GRADLE_JAVA_HOME" \
  --client-java "$CLIENT_JAVA" --profiles-template "$STANDALONE_PROFILES" \
  --fabric-pack "$FABRIC_PACK_VIEW" --assets-dir "$LOCAL_ASSET_CACHE" \
  --output "$NEW_REPORT"
```

It creates an isolated temporary profile, frames the fixture, captures two
Minosoft frames, waits for server removal, and captures a same-camera removal
control. It verifies the tracked entity, model, animation and fingerprints, and
checks that diagnostic-colored pixels largely disappear after removal. The
color check is a visibility heuristic, not per-pixel proof of attribution. Open `minosoft-live-review.html` in the
output directory. The command aligns and checks the players’ position, yaw and
pitch and hides the overlapping observer avatar in the reference client.
Projection, lighting and animation times still differ, so this is live
integration evidence rather than world pixel parity or a general GeckoLib
compatibility claim. The longer live
command is separate from `npm run acceptance:gecko`; see Minosoft's
`acceptance/geckolib-reference-client/README.md` for setup and limitations.

For a four-direction review of the synthetic non-living entity, run the same
command with `acceptance:gecko:facing` in place of `acceptance:gecko:live`.
It captures four separate live sessions at 0, 90, 180 and 270 degrees, then
revalidates their evidence and writes `review/index.html` beneath the new output
directory. The cropped diagnostic-color check is specific to this fixture;
it does not establish living-entity, custom-renderer or general pixel parity.
To include four already captured runs in a new consolidated report, append
`--entityFacingRuns "$RUN_0" "$RUN_90" "$RUN_180" "$RUN_270"` to
`npm run acceptance:gecko --` along with its usual required arguments. The
optional lane revalidates the runs and links the facing review; it does not
rerun the clients or override other acceptance failures.

For a generated export with exactly one texture, the pinned Minecraft client
can also render four static candidate views and fixed-time animation samples
next to an existing Minosoft native capture of the same export:

```sh
npm run acceptance:gecko:candidate -- \
  --candidate "$CANDIDATE_EXPORT" --native-render "$CANDIDATE_NATIVE_RENDER" \
  --gecko-jar "$GECKO_JAR" --gradle-java-home "$GRADLE_JAVA_HOME" \
  --client-java "$CLIENT_JAVA" --output "$NEW_REPORT"
```

The command checks the candidate and native image hashes, captures repeated
Minecraft frames and writes `index.html` in the output directory. It uses an
unshaded reference control and retained native images, so color differences are
diagnostic. Each sampled clip is forced to loop for this fixed-time comparison;
controller lifecycles, events, world lighting, multiple textures, current
native-source freshness, compatibility, and artistic approval are not assessed.
When the consolidated acceptance command receives both `--candidate` and
`--minecraftClientJava`, it also runs this reference lane for a single-texture
candidate with verified native captures. It independently rechecks the frame
hashes, repeated screenshots, reconstructed crops and candidate inputs before
linking the review. A multi-texture candidate or unavailable native capture is
reported as not run; it is not treated as a compatibility pass.
