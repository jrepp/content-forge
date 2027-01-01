# Mod acceptance lab

Open **Stack → Review → Mod lab** as a local author. Select up to six namespaces, or start with a preset. A page contains up to twelve samples. Use the arrows to reach less common variants. Smaller groups repeat their first page when a larger group has more pages.

- **Run tests** starts Fabric on loopback, validates material bindings and the selected registry counts, places the displayed samples, and reads each block back after a short delay.
- **Launch in Minosoft** runs the same checks before joining the disposable world. Check faces, light, sound, interaction, movement and drops. **Stop & discard** ends both processes and removes the world. Disconnecting the client can leave its window open. Use Stop to end that session.
- **Sweep all mods** checks the first page of each block namespace sequentially in one fresh lab, clearing the display between pages. It is a smoke test. It does not exercise every state or every pair.
- **Chisel cargo** uses the Forge Utilities Cyclic GameTest corner. A tagged item must travel around a bend onto the raised belt. With another module selected the first available non-utilities sample item is used. Otherwise the probe uses a stick.

Selection controls the fixtures. All staged Fabric dependencies remain loaded. The lab covers registered blocks and recovered source namespaces. Item-only, client-only and absent mods need separate probes. The fixture uses the default runtime state for each block ID. A source metadata label does not guarantee that saved block entity properties or multiblock structures are reproduced.

## Private staging

Start the workspace with the same absolute, owner-only `E2_PRIVATE` directory as the prepared 1.20.4 rehearsal, outside the checkout. Use a trusted local build. The lab needs the following inputs.

- `e2-1204-restored/` with an exported `registry.json`, `material-pack/`, and a prepared `server/` with accepted EULA, Fabric launcher, libraries, cached server, current Fabric mods and recovered registry manifests in `e2-lab/`.
- For previews and launch, `merged/` containing the composed resource pack including recovered materials, `pack/` containing the paired Minosoft Fabric pack, and `e2-1204-restored/test-pairs.json` containing module identities and hashes. Use the configured Minosoft checkout's installDist launcher, Java 21 for Fabric and Java 25 for Minosoft. Launch currently uses the macOS shared Minosoft asset cache.
- Optional `server-art.json` produced by running `python3 scripts/acceptance/archive-index.py MOD_DIRECTORY` against a trusted original mods directory and saving stdout privately. The read-only index contains filenames, SHA-256 hashes, PNG counts and namespaces. **Server match** means the catalog cites an archive with the same digest. It does not establish per-texture equality, provenance rights or visual fidelity.

No legacy JARs enter the Fabric classpath. The lab creates a temporary directory, copies runtime files and three registry manifests, generates fresh RCON credentials, and starts a new flat world. It never opens the saved region or player files for play. Failure logs remain private under the lab root. A hard process kill can leave a scratch directory, which is never reused.

## Automation

Run from the repository root with the same private staging. Page numbers start at zero.

```sh
node scripts/mod-lab.mjs list
node scripts/mod-lab.mjs preview chisel,ic2 1
node scripts/mod-lab.mjs test forge_utilities,chisel
node scripts/mod-lab.mjs launch ic2,mekanism,enderio
node scripts/mod-lab.mjs sweep
```

The CLI writes JSON progress lines and exits nonzero on failed verification. Preview swatches and automated fixtures are diagnostic. A connected client alone supplies neither visual acceptance nor release approval.

## Functional stations

Choose **All stations** for the five checks below or **Processing** for machinery, logistics and the smeltery. Individual module selections include the corresponding stations automatically. The original namespace filters still test restored block placement. Selecting a source namespace alone does not imply the replacement module implements its gameplay.

| Station | Module | Automated evidence |
| --- | --- | --- |
| Cyclic conveyor | Forge Utilities | Tagged cargo reaches the raised belt. The all-stations preset supplies a Chisel item. |
| Fluids and gases | Forge Machinery | Water moves through two mechanical pipes. Hydrogen fills a partially filled gas tank to 16,000 mB, leaving 200 mB at the source. |
| Powered crusher | Forge Machinery | A disconnected machine holds its input. A connected machine consumes 80 charge and delivers two copper dust to the hopper. |
| Item routing | Forge Logistics | A controller fills the nearest barrel, routes overflow into another barrel, pauses on redstone and resumes delivery. |
| Smeltery | Forge Smeltery | The foundry template has the required base, walls, interior, tanks, drains and casting stations. The tank and controller retain injected lava and iron data. |

Each station runs in its own part of the same temporary world. The lab shows a result per station and finishes independent checks after a failure. A failed check blocks launch. After connecting, choose **Visit** on a station to inspect the completed setup, then **Return to samples** to review the block lineup. To repeat a test from its initial state, stop and relaunch. The smeltery probe seeds contents directly. Player fueling, smelting, pouring and save persistence remain separate checks.

For the same combined run from the CLI, use `node scripts/mod-lab.mjs test forge_utilities,chisel,forge_logistics,forge_machinery,forge_smeltery`.
