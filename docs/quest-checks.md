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

It does not know what machines make, what the world generates, mobs drop or traders sell. "No known recipe or reward" can
therefore be wrong. It also takes for granted that vanilla items exist, that checkbox, hunt and location tasks can be
done, and it does not compare item data or amounts.

## Enigmatica 2

With the registry of the combined build on 2027-01-01 and the 84 names found for the book and its loot:

| | Count |
| --- | --- |
| Quests | 863 |
| Can be finished | 38 |
| All rewards exist | 726 |
| Both | 22 |
| Loot items that exist | 65 of 355 |

The book has no errors. Mekanism would open the most quests, 71, followed by Botania with 55, Draconic Evolution with 52,
and Applied Energistics 2 and Blood Magic with 51 each.
