<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Character export to Minosoft

The gray wizard has a development export path to Minosoft's Fabric character-test
mod. It reads the retained `.bbmodel` directly without regenerating the demo or
changing the source:

```sh
node producers/blockbench/character-export.mjs \
  producers/blockbench/entities/wizard/source.bbmodel \
  /absolute/new/output/directory wizard 730000
```

The destination must not exist. Validation precedes publication through a
temporary sibling and rename. `resources/` is the client resource pack,
`server/wizard.json` is the bounded server catalog, `source.bbmodel` retains the
exact source, and `export-report.json` records source/output hashes and limits.
Minosoft's `modpacks/character-lab/prepare.py` builds and pins both artifacts and
optionally launches an isolated laboratory; its README covers commands and stop.

The wizard uses 40 vanilla item displays, paper model-data values 730000–730039,
and a fallback at 730040. All five loops retain hierarchical pivots, rest
rotations, cube inflation, per-face UVs and cube rotation. Transforms are sampled
at 20 Hz; the server never executes source expressions. The finite Molang subset
supports arithmetic, parentheses, `query.anim_time`, and degree-based
`Math.sin`/`Math.cos`. Only linear keys with one value, local bone animation,
supported cube geometry, and bounded loop durations are accepted. Unsupported
features fail explicitly.

Emissive and additive parts receive full-bright display lighting. Minosoft's
display-item extension blends tagged additive parts without depth writes or
shadow casting, then restores ordinary render state. Flipbooks are resampled
at 20 Hz with interpolation metadata. Original PNGs and expressions remain
intact in the retained source. Item transforms target Minosoft's centering
convention, not vanilla-client pixel parity.

This output is a development candidate, separate from the hosted workspace's
approved item-family pipeline and APNG review. It does not set artistic approval,
invent licensing, or grant general free-format support. Hosted item-export
capabilities remain unchanged. Multiple characters need distinct model-data
ranges and a merged paper override table; resource-pack overlays do not merge
JSON model definitions.

Run `node --test tests/character-export.test.mjs` and `npm test`. Tests cover
determinism, source retention, all five loops, inflation, noncommuting rotation,
materials, interpolated smoke frames, and rejected expressions/source features.
Live Minosoft captures remain a separate acceptance gate.
