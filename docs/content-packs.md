<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Core content, mod packs and model budgets

See [mod audits and world generation](mod-audits.md) for cross-pack inventory, assignments, studio history and generation settings.

Core remains the default Content Forge scope. A mod declares a
`packs/<directory>/content-pack.json` with schema 1, a stable `id`, `kind: mod`,
name, owned namespaces, resource/source/request roots and optional asset
relationships, source inventory, provenance and model budgets. Relative paths
stay inside that pack. Foreign namespace output needs an explicit per-target
`overrides` declaration; discovery rejects duplicate pack IDs and escaping roots.
The registry does not execute gameplay JARs or infer loader compatibility.

```sh
npm run packs -- list
npm run packs -- inspect --pack seven_kettles
npm run packs -- requests --pack seven_kettles
npm run catalog -- list --pack seven_kettles --kind geometries
npm run catalog -- export --pack seven_kettles --kind textures \
  --output work/grading/seven-kettles-01
```

The asset sheet's **Content pack** selector controls the catalog and thumbnail
owner. Clearing filters retains that scope. Core editing families and their
existing approval workflow remain independent; mod browsing does not register a
new hosted editable family or approve an export.

Each mod uses `.forge-workspace/packs/<id>/catalog.sqlite` for grading, batches
and history. Core retains `.forge-workspace/catalog.sqlite` and its existing
fingerprints. Identical resource paths in a mod override and core do not share
grades or batch identity. The selected mod is scanned from its own resource
root, rather than appended to the core output index. Dependency evidence stays
inside the selected resource root. Missing inherited resources remain explicit.

Workspace thumbnails can resolve referenced models and textures from core or
a unique namespace owner. Local overrides win. The thumbnail cache includes
the borrowed resource hashes. These previews do not change catalog grades,
exports or evidence fingerprints. Animated block tiles show a single frame.

## Measured metrics and budgets

Catalog ingest reads current bytes and refreshes measurements after asset or
budget changes. It reports:

- Cubes, quads, triangles, per-face vertex counts and bones for Bedrock geometry.
- Cube and mesh topology, bones, textures and animation data for retained
  Blockbench sources linked through a pack's `sourceIndex` inventory.
- Animation clips, channels, keyframes and total declared duration.
- PNG width, height, texels, bit depth and estimated uncompressed RGBA memory.
- Resolved Java model parents when available in the selected pack.

These are authored topology and allocation estimates. They do not include
runtime instances, shader/shadow passes, GPU draw cost, mipmaps or artistic
approval. Runtime-generated item meshes and unresolved model parents report
unmeasured geometry rather than zero triangles. Source and runtime-export
measurements are shown separately; exporting remains a deliberate validated step.

Initial advisory defaults are 12,000 triangles, 1,000 cubes and 128 bones per
model; 1,024 × 1,024 and 4 MiB estimated RGBA per texture; and 32 clips / 8,192
keyframes per animation file. These are configurable authoring limits, not
claims about target hardware. A pack can override them with `modelBudget`:

```json
{
  "model": {"max_triangles": 12000, "max_bones": 128, "max_cubes": 1000},
  "texture": {"max_width": 1024, "max_height": 1024},
  "animation": {"max_animationClips": 32, "max_keyframes": 8192}
}
```

Budget results contain actual usage, limits, remaining headroom and percentage,
with `within`, `over-budget`, `below-target`, `unmeasured` or `unconfigured`
status. Minimum targets use `min_`; maximum limits use `max_`. Asset details
show a comparison table and the full measured record. Budget status does not
replace consumer evidence or grant release approval.

## Sources and outstanding requests

Seven Kettles retains `source/sources.json` and per-entity/per-gear folders:
`model.bbmodel`, composite atlas, base/detail PNG layers, texture recipe with UV
regions and a character brief. Item icons have separate PNGs and editable pixel
shape recipes. `tools/author-rigs.py` generates a new draft directory;
`tools/stage-assets.py` checks exact Blockbench export/source hashes before
assembling resources. Never regenerate directly over hand edits.

Mod requests live in their own request root. Seven Kettles currently has 24
original-audio requests (warning/cast/movement for seven witches, plus three
shared cues), with named development fallbacks. `requested` is outstanding work;
a fallback sound is not an authored or approved sound asset. Audio requests are
not mixed into core asset counts or core release evidence.
