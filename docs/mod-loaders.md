# Fabric, Forge and NeoForge on one Minosoft support layer

Status: proposal, 1 January 2027. It comes from reading source and documentation. No NeoForge server has been run yet.

## Design

Share what the server tells the client, and not the loader. Each server process runs one loader. Mods of different
loaders meet in our manifests, in the converter and in Minosoft.

```text
        private 1.12 save + pinned archives
                       |
         converter -> neutral records + ID maps
                       |
    rules: plain Minecraft code, Mojang names
    ports: registration, events, transfer, energy, payloads, menus
             |                    |
      Fabric adapter       NeoForge adapter     (Forge: later, if needed)
             |                    |
       Fabric server       NeoForge server
             +---- client contract ----+
                       |
    Minosoft: one handshake per loader -> one registry, shapes, menus, screens
```

## What stands in the way

- **Minecraft version:** Minosoft speaks 1.20.4 at most. NeoForge 1.21.1 needs a new protocol first, including item
  components in place of item NBT. NeoForge 1.20.4 uses the protocol that Minosoft already has.
- **Channels:** NeoForge turns away a client that is not NeoForge if any mod has a channel that is not optional.
  Mekanism and Applied Energistics 2 for 1.20.4 both have them. Minosoft would have to answer the negotiation with a
  matching list, which it must know beforehand.
- **Joining is not enough:** Minosoft ignores packets on channels it does not know. Each mod's screens still need
  Minosoft support.
- **Name clash:** `forge-unification` contains 16 classes of its own under `net.minecraftforge` and `net.neoforged`,
  and bundles the NeoForged event bus. Keep them in the Fabric adapter, away from the real loader.
- **Mapping layers:** Sinytra Connector (Fabric mods on NeoForge) and Kilt (the reverse) have no 1.20.4 build. Both
  have one for 1.21.1. Kilt calls itself highly unstable and warns that it may break worlds.

## Our code today

Of 121 Java files in the packs, 47 mention Fabric. Most of that is entry points, events and item groups, which need
only thin adapters. The Transfer API is used in three files and needs a real interface. Energy is our own, items
mostly use vanilla inventories, and fluids are stored in millibuckets, so those rules can move as they are.

Mod code uses Yarn names, and NeoForge uses Mojang's. Yarn ends at 1.21.11, so the change is coming on Fabric too.

## Client contract

Minosoft now reads `RuntimeRegistryExport`'s file, which assumes Fabric and guesses shapes from our Java classes. That
cannot work for other people's mods. Version 1 of the contract should hold:

| Part | Content |
| --- | --- |
| Header | Contract version, Minecraft version, loader and version, content hash |
| Registries | Blocks, items, entities, menus, block entity types and fluids with their number |
| Blocks | Ordered states, light and the real collision boxes of each state |
| Channels | ID, version, phase, direction and whether it is optional |
| Menus | Layout, slots and synced fields |
| Capabilities | Items, fluids and energy by side, in millibuckets and whole energy units |
| Sources | Source mod, ID and version of each target |

Fabric and NeoForge sync registry IDs but not the order of block states, so each loader needs this export. Keep it a
trusted local file. Sending it over the network needs a separate security review.

Build shared code as a common module with thin loader modules, in the style of MultiLoader-Template. It adds no
library at runtime. Architectury would, and our use of loader features is small.

## First experiment

Use a disposable NeoForge **1.20.4** server without the restored world:

1. Connect Minosoft as it is to a bare server. This should work.
2. Add Mekanism. This should be refused.
3. Add a NeoForge reply to Minosoft, with a channel list exported from the server. Join, and compare one Mekanism
   block state with the server.

If step 3 needs a copy of Mekanism's packets to work at all, running such mods directly is too costly. We then keep
porting them from source.

## Stages

| Stage | Slices | Done when |
| --- | --- | --- |
| 0. Experiment | A, I | All three results are recorded |
| 1. Contract on Fabric | A | Blocks, states and items match today's export |
| 2. Mojang names, one pack at a time | Owner of each pack | The same GameTests pass |
| 3. Split `forge-utilities` | J, F | Rules import no loader, and tests pass on both 1.20.4 loaders |
| 4. Neutral ID maps and saved schemas | G | Private totals on Fabric are unchanged |
| 5. Minecraft 1.21.1 in Minosoft | I, H | It joins a plain 1.21.1 server, then a bare NeoForge one |
| 6. Converted copy on NeoForge 1.21.1 | All | Block, machine and inventory totals match |

Stages 1 to 4 are useful even if we never leave Fabric. NeoForge 1.20.4 is a test bench and not a destination. Never
open one world with two loaders in turn.

## Open decisions

- Run the 1.20.4 experiment first.
- When to change to Mojang names. It touches every pack, so open branches should land first.
- Whether Minecraft 1.21.1 in Minosoft becomes its own project.
- Whether other mods run as they are, or stay sources for our ports.
- Whether Forge is needed. This design leaves room for it and plans no work.
