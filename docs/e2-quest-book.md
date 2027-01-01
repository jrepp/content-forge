# Enigmatica 2 quest book

What the quest book is made of, where its source is, and how we could keep our own. Counts come from the pack's
public `config/betterquesting/DefaultQuests.json` at `EnigmaticaModpacks/Enigmatica2@fffb7ec`. The saved world
has the same 863 quests, and 862 of them are identical.

## Findings

- The pack uses **Better Questing**, not FTB Quests.
- The format is simple. Four kinds of task and four kinds of reward cover every quest.
- No prerequisite crosses from one chapter to another, so chapters can be rewritten one at a time.
- Both halves of the original mod are open source under MIT. We can fork them.
- The quest text has no license, so it must stay out of this public repository. That includes translations and
  close rewording. Quests that we publish need our own words.

## Contents

| Part | Count | Notes |
| --- | --- | --- |
| Quests | 863 | 15 are in no chapter |
| Chapters | 25 | 12 to 56 quests each |
| Prerequisites | 924 | None is missing. 51 quests have none. |
| Text | About 39,000 words | 114 quests use color codes |
| Retrieval tasks | 866 | 4 consume the items, and 94 also match item data |
| Checkbox tasks | 30 | |
| Hunt and location tasks | 2 and 1 | |
| Item rewards | 806 | Loot chests appear 709 times |
| Choice rewards | 95 | |
| Command rewards | 16 | All are `/say` |
| Experience rewards | 11 | |
| Loot groups | 5 | 355 rewards, from common to legendary |
| Repeatable quests | 0 | |

28 references, half in tasks and half in rewards, are placeholders for items that were already missing when
the pack was saved. 60 quests need no mod
item, 789 need items of one mod and 14 need several.

## Chapters

Each chapter follows one mod, so the state of that mod's port decides what happens to its quests.

| Chapters | Quests | Port |
| --- | --- | --- |
| Vanilla & Info | 12 | Nothing to port |
| Mekanism 1 and 2, Applied Energistics 2, Tinkers' Construct, Immersive Engineering, Forestry, Ender IO, Actually Additions, Thermal Expansion, Beating Starvation (HarvestCraft), Industrial Foregoing, Extra Utilities | 413 | Assigned to a tech pack, in progress |
| IndustrialCraft, NuclearCraft, RFTools, Environmental Tech | 115 | Assigned to `forge_reactors`, in progress |
| Botania, Blood Magic, Thaumcraft, Astral Sorcery | 177 | Assigned to `seven_kettles`, in progress |
| Draconic Evolution, Advanced Rocketry | 87 | Assigned to `forge_utilities` and `forge_cybernetics`, in progress |
| Ancient Warfare, Embers | 44 | No port assigned |

Cyclic and Natura have no chapter. New quests could cover them.

## Source to fork

| Source | License | Pinned | Use |
| --- | --- | --- | --- |
| [Funwayguy/BetterQuesting](https://github.com/Funwayguy/BetterQuesting), branch `1.12` | MIT | `414be1e` | Quest model, parties, progress |
| [Funwayguy/StandardQuestingPack](https://github.com/Funwayguy/StandardQuestingPack), branch `1.12` | MIT | `93c076f` | Tasks, rewards and loot chests |
| [CleanroomMC/BetterQuesting](https://github.com/CleanroomMC/BetterQuesting) | MIT | | Later 1.12 fixes |
| [GTNewHorizons/BetterQuesting](https://github.com/GTNewHorizons/BetterQuesting) | MIT | | The most active fork, for 1.7.10 |
| [FTBTeam/FTB-Quests](https://github.com/FTBTeam/FTB-Quests) | None given | | Reference only. It has a Fabric 1.20.4 build, `2004.2.3`. |
| [bgottfried91/enigmatica2-ported](https://github.com/bgottfried91/enigmatica2-ported) | None given | | Reference only. An unofficial Forge 1.20.1 port with converted chapters and an audit. |

Checked on 2027-01-01: no Better Questing runs on Minecraft 1.20.4. The original stopped in 2020, and its 1.14 and 1.15
branches never worked. CleanroomMC maintains it for 1.12.2 and GTNewHorizons for 1.7.10. A fork announces a 1.21.1
NeoForge port, but its branch is still the 1.12 code.

No maintained Better Questing was found for Minecraft 1.20.4. About half of its 1.12 classes are client screens,
and Minosoft cannot run those. FTB Quests has the same problem, because its book is a client screen too.

## Progress to keep

The saved world has quest progress of 12 players: 1,081 completions of 465 quests in 25 chapters. 1,053 of them are
claimed, so their rewards must never be paid again. The other 28 still have rewards to collect. 21 players also have
partly finished tasks. Nobody shares a party.

Progress is stored by the quest's number in the original book. Every quest of ours that replaces an original has to
name that number, so that the import can find it. Completions without a quest of ours stay in the saved file until
there is one.

## Plan

We build our own engine, as slice K of the [port plan](e2-port-plan.md). Fork the MIT rules, not the screens:

1. **Engine.** Add a server module with the quest graph, four tasks, four rewards, the loot table and atomic
   claims. Leave out the other task types until a quest needs one.
2. **Format.** Keep our quests as one readable file per chapter, with item IDs that the server checks at startup.
3. **Importer.** Read the private Better Questing files into that format. Report each item that does not resolve.
   The result stays private.
4. **Progress.** Conversion already records completions as advancements and keeps claims privately. Import both by
   quest ID, and never issue a claimed reward again.
5. **Screen.** Draw the book in Minosoft from data that the server sends. A plain chest menu can come first.
6. **Content.** Start with Vanilla & Info, then one mod chapter whose port works. Write our own text, and drop or
   replace quests for mods that we do not port.

**Done:** steps 1 and 2 in the `forge_quests` mod, and our own version of Vanilla & Info, "Getting started". [Quests](quests.md) describes them.

Slice K owns steps 1 to 3 and 6. G supplies the saved progress, H draws the Minosoft screen and A owns registrations.
