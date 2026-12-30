# producers/raster

2D texture generation, mechanical artwork sampling, and reference closure for
Content Forge's `raster-procedural` and `raster-artwork` producer lanes (registered
in [`../index.mjs`](../index.mjs); see
[Content generation pipeline](../../docs/content-generation-pipeline.md) and the
[`texture-and-material-authoring` skill](../../.agents/skills/texture-and-material-authoring/SKILL.md)).

## Implemented modules

| Module | Lane | Role |
| --- | --- | --- |
| [`../lib/texture-core.mjs`](../lib/texture-core.mjs) | `raster-procedural` | Wraps Blockbench's deterministic FNV-1a 64-bit → LCG `texture_gen` core, `seedFromPath`, and `out/.producers.json` helpers. |
| [`synth-textures.mjs`](synth-textures.mjs) | `raster-procedural` | Synthesizes deterministic 16×16 family PNGs (`npm run synth-textures`, `--all`, `--target <path>`) and stamps `texture-gen` lineage. |
| [`reference-closure.mjs`](reference-closure.mjs) | `raster-procedural` | Walks all models in `out/` and synthesizes any missing local texture dependencies (`npm run reference-closure`). |
| [`construction-materials.mjs`](construction-materials.mjs) | `construction-compiler` | Validates and synthesizes custom bark and cherry shoji paper construction rasters. |
| [`exemplar.mjs`](exemplar.mjs) & `exemplars/` | `raster-procedural` | Reference palette and structural exemplar helpers. |
| [`png.mjs`](png.mjs) | shared | Dependency-free deterministic PNG encoder/decoder. |
| [`source-images.mjs`](source-images.mjs) & [`../../scripts/source-images.mjs`](../../scripts/source-images.mjs) | `raster-artwork` | Repeatable source-image updater (`npm run source-images -- status\|inspect\|update\|batch\|resync\|rollback`): retains originals + content-addressed revision blobs, samples high-res sprites/tiles or 1:1 pixels, auto-syncs LabPBR 1.3 `_n`/`_s` companions, guards pinned construction targets, and updates provenance/index. |
| [`core-pbr-and-lang.mjs`](core-pbr-and-lang.mjs) | `raster-procedural` | Emits `assets/minecraft/lang/en_us.json` and material-classified LabPBR 1.3 `_n.png` (Sobel relief + AO + POM height) and `_s.png` (smoothness, F0/metal IDs, SSS, emission) companions. |
| [`../../scripts/import-artwork.mjs`](../../scripts/import-artwork.mjs) & `artwork/` | `raster-artwork` | Retains high-resolution artwork batches (`--build`, `--update`) and mechanically samples 16×16 sprites or opaque terrain tiles + 6×5 contact sheets. |

## Shadow mask

`assets/minecraft/textures/misc/shadow.png` is a 64×64 black alpha decal.
The shared texture-core wrapper routes this exact target to [`shadow-mask.mjs`](shadow-mask.mjs),
including reference-closure and bulk generation. It must never use a generic
block recipe. Regenerate only this target, seal provenance, then recompose
the consumer stack:

```sh
node --test tests/shadow-mask.test.mjs
node producers/raster/synth-textures.mjs --all --target assets/minecraft/textures/misc/shadow.png
npm run pipeline -- seal
```
