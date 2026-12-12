<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Local texture validation and improvement

Status: local pilot implemented, 2026-12-10 UTC. The driver is in Content Forge;
isolated environments and pinned weights live under the local lm-based checkout.
Generation and visual assessment have run locally. Human calibration, automatic
improvement rounds and consumer acceptance remain future work. The proposed
interfaces near the end remain a roadmap; use the implemented CLI below.

## Implemented pilot

The entry point is [texture-validation.mjs](../scripts/texture-validation.mjs),
with pure checks/panels and separate Python adapters in
[`scripts/texture-validation/`](../scripts/texture-validation/).
[The pilot cohort](../review/texture-validation/pilot.json) contains oak planks,
cobblestone, a grayscale foliage-carrier experiment, apple, iron pickaxe and a
torch icon. Each has a role contract, an explicit brief, a generation caption
and four fixed seeds. Its foliage contract is a proposed profile; flagging a
colored baseline under it does not establish a consumer defect by itself.

Setup prints a plan by default. With `--install`, uv creates separate CPython
3.15.3 environments for RD Flow and Qwen from the wheel-only locks. Each environment
path includes its Python version and lock digest so existing environments and their
receipts remain available to earlier runs. Setup verifies retained model weights
against their manifests and downloads the pinned revisions only when the manifests
are absent. Use a fresh config path to run the upgraded workers alongside an
existing pilot configuration.

```sh
uv run --no-project python scripts/texture-validation/setup.py
mkdir -p work/texture-validation
uv run --no-project python scripts/texture-validation/setup.py --install \
  --lm-root ../lm-based --config-output work/texture-validation/py315.local.json
```

The locks target Apple Silicon macOS. Resolve stable wheels with
`uv pip compile --upgrade --python-version 3.15.3 --only-binary :all: --prerelease disallow --no-header --no-annotate`.
The RD Flow inputs are `torch`, `transformers>=4.57`, `huggingface-hub`,
`safetensors`, `numpy` and `pillow`. The Qwen inputs are `mlx-vlm`, `mlx`,
`huggingface-hub`, `pillow`, `torch` and `torchvision`. The current Transformers
processor for the retained Qwen3-VL checkpoint imports its video processor during
initialization, which requires PyTorch and Torchvision even for image-only input.

Before loading models, inspect memory and resident workers with lm-based's
`just host-doctor`. Its outside-worker warning is not permission to stop that
worker. The pilot runs generation and judging sequentially and exits both owned
inference processes when done.

Use a fresh run directory. This is the implemented command surface:

```sh
npm run texture:validate -- run \
  --cohort review/texture-validation/pilot.json \
  --run work/texture-validation/my-pilot \
  --config work/texture-validation/py315.local.json
```

For separate stages, use `init` with `--cohort`, then `generate`, `judge` and
`report` with the same `--run`. Inference stages require `--config`. `init`
accepts `--variants 1..4`; workers have a bounded `--timeout-ms`. A completed
`run` resumes from exact matching receipts instead of loading the models again.
Changed source images, cohort bytes, driver code, model bytes or environment
identity fail validation. Use a new run for changed inputs. Interrupted inference
can resume; if regenerated pixel bytes differ, the existing image is preserved
and the rerun fails rather than overwriting it.

Each run retains the original images, driver source snapshots, model/environment
identity, generation receipts, native 64px candidates, final 16px exports,
deterministic metrics, panels, raw judge responses, comparisons, `summary.json`
and a self-contained `review.html`. Output under `work/texture-validation/` is
local and ignored; retain the run when keeping its evidence.

The current exporter alpha-crops **item icons only**, fitting their silhouette
inside a 14px area. Material/cutout exports use area-weighted sampling quantized
back to the source palette with majority binary alpha. UV atlases and translucent
materials are intentionally unsupported by this first profile. No candidate is
promoted to `out/`; there is no catalog-grade import or approval operation.

The judge must pass red/blue image canaries and reversed-column selection
controls before assessment. It describes originals without their filenames,
assesses all outputs, and compares one shortlisted candidate against the original
in both orders. All preferences remain advisory, including apparently consistent
winners. Human calibration and controlled artistic-defect evaluation are still
required before unattended ranking.

