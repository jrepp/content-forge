# Enigmatica 2 material review

Build the core pack first. Run these commands from the repository root.

- `node scripts/e2-materials.mjs build` creates a Minecraft 1.20.4 resource pack under `work/e2-materials`. The JSON response gives the output directory.
- `node scripts/e2-materials.mjs enable` builds the same pack and selects it for local corner previews. The workspace shows an **E2 materials** badge. The CLI and the workspace use the same ordered assets.
- `node scripts/e2-materials.mjs disable` returns to the original core palette.

The recipe in `scripts/e2-materials.json` gives signed OKLCH lightness adjustments per block texture and an optional chroma multiplier. It keeps the original pixel opacity and frame timing. Normals and LabPBR maps come from the underlying pack. Source art, catalog fingerprints, historical staged previews and release decisions stay separate.

The overlay also optimizes block models listed in `scripts/e2-solid-models.json` when their packs are available. The builder removes a face only when opaque, axis-aligned boxes fully cover it on the opposite side. It checks every alpha value in their textures, including animation frames. Cutouts, gaps and partial overlaps keep the exposed face. The build reports the number of removed faces in `removed`. Adding a model to this list requires another corner review because the visible palette estimate depends on the surfaces sampled.

If a source tile or model changes, run `enable` again to rebuild or `disable` to inspect the base pack. Refresh the review and rebuild any saved WebGL sheets after switching packs. The material receipt records the input and output hashes. Keep it with the local build.

For client review, place the generated pack above the core pack and use matching Fabric modules. The pack directory contains `pack.mcmeta` and `assets` at its root. Enabling studio previews does not change a running client. Use a disposable copy of the converted world for acceptance testing.

Check native and resized layouts. Run `node scripts/forge.mjs query corners --size-override 4x` to resize every eligible scene. Use `--size 4x` alone to filter by native size. A clean studio audit is T4 evidence. Minosoft capture and human release approval are separate steps.
