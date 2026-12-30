---
name: texture-and-material-authoring
description: >-
  Generate, sample, paint, validate, or upgrade 16x16 block and item textures,
  PBR normal/specular companion channels, tintable layer0/layer1 masks, entity
  shadow decals, or replace generic_block/generic_item placeholders.
---

# Texture and Material Authoring

Follow this procedure when creating or upgrading 2D raster assets in Content
Forge (`raster-procedural`, `raster-artwork`, `raster-ml-pilot`, and `/paint`).
Apply the visual criteria in `docs/asset-style-standards.md`.

## 1. Check Design Briefs, Material Roles, & Existing Ownership

1. Inspect the target's current producer and retained design properties before generating pixels:
   ```sh
   npm run pipeline -- route assets/minecraft/textures/block/oak_planks.png
   npm run design:brief -- texture minecraft:block/oak_planks
   ```
2. Preserve existing `imagegen-artwork` and hand-painted textures unless the user explicitly asks to replace them. Focus upgrades on `placeholder-recipe` targets (`generic_block`, `generic_item`):
   ```sh
   npm run pipeline -- plan --include-placeholders --lane raster-procedural --limit 40
   ```

## 2. Choose the Appropriate Raster Method

### A. Deterministic Procedural Families & Reference Closure (`raster-procedural`)
Use `producers/lib/texture-core.mjs` (wrapping Blockbench's deterministic FNV-1a → LCG `texture_gen` core) and `producers/raster/png.mjs`:
- Single target or bounded queue synthesis:
  ```sh
  node producers/raster/synth-textures.mjs --all --target assets/minecraft/textures/block/stone.png
  ```
- Close missing texture references across all models in `out/`:
  ```sh
  npm run reference-closure
  ```
- `assets/minecraft/textures/misc/shadow.png` MUST always use `producers/raster/shadow-mask.mjs` (64×64 alpha decal), never a generic 16×16 block recipe (`node --test tests/shadow-mask.test.mjs`).

### B. Repeatable Source-Image Updates, Retention, & Rollback (`raster-artwork`)
Use `npm run source-images` (`producers/raster/source-images.mjs` + `scripts/source-images.mjs`) whenever updating, replacing, resyncing, or rolling back 1× or high-resolution source images across `core` or any mod pack (`--pack <id>`):
1. **Inspect lineage, companions, & pinned guards**:
   ```sh
   npm run source-images -- status --pack core
   npm run source-images -- inspect --pack core --target assets/minecraft/textures/item/acacia_boat.png
   ```
2. **Update single or batch source images** (`--mode auto|exact|sample-sprite|sample-tile`, `--pbr auto|labpbr|neutral|none`):
   - Retains the editable original under `producers/raster/sources/core/originals/...` (or `packs/<dir>/source/raster/originals/...`), archives prior output bytes in `blobs/<sha256>.png`, regenerates synced LabPBR 1.3 `_n.png` / `_s.png` companions on blocks, enforces pinned construction protection, and updates `.producers.json` + `out/provenance.json` + `db/asset-index.db`:
   ```sh
   npm run source-images -- update --pack core --target assets/minecraft/textures/block/amethyst_block.png --input work/new_amethyst.png --mode auto --pbr labpbr --note "Richer facet contrast"
   npm run source-images -- batch --pack forge_smeltery --from-dir work/smeltery-drops --mode auto
   npm run source-images -- resync --pack core --only-drifted
   npm run source-images -- rollback --pack core --target assets/minecraft/textures/block/amethyst_block.png
   ```
3. **Interactive & Automated Pixel Painter (`/paint?pack=<id>&target=<path>`, `/api/paint/*`, `paint.apply`)**:
   - Inspect exact ASCII pixel grids, bounds, `eyeRow`, palette histograms, and tile seam scores headlessly:
     ```sh
     npm run forge -- act paint.inspect --ref assets/minecraft/textures/block/amethyst_block.png
     ```
   - Apply deterministic JSON drawing, palette-replace, silhouette-outline, wrap-shift, or multi-frame flipbook ops (`--param dryRun=true` to preview, `--param dryRun=false` to commit with synced LabPBR `_n`/`_s` companions), or drive `window.ForgePaint` in browser sessions:
     ```sh
     npm run forge -- act paint.apply --ref assets/minecraft/textures/block/amethyst_block.png \
       --param 'opsJson=[{"op":"replace","from":"#885cba","to":"#9c6b8e"}]' --param dryRun=true
     ```
   - In the browser UI (`/paint`), click **Agent** to inspect telemetry and run JSON ops with full Undo/Redo, or click **Commit to pack** to publish single-frame or multi-frame strip edits.
4. **Legacy Staged Artwork Batches (`import-artwork.mjs`)**:
   ```sh
   node scripts/import-artwork.mjs --batch=work/artwork/<batch>
   node scripts/import-artwork.mjs --batch=work/artwork/<batch> --build --update
   ```

### C. Multi-Layer Tint & Cutout Contracts
- **Biome/Potion/Dye tinting (`tintindex: 0`)**: Keep tinted carrier layers (`potion_overlay`, `tipped_arrow_head`, `leather_*_base`, `leather_horse_armor`, cutout foliage) in neutral shaded grayscale (value ~170–245) so runtime RGB multiplication produces clean hues without muddy desaturation, and place untinted buckles/glass/shafts on `layer1`.
- **Cutout foliage/plants/doors**: Use crisp binary alpha (`0` or `255`), avoiding semi-transparent fringe pixels unless targeting a translucent shader layer (`water_overlay`, stained glass, ice).

### D. Local ML Generation & Critic Pilot (`raster-ml-pilot`)
For experimental RD Flow 64 + Qwen3-VL-8B evaluation runs (`docs/local-texture-validation.md`):
```sh
npm run texture:validate -- run \
  --cohort review/texture-validation/pilot.json \
  --run work/texture-validation/<run-id> \
  --config work/texture-validation/py315.local.json
```
Treat VLM rankings as advisory only (never auto-promote to `out/` or substitute for catalog grades).

## 3. Seal & Inspect at Native + Tiled + 3D Scale

1. Seal provenance and verify zero broken references:
   ```sh
   npm run pipeline -- seal
   ```
2. Build or refresh a 3D cohort sheet (`npm run review:cohort -- --cohort ...`) or inspect in the workspace Pixel Painter (`/paint`) and Asset Sheet (`/assets`) with Palette Dock swatches before claiming visual improvement.
