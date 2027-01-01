---
name: modpack-and-worldgen-authoring
description: >-
  Author, stage, audit, and runtime-test multi-mod content packs (seven_kettles,
  lantern_road, ashen_winter, veilstone), Enigmatica 2 (1.79) stack targets,
  NBT structures, datapack worldgen biomes/pools, model budgets, and RCON probes.
---

# Modpack and Worldgen Authoring

Use this workflow when generating or validating content for custom Fabric/datapack
mods under `packs/*`, tracing multi-mod stack dependencies (`stack-targets.json`),
or replacing Enigmatica 2 (1.79) mod assets on Minosoft.

## 1. Discover Pack Manifest, Requests, & Enigmatica References

Each mod pack declares its namespaces, `resources`, `sources`, `requests`,
`generators`, `authoringTools`, `modelBudget`, `assetDependencies`, and
`reviewActors` in `packs/<dir>/content-pack.json`.

```sh
npm run packs -- list
npm run packs -- inspect --pack seven_kettles
npm run packs -- requests --pack seven_kettles
npm run pipeline -- status --pack seven_kettles
```

When replacing or cross-referencing Enigmatica 2 (1.79) mod content:
```sh
npm run enigmatica -- summary
npm run enigmatica -- search --q mekanism
npm run forge -- inspect forge:stack/enigmatica2-minosoft
```

## 2. Run Pack-Owned Python / Node Generators

Always invoke Python pack generators through the locked `uv` environment (`CPython 3.15.3`, `uv.lock`) so outputs are deterministic:

- **Seven Kettles** (`packs/seven-kettles/`):
  - Structures, huts, cabin, biomes, & habitats: `tools/cabin.py`, `tools/huts.py`, `tools/witch_biomes.py`, `tools/witch_habitats.py`, `tools/ritual.py`, `tools/blood_sites.py`
  - Material/rig authoring & staging: `tools/author-materials.py`, `tools/author-rigs.py`, `tools/stage-assets.py`, `tools/stage-cabin.py`
- **Lantern Road** (`packs/lantern-road/`):
  - Structures & worldgen sites: `tools/croft.py`, `tools/croft_sites.py`, `tools/stage-croft.py`
  - Character rigs & proofs: `tools/travellers.py`, `tools/stage-rigs.py`, `tools/proofs.mjs`, `tools/portraits.mjs`
- **Ashen Winter** (`packs/ashen-winter/`):
  - Arena/entrance structures & fauna: `generate.py`, `entrance.py`, `tools/fauna.py`, `tools/stage.py`, `validate.py`
- **Veilstone** (`packs/veilstone/`):
  - Chambers, carving, & staging: `tools/chamber.py`, `tools/carve.py`, `tools/stage.py`, `tools/sheet.py`

Example invocation:
```sh
uv run --locked python packs/veilstone/tools/chamber.py
```

For animated entity `.bbmodel` / `.geo.json` / `.animation.json` work inside a pack, also load and follow `.agents/skills/blockbench-automation/SKILL.md`.

## 3. Validate NBT Structures, Datapack References, & Model Budgets

1. Verify binary `.nbt` structures (size bounds `<= 512`, single palette `<= 4096`, no duplicate block positions, valid `DataVersion`) and worldgen reference chains (`structure_set` → `structure` → `template_pool` → `.nbt` → `blockstates` / `models`) + `modelBudget` limits (`max_triangles`, `max_bones`, `max_cubes`, `max_width`, `max_animationClips`):
   ```sh
   npm run mod-audit
   node --test tests/worldgen.test.mjs tests/content-packs.test.mjs tests/multi-mod.test.mjs
   ```
2. Run Python behavior & registry suites:
   ```sh
   npm run witches:trace
   npm run witches:test
   npm run registry:test
   ```

## 4. Runtime & Multi-Mod Integration Verification

Inspect and control local Fabric servers, Minecraft Java reference clients, and Minosoft trajectories via `runtimes`:

```sh
npm run runtimes -- status
```

Use **Brief → Stack parity** (`/#area=stack`), **Author → Structures** (`/#area=world`) and **World rules** (`/#area=stack&sub=worldgen`) to verify cross-pack dependency closure, structure cutaway previews, and open `worldgen` / `integration` agent directives before building `.jar` artifacts.
