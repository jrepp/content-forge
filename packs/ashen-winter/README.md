# Ashen Winter

An independent Minecraft Java 1.20.4 encounter for Fabric Loader 0.15.11.
Import [Ashen Winter](build/libs/ashen-winter-0.1.0.mrpack) into a Modrinth-compatible launcher.
The pack includes the custom mod, arena and functions. It downloads Fabric API
0.97.3 and GeckoLib 4.4.4. Use the same mods on a multiplayer server.

## Enter the cavern

Start in a fresh superflat world with commands enabled and a difficulty above
Peaceful. Choose a clear, level site. The structure replaces blocks in a
49 × 25 × 37 footprint extending 24 blocks east and west, 30 north, 6 south,
and one block below your feet. The template needs open air inside the hall.
Back up an existing world before placing it.

Stand on the ground facing north. Run these two commands from the same spot.
The first places the cavern. The second summons the Regent twelve blocks ahead.
Four ravens start around the throne and rails. A new flock has a 10% chance
of bringing one passive frost scorpion to the east ice shelf. The birds and
scorpion can roam. Switch to Survival to draw the Regent’s attention.

```mcfunction
/function ashen_winter:arena
/function ashen_winter:challenge
```

The arena is manually placed. The challenge skips summoning when another
Regent is within 40 blocks of the spawn point. The Creative inventory includes
a spawn egg. See [arena only](ARENA.md) for the optional vanilla structure.

![Entrance study from the NBT](generated/entrance.png)

## Local shader preview

With a local Ashen Winter server listening on 127.0.0.1 port 25616, run
`packs/ashen-winter/tools/preview.sh` from the repository root. The separate
Creative profile uses the existing local shader dependencies under
`work/seven-kettles-creative/dependencies`. Override that directory with
`FORGE_FABRIC_DEPS`. The client loads Bliss 2.1.0 with Iris 1.7.2 and
Sodium 0.5.8. The portable pack leaves shaders to the player.

## Review the Regent

The [editable project](source/entities/ash_regent/model.bbmodel) contains the
idle, walk, slash, guard and off-hand cast. The mod controls the boss bar,
guard response, shadow charge, projectile and impact. The model uses a
dedicated hero budget of 30,000 triangles. A full render has 26,868 triangles.
See the [animation sources and previews](../../producers/blockbench/entities/ash_regent/README.md).

## Rebuild

Run from the repository root. The editor must be built and Fabric dependencies
cached. Set FORGE_FABRIC_DEPS to the directory containing the pinned GeckoLib
jar. The stage command checks the exported model against the retained source.

```sh
uv run --locked python packs/ashen-winter/validate.py
uv run --locked python packs/ashen-winter/entrance.py
stage=$(mktemp -d)
node scripts/acceptance/gecko-fixture.mjs "$stage/export" --source producers/blockbench/entities/ash_regent/model.bbmodel --studio --portraits
uv run --locked python packs/ashen-winter/tools/stage.py "$stage/export"
packs/ashen-winter/tools/build.sh --offline build
uv run --locked python packs/ashen-winter/tools/package.py
node scripts/workspace/character-sheets.mjs ashen_winter ash_regent "$stage/review" --playback
```
