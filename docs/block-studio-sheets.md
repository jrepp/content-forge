# Studio sheets for mod blocks

The asset catalog shows source textures. Blocks sharing one atlas can all have the same catalog thumbnail. This local CLI draws a separate angled front view for each Java block model using the actual cuboids and UV rectangles. It reads pack resources through the existing content pack registry and cohort resolver. No editor, browser or extra libraries are required.

Run from the repository root in a fresh output directory.

```sh
mkdir -p work/reviews/veilstone-01
node scripts/review/block-sheet.mjs --pack veilstone --columns 8 \
    --output work/reviews/veilstone-01/blocks.png \
    > work/reviews/veilstone-01/blocks.json
```

Use `--pack seven_kettles` for the witch kit. The default is six columns. Choose 1–12 columns and optionally narrow the list with a substring such as `--filter arch_`. The selection must contain 1–256 models. The PNG path must be new. Standard output records model IDs in reading order, resolver warnings and dependency snapshots. Re-render after editing a model or its textures.

The preview fits each model separately and looks toward its north face from above and west. It uses nearest texture samples, 2× supersampling, depth testing, cutout alpha and fixed directional shading. It supports local parent models, texture aliases, implicit and explicit UVs, face rotation, and the element rotations accepted by the cohort resolver. Textures must be non-interlaced 8-bit grayscale, RGB or RGBA PNGs. Export self-contained resources with at most 512 elements per model. Missing parents, invisible models and unsupported inputs stop the build.

This is studio evidence for checking shape, relief and texture placement. Verify blockstate transforms, animation, refraction, tint, emission, joins between blocks, inventory views and world lighting in the consumer. The command leaves workspace grades, approvals and pack files unchanged.

Run focused checks with `node --test tests/block-sheet.test.mjs`.

Use `--include-items` to add standalone item models that define their own cuboids. This skips generated sprites and parent-only block item aliases.
