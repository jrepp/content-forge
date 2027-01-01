# Quests

Our own quest engine, slice K of the [port plan](e2-port-plan.md). It is a mod of its own, `forge_quests` in
`packs/forge-quests`, and needs only Fabric API. It replaces the two mods behind the original book, and has none of
their code.

It runs on the server. Players open the book with `/quests`, or with an item or a block in the tag
`forge_quests:opens_quest_book`. That tag holds the Quest Tome and Quest Lectern of `forge_unification`, if that mod is
there. The book is a chest screen, so every client can show it.

| File | Contents |
| --- | --- |
| `QuestBook` | The quests and their file format. No Minecraft or mod loader code. |
| `QuestProgress` | What a player has done, and every rule about progress and claims. No Minecraft or mod loader code. |
| `Quests` | Loading, tracking and rewards on the server |
| `QuestMenu` | The book on screen |

## Chapters

Each chapter is one file, `data/<namespace>/quests/<chapter>.json`, in the mod or in any data pack. `/reload` reads
them again. [`getting_started.json`](../packs/forge-quests/src/main/resources/data/forge_quests/quests/getting_started.json)
is the first one.

The server checks each file. It leaves out a chapter with a mistake, such as an unknown item or quests that wait for
each other, and logs every mistake. Players keep their progress in it until it loads again.

| Field of a quest | Meaning |
| --- | --- |
| `id` | Name within the chapter. Progress is saved under it, so do not change it later. |
| `title`, `text`, `icon` | What the book shows. `icon` is an item. |
| `after` | Quests of the same chapter that must be complete first |
| `tasks` | All of them must be done |
| `rewards` | The player takes them all at once, and only once |

| Task | Fields | Done when |
| --- | --- | --- |
| `collect` | `items`, `consume` | The player has carried enough of each item. With `consume`, the player hands them over and the quest keeps them. |
| `check` | | The player marks the page as read |
| `kill` | `entity`, `count` | The player has defeated that many |
| `visit` | `dimension`, `x`, `y`, `z`, `range` | The player is within `range` blocks |

| Reward | Fields | Gives |
| --- | --- | --- |
| `items` | `items` | All items |
| `choice` | `items` | One item, which the player picks. A quest can have one choice. |
| `loot` | `table` | What a loot table rolls. A player always gets the same roll for the same quest. |
| `experience` | `points` | Experience points |
| `command` | `command` | Runs a command as the player, with the rights of a game master |

An entry of `items` has an `item`, and can have a `count` and `nbt`. In a task, `item` can be a tag such as
`#minecraft:music_discs`, and `nbt` only has to match in part.

## Saving

Progress is saved in the player's own file, next to the inventory. A reward and the note that it was taken are always
written together, so a crash cannot pay a reward twice or lose it. A reward that does not fit in the inventory stays
in the book.

## Tests

In `packs/forge-quests`, `gradle test` checks the rules. `gradle runGametest` finishes the whole first
chapter on a real server and claims each reward twice. It needs `eula=true` in `build/gametest/eula.txt`.

## Not done yet

- The importer for Better Questing files, and progress from the restored world
- Parties, repeatable quests and quests that wait for another chapter. The original book has none of the last two.
- A screen of its own in Minosoft
