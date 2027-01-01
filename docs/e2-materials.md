# Enigmatica 2 material review

Build the core pack first. Run these commands from the repository root.

- `node scripts/e2-materials.mjs build` creates a Minecraft 1.20.4 resource pack under `work/e2-materials`. The JSON response gives the output directory.
- `node scripts/e2-materials.mjs enable` builds the same pack and selects it for local corner previews. The workspace shows an **E2 materials** badge. The CLI and the workspace use the same ordered assets.
- `node scripts/e2-materials.mjs disable` returns to the original core palette.

The recipe in `scripts/e2-materials.json` gives signed OKLCH lightness adjustments per block texture. It keeps the original pixel opacity and frame timing. Normals and LabPBR maps come from the underlying pack. Source art, catalog fingerprints, historical staged previews and release decisions stay separate.

If a source tile changes, run `enable` again to rebuild or `disable` to inspect the base pack. Refresh the review and rebuild any saved WebGL sheets after switching packs. The material receipt records the input and output hashes. Keep it with the local build.

For client review, place the generated pack above the core pack and use matching Fabric modules. The pack directory contains `pack.mcmeta` and `assets` at its root. Enabling studio previews does not change a running client. Use a disposable copy of the converted world for acceptance testing.

Check native and resized layouts. Run `node scripts/forge.mjs query corners --size-override 4x` to resize every eligible scene. Use `--size 4x` alone to filter by native size. A clean studio audit is T4 evidence. Minosoft capture and human release approval are separate steps.
