# Seven Kettles building kit

Seven Kettles adds 47 placeable blocks and 14 ingredients to its Fabric 1.20.4 dojo. Use the rebuilt JAR on both sides with Fabric Loader 0.15.11, Fabric API 0.97.3+1.20.4 and GeckoLib 4.4.4. Existing encounter test runs remain pinned to their original binaries.

## Witch Hall

[Exterior](../packs/seven-kettles/source/cabin/witch-hall.png) · [Cutaway](../packs/seven-kettles/source/cabin/cutaway.png) · [All 61 models](../packs/seven-kettles/source/cabin/hall.png)

Use a player with permission level 2 in Creative on non-Peaceful difficulty. Stand facing south in an empty test area and run the following command once. The first block is the lower northwest corner. The hall extends 23 blocks east, 27 up and 27 south, including four levels beneath the deck. Placing the template overwrites blocks and clears interior space.

```mcfunction
/kettlehall ~-11 ~-4 ~3 build
```

Keep the absolute origin coordinates. To restore the seven non-persistent portraits after a chunk unload, restart or difficulty change, stand at the original command position and use `/kettlehall ~-11 ~-4 ~3 cast` or substitute that absolute origin. The cast checks the seven plinths and skips existing portraits. In Peaceful, the hall and 28 item displays still work. You can also use `/place template seven_kettles:witch_hall` for the structure without the cast.

Enter through the north porch. The side galleries contain all 14 encounter items and 14 new components. Three witch portraits line each side, with Mother of Midnight on the far dais. All 47 placeable designs occur in the hall. The portraits are frozen, invulnerable displays. They do not grant progression. Keep the showcase away from live dojo stations because nearby witches affect encounter checks.

The nine-piece kettle uses four Kettle Corners, four Kettle Rims and one Midnight Brew. Start in the northwest with a north-facing corner and rotate clockwise around the perimeter. Point each rim outward. Leave air above the central brew, smaller cauldrons, Reed Still and chimneys for client particles. The effects are cosmetic. The items include carved pumpkin heads, a poppet and vial charms. Hang decorations from beams by placing them against the underside. Decorations can stay suspended if supports are removed.

## World generation

Each school has its own placement set and generator. The three advanced habitats share parts of the climate ranges of vanilla swamps, jagged peaks and meadows. Explore fresh Overworld chunks with the matching mod on server and client. Existing generated chunks keep their old terrain. The templates provide locations and props. The encounter system controls witch behavior separately.

| School | Structure under seven_kettles | Habitat |
| --- | --- | --- |
| Reedwife | witch_hut | Swamp and mangrove swamp |
| Tallow Aunt | tallow_aunt_hut | Dark forest |
| Briar Midwife | briar_midwife_hut | Flower forest and birch forest |
| Glass Widow | glass_widow_hut | Old growth pine taiga and snowy taiga |
| Bellweather | bellweather_hut | Goat Farm with two pens, four goats and a skull altar |
| Housewalker | housewalker_hut | Lonely Mountain |
| Mother of Midnight | mother_midnight_hut | Desecrated Swamp |

[Early huts](../packs/seven-kettles/source/cabin/huts.png) · [Advanced habitats](../packs/seven-kettles/source/cabin/habitats.png)

## Bellweather's blood courts

[Three locations](../packs/seven-kettles/source/cabin/blood-sites.png) · [Twelve blocks](../packs/seven-kettles/source/cabin/blood.png)

Use `/locate structure seven_kettles:blood_court` for a natural site. Red Tide Court, Vesper Cloister and Sanguine Belfry have pool weights 4, 2 and 1. Use an empty main hand on a blood font to sound a bell and trace a red particle ring. To preview a template in a clear test area, use `/place template seven_kettles:blood/red_tide_court ~2 ~-2 ~2`. Replace the final name with `vesper_cloister` or `sanguine_belfry`. Placement overwrites blocks inside the site.

Generate a fresh data tree from the pack directory using `uv run --locked python tools/huts.py build/hut-preview 771`. The numeric seed controls decoration and chimney choices at authoring time. Minecraft selects each school through its biome and placement settings. Integrate changes via the staging process below to update file hashes. Preview the retained NBT using `node tools/house-proof.mjs witch_hall build/exterior.png` or append `inside` for a cutaway. These studio renders omit entities, particle effects and game lighting.

## Crooked Still

In a clear Creative test area, run `/place template seven_kettles:crooked_still ~2 ~ ~2`. The 7 × 11 × 9 template replaces blocks and clears air inside the hall and above the roof. The open entry faces north two blocks above grade. Bring steps or fly up. This is a manual furnishing sample. It does not spawn a witch, create a settlement or change vanilla huts.

[Studio sheet](../packs/seven-kettles/source/cabin/hall.png) · [Recipes and light levels](../packs/seven-kettles/source/cabin/catalog.json) · [Editor receipts](../packs/seven-kettles/source/cabin/editor.json)

Find pieces in Building Blocks and components in Ingredients. All recipes are shapeless. The @ prefix in the source catalog identifies a custom component. Other ingredients are vanilla. Face a wall to orient the front toward you. Roof courses have their high edge toward you. Collision uses simplified volumes.

| Home | Component | Second ingredient | Decoration |
| --- | --- | --- | --- |
| Reedwife | Marsh ampoule | Cauldron | Reed still |
| Tallow Aunt | Braided wick | Candle | Tallow cluster |
| Briar Midwife | Root spool | Flower pot | Briar cradle |
| Glass Widow | Mirror shard | Glass | Widow’s mirror |
| Bellweather | Bell blank | Gold ingot | Vesper bell |
| Housewalker | Copper vane | Lightning rod | Storm roost |
| Mother of Midnight | Star lens | Clock | Midnight orrery |

The furniture is decorative. The still, candles, mirror and orrery emit block light. The kit uses a separate registry list so the dojo command giving encounter equipment keeps its existing inventory size.

## Rebuild in a fresh directory

From packs/seven-kettles, use uv, Node 26.15.0 and a dedicated empty automation-enabled Blockbench session. The procedural drafts are reproducible. Copy edited retained projects into the input directory before export to include hand edits.

```sh
mkdir -p build/cabin-next
uv run --locked python tools/cabin.py build/cabin-next/input
node ../../producers/blockbench/export-projects.mjs build/cabin-next/input build/cabin-next/raw 9458
uv run --locked python tools/stage-cabin.py build/cabin-next/input build/cabin-next/raw build/cabin-next/staged
```

Review the staged source and resources before merging into the pack. The staging script refreshes the shared language and provenance files. The rig assembler checks cabin digests and carries this family forward. Use Gradle 9.5 and JDK 21 with the prepared dojo dependencies.

```sh
gradle build runCabinTest -PsevenKettlesGeckoJar="$deps/geckolib-fabric-1.20.4-4.4.4.jar" -PsevenKettlesMclibJar="$deps/mclib-20.jar"
```

From the Content Forge root, check model coverage and generate a new textured sheet with the [pack validator](validate-pack-blocks.md) and [studio renderer](block-studio-sheets.md).

```sh
node scripts/validate-pack-blocks.mjs --pack seven_kettles --expect-blocks 47
node packs/seven-kettles/tools/kit-proofs.mjs
```

The GameTest checks all twelve templates, the courtyard centerpiece, the doorway, candle light, item displays, portrait counts, duplicate prevention, worldgen registration and all 61 kit recipes. Inspect roof joins, item transforms and lighting in the client before grading.
