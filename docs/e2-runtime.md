# Content Forge E2 lab on Minecraft 1.20.4

This is a local Fabric adaptation of the Enigmatica 2 design brief. The original 1.12.2 pack is reference material. The full lab uses the core asset tree, eight Forge-named tech modules, Ashen Winter, The Lantern Road, Seven Kettles and Veilstone. Fabric API and GeckoLib bring the paired JAR count to 14.

## Start an isolated world

This checkout needs the configured Minosoft sibling with the Fabric lab reader, Java 21 for Minecraft, the Minosoft Java toolchain, cached Gradle dependencies, generated resources and four existing adventure module artifacts. The bootstrap reuses the already configured 1.20.4 Fabric Loader 0.15.11 installation under work/seven-kettles-creative, its accepted EULA, Fabric API 0.97.3 and GeckoLib 4.4.4. It leaves that world alone. The local packwiz URLs use the Minosoft cache only.

Run from Content Forge. Stop this lab before changing its files. Wait for server startup before invoking the second group.

```sh
npm run e2 -- build
npm run e2 -- prepare
npm run e2 -- compose
npm run e2 -- pair
npm run e2 -- resolve
npm run e2 -- server
```

In a second terminal run

```sh
npm run e2 -- probe
npm run e2 -- client
```

The first launch creates a creative, peaceful, offline world on loopback port 25679. Keep it private. The random RCON secret stays in the ignored server directory. The tech-only profile uses ports 25681 and 25682, a separate world and the same composed resource stack. Append `--tech` to each command for that profile. Use `--staging` for an isolated full-stack world on ports 25683 and 25684 when the primary server must stay running. Prepare, compose and boot the same profile before probing it. Only one Minosoft client should run at a time.

## Verify the game

```sh
npm run e2 -- status
# Once per empty world, with a connected client near spawn
npm run e2 -- gallery
# Repeat any time the gallery chunks are loaded
npm run e2 -- check-gallery
node --test tests/e2-runtime.test.mjs
```

The gallery occupies the sky above spawn between X/Z −25 and 25 at Y 259–269. The builder checks for empty space and creates a lit display surrounded by eight structure templates. Visit with the Minecraft command `/tp @s 0.5 260 10.5 180 -2` as an operator. The checker reads the Minosoft block volume and asks Minecraft to verify each identifier and its reported properties. Inspect work/e2-1204/gallery.json for coordinates and the state of each sample.

The lab checks the paired server and cache files against their SHA-256 inventory. The unification module exports registry.json on server startup only when CONTENT_FORGE_REGISTRY_EXPORT is set. Minosoft preloads this local file before model baking for the exact opted-in loopback address, validates custom raw IDs during Fabric synchronization and checks the state offsets. A profile comparison alone cannot establish that the client rendered the blocks.

Stop this lab with

```sh
(cd ../Minosoft && ./play.sh stop client --trajectory forge-e2-1204)
node scripts/runtimes.mjs stop-server --id work:e2-1204
```

## Evidence and open work

The foundry staging server exported 180 custom blocks, 1,083 states, 285 items, 23 entity types and 232 recipes. The earlier Minosoft gallery pass matched 72 tech display positions after reconnect. The current 141 tech recipes reach every tech output when vanilla inputs are assumed available. The 35 starter recipes are provisional crafting routes while machine processing is under development.

The Minosoft adapter supplies generic block, item and entity representations. A registry match does not establish interactive machines, entity animation, collision parity, inventory behavior or survival balance. Check model warnings, lighting and shaders separately. The gallery is staged consumer evidence (T6). Human release approval remains separate.

## Artemis survival recovery

Run `npm run e2 -- recovery` for the current goal and the next unverified step. The existing gallery exercises a fresh world. Recovery requires a returning player to continue in the existing world after a save and restart.

Keep host details, source locations, raw inventories, logs, credentials, player identifiers, configs, backups and worlds in private operator storage outside the checkout. Supply locations at execution time. Record only the method, aggregate findings and outstanding decisions here.

1. **Preserve the source.** Confirm the server is stopped or use a consistent storage snapshot. Retain the original and a separate immutable restore point. Verify a private copy against the snapshot. Include mod-specific data stored outside the save, dimension directories at every depth, scripts and server configuration. Review configuration differences before changing defaults.
2. **Port behavior to the new runtime.** Use Minecraft 1.20.4 Fabric and Minosoft. Treat the old save and mod metadata as read-only migration inputs. Do not boot the old server or put its JARs on the new classpath. Prefer maintained compatible dependencies where available. Track licenses and pin versions before porting source. Verify event delivery and save persistence for each adapted feature.
3. **Plan conversion from persisted data.** Inventory actual saved IDs, metadata and mod-specific NBT on a private clone. Classify each as preserved, transformed or unresolved. Keep unresolved records recoverable and stop on silent substitution, missing dimensions or unexpected inventory loss. Never point the 1.20.4 server at the original save.
4. **Prove continuity.** Join a separately converted world with Minosoft. Compare representative builds and player state, craft and store an item, travel between dimensions, save, restart and rejoin. Rehearse restoring the last verified copy before any production cutover.

### Read-only preflight

On the storage host, run `python3 - "$WORLD_ROOT" < scripts/e2-world-audit.py` with the script supplied over standard input. It emits aggregate counts and exits nonzero on detected container errors. It checks Anvil allocation and compression, plus compressed level and player metadata envelopes. A pass leaves NBT semantics, mod registry availability, backup integrity and actual restart unverified. Use the scan on a consistent snapshot for acceptance.

