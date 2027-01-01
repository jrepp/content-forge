# Mod acceptance lab

Open **Stack → Review → Mod lab** as a local author. Select up to six namespaces, or start with a preset. A page contains up to twelve samples. Use the arrows to reach less common variants. Smaller groups repeat their first page when a larger group has more pages.

- **Run tests** starts Fabric on loopback, validates material bindings and the selected registry counts, places the displayed samples, and reads each block back after a short delay.
- **Launch in Minosoft** runs the same checks before joining the disposable world. Check faces, light, sound, interaction, movement and drops. **Stop & discard** ends both processes and removes the world. Disconnecting the client can leave its window open. Use Stop to end that session.
- **Inventory runs → Quick sweep** checks the first page of each namespace. **Retest all** goes through every single-mod page. Both use one temporary world, with up to twelve separate floors sharing the same settling period. The runner serializes RCON batches to avoid cross-talk between console responses.
- **Review next gap** opens the first failed single-mod page, then the first untested page if no failures remain. **Test remaining** checks only failed and untested placements. Successful entries survive a stop and restart. A fully covered inventory exits without starting Fabric. Use the station presets to rerun gameplay independently of coverage.
- **Download coverage CSV** exports each source identity, runtime block ID, one-based single-mod page and placement result. The CLI uses zero-based page numbers. Entries sharing a runtime ID retain separate results.
- **Chisel cargo** uses the Forge Utilities Cyclic GameTest corner. A tagged item must travel around a bend onto the raised belt. With another module selected the first available non-utilities sample item is used. Otherwise the probe uses a stick.

Selection controls the fixtures. All staged Fabric dependencies remain loaded. The lab covers registered blocks and recovered source namespaces. Item-only, client-only and absent mods need separate probes. The fixture uses the default runtime state for each block ID. A source metadata label does not guarantee that saved block entity properties or multiblock structures are reproduced.

Placement results are saved after each batch in `acceptance-coverage.json` under the private staging root. A different registry, material manifest, staged server mod archive or fixture version invalidates previous results. This file stores placement evidence only. The runner still discards the world. Use one writer per private staging root, including CLI sessions.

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
node scripts/mod-lab.mjs full
node scripts/mod-lab.mjs coverage
node scripts/mod-lab.mjs resume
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

Each station runs in its own part of the same temporary world. The lab shows a result per station and finishes independent checks after a failure. A failed check blocks launch. After connecting, choose **Visit** on a station to inspect the completed setup, then **Return to samples** to review the block lineup. To repeat a test from its initial state, stop and relaunch. The structure check seeds contents directly. With the optional protocol fixture installed, a temporary survival player clears that seed, loads a lava bucket, smelts one raw iron and casts two ingots before disconnecting. The lab verifies the tank, molten volume and inventory at each step. Without the fixture, the lab explicitly reports structure and stored contents only. Neither path tests save persistence.

Install the optional client in the existing travel-test directory using `npm install --prefix work/e2-1204-tech/travel-check --ignore-scripts --no-audit --no-fund minecraft-protocol@1.68.0`.

For the same combined run from the CLI, use `node scripts/mod-lab.mjs test forge_utilities,chisel,forge_logistics,forge_machinery,forge_smeltery`.

## Parallel agent reviews

Run `node scripts/agent-check.mjs plan` before choosing a checkout. It reports missing generated inputs and suite sizes without starting a server. For fast feedback run `node scripts/agent-check.mjs lab` for harness changes or `node scripts/agent-check.mjs e2` for adapters and the harness. Use `node scripts/agent-check.mjs full` in a prepared checkout for the entire Node suite. Exit 2 means missing prerequisites. Exit 1 means failed or incomplete tests, including skips. Keep stderr local. The single JSON line on stdout reports counts. The input check tests file availability only. Browser, editor and game checks are separate.

Generate each assignment against the same staged inventory. These commands are read-only.

