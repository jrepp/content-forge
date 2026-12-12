<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Seven Kettles Dojo

Seven Kettles is an opt-in mod and resource pack. Its dojo puts seven controlled
encounters and a vanilla witch and hut comparison in a dedicated loopback world.
The [design](seven-kettles.md) specifies the wider survival release.

## Launch the dojo

Use JDK 25 for Gradle and Java 21 for the Minecraft 1.20.4 processes. Set
`DOJO_GRADLE` to the absolute path of the sibling Minosoft Gradle wrapper or
another Gradle 9.5 launcher. Set `DOJO_GAME_JAVA` to the absolute path of the
Java 21 executable if the default is a different release.

```sh
dojo=work/seven-kettles-dojo-dev
uv run --locked python packs/seven-kettles/tools/prepare.py "$dojo" --accept-eula
packs/seven-kettles/tools/dojo.sh build "$dojo"
packs/seven-kettles/tools/dojo.sh server "$dojo"
```

Run the server in its own terminal. The prepare step downloads SHA-512-pinned
dependencies and creates a new world directory. It sets the server and RCON to
loopback ports 25672 and 25682. Use `--server-port` and `--rcon-port` to choose
unused ports on a machine with another dojo. The server runs offline for local
development. The test username is `KettleTester`.

```sh
uv run --locked python packs/seven-kettles/tools/rcon.py "$dojo" 'witchdojo build'
packs/seven-kettles/tools/dojo.sh reference "$dojo"
```

The reference client uses Fabric Loader 0.15.11, Fabric API 0.97.3, GeckoLib
4.4.4, Sodium 0.5.8 and Iris 1.7.2. Its shader archive is pinned in
`packs/seven-kettles/profile.json`. After joining, use RCON
`'op KettleTester'` if you want to type dojo commands in the client. The
`execute as KettleTester run …` commands below can also be sent from RCON.
Stop the dedicated server with the RCON command `stop`.

## Stations and progression

| Station | School | Counter | Direction to read |
| --- | --- | --- | --- |
| 0 | Vanilla comparison | — | Witch and dedicated hut control |
| I Reedwife | Traditional alchemy | — | Watch the raised bottle, close through the lob, then interrupt her recovery |
| II Tallow Aunt | Candle and fire | Snuffer | Read the candle lean and stay between the fire paths |
| III Briar Midwife | Nature and roots | Unpicker | Watch the creeping root lane and unravel the heart knot before it heals her |
| IV Looking-Glass Widow | Lunar illusion | Trueglass | Follow the first bottle tip through the delayed echoes |
| V Bellweather, the Blood Cantor | Blood ritual | Mute Bobbin | Step through the broken ring and interrupt the second toll before she siphons health |
| VI Housewalker | Storm and hearth | Hobble | Move outside the marked footprints and ground the second step |
| VII Mother of Midnight | Cosmic synthesis | Dawn Spindle | Read each phase's wax, bell and dawn opening |

`/witchdojo view N` moves the player to the station's camera.
`/witchdojo fieldguide N` gives its school, tell, and counter.
`/witchdojo practice N` skips progression and disables encounter rewards.
`/witchdojo kit N` gives Creative testers equipment and the ordinary
crafting-table ingredients for station N. The table is behind the camera.
`/witchdojo gear` gives Creative testers the display set.

`/witchdojo start N [party]` checks the preceding clear and crafted tool for
one to four players within twelve blocks. At tiers II–VII, right-click the lit
quartz floor marker with the matching counter while the tell is open. From
station VII's viewing point, step closer to the marker before using the Spindle.
`/witchdojo claim` transfers pending rewards to available inventory slots.
`/witchdojo reissue N` makes an eligible replacement ingredient claimable.
`/witchdojo status N` shows health, phase, action and action start tick, ward
expiry, marker, entity ID and encounter UUID.

Reset with `/witchdojo reset N`. The reset removes the encounter and leaves
progression and claims available. `/witchdojo light day` and
`/witchdojo light night` set fixed lighting without advancing the game day.
The baseline station has a vanilla control and stations have opaque floor
material, translucent glass and glowstone for comparison.

## Repeatable reference evidence

`/witchdojo pose N CLIP [TICK]` creates a frozen GeckoLib pose from a clip at
a chosen tick. Use `reset` before choosing another pose.
`capture-matrix.py` visits the stations and retains PNGs, exact archive
hashes, camera, time, renderer and Iris activation state in a fresh directory.

```sh
uv run --locked python packs/seven-kettles/tools/capture-matrix.py "$dojo" work/dojo-first-pairs --tiers 0 1 2 3 4 5 6 7
uv run --locked python packs/seven-kettles/tools/capture-matrix.py "$dojo" work/dojo-warning-pairs --tiers 1 2 3 4 5 6 7 --pose signature --tick 20
```

The Minecraft reference baseline uses Iris with shaders disabled. Bliss mode
activates the real pinned archive at its defaults. Run the combat probe
against a fresh dedicated world after joining as `KettleTester`. It consumes
that test player's first-clear rewards. The probe uses real right-click packets
for counters and server-applied attributed damage to test phase boundaries.
It unlocks the recipes and supplies tools through the administrator route.
Use the crafting tables with ingredients to check the full manual recipe loop.

```sh
uv run --locked python packs/seven-kettles/tools/probe-combat.py "$dojo"
```

