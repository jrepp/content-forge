# Check a quest book

`quest-check` reads a [Better Questing](https://github.com/jrepp/BetterQuesting) book and answers two questions
for each quest: can a player finish it on this server, and do its rewards exist?

```sh
uv run --locked python scripts/e2-item-names.py "$BOOK" "$LOOT" \
  --registry "$REGISTRY" --output item_mappings.json
npm run quests:check -- "$BOOK" --registry "$REGISTRY" --mappings item_mappings.json --loot "$LOOT"
npm run quests:check -- "$BOOK" --registry "$REGISTRY" --mappings item_mappings.json --chapter "Chapter name"
```

`BOOK` is `DefaultQuests.json` or the `QuestDatabase.json` of a world, `LOOT` is `DefaultLoot.json`, and `REGISTRY`
is the registry export of the server. Keep books whose text has no license, and everything printed with `--chapter`
or `--json`, out of this repository.

## Names of old items

A book saved in 1.12 names items as they were then. `e2-item-names.py` writes the file that the quest mod reads from
`config/betterquesting/item_mappings.json`. It looks for each item in this order:

1. **Recreated** items come from `scripts/e2-item-names.json`. Check the number of a new entry in the original mod,
   in a recipe or in the code, and not by its look.
2. **Carried** items go through the same conversion as the stacks that players carry, so a quest and an inventory
   always agree on the new item.
3. **Look-alikes** have the shape of the original and nothing else. They are counted and left out, because a reward
   would be a machine that does nothing. `--look` adds them. Registered machines and tools without a function are
   listed as `shells` in `e2-item-names.json`. Take one off the list when it works.

## What the check does

It plays the book. Vanilla items, and what can be crafted from them, can be handed in. A finished quest adds its
rewards, which can open more recipes and quests, until nothing changes.

- **Errors** are faults of the book: quests that require each other, requirements or chapter entries that do not
  exist, and double IDs. The exit status is 1.
- **Quests it would open** is how many more quests could be finished if every item of that mod could be obtained and
  nothing else changed. Use it to choose what to port next.

It knows what machines make only where a pack lists it in `<pack>-machines.json`. It does not know what the world
generates, mobs drop or traders sell. "No known recipe or reward" can
therefore be wrong. It also takes for granted that vanilla items exist, that checkbox, hunt and location tasks can be
done, and it does not compare item data or amounts.

## Enigmatica 2

"Before" uses the registry of the combined build on 2027-01-01. "After" adds the Mekanism alloys, circuits, upgrades and
dusts, the two machines that make them and the Universal Cable. That build has not been made yet.

The prediction was compared with a server that runs Better Questing and the eight tech packs. Of the book's items it
reported 1,155 as missing and the check 1,156. The difference is one Draconic Evolution item.

| | Before | After |
| --- | --- | --- |
| Can be finished, of 863 | 38 | 53 |
| All rewards exist, of 863 | 726 | 766 |
| Both | 22 | 35 |
| Loot items that exist, of 355 | 65 | 66 |

The book has no errors. What is left of Mekanism would still open the most quests, 56, followed by Botania with 55, Draconic Evolution with 52,
and Applied Energistics 2 and Blood Magic with 51 each.

## Quest icons

Use `--json` to inspect `iconGaps` by source mod. Each group counts quest
references and lists distinct source items with metadata and repeat counts.
`tagVariants` counts different parsed tags within each item and damage pair.
Review those separately before mapping. NBT can select different machines
or flowers even when the numeric metadata is identical.
Use `--chapter` to locate affected nodes. A missing display item does not
block a task or reward. The audit uses the same item resolver as the task
checks and assumes vanilla conversions succeed. It skips absent icon fields.
It cannot establish that a registered item has a working model or texture.
Check the graph and detail view in Minosoft after a mapping change.

### Original display icons in Minosoft

In an owner-only rehearsal with the E2 client JARs indexed, save a private
report and build the optional display pack before starting the restored client.

```sh
node scripts/quest-check.mjs "$BOOK" --registry "$REGISTRY" --mappings "$MAPPINGS" --json > "$E2_PRIVATE/quest-report.json"
uv run --locked python scripts/e2-quest-icons.py "$E2_PRIVATE/quest-report.json"
```

The launcher supplies the pack and its index to an icon-aware Better Questing
client. Older clients ignore the index. The adapter verifies archive hashes,
accepts only static single-layer item sprites and skips ambiguous variants.
The client uses these only for unresolved, untagged, damage-zero stacks.
A border marks a missing runtime item. No reward, recipe, task or player
inventory mapping changes. Keep the generated directory private and rebuild
in a fresh rehearsal when the client changes.

For a disposable Mod Lab launch, set `E2_QUEST_CLIENT_JAR` to the absolute
path of your trusted `betterquesting-minosoft.jar` build. Use a rehearsal
with the matching Fabric companion, recovered book and quest mappings.
Run `./forge lab launch betterquesting`. The lab copies only the definition
file and item mappings for the book. Play starts without saved progress.
Client and server mod hashes must both match the staged pairing report.