The initial read-only scan found 327,001 readable compressed chunks across 654 regions in nine region trees. The level and 28 player save envelopes passed. The reference comparison matched 239 top-level mod JARs and 38 scripts. Of 132 changed client configurations, four still differed after simple comment and whitespace normalization. Review those differences and the 62 server-only configuration files on the private clone.


The source gate passed on a stopped world. The private archive matched the source, the extracted clone matched the archive and SHA-256 verification passed. The archive and digest are immutable on the same storage host. This gives a local restore point only. The legacy runtime was never launched.

## Porting mods to Fabric

Run `npm run e2 -- events` to inspect the reference cache offline. The scan counts distinct JARs whose subscriber classes mention each Forge event. It never loads those classes. A reference can occur outside a callback, so treat these counts as prioritization evidence. The first scan found 213 subscriber references among 239 JARs, including 120 references to typed registration.

The unification module owns a small Forge-style Java API for **recompiled source ports**. Declare a dependency on `forge_unification` and a Fabric entrypoint named `content-forge:ports` implementing `forge.unification.PortInitializer`. Its `subscribe` method receives the shared event bus before the block and item registration phases. Register a public subscriber instance for instance handlers or a class for static handlers. Use public void methods with one event argument. For example, a port can register its items with this handler.

```java
@SubscribeEvent
public void items(RegistryEvent.Register<Item> event) {
    Registry.register(event.getRegistry(), new Identifier("example", "wrench"),
        new Item(new Item.Settings()));
}
```

Use the 1.20.4 types, under their Mojang names, and modern Fabric dependencies in the port. The adapter dispatches block registration before item registration, server tick start/end, login/logout and cancellable player block breaks. Handlers run synchronously in priority order. An observer can opt into canceled events with `receiveCanceled = true`. Registration changes apply to subsequent posts. Raw typed registry handlers are rejected to prevent cross-registration.

The lab registry export uses the first end-of-tick event. Switching the unification module to typed registration preserved the previous server export on both the eight-module and twelve-module labs. Direct dispatch tests cover cancellation, ordering, typed listeners, unregistering during delivery and exception handling. The full lab also passed live join, disconnect and break checks with a Minosoft client. Legacy binary loading, client rendering hooks, automatic subscriber discovery, capabilities, network payloads and save conversion remain outside this API.

### NeoForge source ports

The Fabric runtime embeds the NeoForged bus 7.2.0 and TypeTools 0.6.3 as nested libraries. A first build needs the configured Gradle repositories to populate the offline cache. The Fabric loader remains the only loader. Do not add a NeoForge distribution or unmodified NeoForge mods to this classpath.

A recompiled port declares a Fabric entrypoint named `content-forge:neoports` implementing `forge.unification.NeoPortInitializer`. The port receives its own lifecycle bus in `subscribe`. Register a listener for `net.neoforged.neoforge.registries.RegisterEvent` on that bus. Use the global `net.neoforged.neoforge.common.NeoForge.EVENT_BUS` for gameplay callbacks. The adapter provides server tick phases, player joins and departures, and cancellable player block breaks. A cancellation by either route prevents the break. For observers of canceled events, use the tested explicit overload `addListener(priority, true, eventClass, observer)`. An annotation-only observer missed canceled events in the 7.2.0 test.

The unification module registers blocks using the Forge-style typed handler and items through the NeoForge helper. Both use 1.20.4 types, under their Mojang names. The supported surface is intentionally small. Deferred registers, automatic discovery, loaders, client hooks, capabilities and networking need separate porting. A successful registration does not establish machine or storage compatibility.

After building, run `npm run e2 -- verify-ports` against an existing lab baseline. It boots current artifacts in a temporary, loopback-only world, waits for the registry export, compares it with the paired baseline and stops the disposable server. It leaves the current lab profile and world alone. Use `--tech` for the tech baseline.

### Live event checks

With the gallery loaded and only the test player connected in creative mode, run
`npm run e2 -- verify-events --player="$LAB_PLAYER"`. This temporarily moves that player to the gallery, clears overlays and injects three balanced left clicks through the selected Minosoft client. Keep the client idle during the test. The command checks both event traces, the server block and the client block for each attempt. First Forge cancels, then NeoForge cancels independently, then both permit the break. Cleanup removes the test tags and temporary block and restores the starting pose.

The probe listener is enabled only with CONTENT_FORGE_PORT_TRACE, set by the lab launcher. The trace records event names without player or world identifiers. Run the command again after a clean restart to verify both routes and the gallery. A pass verifies the staged interaction, leaving machine-specific state migration and survival qualification open.

### Evaluate upstream candidates

Check a release's exact game and loader pair before considering its code or assets. Record licensing and dependency requirements separately. No upstream code or assets were imported for the event bridge.

