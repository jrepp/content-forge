# The Lantern Road

## Play

Use Minecraft Java 1.20.4, Fabric Loader 0.15.11 or compatible, Fabric API 0.97.3+1.20.4 and GeckoLib 4.4.4. Put `lantern-road-0.1.0.jar` into the client and server mods directories. For both kits, add the rebuilt `seven-kettles-dojo-0.1.0.jar` once. Each includes the same Fabric library named `forge_kit`. The Content Forge registry profiles are `lantern_road` and `lantern_and_kettles`.

On open ground, an operator can run `/lanternroad company`. The Wayfarer travels with Pip, Clover, Bramble, Fen, Rue, Moss and Lark. The halflings follow the wizard, scatter from enemies and regroup when separated while loaded. They retain their company IDs across saves. The wizard wanders and defends the group. Spawn eggs provide individual actors including Cinderhart and the orc scout, guard and chief. The command checks footing and rejects a second nearby company. The kit leaves natural party and monster distribution for a future world generator.

Clover Downs uses existing Overworld biomes. The mill includes a water feature and can appear inland. Use newly generated terrain and try `/locate structure lantern_road:brackenbank_home`. Each entrance pairs a lower and upper round door. Either half opens both.

| Site | Dimensions X × Y × Z | Biomes | Spacing / separation in chunks |
| --- | --- | --- | --- |
| brackenbank_home | 15 × 11 × 17 | plains, meadow, flower forest | 24 / 9 |
| copperkettle_inn | 21 × 14 × 15 | plains, sunflower plains | 32 / 12 |
| aldersluice_mill | 21 × 13 × 16 | plains, meadow, river | 34 / 13 |

## Author placement in Content Forge

1. Open [the asset sheet](http://127.0.0.1:8771/#pack=lantern_road&kind=structures) and sign in. Select a site under **World generation**. Check exterior, cutaway, footprint, entry direction and the elevations of the floor and foundation. The three crofts embed their base three blocks below WORLD_SURFACE_WG. Heights in this mode are offsets. For an absolute site they are world Y values.
2. Set spacing, separation, salt, biome IDs or one biome tag, height range and pool weights. Use biome identifiers provided by the target installation. A zero weight removes a member. **Only current passing templates** excludes ungraded, rejected and stale members. Save a revision as an author. Review grades remain separate from release approval.
3. Open **Compare kits and export placement rules**. Copy the spacing and separation from any kit into the selected site. This deliberately retains the destination salt, biome rules, elevations and template weights. Review and save the result. Each site retains its own history. The comparison reloads from saved revisions.
4. Select the sites to override. **Preview saved rules** plots linear random spread starts for a signed Java world seed and chunk center. Hover for block and chunk coordinates. The map ignores biome, terrain, frequency and exclusion checks. The candidate density is approximately 1,000 divided by spacing squared per 1,000 chunks. Each grid cell chooses one possible start. Separation limits the offset inside that grid. Independent sets can still intersect.
5. For a cross-kit buffer choose **Avoid** on the less important site, select the other site too and set a radius of 1–16 chunks. The export replaces that site's single exclusion rule only in this ZIP. Existing exclusions stay in effect otherwise. A set cannot exclude itself directly or through other sets. Shared salts, stale revisions, conflicting file contents, changed grades and empty eligible pools block combined exports. Reopen the comparison after grading.
6. Put the ZIP intact into the world's datapacks folder before startup with the required mods installed. Keep only one override per resource. Check the included `forge-worldgen.json` for the selected revisions, source fingerprints, grades, weights and final exclusions. Unselected sites retain their installed rules. Check fresh chunks with `/locate structure` and inspect terrain in Minecraft.

The example `placement.zip` includes all eleven sets. Brackenbank avoids Seven Kettles' witch_hut candidates by five chunks. For seed 771 from spawn the packaged server located Brackenbank at X −592 Z −560, Aldersluice at 80, 240, Copperkettle at 176, 96 and the witch hut at −1968, 1872. These are registry and location checks. Inspect actual terrain joins and client appearance separately.

## Extend the kits

Each mod owns its entity types, resources, recipes, template NBT and namespaced worldgen files. The shared Fabric module in `platform/kit` registers typed behavior after entity registration and dispatches on the server after the vanilla tick. Register explicit population callbacks independently of sites. Registration never creates entities. Discover the immutable snapshots through `KitPlatform.actors()`, `populations()` and `sites()`.

For a compatible site, use one random spread set pointing to one size-1 jigsaw, an empty fallback, and a pool of rigid single templates with empty processors and no branching connectors. Include the set in the owning mod's site registration. Minecraft owns natural placement. A future caller of `Site.place` must first check biome eligibility, rotation, footprint, terrain and conflicts, then supply a template origin and seed. Direct placement bypasses vanilla spread and exclusion checks. Use `Site.resolve` to read the active pool and choose a weighted template deterministically.

## Rebuild and review

Work from `packs/lantern-road` with the repository's pinned Node and uv, Java 21 and Gradle 9.5.0. Point FORGE_FABRIC_DEPS at the local directory containing the GeckoLib and mclib-20 JARs if the existing workspace dependencies are elsewhere.

- Edit the retained Blockbench projects under `source/entities`. Keep the embedded atlas and the separate texture PNG synchronized. Run `bash tools/export.sh` to export a fresh batch through the pinned browser editor. The staging script verifies hashes, atlas bytes, geometry identifiers, cube counts and clip names. For a fresh procedural draft, run `uv run --locked python tools/travellers.py build/new-company` with an unused destination and review differences before replacing authored files.
- The editable block projects, atlas, translations and editor receipt are under `source/croft`. The authoring tools are `tools/croft.py`, `tools/stage-croft.py` and `tools/croft_sites.py`. Stage edits separately and review recipe, bounds, foundation, door pair and palette changes together. Refresh the resource manifest with the rig staging script after changing block resources.
- Run `node tools/portraits.mjs` and `node tools/proofs.mjs` for studio evidence. Portraits fit each character individually. The wizard uses painted sparks and smoke in a single atlas. The structure renderer approximates vanilla materials.
- Run `bash tools/build.sh --offline build runCompanyTest`, then `bash tools/build.sh --offline -PwitchJar="$PWD/../seven-kettles/build/libs/seven-kettles-dojo-0.1.0.jar" runCompanyTest`. From the repository root run `npm test`, `npm run structure`, `node scripts/registry.mjs scan` and `node scripts/mod-audit.mjs scan --label "Paired kits"`.
