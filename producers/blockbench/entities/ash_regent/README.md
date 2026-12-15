# Ash Regent

Bedrock rig for the Ashen Winter Fabric mod based on the supplied monochrome drawing.
Open model.bbmodel in Blockbench. The embedded atlas faces +Z (choose 180°
in Content Forge). At 16 units per block the crown reaches about 3.6 blocks.
The drawing establishes the pose, proportions and asymmetric silhouette.
Depth, rear detailing, obscured legs, warm ivory and blue-black materials,
amber accents and the slow four-second idle are interpretations.

The project has 2,239 cubes in 28 groups including a root pivot.
The mantle trains, helmet, each pauldron, arms, hands and Starbrand are
independently selectable. The textures directory holds the base and detail
layers and their composite. The source retains the reference digest.

The motion module keys five clips at 20 ticks per second. Walk loops over
32 ticks. Slash reaches its strike at tick 16 of 36. Guard is a 32-tick
holding cycle. Cast releases from the free hand at tick 24 of 44. The
shadow_origin bone is the attachment reference. The projectile and charge
particles belong to the Fabric runtime. Playback PNGs are looping studio
previews, including for actions which play once in the game.

## Rebuild from the repository root

Use a fresh directory for each run. The producer reuses the Lantern Road rig
and atlas writer. Studio export requires the pinned editor build.

```sh
stage=$(mktemp -d)
uv run --locked python producers/blockbench/entities/ash_regent/author.py "$stage"
node scripts/acceptance/gecko-fixture.mjs "$stage/export" --source "$stage/entities/ash_regent/model.bbmodel" --studio --portraits
```

The export directory contains Bedrock geometry, animation, atlas, camera
settings, Blockbench renders and their manifest. The generic fixture filenames
come from the exporter. The Minosoft sheets are isolated renderer evidence. Frame rate and live gameplay still require a client check.