Initial evidence is retained under `work/texture-validation/`: the `pilot` run
uses naive decimation; the `fit` run tests role-aware normalization; the `columns`
run simplifies A/B presentation and adds left/right controls. Each keeps its
own driver snapshot. The same 24 native candidates were regenerated during
these passes and checked against retained pixels before export changes.

The pilot's first two passes demonstrate judge limitations: swapping A/B produced
four and five disagreements respectively out of six comparisons. Some reasons
confused display backgrounds or applied foliage rules to food. The columns pass
uses two matched columns and role-specific comparison instructions; five of six
comparisons still disagreed after reversal. Qwen3-VL-8B is therefore unqualified
for automatic ranking in this pilot. These runs are model observations, not a
human-labeled calibration benchmark. Native 64px
artwork also loses important detail under naive 16px reduction; evaluate the
actual exported images in the report.

## Objective

Find defective textures, explain defects against the asset's design brief, and
produce better original candidates while retaining every source and decision.
Evaluate the actual exported 16×16 bytes. Attractive larger artwork alone does
not establish usable pack content.

Use three independent components: deterministic texture checks, a vision model
for advisory assessment, and an optional image generator/editor. A generator is
not the grading oracle. Model recommendations, catalog grades, consumer evidence,
and human release approval remain distinct.

## Local findings

- The inspected host is an Apple M5 Max with 128 GB unified memory.
- `lm-based` provides model sidecars, memory policy, llama-swap, llama-server,
  MLX text serving, OCR and decision workers. It has no implemented image
  generation backend in the inspected launchers.
- The current service advertises GLM-OCR and Qwen4; the Qwen4 sidecar explicitly
  omits a vision projector. A text-serving model name is not evidence of image
  support. The launcher already accepts `MMPROJ`, including a sidecar environment
  binding; several older model notes describe that support as pending.
- Forge already has fingerprinted catalog exports/imports, design properties,
  PNG codecs, portable review sheets and a metadata-only kev classifier.
  Extend these boundaries rather than inventing a second catalog.
- Existing workers were inspected read-only and remain unchanged.

## Model candidates

Selected first pilot: **RD Flow 64 as generator and Qwen3-VL-8B-Instruct as
advisory visual judge**. This selection is for evaluation, not a claim that either
has passed the local benchmark. Start with six assets and four fixed-seed
alternatives each. Include both native 64×64 output and actual 16×16 exports;
retain the existing asset in every anonymous comparison. The judge first
describes the visible content without its filename, then evaluates against the
brief. Deterministic checks remain independent. Repeated A/B-order disagreement
or failure to detect controlled defects disqualifies unattended ranking.

| Role | Initial candidate | What must be established locally |
| --- | --- | --- |
| Visual critic | Qwen3-VL-8B-Instruct, initially the MLX 4-bit conversion | Image input really reaches the model; strict result parsing; accuracy on our held-out examples; latency and memory |
| Pixel-native generation experiment | RD Flow 64 through PyTorch MPS | Quality at its native 64×64; usefulness after conversion to our 16×16 export; conditions of its model license |
| Editing and general generation | FLUX.2-klein-4B through MFLUX | Preservation of silhouette/UV layout; local memory; repeatability; usable alpha and grid after export |
| Pixel-style adapter experiment | Limbicnation/pixel-art-lora for FLUX.2-klein-4B | Exact adapter compatibility with the pinned runtime; relevance beyond character sprites; actual output alpha/grid |

