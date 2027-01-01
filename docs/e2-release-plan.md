# E2 Reproducible Alpha 1

**Status — planning only.** The first candidate targets a private Artemis rehearsal on Fabric 1.20.4 with Minosoft and Better Questing. Keep the live server and original snapshot unchanged. NeoForge 1.21.1 stays outside this milestone.

## While the dedicated machine is pending

- [ ] Integration owner — finish fixes and regression tests in the current checkouts. Resolve signing and land the reviewed Better Questing and Content Forge changes. Record the exact compatible Minosoft revision and any companion compatibility edits before discarding private worktrees.
- [ ] Mod owners — triage regressions by source ID using the [porting plan](e2-port-plan.md). Keep missing behavior, substitute art and archived stacks explicitly visible.
- [ ] Release owner — identify the authorized inputs and redistribution restrictions. Keep the source archives, player records, original world, local paths and private evidence out of Git.

The last rehearsal covered 4,002 placements, five stations and 450 probes. Only 18 of 24 P0 sources had direct fixtures. These counts are a comparison point. A drop in coverage needs an explanation even when all remaining tests pass. The current lock describes an assembled lab and the observed checkout state. A Git head alone cannot establish the origin of a prebuilt JAR.

## Once the machine is available

Advance in order. For any failed gate, retain private diagnostics, fix the source and rerun the affected gate and all downstream checks. Do not promote a modified candidate under an old ID.

| Gate | Owner | Evidence required to advance |
| --- | --- | --- |
| 1. Provision | Build owner | Dedicated account, isolated build and test directories, read-only private inputs and a separate writable scratch volume. Pin OS, architecture, JDKs, Node, npm, Python, uv, Gradle wrappers and graphics driver. Verify storage, loopback networking and a working graphical Minosoft session. Record where visual checks will run if the builder is headless. |
| 2. Reconstruct | Integration owner | Start from clean pinned checkouts of all three repositories. Verify archive hashes and dependency locks. Build both quest components, Minosoft and the Fabric modules. Regenerate mappings, resources and the index from authorized inputs. Repeat in a second empty workspace without developer caches. Compare module, registry, asset and lock hashes. Resolve unexplained differences. |
| 3. Qualify | Test owner | Run the repository suites, structure checks and [distribution rehearsal](e2-runtime.md#private-distribution-rehearsal). Retain the candidate ID, source revisions, audit identity, receipt and exact list of unsupported cases. Require every expected station, all planned placements and probes, and the additional checks below. |
| 4. Rehearse recovery | Migration owner | Clone the read-only snapshot, migrate the clone, log in, compare mapped profiles, inventories, quest progress, machines and world counts. Restart on that disposable clone and compare again. Investigate dropped stacks, alias collisions and unaccounted blocks. Discard the clone and verify the original snapshot digest remains unchanged. |
| 5. Review and promote | Release owner | Install the candidate into an empty destination. Verify checksums and matching client/server modules. Exercise join, disconnect, reconnect and rollback. Review differences, licenses and T6 captures. Obtain explicit human T7 approval in the release manifest before promotion. |

## P0 checks outside placement coverage

| Source | Acceptance case |
| --- | --- |
| CraftTweaker | Compare a scripted recipe addition and removal with the effective server recipe list and actual crafting results. |
| CTM | Capture adjacent blocks, corners and seams across a chunk boundary, then reload and compare. |
| CyclicMagic | Trace source IDs through the Utilities adapter. Test conveyor routing, a ramp and a migrated item. Distinguish module-level station results from direct source coverage. |
| JEI | Search variant items, check recipes and uses, and compare the displayed output with the server result. |
| JourneyMap | Open the full map, move across a chunk boundary, reconnect and check position and waypoint persistence in a disposable profile. |
| QuestBook | Open the chapter picker on first use. Complete a task, claim its reward once and reopen after reconnecting. A display sprite cannot establish item availability. |

For visual review, capture fixed camera positions at day and night on the same client build and shader settings. Include generated faces, connected surfaces, lighting, transparency and tile animations. Record missing items separately from icon appearance. Synthetic tests remain T1. A receipt cannot grant T7 approval.

## Handoff and rollback

Keep a private, immutable candidate record with checksums, build inputs, evidence, known limitations and the previous verified candidate ID. Package only permitted outputs. Keep private assets and saved data separate from installable artifacts. Review logs and screenshots before exporting any evidence.

Rehearse rollback by stopping the disposable pair, selecting the previous matching server and client, restoring a fresh clone of the corresponding pre-migration snapshot and checking login and inventory again. Never downgrade a migrated world in place. For the first candidate, restore the untouched baseline and leave the existing service running. Production cutover and persistent writes require a separate decision.