```sh
node scripts/mod-lab.mjs brief all 1/3
node scripts/mod-lab.mjs brief all 2/3
node scripts/mod-lab.mjs brief all 3/3
node scripts/mod-lab.mjs brief mekanism,biomesoplenty
```

Compare the inventory digest, selection and agent count before combining reports. Each namespace belongs to one agent. Page count estimates review work. Placements count occurrences in the source world. Commands prioritize failed pages, then untested pages, then previews with unresolved art provenance. Page numbers start at zero. Preview reports the fixture plan. Launch opens Minosoft for review. Station availability means a probe exists. Only a completed probe supplies a result.

Use one writer per private staging root. Run independent reviews in parallel and serialize gameplay tests on a shared lab. Return the inventory digest, assignment number, namespace, page, source ID, command, expected result, observed result and remaining gaps. Record skipped tests explicitly. Keep private paths, world data and logs out of Git.

## Block behavior

Run `node scripts/mod-lab.mjs behavior` for redstone cycles and `node scripts/mod-lab.mjs interact` for player use. Append a comma-separated selection such as `forestry,malisisdoors` to either command. Both start a disposable Fabric world and report JSON lines. The second requires the same protocol player dependency as foundry casting. A missing dependency or selection with zero supported cases fails the command. Check the plan for unsupported namespaces in mixed runs.

Each probe starts from a closed north-facing door or hatch. Redstone tests add and remove a neighboring power source. The survival player opens the lower half and closes through the upper half, or clicks the same hatch twice. Each step checks the runtime ID, orientation, open and powered properties, and both halves where applicable. The harness deduplicates runtime IDs. It reports the source, failing step and expected states. Run the two commands sequentially on shared staging. They leave the placement ledger unchanged.

To add a case family, generate named steps in `scripts/acceptance/behavior.mjs` with a trusted setup, stimulus or player click, and explicit expected states. Use the station probes for asynchronous machines and inventory assertions. Server checks do not establish client collision, animation, visuals or historical parity.

## Agent CLI

From the checkout, use `./forge` or `node scripts/forge.mjs`. The original standalone commands remain available. Help, check planning and command search work without private staging.

```sh
./forge check plan
./forge find corner --compact
./forge query packs --q forge_ --limit 3 --refs-only | ./forge commands --stdin --compact
./forge lab --help
./forge lab next --shard 1/3
./forge lab textures forestry bibliocraft --limit 10
./forge lab preview forestry --page 13
./forge lab behavior forestry malisisdoors
./forge lab place ic2:scaffold@0 extrautils2:drum@3
./forge lab light thaumcraft:effect_glimmer@0 mekanism:glowpanel@0
./forge lab test forge_utilities chisel --events
```

Lab commands use the local private staging directory. The default `./forge lab` action is a read-only suggestion. It makes no claim on the assignment. Pages start at zero, matching the CLI commands printed in results. The browser displays the same pages starting at one. Use `--events` for JSON lines during execution. Launch always streams. Otherwise lab runs produce one JSON result. Check exit status and unsupported namespaces before treating a run as complete.

`textures` checks one representative model texture per source entry. The totals separate mod, vanilla, generated recovery and unresolved faces. Only affected namespaces appear in the breakdown. The sample list is sorted by saved placement count and includes a preview command. Use `--limit 0` for totals and the breakdown alone. A vanilla face may be intentional, and a model without a visible face may be a light effect. Confirm the result in the client before judging the block. The preview and audit leave staged resources and placement evidence unchanged.


Use the exact source IDs from the texture audit for targeted checks. `place` equips the corresponding registered item on a temporary creative player, places it on stone, verifies the resulting block ID, breaks it through the player protocol and checks for air. Blocks requiring a different support or a separate item need their own fixture. This checks basic use only. Machine processing, inventory preservation and survival drops require separate evidence.

`light` creates a sealed stone chamber and installs temporary vanilla light predicates inside the disposable world. It checks darkness, the registered emission at the source, attenuation one and two blocks away and darkness after removal. Use `--events` to retain each source result. An invisible light source can pass this check even when the texture inventory has no representative face.
