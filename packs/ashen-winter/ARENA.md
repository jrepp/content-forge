# Ashen Winter: Ash Regent arena

A standalone vanilla Java structure for the Ash Regent encounter. The pack places
one finished cavern and does not add functions, world generation, entities, or
spawn rules. It targets Minecraft Java **1.20.4** (data version 3700).

## Place it in a world

1. Copy `generated/ashen-winter-datapack.zip` into the target world's
   `datapacks/` directory, then run `/reload`.
2. Stand at the northwest, bottom corner of the footprint and run:

   ```mcfunction
   /place template ashen_winter:winter_arena ~ ~ ~
   ```

   In 1.20.4, the command is available with cheats enabled. Place it over a
   large, clear area; the template is 49 blocks wide, 25 blocks tall, and 37
   blocks deep. The origin is northwest (x increases east, z increases south);
   its south entrance is at local z=36.
3. For a safe player start, use local coordinate **(24, 1, 30)** relative to
   the placement origin, facing north. The Ash Regent's throne center is
   **(24, 3, 9)**; the open boss start is **(24, 1, 18)**. The level ice lane
   between the throne dais and entrance is deliberately unobstructed.

You can also use the NBT in `src/main/resources/data/ashen_winter/structures/`
when integrating the structure into a mod. No mod is needed to place the zip.

## Rebuild and validate

From the repository root:

```sh
uv run --locked python packs/ashen-winter/generate.py
uv run --locked python packs/ashen-winter/validate.py
```

Generation is deterministic. It writes the placeable datapack zip and raw NBT
under `generated/`, the mod integration copy under `src/main/resources/`, and a
block-faithful isometric render at `generated/winter_arena_preview.png`.
The preview is a presentation cutaway: the roof crown and near east wall are
hidden to show the cavern interior; both remain in the placed structure.
