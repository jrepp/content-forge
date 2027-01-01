# Enigmatica 2 source fidelity plan

Our target is a playable migration on the Artemis backend with the 1.20.4 client protocol and Minosoft. Preserve the source mod's identity, art, behavior and player capabilities independently. A loaded registry entry proves only that an ID exists.

## Working agreement

1. Start with a specific source build and a saved example. Record the source namespace, registry path, metadata, tile or stack fields, dependencies, expected interactions and side effects. Use permitted local archives, source and observed behavior as references. Check licensing before importing code or distributing assets. Keep archives, server data, personal paths and player records out of Git.
2. Prefer an existing compatible implementation when it preserves the contract. Otherwise translate source data through a small adapter and implement the reusable mechanic in the backend. Keep version-specific tables in the adapter. Never load the legacy Forge runtime. Add Forge or NeoForge event bridges only for a demonstrated consumer with ordering and cancellation tests.
3. Reuse a runtime state only within one visual and behavioral family. Keep every source key resolvable. Reject ambiguous ownership, mismatched source versions and invalid redirects. Preserve unknown data privately and report gaps. Do not drop unsupported inventories or replace unknown blocks with air.
4. Track identity, art, behavior, persistent data and client interaction separately. Each dimension needs an expected outcome, observed result, evidence and remaining differences. Use **unknown**, **missing**, **approximate** or **verified for the tested cases**. An image cannot verify an interaction. A synthetic test is T1, a Minosoft capture is T6 and only human approval is T7.

## Which version to port from

Use the newest version that our server can take. The old version is only the reference for saved data.

1. **Run it as it is** when a build exists for Fabric 1.20.4, Minosoft can show it, and every saved ID has a mapping.
2. **Otherwise port from the newest source** whose license allows it. Take its new content, behavior and art.
   Keep an ID and its saved fields readable when the new version renames or drops them, and record that.
3. **Keep the 1.12 source** where the newer version removed something that the world or a quest uses.

Most newer mods need NeoForge, so they are sources for us and not drop-in updates. This was the state on Modrinth
on 1 January 2027, for 22 mods related to the pack:

| Server | Mods with a build |
| --- | --- |
| Fabric 1.20.4, ours | 4: Biomes O' Plenty, Rechiseled, Chipped, Chisel Reborn |
| NeoForge 1.20.4 | 10 |
| Fabric 1.21.1 | 6 |
| NeoForge 1.21.1 | 17 |

