# Item and recipe audit

Run the audit from Content Forge before handing a new port to the runtime or client owner.

```sh
npm run e2:audit-items
node scripts/e2-item-audit.mjs --pack forge_utilities --json
node scripts/e2-item-audit.mjs --runtime-registry "$E2_PRIVATE/e2-1204-restored/registry.json"
```

The command reads the eight Forge tech packs in the Enigmatica 2 stack. It resolves dependencies
across the full stack even when `--pack` narrows the report. Exit status 1 means a gap was found
or the command could not complete. JSON output includes a schema version, summary, registered
IDs, unreachable IDs and per-item findings. The library entry point is
`auditItems(mods, {pack, runtimeRegistry})`, where each mod has an ID and resources directory.

- **Recipes** start with vanilla item references and follow shaped, shapeless and single-ingredient
  recipes, alternatives and local item tags. The graph assumes vanilla item IDs are available.
  Server-only recipes, script overrides and actual crafting results need separate checks.
- **Assets** cover item model files, local model parents, declared texture references and English
  translation keys. Vanilla references are external dependencies. The check cannot verify pixels,
  animated frames, model geometry, source licensing or rendering in Minosoft.
- **Runtime** stays unverified until a registry export is supplied. Use the matching server build.
  The audit accepts an `items` ID-to-number map or an array of IDs or ID objects. Presence only
  proves registration. Use a GameTest for real output, interaction and persistence checks.
- **Saved inventories** require a separate [machine slot audit](e2-port-plan.md#machine-inventory-evidence).
  Neither command writes to the snapshot. Keep private exports and detailed player data outside Git.

For a new adapter, add a fixture that would fail without it, run the CLI with and without the
matching export, and compare results before and after the change. Record any ore dictionary
substitutions and outstanding behavior or visual work in the handoff.

A block with `createdBy` depends on a craftable producer. The audit checks that producer against
the supplied runtime item registry when available. It reports direct crafting separately from
indirect reachability. Planting and machine behavior still require GameTests. The Fire Starter supplies the
indirect survival path to dark and frost fire.
