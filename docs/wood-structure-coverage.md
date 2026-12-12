<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Wooden structure coverage cohort

Production remains in content-forge under the [queue](../contract/queue.md),
[handoff](../contract/handoff.md), [feedback](../contract/visual-feedback.md) and
[asset quality](asset-style-standards.md) contracts. Consumer compatibility
scaffolding is a fallback, not an approved production asset set.

The first bounded cohort supplies `spruce_planks`, `oak_stairs` and
`spruce_stairs`, driven by the live whole-scene queue. Code templates in
`producers/model/wood-structure.mjs` retain editable standard geometry; custom
geometry still belongs to the Blockbench source/export workflow. This cohort
uses the pinned raster core for two plank materials, neutral normal/specular
companions, six stair models per wood (including explicit top-half geometry),
three blockstates and three block-item models. The oak plank model is an internal
reference dependency. No generic model/catalog pass is promoted.

```sh
# Refresh both exports in the exact consumer checkout before pulling demand.
node scripts/pull-queue.mjs --minosoft /path/to/consumer --stack whole-scene
npm run coverage:wood -- --queue work/queue.json --output-root work/coverage-20261208/candidates
node --test tests/wood-structure.test.mjs tests/visual-feedback-config.test.mjs
npm test
```

The builder rejects absent/resolved cohort demand, pins the queue bytes and
fingerprint, hashes producer inputs and texture core, records the Node version,
and writes a development candidate with provenance. It does not replace the
ordinary `out/`, survival overlay or release manifest. Local auditing checks
dependency closure and hashes; geometry tests check 160 facing/half/corner/
waterlogging combinations, occupied volume, exposed faces, boundary culling,
material-map values and block-item references.

Review definitions live under `review/cohorts/wood-structure*.json`. The block
sheet covers six unrotated representative stair forms per wood; a complete
rotated UV-locked state matrix needs Minosoft captures. The texture sheet shows
native pixel structure and tiling; block-item previews remain distinct from
actual inventory/held acceptance. Studio renders and determinism grant no approval.

## Current execution — 2026-12-08

Demand fingerprint:
`5cff620853030006281ad1ebeee7eaaea5da56d9b7809127a3b0f0325e089cd0`.
It contains 2,048 recorded targets from a truncated live audit, not complete
registry demand. The prior local queue was preserved before pulling.

Candidate `cf72424088ce2c53da11699b5e1326917770a9efa9a588abf1fd070cceb42357`
contains 26 assets plus pack metadata. Local auditing and all 59 Forge tests
pass. The feedback CLI now honors `FORGE_CONFIG.out` instead of always hashing
the unmounted `out/` catalog; an isolated regression checks distinct baseline/
candidate packs. Superseded imports are retained and dismissed with reasons.
Current feedback `4193d09687c06c0d` has three null baseline hashes from the actual
consumer pack and three new candidate hashes. Its state remains **candidate**.

The consumer's git-ignored `whole-scene.local.json` points only `loose-content`
at this bounded candidate. The running isolated trajectory is
`whole-scene-environment-20261208`, using composed fingerprint
`9d08b88a29e2872128a2315231382c1a5b4b0e0fa1b92e1613be1cb8d6e968e7`.
All three blockstates leave the live missing-content inventory. Of the 26
candidate assets, 23 win exactly; existing higher-priority sources supply the
oak plank model and both plank diffuse textures. Review sheets show the Forge
candidate; those three overrides are recorded separately in the consumer report.
Do not claim every candidate byte is mounted.

A fixed-camera native/Bliss comparison completes all seven runner compensations.
The current view resolves oak stairs and spruce planks to expected textures.
The user's camera had turned before restart and was preserved, so this is not a
matched comparison with the original bright-patch view. The client and server
remain running with original shaders and no transient presentation override.

Review artifacts:

- [Block forms](../work/reviews/wood-structure.html),
  [block items](../work/reviews/wood-structure-items.html),
  [materials](../work/reviews/wood-structure-textures.html).
- [Candidate identity](../work/coverage-20261208/candidate.json),
  [local audit](../work/coverage-20261208/local-audit.json) and
  [held release gate](../work/coverage-20261208/release-gate.json).
- [Consumer winning hashes](../../Minosoft-lantern-1-whole-scene/.run/acceptance/opengl-submission-20261208/uat/forge-wood-1/composed-assets.json)
  and [native/Bliss comparison](../../Minosoft-lantern-1-whole-scene/.run/acceptance/opengl-submission-20261208/uat/forge-wood-native-bliss-1/result.json).

Release remains held: 26 assets need explicit current-byte visual approval and
two feedback records remain active. Slabs, trapdoors, aquatic plants, full
rotated-state consumer review, inventory/held views, shader fidelity and the
original underwater artifact's pixel-level closure remain open. These are
next production/review cohorts, not assets to approximate with cubes.