**Decision:** we stay on Fabric 1.20.4 for now. NeoForge is a [planned later step](#planned-later).

- **Cyclic:** branches `trunk/1.20.1` and `trunk/1.21.1` are MIT. Prefer the first, which is closest to our server.
- **Natura:** the last release is for 1.12.2. Branch `1.18` is unreleased. Code is CC0 and art is CC BY 3.0.
- **Mekanism:** MIT, with a NeoForge 1.20.4 branch. It is the best candidate for a closer port. Its crusher, Enrichment Chamber and Metallurgic Infuser
  work in `forge_machinery` and read their recipes from `forge_machinery-machines.json`. They take one item at a time, 80 ticks
  each, and have no window, upgrades or compressed infusion materials yet.

See [the quest book](e2-quest-book.md) for quests.

### Mods that every player meets

Mods on the critical player journey are modernized from their own source and not replaced by something we invent. Each gets a
repository of its own, keeps its files and behavior, and takes the look and the settings of Minosoft.

| Mod | State |
| --- | --- |
| Better Questing | In use, from the MIT source |
| JourneyMap | Map, minimap and waypoints work. Only from `TeamJM/journeymap-legacy`, which is LGPL 2.1. Its released JARs are all rights reserved. |

Check the license of the source before the first line of a port. The [source records](#authors-sources-and-licenses) have it for the
commit that matches the pack and for today, as these differ. For example:

- **Open:** JEI, Mekanism, Tinkers' Construct, Industrial Foregoing, RFTools, NuclearCraft, Cyclic, Cooking for Blockheads (MIT); Ender IO
  (Unlicense); Applied Energistics 2, Forestry (LGPL 3); Blood Magic (CC BY 4.0).
- **Open only now:** Actually Additions is MIT today and was all rights reserved then. Cooking for Blockheads went the other way: the
  1.12 commit is MIT, and today's license is its own.
- **Own terms, read them first:** Botania, Immersive Engineering.
- **Not without permission:** Draconic Evolution, Astral Sorcery, Thermal Foundation and Thermal Expansion are all rights reserved. Pam's
  HarvestCraft has no license that we found.

## Before handing off a port

Run `npm run e2:audit-items -- --pack forge_utilities` with the target pack ID.
After a disposable server exports its registry, add `--runtime-registry "$E2_PRIVATE/e2-1204-restored/registry.json"`.
Use the [item audit guide](e2-item-audit.md) to interpret results. A reachable recipe graph cannot
prove the server accepted a recipe. Check the actual output in GameTests and record a separate
Minosoft inspection for names, icons, animation and item use. Keep substitutions for legacy ore
dictionary inputs visible in review.

## Parallel work queue

Each row can be handed to one agent. Use separate branches or worktrees and a unique private scratch directory per agent. The integration owner alone edits the shared dispatcher, registry exporter and launch scripts. Other owners submit proposed registrations with their isolated fixtures. Run independent discovery now, then integrate in dependency order.

| Slice | Owned surface | First deliverable and acceptance check | Depends on |
| --- | --- | --- | --- |
| A · Integration | Material build, adapter manifest, rehearsal checks | Versioned rules, archive fingerprints, per-family counts and gaps. Reject conflicting rules and cap total states at 16,384. | None |
| B · Indexed art | Chisel resolver and model fixtures | Trace cobblestone pages and green carpet to selectors, compare all faces and animation timing, then test connected textures across chunks. | A for registration |
| C · Joinery | Door models, recovered door classes and fixtures | Forestry and MalisisDoors pairs, hatches and single anchors. Verify facing, hinge, power, placement, drops, obstruction and reload. Track movement animation and sensors separately. | A for registration |
| D · Field art | Field models and crop adapters | Compare rice, HarvestCraft stages, Animania and biome trees to source. Test seed, harvest, regrowth and item icons. | A for registration |
| E · Equipment | Travel runtime and Minosoft equipment UI | Compare equipped jetpack fuel, hover toggling, wand targeting and HUD. Verify reconnect and denial paths without fuel loss. | Inventory contract from G |
| F · Networks | Logistics, energy and fluid runtime | Test AE2 cable adjacency, item routing, fluid and gas capacity, filters and unloaded endpoints. Assert conservation across reload. | Container contract from G |
| G · Saved capabilities | Conversion readers and private audit | Inventory unknown tags, Baubles slots, machine contents and quest ownership. Round-trip synthetic stacks and reconcile private totals by type. | None |
| H · Player journeys | Minosoft recipe, map and quest screens | Verify search by source name, recipes and uses, waypoint persistence in scratch, quest progress and rewards without duplication. | G for progress, B–F for entries |
| I · Rendering | Minosoft visibility, lighting and capture tests | Revisit missing geometry, glow panels and candles at chunk boundaries, near and far, by day and night. Compare matched viewpoints and check GL errors. | None for baseline |
| J · Machines | Per-mod machine logic, menus, recipes and machine tests | Start with Cyclic. Verify tick behavior, energy use, sided transfers, redstone, settings and break/reload. Inventory remaining blocks by source ID before claiming coverage. | A for registrations, F for network interfaces, G for storage |
| K · Quests | Quest engine, its file format, importer and tests | Load "Vanilla & Info" from our own file, complete it on the server and claim each reward once across a restart. The [engine](quests.md) and that chapter are done; the importer is next. See [the quest book](e2-quest-book.md). The owner of J builds it. | A for registration, G for saved progress, H for the Minosoft screen |
| L · Quest checks | Item names for the quest mod and the [book check](quest-checks.md) | Name saved items as G converts them, play the book against the registry, and rank mods by the quests they open. | Registry export from A, conversion from G |

### Cyclic handoff

J owns behavior tests for the two warp tools, two charms, sleeping mat, ender sack and auto torch. G restores their inventory slots, wear, switch settings and saved capability data through `player_stack`. E owns travel and equipment integration. Route converter, registry and shared runtime edits through A with proposed mappings and fixtures. Keep the machine logic independent of the save reader and client screens.

For the initial fourteen machines, validate the combined registry and run the machine GameTests. Separately verify restored inventory, fluids and settings on a freshly converted disposable save. A passing test with new machines leaves saved-state fidelity open.

## Planned later

- [ ] **Port the server to NeoForge 1.21.1.** It has builds of 17 of the 22 mods we checked, against 4 on Fabric 1.20.4.
  Nobody owns this yet. Minosoft cannot join a 1.21.1 server today, but it has joined NeoForge 1.20.4 with Mekanism.
  [Mod loaders](mod-loaders.md) has the design, that earlier work and the stages. Work on disposable copies.
  Until then, keep game rules apart from Fabric calls where that costs nothing.

## Merge sequence and handoff

- **Wave 1** lands A with B and C as the first consumers. G and I can gather baselines concurrently. J can develop machine and item behavior against fixtures. Pin one source version per adapter. Compare old and new texture digests, state counts and private placement totals before accepting consolidation.
- **Wave 2** lands G, then D, E, F and J independently. Agree on stack identity, quantity, typed capability payloads and unknown-field preservation before writing shared interfaces. Integrate H and I against the merged registry.
- **Wave 3** repeats the per-mod audit. Rank remaining work by data loss, blocked progression, frequency in the restored world and visible differences. Record uncovered source mods even if no saved placement exists.

Each handoff includes the source version, owned files, newly claimed IDs, dependencies, fixture command, before/after counts, state budget delta, evidence level, gaps and rollback instructions. A reviewer should be able to reproduce the result from a fresh checkout and authorized private inputs.

Run synthetic checks first, then build a fresh conversion or clone an unplayed converted baseline into isolated scratch storage. Give every test its own loopback ports. Exercise login, interactions and reload on the disposable copy, inspect logs and discard the copy. Never launch the original snapshot or reuse a played world as a baseline. Leave the active player session alone. Roll back by reverting the adapter change and regenerating the pack and registry together.

### Goods held by machines and players

Restored fields register their own produce. The converter combines supported goods from machines,
player inventories and ender chests into
`recovered-items.json` beside the world, and the server registers those items at startup. `GOODS` in
`scripts/e2-convert.py` names the sources other than HarvestCraft. An unlisted item still stays in the archive.

The full material rehearsal can also restore plain player-held blocks listed in `PLAIN_MATERIALS` when
the world has a matching registered block item for that source ID and metadata. Tagged blocks and
unknown machines stay archived. Run `node --test tests/e2-world-audit.test.mjs` before converting.
Check imported and archived counts with `--audit-profiles` on a fresh disposable conversion, then
verify login and saved item behavior separately.

A stored stack keeps its count, its `tag` and any Forge capability data, which moves to `tag.ForgeCaps` and
`tag.ForgeData`. Nested stacks keep their 1.12 IDs and metadata. Translate them when a mechanic needs them.

| Stored item | Source | Missing behavior |
| --- | --- | --- |
| Soy milk, plain yogurt | HarvestCraft | Eating, nutrition and recipes |
| Mustard and spice leaf seeds | HarvestCraft | Planting and recipes |
| Juicer, pot | HarvestCraft | Recipes, including the tool's return after crafting |
| Wheat flour | `natura:materials` metadata 2 | Smelting into bread and recipes |
| Diamond chisel | Chisel | Chiseling, its screen and modes, attack damage. The saved target and mode are kept. |
| Capability data | Astral Sorcery amulet holder | No amulet effects |

Each item has a durability or stack limit only where the table in the converter sets one. The chisel uses
Chisel's default of 5056 because the pack's configuration is unavailable. Original art comes from the
private archives, except wheat flour. Natura's license allows its texture in this repository.

### Machine inventory evidence

After the first disposable launch exports the matching registry, run
`uv run --locked python scripts/e2-machine-audit.py` with `E2_PRIVATE` set to the private rehearsal root.
The report groups source stacks by original item ID without printing coordinates or inventory tags.
`archiveOnly` identifies slots omitted during conversion. `unregistered` identifies planned replacements
missing from the server registry. `registered` confirms the target ID exists. `vanillaPendingUpgrade`
requires a server check because Minecraft can rename those items during the upgrade.
Compare the planned slots with live block entity data before claiming inventory fidelity.

### Functional corners

Use one placement list for both a studio review and a server GameTest. Content Forge discovers
JSON files under each mod's `src/gametest/resources/corners/` directory. Pick a unique corner ID,
set the suite to `asset-corners-functional`, and include the fixed size, packs and placements.
Store the motion start and expected destination in the same file. Keep the GameTest resource
out of the production JAR. For example, the [conveyor corner](../packs/forge-utilities/src/gametest/resources/corners/conveyor.json)
uses the 2x camera preset. Its GameTest translates the studio floor to template height 1 and
requires a stick to reach the elevated belt after turning the corner.

```sh
node scripts/forge.mjs act corner.compose --ref corner:corner-cyclic-conveyor
gradle -p packs/forge-utilities build runGametest
```

The Logistics suite also runs two functional corners. The item-routing fixture checks that
redstone pauses the controller before it moves three ingots around a cable turn. The ore-processing
fixture routes obsidian into Mekanism's enrichment chamber, confirms it waits for power, and checks
that a second controller delivers four dust to the output barrel. Build the neighboring mod before running the Logistics suite.

```sh
gradle -p packs/forge-machinery remapJar
gradle -p packs/forge-logistics build runGametest
node scripts/forge.mjs act corner.compose --ref corner:corner-logistics-item-routing
node scripts/forge.mjs act corner.compose --ref corner:corner-logistics-ore-processing
```

Open `/reviews/corner-cyclic-conveyor.html` on the workspace server. Review the assembled,
cutaway and exploded views. Assign the same `materialFamily` only to adjacent pieces of a continuous
surface such as the straight and curved sections of one belt. Those pieces share a color value
by design. Texture density, support, collision and other checks remain independent.

The rendered corner is studio evidence. The GameTest verifies movement on the server. Both still
need a Minosoft review to assess animation, player movement and client rendering.

## Paired client validation on Fabric 1.20.4

The launcher verifies the prepared server and cache jars and publishes only module IDs,
versions and SHA-256 digests in the private client registry. The Minosoft adapter accepts
the known project modules for this loopback rehearsal. Fabric runs their game rules.
Minosoft binds the content catalogs, assets and native renderers. The server export owns
numeric block, state, item and entity IDs. A second client registry must never allocate them.

For each build, run the registry tests, rebuild the private material pack from the pinned
archives, compose, prepare and verify the pair. Boot only a disposable copy. Check the
runtime probe, then launch the paired client. With JEI enabled, require 15 active modules
and an empty blocked list in FABRIC_PACK_ACTIVE. Check login, render readiness and the
restored block comparison separately. A successful activation alone cannot grade a scene.

The kitchen pass restores orientation, dye, stacked fridge geometry, saved oven power and burn
state, and eight visible fill steps for milk and cow jars. The biome pass uses static tint and neighbor approximations. The
Mekanism pass leaves tier-dependent machines and transmitters unresolved. Keep those
cases in the visual audit. For entity review, compare court actions and glow, traveller
facing, and winter combat poses in addition to idle and walking.

## Full source index and port checks

Open **Multi-mod → E2 reference** for all source JARs. **Assets → Review by mod**
shows sources assigned to the selected pack. A stack slot can have several target
packs. An individual source can also target a runtime service with no asset pack.
The pack filter uses explicit membership. The slot filter includes all routes in
that part of the stack.

```sh
./forge query references --refs-only
./forge query references --pack forge_logistics
./forge query references --slot logistics_storage_networks --priority P0
./forge inspect e2:appliedenergistics2
node scripts/enigmatica.mjs mods --sort priority --csv
```

The same filters work on `GET /api/enigmatica`. Use
`GET /api/enigmatica/mod?id=appliedenergistics2` for one record.
The index uses one row per distribution JAR. Bundled mod IDs remain aliases.
Career Bees and Grass Burner both declare `examplemod`, so their lookup keys
are `careerbees` and `grassburner`.

Update `scripts/workspace/e2-routes.json` when ownership changes. Planned rows
propose a destination. In-progress rows describe work assigned to a port.
Integrated refers to a stack integration. None of these labels grants in-game
acceptance or release approval. A new source without a route remains unmapped.
Check `coverage.mapped` against `coverage.indexed` after each refresh.

### Authors, sources and licenses

`scripts/workspace/e2-upstreams.json` records where each mod comes from. A mod can have several authors, contacts and sources:

- `contacts`: the project page, issue tracker, wiki and Discord.
- `sources`: each has a `relation`: `original`, `other-version`, `api` (only the interface is public), `parent` (what it was forked
  from), `copy` (somebody else's) or `ours`. `gone` marks a repository that is no longer online.
- One source has a `branch` and `commit`. It is the last commit before the JAR of the pack was released. `evidence` says how it was
  matched: by the mod's own files, by what its author declared, or only by who owns the repository.
- `license` is the one at that commit and `licenseNow` the current one where it differs. `null` means that none was found, which
  is no permission. `LicenseRef-` marks terms without an SPDX name, so read the file in `licenseFrom`.

```sh
./forge query references --license MIT
./forge query references --license none
```

Read the license again at the commit you take code from. Art often has its own terms.

Rebuild the local index from staged JARs with `node scripts/enigmatica.mjs index`.
For a private converted world with a matching demand report, optionally run

```sh
uv run --locked python scripts/e2-port-audit.py --publish-summary --quests "$QUEST_REPORT"
```

Set `E2_PRIVATE` to the private rehearsal root and `QUEST_REPORT` to the JSON
output of `quest-check.mjs`. Omit `--quests` if unavailable. The full audit
remains private. Only aggregate measurements and test instructions enter the
ignored workspace cache. Refresh after changing the world, staged packs or
quest mappings. A changed JAR digest invalidates its saved measurements.
Missing measurements are unknown. Priority estimates testing demand, including
high-risk integrations and saved block entities. Quest gaps count distinct
missing or unobtainable items by namespace. A recommended check is a test
plan, separate from its result.

### P0 acceptance in the disposable lab

Use the private staged inventory and the published save audit above. Point
`E2_PRIVATE` at the rehearsal root. Keep the original world read-only.

```sh
./forge lab full
./forge lab p0
./forge lab p0 forestry actuallyadditions --run
./forge lab interact harvestcraft actuallyadditions
./forge lab p0 --run --publish
./forge query references --priority P0 --compact
./forge inspect e2:mekanism
```

The full scan records placement coverage. The P0 plan reads those results,
lists each audited source and gives focused rerun commands. A run places and
breaks one high-demand block item per matching namespace, checks registered
light sources for emission, falloff and removal, cycles doors and hatches via
redstone and player input, and harvests supported crops. The survival probe
disables random ticks, checks that age six yields nothing, sets age seven,
checks for one expected item and an age-zero reset, then checks for duplicate
yield. Natural growth and original drop balance still need separate checks.

Only an unfiltered run can publish. The local receipt in
`.forge-workspace/e2-p0-results.json` records aggregate results, time and
fixture digest. The E2 index joins it by source JAR hash and audit generation.
Rerun after changing fixtures or runtime code. Open
`/#area=stack&sub=e2index&e2priority=P0` or inspect `port.lab` for details.
Sources without matching blocks need separate service, native or client
evidence. The CTM and CraftTweaker counts in `port.scope` measure source
declarations. Neither a count nor passing probes grants parity or approval.
