# producers/blockbench

CDP-driven producer for **3D models / entities** — the Blockbench + automation path
(the wizard-style pipeline). This is where the drivers currently living in the
Blockbench checkout under `test/acceptance/` (`eval.mjs`, `shot.mjs`, the export
helpers) should migrate so production tooling lives with production, not in the
engine repo.

The [gray wizard source](entities/wizard/README.md) is retained with exact embedded
texture hashes and animation/material metadata. Its animated `free` format needs
an adapter beyond the implemented `java_block` item-family workspace. The
[character exporter](../../docs/character-export.md) supplies a bounded Minosoft
development path independently of item-family publication.

## Batch export of independent Java projects

Use [export-projects.mjs](export-projects.mjs) for a directory containing
`names.json` (for example `["reed_stilt", "lantern"]`) and one
`<name>.bbmodel` per entry. Each project must contain static, exported
`java_block` cubes and embedded 8-bit RGB, RGBA or greyscale PNG textures.
Use [item-family.mjs](item-family.mjs) for a single project split by groups.

Launch a dedicated editor from the configured Blockbench checkout. Pick an
unused loopback port and leave the project list empty.

```sh
BLOCKBENCH_AUTOMATION=1 node_modules/.bin/electron \
  --user-data-dir="$(mktemp -d)" --remote-debugging-port=9464 . --automation
```

From Content Forge, supply the input directory and a fresh staging path.
Omitting the port uses the value reported by `npm run config`.

```sh
node producers/blockbench/export-projects.mjs work/seeds work/staged-01 9464
node --test tests/export-projects.test.mjs
```

The exporter preflights all sources, checks the active editor identity and
revision, and writes both editable projects and Java model JSON. It checks
cube counts and coordinates, decoded texture pixels, Java face bindings and
UV number validity. An 8 MiB per-codec limit is requested from the runtime.
The final `editor.json` contains editor and plugin versions, CDP port,
configured checkout revision when available, and SHA-256 hashes of the
index, each source and both outputs. The configured checkout describes the
local configuration. The running editor reports its own version separately.

A missing receipt means an incomplete batch. Inspect any open project,
resolve the reported error and retry with a fresh output directory. Existing
files are never overwritten. Generated editor marker colors can vary between
sessions, so compare Java bytes and texture pixels independently of project
file hashes. Review transforms, texture placement and consumer behavior
separately before publication.
