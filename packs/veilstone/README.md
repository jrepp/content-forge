# Veilstone

Import `build/libs/veilstone-0.1.0.mrpack` in a Modrinth-compatible launcher, or install the JAR from that folder alongside Fabric API 0.97.3+1.20.4 on Fabric Loader 0.15.11 for Minecraft Java 1.20.4. Install on both client and server. Use a fresh world for testing.

Search Creative for Veilstone. The carved face points toward you on placement. Look straight down for paving and up for a ceiling. Each brick occupies a full collision cell. Stack lotus base, reed shaft and horn capital. Place left and right arch halves together above an opening. Only the beacon emits block light.

![North face studio proof](veilstone.png)

## Find or place a tomb

New Overworld terrain can contain sealed crypts at starting Y levels from −36 through 16. Random spread uses 24-chunk regions and 10-chunk separation. With commands enabled, use `/locate structure veilstone:crypt`. For immediate inspection in a clear test area, run the following command. It replaces a 12 × 7 × 15 volume, including the interior air.

```
/place template veilstone:crypt ~2 ~ ~2
```

Enter through the middle two blocks of the short wall in Creative or Spectator. Each of the 32 reliefs appears in the three-bay default layout.

## Generator kit

Run from this pack directory with the repository uv lock. The first command replaces the generated NBT, pool, structure and structure set. Choose 2–10 bays and a seed for side-wall carvings. Keep the order of veilstone.json stable because the layout uses palette indices. The hall measures 12 × 7 × (4 × bays + 3). Import hall and template from tools/chamber.py for custom layouts.

```sh
uv run --locked python tools/chamber.py src/main/resources 3 771
gradle build runGametest
uv run --locked python tools/package.py
```

Built with Gradle 9.5, JDK 21 and Java 17 bytecode. The packaging check expects all 32 designs in the template. The GameTest checks registry loading, template placement and beacon light. The sheet shows exported front UVs with simulated depth shading. Neither verifies natural distribution or client appearance.

## Editing

Open individual source/*.bbmodel projects in Blockbench. The embedded atlas uses 32-pixel swatches on a 128-pixel sheet. During staging, Node runs `producers/raster/publish-atlas.mjs` to sample the swatches at 16 pixels per block and rebuild both LabPBR maps. The 32-step carving grid, UVs and embedded texture stay intact. The inventory atlas hash identifies the 64-pixel runtime sheet. Source inventory records the editor version, plugins and SHA-256 hashes. The following commands reproduce the procedural drafts in fresh directories. For hand edits, use a copy of the seed directory with edited projects substituted. Preserve the backing cube first and the rectangular relief partition. Compare staged files before adopting them.

```sh
uv run --locked python tools/carve.py build/new-seeds
node tools/export.mjs build/new-seeds build/new-raw 9457
uv run --locked python tools/stage.py build/new-seeds build/new-raw build/new-stage
```

Export requires the repo CDP helper, Node 26.15.0 and an empty isolated automation-enabled editor on the specified port. Used Blockbench 5.1.6 at e6cd6744d593b8ad2483b070c5ff6c75f7820231 without plugins, project and java_block codecs. Staging removes the newer format marker and covered faces and assigns boundary culling. Merge staged source and resources into source and src/main/resources respectively. Rebuild the chamber and pack afterward. Run tools/sheet.py on macOS for the studio proof.
