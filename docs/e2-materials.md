# Enigmatica 2 material review

Build the core pack first. Run these commands from the repository root.

- `node scripts/e2-materials.mjs build` creates a Minecraft 1.20.4 resource pack under `work/e2-materials`. The JSON response gives the output directory.
- `node scripts/e2-materials.mjs enable` builds the same pack and selects it for local corner previews. The workspace shows an **E2 materials** badge. The CLI and the workspace use the same ordered assets.
- `node scripts/e2-materials.mjs disable` returns to the original core palette.

The recipe in `scripts/e2-materials.json` gives signed OKLCH lightness adjustments per block texture and an optional chroma multiplier. It keeps the original pixel opacity and frame timing. Normals and LabPBR maps come from the underlying pack. Source art, catalog fingerprints, historical staged previews and release decisions stay separate.

The overlay processes reviewed models listed in `scripts/e2-solid-models.json` when their packs are available. The list includes item paths and block variants such as hanging lights and sideways hoppers. The builder checks texture opacity before removing fully covered faces. For opposing opaque faces in relief models it can also trim a partial joint, preserving the exposed UV rectangle and the backing behind it. Rotated elements and cutouts are excluded from that trimming pass. The trident uses solid grip and metal swatches from the diagonal sprite, with opacity checked inside both UV regions.

The build reports the net reduction in face count as `removed`, after counting new fragments. Model-specific color offsets use separate copies of the shared atlas and its normal and specular maps. Adding a model requires another corner review because the palette estimate depends on the surfaces sampled.

In the millwheel scene, lower segments hang from a hub. The clearance check traces contact between opposing faces in world space back to the hub. A displaced part or a missing connection still produces a finding.

If a source tile or model changes, run `enable` again to rebuild or `disable` to inspect the base pack. Refresh the review and rebuild any saved WebGL sheets after switching packs. The material receipt records the input and output hashes. Keep it with the local build.

For client review, place the generated pack above the core pack and use matching Fabric modules. The pack directory contains `pack.mcmeta` and `assets` at its root. Enabling studio previews does not change a running client. Use a disposable copy of the converted world for acceptance testing.

Check native and resized layouts. Run `node scripts/forge.mjs query corners --size-override 4x` to resize every eligible scene. Use `--size 4x` alone to filter by native size. A clean studio audit is T4 evidence. Minosoft capture and human release approval are separate steps.