- [Biomes O' Plenty 19.0.0.90](https://modrinth.com/mod/biomes-o-plenty/version/TCPjNaJ0) is a Fabric 1.20.4 beta candidate with GlitchCore, TerraBlender and Fabric API dependencies. Check saved biome ID translation and new chunk boundaries before enabling generation.
- The [Applied Energistics 2 release list](https://api.modrinth.com/v2/project/ae2/version?game_versions=%5B%221.20.4%22%5D) and [Mekanism release list](https://api.modrinth.com/v2/project/mekanism/version?game_versions=%5B%221.20.4%22%5D) returned NeoForge builds only for 1.20.4 during this check. Evaluate a source port or an adapter with inventory and energy round-trip tests.

### Inspect a private restoration

Run the following commands in the private operator environment using a verified uncompressed tar and a stopped clone. Supply paths in the environment. The comparison covers occupied chunk slots and selected mod data. The demand scan uses Python and NumPy to count non-air blocks by namespace, combining low IDs, extended ID nibbles and metadata. Both emit aggregate reports only.

```sh
python3 scripts/e2-restore-check.py "$SNAPSHOT" "$CLONE"
python3 scripts/e2-save-demand.py "$CLONE/world"
```

The initial comparison found zero missing or added chunk slots and zero file differences in the selected groups, including player data, quests, AE2 storage and colonies. These checks do not establish semantic equivalence after conversion.


The private scan decoded all 327,001 chunks and found 4,647 occupied non-air combinations of block ID and metadata across 82 namespaces. This count supersedes the first scan, which missed the Add2 high nibble used by NotEnoughIDs. All block IDs resolved in the source registry. No target mapping is implied. Prioritize Chisel, Twilight Forest and Biomes O’ Plenty for terrain fidelity. Prioritize Forestry, Twilight Forest and Mekanism for block entity coverage. Preserve storage data independently of placement frequency.

### Rehearse a private survival login

Set `E2_PRIVATE` to a fresh absolute directory outside the checkout with mode 0700. Put a verified stopped copy under its `source/world` directory. Keep the source, generated world, operator credentials, logs and captures private. Never start the old server or target the original save. Use the same configured Fabric seed and toolchain as the other labs.

```sh
node scripts/e2-runtime.mjs build
for action in prepare compose pair resolve; do
    node scripts/e2-runtime.mjs "$action" --restored || exit 1
done
uv run --locked python scripts/e2-convert.py --preview
node scripts/e2-runtime.mjs upgrade --restored
node scripts/e2-runtime.mjs server --restored
```

Use a separate terminal with the same environment once the server is ready. The offline survival preview is restricted to loopback on port 25685. The client runs in the foreground.

```sh
node scripts/e2-runtime.mjs client --restored
```

From another terminal, run `node scripts/e2-runtime.mjs check-restored --restored` near spawn before editing the world. It compares the planned block IDs in nearby chunks with both RCON and Minosoft. It fails when no replacement mod blocks are nearby. A discrepancy after gameplay may be an intentional edit. Disconnect the client before running `node scripts/e2-runtime.mjs save-stop --restored`. The server flushes its disposable copy and the launcher discards that copy after exit. No player progress, block edits or other gameplay changes carry into the next run.

Each restored launch copies the server inputs and converted world into a unique private session directory. Filesystems with copy-on-write support can share unchanged data. Keep the original snapshot and the converted baseline outside all session directories. A forced process termination may leave a private session directory behind. It is never reused. Previously played worlds with a session lock or backup level file require a fresh conversion. Capture live evidence before stopping. Offline audits describe the converted baseline only.

### Verify a full migration

The preview requires a fresh destination. For a faster Overworld rehearsal use `--spawn-only` with `--preview` and skip the offline upgrade and full migration checks. Keep the original snapshot immutable and use a new private directory for retries.

The full preview covers nine dimension trees. The six extra dimensions use a private datapack that generates air outside historical terrain. Before first launch, `upgrade --restored` applies Minecraft's chunk data fixer through version 1493 and removes the obsolete structure-update flag in those dimensions. Without this step the server can discard saved terrain during load. Minecraft completes the upgrade on demand. Vanilla dimensions use normal generation outside the save. Private chunk plans reserve structure voids for replacement blocks. The gallery and machine fixtures are disabled here.

Run `node scripts/e2-runtime.mjs check-migrations --restored` before gameplay changes storage balances. It checks region coverage, staged profiles, quest history, drive balances, claims and custom dimension availability. With the server stopped, `uv run --locked python scripts/e2-convert.py --audit-coverage` checks original occupied region slots and staged player records. Slot coverage alone cannot detect regenerated terrain. Sample real terrain and check placements on both sides of a restart.

The rehearsal covered 327,001 chunks across 654 regions. Server checks matched 4,941 planned replacements and 51 filled tanks, including their medium, amount and capacity. The preview preserves some blocks as visual substitutes. Unsupported spawns are disabled. Original block entities, inventories and network configuration stay in private archives. Drive inspection and limited withdrawal of ordinary untagged items do not establish network parity. Recovered chunk claims restrict direct player actions only. Quest completions appear as historical advancements without replaying rewards. Jetpacks keep hydrogen where supported and lose legacy armor attributes.

### Architectural fidelity

A magenta terracotta cube may be a deliberate conversion marker. Check the source registry, original metadata and archived shape at the same coordinate before investigating missing client meshes. A client can faithfully draw a lossy conversion.

The converter preserves Structurize shingle facing and stair half with brick stairs and substitutes brick slabs for shingle slabs. Chisel marble columns use quartz pillars. ArchitectureCraft shapes use archived base materials, turns and mounting sides where supported. These are visual substitutes. Glass stairs become full glass blocks, railings use fences or walls, and detailed arches, ornamentation, timber joints and Chisel clay patterns still need authored models or textures. Retain the original records for future passes. Inspect new conversions in a disposable session. Running worlds do not change when the converter changes.

### Stage distinct building materials

For a fresh full rehearsal, run the build, prepare, compose, pair and resolve steps above. Replace the conversion and launch steps with the commands below. Keep the legacy archive directory and all generated files in private storage outside the checkout. The indexer reads resource names and hashes from the selected JARs, including nested Structurize archives. It never runs their classes or exports textures.

```sh
umask 077
uv run --locked python scripts/e2-materials.py index "$LEGACY_MODS" > "$E2_PRIVATE/archive-index.json"
uv run --locked python scripts/e2-convert.py --preview --materials --workers 4
uv run --locked python scripts/e2-materials.py build
node scripts/e2-runtime.mjs upgrade --restored
node scripts/e2-runtime.mjs server --restored
```

The private overlay keeps distinct metadata IDs for selected Chisel building blocks and a separate stair block per supported Structurize timber. The archive match is at blockstate family level. The procedural textures are original previews. Exact patterns, connected textures, animation and behavior are outside this pass. The private `material-pack/materials.json` records source families and original placement counts, with `sheet.png` arranged in sorted target ID order.

The server registers this palette only in an opted-in private world. The registry export includes generic, stair or slab geometry for the local Minosoft bridge. Run `node scripts/e2-runtime.mjs probe --restored` to compare the manifest, items, models and variants against the exported states. Start a new client with `node scripts/e2-runtime.mjs client --restored` to compose the overlay. The existing live client cannot acquire new registry IDs through a texture refresh. Use `check-restored --restored` and the Minosoft content audit to verify the new session before making visual judgments.

### Recover remaining modded block states

For a full private rehearsal use `--complete-blocks` in place of `--materials` above. Build the material pack before the offline upgrade. The converter retains the numeric state for each additional cell and the upgrader inserts its stable registered ID into the flattened palette across all dimensions. Keep the registry, world, traits and resource pack together. The 1.20.4 loopback client and launch preflight allow up to 8,192 entries per registry, 16,384 block states and a 4 MiB client registry. Use a paired Minosoft build with screen geometry support for connected lattice and iron panes.

Before launching the server, run `uv run --locked python scripts/e2-block-check.py`. It checks recovered cell positions, state counts and any magenta terracotta against the original world. The optional `E2_BLOCK_SAMPLES=1` writes one private coordinate per state per dimension to a new file. After joining, `check-restored --restored` compares one representative of each extra ID per nearby Overworld chunk with the server and client alongside the existing replacement plans.

The new surfaces are procedural interpretations of saved IDs and metadata. Fixed stairs retain direction and half, single slabs retain height, and plants and liquids allow movement. Specialized native replacements take precedence. ArchitectureCraft plans group by shape, turn, support side and material family. Symmetric parts share rotations. Timber frames and shingle slabs keep their saved metadata. The procedural models approximate curved parts with boxes, and collision is simplified for decorative pieces. Exact source materials and auxiliary tile data remain in private storage. Connected geometry, liquid physics, machine behavior and tile entity contents require independent verification. The offline palette check cannot establish rendering quality or human approval.

### Cyclic machines

`forge_utilities` contains fourteen working blocks ported from Cyclic: fan, harvester, auto crafter, fluid storage tank, trash void, ender bookshelf and library, powered diamond anvil, melter, imbue station, hydrator, stone workbench, block placer and dice. A conversion replaces every saved one and keeps its direction, settings, energy, fluid, enchantments and goods. The server upgrades old item stacks when it restores the block. A stack whose item does not exist here stays in the private archive, and the server log counts it.

The harvester, auto crafter, powered diamond anvil and hydrator need energy. They draw it from a flux cell next to them or at the end of a straight copper flux cable. One charge gives 100 units. A fan and an imbue station need a redstone signal. The melter needs lava beside it and pours into a tank placed below it.

Screens use the vanilla container and crafting layouts, so the client needs no new code. Settings are items to click. Tanks hold every recovered fluid by name, but only water, lava and milk fit a bucket.

Run the in-game tests on a server without a window:

```sh
gradlew -p packs/forge-utilities build runGametest
```

`packs/forge-utilities/tools/cyclic.py` imports the art from a checkout of Cyclic's `trunk/1.12` branch and writes the states, recipes and drops. Cyclic is MIT licensed. The notice ships in the module.

### BiblioCraft and Rustic previews

The complete overlay includes original furniture, lights, racks, pottery, timber and garden assets. The material build reads saved tile angles and bookcase occupancy from the private archive. Chunk loading applies these visual properties only to registered furniture. The generated furnishing rows contain coordinates, a turn and a boolean. The occupied model uses decorative books and conveys no inventory contents. Rustic chairs and cabinets use approximate metadata rotations. Decorative collision, seat interaction, signs, paintings, container access and brewing behavior remain separate work.

Build the paired mod before preparing a fresh rehearsal. An older running client and server cannot adopt the additional state properties through a resource reload. Run the restored registry probe after launch to validate variants and referenced furniture textures.

### Private original resources and connected ironwork

For a new restored rehearsal, place one matching Rustic 1.1.7 archive in the private workspace's `jars` directory. Use `uv run --locked python scripts/e2-materials.py build --originals` before preparing a fresh paired profile. The default build still creates procedural previews. Both modes require a new material-pack destination. Keep archives, imported models and texture bytes outside the checkout and release pipeline.

The optional adapter reads static model parents, saved metadata and texture references. It preserves supported PNG bytes, translates vanilla resource names and records the source archive hash and selector in each imported entry in `materials.json`. Berry bushes use a deterministic overlay. Unsupported multipart and dynamic renderers keep their procedural previews. The adapter never loads old Java classes. Runtime behavior requires separate implementation and saved-state testing.

GardenStuff lattice and Chisel iron panes use four connection bits in clockwise order from north. The server resolves adjacent edges as chunks load. Their state counts require a paired server and client restart. Tool tables, metal decorations and candles are visual previews. Candle flames and lanterns currently assume a lit fixture.

### Visual coverage and interactive crops

The private `--originals` build also recognizes optional jars named `bop.jar`, `ActuallyAdditions.jar`, `animania.jar`, `Harvest-zg.jar`, `Cyclic.jar` and `Chisel-MC1.12.2-1.0.2.45.jar`. Verify supplied versions against the saved mod list. Treat differing builds as provisional. The adapter records a digest per imported block. It maps the supported static models, wood variants, carpet and crop textures. Custom renderers and connected textures can still differ. Rebuild the paired server and client whenever registry properties change.

Run `uv run --locked python scripts/e2-materials.py sweep` to rank the converted legacy block variants by remaining generic panel count per mod. This is a resource coverage report. It excludes entity rendering and native replacements. A resource match alone cannot establish behavior.

Right-click ripe adapted crops and tree fruit to collect produce and reset growth. The replacement uses simplified light-dependent growth. Machine GUIs, garden loot tables, nutrition and recipes still require separate ports. The connected AE2 preview derives arms from nearby cable buses and supported network nodes. Multipart devices and channel simulation remain separate work.

### Audit individual profiles privately

Place optional account caches alongside the private source world. Extract only `UUID of player NAME is UUID` entries into `login-evidence.txt` in the private root, one per line. Run `uv run --locked python scripts/e2-convert.py --audit-profiles`. The command writes an index and owner-only JSON records under `profile-audit` in that root. Each UUID retains observed aliases and sources, original save checksum, level, position, inventory slot dispositions, historical quest claims, team and protected chunk count. Staged item IDs precede vanilla flattening. Imported slots may lose metadata. Keep these records and all identity mappings outside source control.

Names alone never grant access. The converter stages original authenticated UUIDs. A loopback offline account has a separate UUID. Verify ownership before staging a separate offline copy of an individual profile in the converted baseline before its first launch. Preserve the original UUID records. Never expose this preview as a public server.

## Ore processing in the 1.20.4 lab

The machinery module now runs the flux cell and crusher on the server. These are original starter machines. They do not read legacy machine inventories or implement a general energy API.

1. Place a **flux cell** beside a **crusher**, or link them with one to eight copper flux cables. The grid follows corners, branches and vertical runs through loaded chunks and draws from the nearest available cell.
2. Use coal or charcoal on the cell and raw iron or raw copper on the crusher. One click inserts one item. A hopper can feed either block from above.
3. Each ore takes 80 powered server ticks and makes two matching dust. One fuel item supplies 320 ticks. These are provisional balance values. Output that cannot fit two matching dust pauses the cycle without consuming energy.
4. Use an empty hand to collect dust, or put a hopper directly underneath the crusher. Sneak with an empty hand to retrieve unprocessed ore. Using an empty hand on the cell retrieves unused fuel. Breaking a machine drops its inventory and discards its remaining charge or progress.

Run `npm run e2 -- verify-machines` after building the JARs. Append `--tech` to select the eight-module registry baseline. This creates a disposable loopback server and a new world, checks the exported registry, starts a partial iron cycle, disconnects the cable, saves, stops and starts again. It checks saved charge, fuel and partial work before reconnecting power. The final checks use vanilla hoppers to feed copper, reject stone, drain the iron output and collect copper dust. The original lab and the private recovery copy stay untouched.

### Tech lab demonstration

In a new, empty tech lab, `npm run e2 -- machine-bench --tech` places the demonstration once. It requires a clear area and no connected players. In the existing tech lab, the bench is already built. The operator viewing command is `/tp @s 47.5 260 73.5 180 0`. Feed ore through the upper chest. The lower chest collects the processed dust.

Run `npm run e2 -- check-machine-bench --tech` to verify the initial result before changing the bench. It checks for four iron dust, two copper dust, 80 remaining energy and one spare charcoal. Both commands temporarily load the two chunks spanning the bench and release only the loads they added.

### Item routing

Place an ME controller and put a barrel on top. Run Fluix glass cables horizontally from any side of the controller. Put a crusher immediately below a cable and an overflow barrel below a more distant cable. Use a barrel for overflow because a solid cable can obstruct a chest lid. Re-place controllers from older builds once to start scheduling transfers.

Every eight game ticks the controller tries to move one item from the bottom of the source into the top of the nearest accepting inventory. A redstone signal pauses the controller. Each search visits up to 64 loaded cable blocks, follows branches and ignores loops. A blocked transfer leaves the item at the source. There is no in-flight inventory to recover.

The disposable `verify-machines` check fills the last copper slot in a crusher, saves with the route blocked, restarts, verifies a redstone pause and sends the remaining copper and stone to overflow. Look for `cableTransfer: true` in the result. This is server evidence. A Minosoft player still needs to verify placement and inventory interaction.

### Powered travel

| Item | Crafting grid, top row first | Use |
| --- | --- | --- |
| Jetpack | Iron ingots in both corners, copper ingots around a furnace in the middle row, blast furnaces in both bottom corners | Charge from hydrogen or carry coal or charcoal in the offhand. Use to equip in the chest slot. Hold Sneak to rise. Release to coast. Each fuel item supplies 200 thrust ticks. Remaining fuel stays on the pack. |
| Teleportation wand | Eye of ender at top right, gold ingot in the center, amethyst shard at bottom left | Aim at a solid floor with two air blocks above it. Restored worlds use a 30-block range and four XP points in survival. The standard lab uses 32 blocks and one ender pearl. Cooldown is two seconds. |

An equipped jetpack displays a private fuel gauge with remaining thrust time. Minosoft draws its own display in the bottom right corner and switches hover mode with H; other clients see a boss bar. Run `/hover` to switch hover mode on or off for that pack. Hold Sneak to climb and release it to hover. Hover consumes one fuel tick per airborne tick and stops burning on landing. Switch hover off to descend. Thrust consumes fuel even in creative mode. Disable creative flight first. Normal gravity and fall damage resume when thrust stops. The wand stays in the current dimension, follows the player's sight line, and rejects unloaded terrain, occupied landings, fluids and magma blocks.

For a disposable server check, use the updated tech profile after a fresh build, prepare and server boot. To test all twelve modules, replace `--tech` with `--staging` after booting the staging profile. The optional protocol client lives in the ignored lab directory.

```sh
npm install --prefix work/e2-1204-tech/travel-check --ignore-scripts --no-audit --no-fund minecraft-protocol@1.68.0
npm run e2 -- verify-machines --tech --travel
```

This tests server behavior through a protocol client. The separate Minosoft acceptance pass covers equip, thrust and release, inventory display, aiming, teleportation and cooldown feedback. Rebuild and refresh the paired profile before joining with new registry entries.

### Recovered doors

The private original-art build reads the Forestry and MalisisDoors archives in the private jars directory. The server pairs saved upper and lower metadata before sending the chunk. Use either half to toggle the door. Iron, wooden and shoji sliding panels retract to a narrow jamb. A right-click on a trapdoor toggles the hatch. The server and Minosoft must use the matching registry and resource pack.

Single-anchor high-tech, forcefield and large doors use a two-block interaction where the upper space is empty. Wide multiblock motion, custom animation and proximity controllers remain incomplete. The adapter preserves occupied cells above the anchor.

### Liquids and gases

Craft the Forge Machinery tanks and lines in the normal crafting grid. Use a tank with an empty hand to see its contents in the action bar. Each tank holds up to 16,000 mB of one substance. A redstone signal makes it export every ten ticks. Leave receiving tanks unpowered.

| Network | Tank | Line | Contents |
| --- | --- | --- | --- |
| Blue | Liquid Tank | Mechanical Pipe | Water, lava, molten iron or molten copper |
| Amber | Gas Tank | Pressurized Tube | Hydrogen or oxygen |

Use a water or lava bucket on a liquid tank to add 1,000 mB, or use an empty bucket to take that much out. Connect the source to a second tank directly or through the matching line. Each search visits up to 64 connected line blocks per starting face in loaded chunks. Transfers move up to 1,000 mB at a time. Metal moves in whole ingots. A full or incompatible tank cannot receive. Tank drops carry the stored type and volume.

**Electrolysis** needs a powered water source and two gas outlets. In this top view the separator faces north and a fueled flux cell sits underneath it.

```text
                      North
                        ↑
Hydrogen tank ─ tube ─ separator ─ tube ─ Oxygen tank
                        │
                  mechanical pipe
                        │
                water tank + lever
```

Turn on the lever. Each cycle spends one flux charge and 100 mB of water to produce 200 mB of hydrogen on the separator's left and 100 mB of oxygen on its right, relative to its facing. If either outlet is blocked the entire cycle waits. These are gameplay units.

**Hydrogen power** uses two separate gas lines. Put a Hydrogen Generator on top of a Flux Cell. Run a pressurized tube from a redstone-powered hydrogen tank to one face and a separate tube from an unpowered oxygen tank to another. Tanks can also touch the generator directly. A cycle converts 400 mB of hydrogen and 200 mB of oxygen into one charge. Making that gas requires two charges. A full or missing cell or insufficient oxygen stops the cycle without consuming gas.

**Jetpack refueling** works with a jetpack in hand. Use it on a hydrogen tank before equipping it. Every 10 mB adds one thrust tick, up to 200 ticks. Topping off a partly used pack draws only the difference. A full pack draws nothing. Stored fuel is spent before offhand coal or charcoal.

**Melting and casting** use the powered alloy smelter. Place a liquid tank directly in front of the smelter or run a mechanical pipe from that face. Use an iron or copper ingot on the smelter. One charge produces 144 mB of the corresponding molten metal. Sneak with empty hands and use the tank to cast one ingot.

Run `npm run e2 -- verify-machines --staging` for the two-boot liquid and gas test. Add `--travel` with the optional protocol client above to check bucket exchange, powered melting, mixed-metal rejection and casting. These tests use a disposable world. Minosoft visual acceptance is separate.

### Seared multiblock foundry

The layout follows the pack's `forge_smeltery:foundry_kiln` structure. Build a solid 5×5 seared brick base and three perimeter layers. Keep the 3×3 interior open through all three layers. From the front, replace bricks as shown. Face the controller, drains and faucets outwards.

```text
Top wall       brick   brick    brick       brick   brick
Middle wall    brick   drain    brick       drain   brick
Bottom wall    brick   tank     controller  tank    brick
Base           brick   brick    brick       brick   brick
```

1. Mount a seared faucet on the outside of each drain. Place a casting table underneath one faucet and a casting basin underneath the other.
2. Use a lava bucket on the controller to fill a side tank. Each tank holds four buckets. An empty bucket retrieves a full bucket when available.
3. Use raw iron or raw copper on the controller. Each piece consumes 100 mB of lava and yields two ingots of molten metal. Use an empty hand to check the stored amount. The controller holds 36 ingots of a single metal. Drain it before switching metals.
4. Use a faucet above a table with a reusable gold ingot cast to collect one ingot. Use the basin faucet empty-handed to collect a storage block for nine ingots. Output goes directly to the player.

The controller checks the shell on every melt and pour. Breaking the shell pauses both operations. The melt and lava persist across restarts. This first version uses manual inputs and outputs. It does not support alloy mixing or pipe connections to the seared multiblock.

The `verify-machines --staging --travel` probe places the actual foundry template in a disposable world. It tests a dry tank, a missing brick, a mixed ore, a restart with ten ingots in the controller and pours from both faucets. The same run checks hydrogen thrust, missing oxygen and generator backpressure.

### Private port audit and Overworld overview

Run the audit in an owner-only rehearsal workspace after conversion, pack generation and the local Enigmatica reference index. It reads the original profiles, staged profile slots, material manifest, paired artifact list and verified local JARs. The class scan looks for references without loading or executing legacy code. An installed target or an archive-derived texture alone cannot establish runtime parity.

```sh
uv run --locked python scripts/e2-save-demand.py "$E2_PRIVATE/source/world" > "$E2_PRIVATE/demand.json"
uv run --locked python scripts/e2-port-audit.py
uv run --locked python scripts/e2-atlas.py
```

Keep the generated JSON and CSV files outside the checkout. The audit lists each reference JAR separately, including duplicate metadata IDs. It records unresolved namespace ownership explicitly. P0 covers known regressions, missing player stacks and at least 1,000 saved tile entities. P1 includes other saved content, scripts, required providers and core plugins. P2 covers the remaining reference set. Proposed routes are for planning. The atlas contains shaded biome and height tiles for generated Overworld chunks at two blocks per pixel. It does not track player exploration.

For a stopped private server, use `prepare --restored --jei` with the supported Fabric JEI 17.3.1.5 artifact installed in the consumer server mods folder. Run `pair` and `resolve` with `--restored` before starting both processes. Verify the recipe viewer hook and exercise search and usage in the inventory. The legacy JEI plugin set needs separate testing.

The private Chisel adapter resolves the registered page, metadata and named texture for the indexed 1.12.2 build. Static appearances still need neighbor-aware CTM and animation review. Full player conversions retain plain Chisel block stacks when the exact target already exists in the recovered registry. Previously staged profiles keep their original conversion until rebuilt.

See the [source fidelity plan and parallel work queue](e2-port-plan.md) for adapter ownership, evidence and handoff requirements.

### Private block adapters

The restored stack targets Fabric 1.20.4. Set `E2_PRIVATE` to a fresh owner-only
directory outside the checkout and `mods` to the original client pack's mods
directory. Stage before full conversion. Keep both directories out of Git.

```sh
umask 077
uv run --locked python scripts/e2-adapters.py stage "$mods"
uv run --locked python scripts/e2-materials.py index "$mods" > "$E2_PRIVATE/archive-index.json"
uv run --locked python scripts/e2-player-items.py stage "$mods" --archives
```

Staging matches archives by SHA-256, including Structurize inside MineColonies.
It refuses to replace an existing `jars` directory or publish a partial set.
Index the original directory so compatibility aliases do not duplicate entries.
The player stage includes inert carriers for unsupported items. Some containers
allow read-only inspection subject to ownership checks. Keep the original save
for features that have no runtime port.

After full conversion, run
`uv run --locked python scripts/e2-materials.py build --originals` before upgrading
the unplayed copy. The local effects overlay requires a verified 1.20.4 cache.
Rebuild both sides when changing block state properties.

Read the private `material-pack/ports.json` alongside `materials.json`. A matched
archive identifies a version. Family counts measure adapted IDs and placements.
Neither establishes gameplay parity. Missing archives leave the existing fallback
in place. Rehearse using a fresh disposable copy after changing the registry.

| System | Check in the game | Remaining limitations |
| --- | --- | --- |
| AE2 | Follow all six cable arms over a chunk edge and check colour boundaries | Mounted devices, channel indicators and powered crafting |
| Forge Machinery | Check copper elbows and branches, then liquid and gas connections separately | The power search is limited to eight cables |
| OpenBlocks | Check XP tank levels after reload and try elevator travel | Read-only fluid volumes, connected faces and donation station art |
| BiblioCraft | Compare filled and empty bookcases and shelf boards | Per-slot contents and custom wood |
| Ender IO | Inspect fused glass and powered lamp lenses | Connected edges, mounting directions and live power |
| Thaumcraft | Compare log axes, ores and crystal sizes | Approximated shard shapes and tint, no growth simulation |
| Extra Utilities 2 | Compare plant stages and both glass borders | Static glass perimeters and crop visuals |
| IC2 | Compare wet resin holes on all four sides | Tapping and machine internals |
| Industrial Foregoing | Check machine faces, solid extractors and tinted sewage | Active processing and fluid flow |
| Thermal Dynamics | Check saved duct arms across chunk boundaries | Routing, attachments and in-flight stacks |
| ArchitectureCraft | Compare roof base materials and orientations | Approximate profiles and no secondary material |
| Tinkers and Construct’s Armory | Compare saved stats, mining speed and breakage | Special modifiers, area mining, repair and armor visuals |
| Immersive Engineering | Inspect all 21 cells of a north-facing water wheel, post arms, cloche segments and fluid pipe links | Static poses, no crop render, no transfer, simplified pipe fittings |
| Quark | Check adjoining chests for continuous wood and a centered latch | Closed models only, no new container behavior |
| Mekanism Generators | Compare heat, solar, gas, bio, advanced solar and wind equipment | Fixed pose, inactive atlas, shorter tall models in vanilla fallback |
| Embers | Check item pipe links and blocked faces against the saved side flags | Static links without endpoint collars or routing |

Device models use the existing bounded integer `part` property. The compiler
writes per-chunk indices from saved offsets, connection flags and wood types.
Keep the client registry, server module and generated models together. A changed
part count requires a fresh server export and a new client registry.

The Minosoft renderer reads `minosoft:quads` for native angles and atlas UVs.
The multipart Immersive Engineering models require this extension. Generator
models also include a bounded vanilla element fallback. A geometry check cannot
establish working generation, rotation or transport.

### BiblioCraft furniture checks

Rebuild the paired registry and material pack together. The source OBJ converter
uses Minosoft native faces for the furniture meshes. Inspect chair backs, connected
table legs, light mounts and display case orientation in a disposable world.
Plate, label, tool rack and disc rack geometry uses the original turn property.
Case and light mounts use three mounting positions and four turns. A custom wood
case without a verified texture keeps its fallback and saved turn. Chairs use the
seat wood on their backs. Upholstery and lining are fixed colors. Connected
benches, custom textures, inventory display, sitting and opening are separate work.

For disposable per-mod fixtures, combination tests and Minosoft launch, see the [mod acceptance lab](mod-acceptance.md).

### Qualifying a restored session

Use a private, unplayed conversion. Set `E2_REHEARSAL_PORT` to reserve a
different loopback game port and the following port for RCON. Keep the
environment consistent across preparation, both launches and all probes.
Use `client --restored --review-materials` to include the enabled review
overlay in a temporary profile. The overlay alone does not enable Bliss.

For quest recovery, set `E2_QUEST_JAR` to the absolute path of the Fabric
Better Questing build before preparation. Install compatible native quest
and map plugins in the dedicated Minosoft profile. Keep the following inputs
private under the restored runtime directory, outside the checkout.

- Generate `quest-mappings.json` with `python3 scripts/e2-item-names.py BOOK --registry registry.json --output quest-mappings.json` using the archived quest database and the prepared registry. Inspect task and reward coverage separately with `node scripts/quest-check.mjs BOOK --registry registry.json --mappings quest-mappings.json --json`.
- For an offline login, supply `quest-link.json` with the UUID fields `original` and `offline`. Both player profiles must already exist on the staged copy. Only the disposable launch receives the translated history. Existing offline progress prevents a collision.

Run these checks with the restored pair connected and the relevant chunks loaded.

```sh
node scripts/e2-runtime.mjs status --restored
node scripts/e2-runtime.mjs check-migrations --restored
node scripts/e2-runtime.mjs check-restored --restored
node scripts/e2-runtime.mjs check-inventories --restored
```

The inventory check loads the planned machine chunks temporarily and verifies
block identities and saved slot IDs and counts. It does not compare arbitrary
NBT or prove that machines tick. Run `node scripts/e2-runtime.mjs test-machines --tech --travel`
separately for an isolated two-boot gameplay check. Use the functional corner
tests in the port plan for real sided inventory transfers between modules.
A rendered quest book and restored history give no guarantee that task items
can be obtained or rewards claimed in the current pack.

## Private distribution rehearsal

See the [E2 release plan](e2-release-plan.md) for the dedicated machine, acceptance gates and rollback.

Use a staged, owner-only E2_PRIVATE outside the checkout. Prepare the paired
Fabric lab, merged resources, quest definitions, [quest sprites](quest-checks.md)
and an installed Minosoft first. Keep BetterQuesting beside Content Forge.
Set E2_QUEST_CLIENT_JAR to the absolute path of the tested
betterquesting-minosoft.jar. Run these commands from Content Forge.

```sh
./forge distribution doctor e2
build=$(./forge distribution build e2) || exit 1
id=$(printf '%s' "$build" | node -p 'JSON.parse(require("fs").readFileSync(0)).sha256')
./forge distribution verify e2 "$id"
./forge distribution qualify e2 "$id"
./forge distribution launch e2 "$id" forestry bibliocraft betterquesting
```

Build assembles a **private lab copy** under E2_PRIVATE/distributions/<sha256>.
It checks the twelve module pairs and recovered materials, copies explicit
inputs into a fresh directory, compares both trees and publishes by rename.
Existing identities are rechecked. A changed or damaged bundle fails closed.
Keep the reported ID separately. Select an earlier ID with its matching
checkouts and client installation to replay it. Only the working lab receives
disposable test worlds. Never distribute this directory or commit its contents.

The lock records group hashes, module hashes, Git heads and tracked diffs,
installed Minosoft bytes, generated model repairs and the lab inventory.
Git observations describe the build environment. They cannot establish which
source produced a prebuilt JAR. Untracked code, Java installations, client
caches and original archives are external inputs. The lock does not reconstruct
a clean toolchain. Rebuild after committing or changing a checkout.

Use test instead of qualify for the full placement and station pass alone.
Qualify also runs the supported P0 probes using the local E2 index and audit.
After a successful run the tool rechecks the lock and writes a private receipt
under distributions/evidence/<receipt>.json. Review uncovered namespaces
separately. A receipt covers the listed tests only. Client screenshots, saved
world migrations, clean-room reproducibility and human release approval require
separate evidence.