| Shader profile | State |
| --- | --- |
| Shader off | Reference baseline |
| Bliss 2.1.0 | Real archive pinned in Fabric Stack, Character Lab, Distant Horizons + Bliss and the local survival Fabric profile. The reference launch selects the same SHA-512. |
| Complementary Unbound r5.8.1 | Historical external override in Minosoft's compliance ledger. No matching pinned archive was found in the configured local pack views. |
| Photon | Unpinned in the compliance ledger. The ledger records a compute-stage rejection on Apple OpenGL. |

## Minosoft development route

The isolated Minosoft worktree contains an acceptance launcher for the seven
remote living entity IDs. It installs source-native entity model, texture and
numeric animation controller routes. Start by preparing its isolated inputs
from the exact dojo JAR:

```sh
uv run --locked python packs/seven-kettles/tools/prepare-native.py "$dojo" \
  --profiles-template /path/to/standalone/profile-template \
  --assets /path/to/local/Minosoft/asset-cache \
  --fabric-view /path/to/resolved/distant-horizons-bliss/view
```

In the dedicated Minosoft dojo worktree, use JDK 25 and run
`./gradlew sevenKettlesDojoClient` with absolute paths for
`-PsevenKettlesNativeArgs=/path/to/run/minosoft/args.json` and
`-PsevenKettlesNativeJar=/path/to/run/server/mods/seven-kettles-dojo-0.1.0.jar`,
plus `-PsevenKettlesNativeSha256=` with the contents of
`run/minosoft/jar.sha256`. Set `MINOSOFT_SHADER_PACK` to the prepared
Bliss archive absolute path to start its Iris lane. To record off/on pairs,
start with the shader disabled, join the dedicated server and run
`capture-native.py` with the Minosoft worktree, Java 25 executable, installed
Play utility classpath and the native player's offline name. The capture
driver enables the pinned Bliss archive, primes floating arena terrain,
and checks the active shader and live entity model on every frame. The
launcher output records the matching join proof.

## Captured checkpoints

The current density v3 captures use the remapped Fabric mod JAR with SHA-256
`23f8dc8d5f4fe1ad0c6a450a9e8297e159b6969cd8e9622844959c987b43a01b`.

- The [Fabric comparison gallery](../work/seven-kettles-density-reference-v3/index.html)
  contains 32 frames from the eight stations and their matched day/night,
  shader-off/Bliss pairs. It includes the refined Reedwife chest and all
  revised silhouettes.
- The [Minosoft matrix](../work/seven-kettles-density-minosoft-v3/manifest.json)
  has 28 frames of the seven current custom witches and the native geometry
  and animation route, camera, active shader, time and terrain counters
  for each. Every frame has visible arena sections and a verified image hash.
  The Minosoft frame and camera checks are native-client checks. Minecraft
  and Minosoft use different framebuffer dimensions and presentation paths.
- The [v3 combat trace](../work/seven-kettles-dojo-density/combat-v3.log) and
  [movement captures](../work/seven-kettles-motion-v3/manifest.json) retain
  results from the same artifact. The [projectile trace](../work/seven-kettles-dojo-density/projectile-proof.log)
  records a Reedwife hit on the participating survival player while the adjacent
  survival observer received no status effect.

### Prior checkpoints

- The v2 Fabric [frame matrix](../work/seven-kettles-silhouette-v2/manifest.json)
  contains 32 in-game frames from the vanilla control and all seven custom
  stations. Each shader-off and Bliss pair has equal camera, time of day, FOV
  and framebuffer dimensions within the reference client.
- The v2 [Reedwife chest comparison](../work/seven-kettles-chest-pair-v2/manifest.json)
  preserved the revised apron without the original coplanar striping in all
  four reference frames. The pre-fix [shader-off frame](../work/seven-kettles-dojo-local/client/dojocapture/screenshots/reedwife-native-day.png)
  retained the reported striping.
- The v2 [combat trace](../work/seven-kettles-dojo-verified/combat-v2.log)
  records attributed damage checks, all six client-packet counters, the boss's
  213.33333 and 106.666664 HP floors, and repeat-claim inventory checks.
  The [movement and release manifest](../work/seven-kettles-motion-v2/manifest.json)
  records changing server-side positions and two real frames per station.
- The v2 Minosoft [Reedwife world comparison](../work/seven-kettles-minosoft-light-fix-v2/manifest.json)
  records a successful live join proof, a visible routed Gecko model, four
  visible terrain sections and both lighting conditions. The capture driver
  primes the arena pages while looking down and then restores the canonical
  pose. Initial near-horizontal captures had no terrain despite correct block
  states. The Minosoft Iris bridge now forwards the rendered entity's packed
  block and sky light instead of full torchlight. The daytime [luma probe](../work/seven-kettles-minosoft-light-fix-v2/luma-diagnostic.jsonl)
  compares fixed apron and floor regions from before and after. The night
  probe also includes an explicit native presentation-time override, so only
  the daylight comparison isolates the light-bridge change.

These frames assess the current test routes. Fabric uses the static inventory
item art for the gear and Minecraft's vanilla helmet mesh for the Crown while
worn. The eight retained gear rigs and activation clips still need dedicated
held, dropped and worn GeckoLib routes and evidence. Custom audio has named
vanilla fallbacks and tracked Content Forge requests. This dojo does not
establish shader parity between game clients, survival settlement placement,
ambient spawn density, or product approval.


## Hierarchical behavior and scene collision checkpoint

The clean state-machine build and live validation are documented in the
[behavior/collision validation report](seven-kettles-behavior-validation.md).
That checkpoint supersedes the frozen gallery as the interactive test setup:
`work/seven-kettles-state-final` is the active Fabric dojo, with KettleTester
in Creative and Reedwife running in practice mode. All original and Mekanism
Java sessions were saved/stopped at the user's request. They were not restarted.