[Qwen3-VL](https://huggingface.co/Qwen/Qwen3-VL-8B-Instruct) is an image/text model;
an [MLX conversion](https://huggingface.co/mlx-community/Qwen3-VL-8B-Instruct-4bit)
is available. [MLX-VLM](https://github.com/Neywa-Labs/mlx-vlm) provides Mac vision
inference and serving. This is a candidate critic, not an established pixel-art
judge. Benchmark a larger critic only if the small model's errors warrant it.

[RD Flow 64](https://huggingface.co/Retro-Diffusion/rd-flow-64) generates native
64×64 palette-indexed RGBA images with binary transparency. Its drawing model is
271M parameters, but it also needs a separate 3.1B prompt reader. The
[runtime](https://github.com/Retro-Diffusion/rd-flow-64) documents Apple MPS and
palette locking. It is not a native 16×16 model, an established seamless terrain
generator, or a general image editor. Its
[custom license](https://huggingface.co/Retro-Diffusion/rd-flow-64/blob/main/LICENSE.md)
restricts model use and training on outputs; keep the license with pinned weights
and do not assume those outputs can become a future fine-tuning dataset.

[FLUX.2-klein-4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B)
supports generation and editing. The
[MFLUX backend](https://github.com/mflux-community/mflux/blob/main/src/mflux/models/flux2/README.md)
documents MLX, image conditioning, LoRA and quantization support. The
[pixel-art adapter](https://huggingface.co/Limbicnation/pixel-art-lora) targets
512×512 character sprites and declares Apache-2.0; its grid, transparency and
training-provenance claims still need verification. Do not transfer a compatibility
claim between FLUX.1, FLUX.2 and FLUX.3 adapters.

No candidate above has been measured on this host. Pin upstream revisions,
weight hashes, runtime versions, adapters and license files before benchmarking.
Use our own reviewed references; do not download Minecraft asset files as
generation inputs or training examples. Training-set originality is a separate
provenance question, not something an inference run can prove.

## Evaluation input

Start with a frozen catalog export and an explicit role for each texture:
opaque tiling material, cutout foliage, item sprite, tinted carrier, translucent
material, animation atlas or model UV atlas. Record dimensions, allowed alpha,
material-channel encoding, allowed transformations and any silhouette/UV masks.
Missing role information produces `needs-context`, not a guessed contract.

Build per-asset evidence panels from exact exported bytes:

1. Native-size image and nearest-neighbor enlargement, with light and dark
   backgrounds for transparent assets. Keep a separate coordinate overlay.
2. A 4×4 tiled surface and a half-period offset view for repeating materials.
3. Small neighboring references from the same reviewed Forge material cohort.
4. Relevant model/UV and inventory views when geometry affects interpretation.

Send the visible pixels, role contract and retained design brief to the critic.
First ask it to identify the visible object/material without revealing the asset
name, then assess against the intended brief. This tests whether it is recognizing
the texture or merely repeating its filename. Keep panels small enough to avoid
processor resizing erasing individual texels; record actual preprocessing sizes.

## Deterministic checks

Hard failures include invalid PNGs, wrong dimensions, prohibited alpha values,
empty required silhouettes, missing companion channels, mismatched channel alpha,
illegal atlas/frame layout and violations of explicit protected masks.
Apply rules by role: translucent glass is not binary-alpha foliage, and a
grayscale foliage tint carrier is not a failed green texture.

Diagnostics include palette distribution, isolated opaque components, edge halos,
foreground coverage, local contrast, saturation, repeated clusters and seam
discontinuities. Compare seam gradients with ordinary interior gradients;
opposite edges need not be identical. Use offset/tiled views for confirmation.
Material channel checks depend on the declared encoding and shader profile.
Do not infer emission semantics from an arbitrary channel convention.

Do not optimize entropy, palette size, outline thickness or symmetry universally.
Uniform wool and detailed bark have different requirements. SSIM or pixel distance
can measure preservation of protected content, not general artistic quality.

## Advisory critic result

Require a versioned, schema-validated response with:

- `assessment`: `promising`, `needs-work`, `reject`, or `needs-context`.
- Per-dimension scores for recognition, pixel-cluster readability, material
  structure, cohort consistency and relevant repetition/silhouette properties.
  Allow `not-applicable`; never invent an aggregate approval score.
- Concrete issues with panel IDs, severity, observations and optional regions
  mapped back into source texels. Validate bounds; model pixel counts are not
  trusted measurements.
- Proposed edits with protected properties, and `uncertainty_reasons`.

Store raw responses alongside parsed results. Invalid JSON, unavailable image
input, truncation and timeouts are failed evaluations, never a pass. Model
self-reported confidence is not a calibrated probability.

Use a visual canary before any batch: the same text and metadata with different
images must produce appropriate different descriptions. Include blank and
swapped-image negative controls so a text-only worker cannot silently qualify.

## Bounded improvement loop

1. Check and assess the current asset; retain it as a candidate in every round.
2. Generate up to four candidates from a concrete defect brief and recorded
   seeds. Prefer a silhouette/palette/UV-constrained edit when preservation matters.
3. Normalize into the actual target grid with a recorded method. Compare
   palette-aware sampling methods on the benchmark; do not assume downsampling
   a good 64×64 image preserves readable 16×16 structure. Reject unusable results.
4. Rebuild companion channels and all evidence panels for the exact candidate.
   Authored PBR materials need their own producer; neutral companions are not
   proof of material fidelity.
5. Run hard checks, then anonymous original/candidate comparisons. Swap A/B
   order to expose position bias. Ties, disagreement or any protected-property
   regression retain the original and request review.
6. Stop after two rounds, a fixed time/memory budget, or no stable improvement.
   Preserve every candidate, rejected attempt, instruction, seed and observation.
7. Present a review sheet. A proposed winner does not overwrite `out/`, import a
   catalog `pass`, approve a workspace candidate, or satisfy consumer feedback.

For terrain, prioritize seamless material structure over sprite-style outlining.
For stateful items, generate complete named state/layer sets; a better idle icon
does not complete predicates, tinting or special-renderer requirements.

## Calibration and suite acceptance

Create an initial 48-asset benchmark spanning stone, wood, foliage, food/tools,
tinted carriers and translucent/atlas cases. Include strong, weak and ambiguous
Forge examples with explicit human annotations. Add controlled defects: broken
alpha, seam stripes, destructive blur, altered silhouette and mismatched channels.
Keep these synthetic mutations separate from production evidence.

Split development and held-out examples by material/family. Measure defect recall,
false alarms, agreement with human pairwise preferences, A/B position consistency,
abstention, schema validity, latency and peak memory. Publish results by role;
an average must not hide failure on foliage or tint carriers. Exact acceptance
thresholds follow the pilot and should be fixed before the held-out evaluation.

Infrastructure regression tests must cover stale input rejection, cache
invalidation, role-specific checks, missing images, malformed model responses,
timeouts, resume after interruption and preservation of output/approval state.
Deterministic seeded reruns apply within the pinned environment; do not promise
bit-identical generation across different runtimes or hardware.

## Ownership and proposed interfaces

`content-forge` owns selection, role contracts, metrics, panels, critique records,
candidate lineage, review and eventual approved promotion. `lm-based` owns model
metadata, weights, environments, serving capabilities and resource scheduling.

The smallest first implementation is a Forge evaluator accepting a configurable
local image-capable chat endpoint. Qualify a dedicated vision worker before
integrating it into llama-swap. Existing `MMPROJ` wiring may support a GGUF route;
MLX-VLM needs its own backend integration, not an assumption that `mlx_lm` accepts
images. Read `lm-based/AGENTS.md` before changing that checkout.

Image generation should initially be an isolated, pinned subprocess adapter with
a JSON job manifest and output manifest. The current sidecar `model.kind` list
does not include image generation; extend its schema, launcher and tests before
registering that capability. Do not disguise a diffusion worker as a chat model.
Keep separate environments for vision and image inference to avoid dependency
conflicts. Check host memory and resident workers before loading any weights;
never restart or unload an unrelated worker.

Proposed Forge commands, **not installed**:

```text
texture-check --batch BATCH --profile PROFILE
texture-assess --batch BATCH --endpoint LOCAL_ENDPOINT --model MODEL
texture-improve --assessment RUN --generator BACKEND --max-rounds 2
texture-compare --run RUN
```

Retain runs under `work/texture-validation/RUN_ID/`: input manifest, role/brief
snapshots, metrics, evidence panels, requests, raw responses, parsed assessments,
candidates and a portable review sheet. Cache keys include exact source and
dependency hashes, role/brief hashes, panel renderer, prompt/schema version,
model/runtime/adapter identity and generation settings. Stale evidence requires
a new assessment; it must not silently carry forward.

First milestone: checks, panels and calibrated vision assessment with no asset
replacement. Second: benchmark RD Flow 64 and FLUX editing on six representative
assets, evaluating both native outputs and final 16×16 exports. Select a generator
from that evidence before scaling or training a project-specific adapter.
