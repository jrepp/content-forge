<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Mod inventory, audits and world generation

Open **Mod inventory and audits** in the local workspace or append `#audit` to its URL. Sign in with the workspace invitation. A workspace author can **Scan all mods** after a new build or import. The recorded inventory spans all mod packs. Core uses its own index and release checks.

## Track Minecraft, mods and modpacks

Open [Modpacks, Minecraft and dependencies](http://127.0.0.1:8771/#registry) on the local workspace or use the commands below. Sign in with a workspace invitation. Only authors can start scans. Select a snapshot and pack, then expand a mod for its version, origin, hash, dependency ranges and direct users. Search a resource path or digest across packs. The JSON download includes the matching files and snapshot metadata.

```sh
npm run registry -- scan
npm run registry -- list --pack creative --mod seven_kettles --q blood_font
npm run registry -- export --pack forge --output work/forge-inventory.json
```

[modpacks.json](../modpacks.json) declares profiles, Minecraft, Fabric Loader and Java versions. Sources can be Minecraft client archives, local mod JARs, mods directories, loose resource roots or Modrinth packs. The reserved source `core` reads generated output. `*` includes all discovered local mod builds. The aggregate profile describes a composition to inspect. The Creative profile reads the installed mods directory. Other profiles describe build inputs or a distribution. Add local paths under `sources` and additional profiles under `packs` in ignored `.forge-workspace/modpacks.local.json`. Source paths resolve from the repository or the user's home when prefixed by `~/`.

The scanner hashes the assets and data in each input. It tracks nested Fabric modules, aliases and version predicates. It retains all candidate versions and marks unknown constraints. It reports duplicate top-level identities, missing dependencies and conflicting content. Mergeable tags and nested library candidates have separate lists. Sodium's leaf replacements are visible in the shader profile. Modrinth client overrides take precedence over shared overrides. Remote-only entries remain unresolved. No game code runs and no remote files are fetched. The registry cannot establish actual loader selection or inspect runtime-only registrations.

Back up `.forge-workspace/registry.sqlite` with SQLite backup tooling. The snapshot index shares identical content inventories across scans. Filter by the same path in the authoring audit for source models, previews and grades.

## Audit a build

1. Name a scan for the work under review. Choose an earlier scan under **Compare with**. Filter by differences, findings, identical bytes, open requests or stale grades. The totals follow the filters.
2. Search a target or ingredient, then inspect a row. The details show SHA-256 where available, source and generator links, the captured grade version, dependencies, other recorded users of the target, archived studio images and organization history. The asset sheet link opens the current resource. A historical record can describe a resource that has since been removed.
3. Select a page or all filtered matches. Add to a collection, assign an owner, add tags, set status or replace a note. Empty owner clears the assignment. Edits on the latest scan are atomic, check the selected versions and retain previous values. Each edit handles up to 5,000 rows. Assignments follow the same pack, scope and path between scans. Renaming a path creates a new identity.
4. Export JSON for the full filtered records, preview digests and dependency lists. CSV provides a flat summary for spreadsheets. Exports cover all matching pages. A comparison reports added, changed, removed and unchanged records. The current organization is joined to each historical view. Changes in recorded dependencies, review metadata, findings and available previews can change a row even if the resource bytes stayed the same.

The scanner reads resource and retained source trees, outstanding requests, the pack manifest, declared authoring tools and the configured local build. It checks artifact resource entries against disk without loading Java classes. Missing references, changed source hashes, unlinked projects, provenance mismatches, incomplete structure previews, stale grades and over-budget models are findings. Identical bytes, outstanding work and ungraded records have separate filters. A clean report says nothing about playability, artistic quality or approval. Missing builds and invalid manifests are reported. Standard pack selection remains strict. Review dependencies are limited to supported local references. External vanilla content, Java behavior, dynamic resources and shader output need separate checks.

For a new pack, keep paths inside its directory. In `content-pack.json`, `artifact` names the built JAR. `generators` maps namespace-relative data prefixes to scripts, with the longest match winning. `authoringTools` and `previewFiles` add other pack-relative files. `javaSourceIndex` is relative to the source root and accepts the shared Blockbench receipt or the Veilstone model inventory. The resource and source directories remain separate.

## Command line

Run from the repository root with the pinned Node and uv environments.

```sh
npm run mod-audit -- scan --label "Post-build check"
node scripts/mod-audit.mjs history
node scripts/mod-audit.mjs list --flag issues
node scripts/mod-audit.mjs list --scope resource --pack seven_kettles --kind structures
node scripts/mod-audit.mjs list --scan 2 --base 1 --flag changed
node scripts/mod-audit.mjs export --collection Architecture --output work/architecture.csv
node scripts/mod-audit.mjs export --output work/mod-inventory.json
```

List pages default to 80 records. Use `--limit` up to 500 and `--offset`. Other filters include `--q`, `--producer`, `--change`, `--grade`, `--status`, `--owner`, `--tag` and `--flag` with issues, changed, duplicates, open, stale, unassigned, generated or ungraded. Export requires a new file. A scan records the current inventory and leaves pack files untouched.

## Grade models and structures

Choose the content pack in the asset sheet. Filter by **structures** to see saved NBT templates or **worldgen** for their placement rules. Select a template to see exterior and cutaway renders, dimensions, block counts, items and inputs. **Compare with an earlier preview** uses archived views of the same target. A first render stores a local preview. Offline catalog exports include rendered PNGs and the original evidence files. The browser uses the same version checks, per-pack grade history and fingerprints as offline grading. A classification, tags and note can accompany each grade. A grade does not approve release.

The renderer supports Java cuboids and a single NBT palette with local blockstate variants. It uses one variant, fixed lighting and an automatic cut plane. The cutaway can remove structural supports. Selected vanilla landscape blocks use simplified studio materials. Entities, particles, terrain and lighting require in-game inspection. Unsupported views report a limitation. Inspect the game before accepting behavior or visual fidelity.

## Configure generation

Open **World generation** under the selected pack. The editor handles Java 1.20.4 single-structure random-spread sets using single-piece jigsaw pools. The current packs use absolute heights or surface-relative offsets. Choose biome resource IDs separated by commas or one biome tag. Keep separation below spacing. Both use chunks. A zero template weight removes it. The percentages describe pool selection among eligible members. They do not predict encounters per square kilometre.

Authors can save revisions and load earlier settings against the same input fingerprint. A changed source requires review and a new revision. The **Only current passing templates** switch excludes ungraded, stale, rejected and needs-work templates. With this switch off, all nonzero weights are eligible. Export checks current grades again and rejects an empty pool. The downloadable datapack includes selected NBT, the pool, structure, placement set, pack metadata and a settings receipt. It requires the matching mod. Install the ZIP in the world's datapacks directory and verify in newly generated terrain. No export changes active saves, generation scripts, JARs or pack sources.

Back up `.forge-workspace/mod-audit.sqlite` for the shared inventory, assignments and history. Per-pack `.forge-workspace/packs/<id>/catalog.sqlite` holds grading, batches, archived preview bytes and configuration drafts. Use SQLite backup tooling or stop the workspace before copying databases with their WAL files.
