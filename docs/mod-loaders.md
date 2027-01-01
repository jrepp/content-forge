# Fabric, Forge and NeoForge on one Minosoft support layer

Status: direction agreed, 1 January 2027. The server side is a design. The Minosoft side was largely built in December
as Minosoft's LOADOUT-7 work, which is not on its main branch yet.

## What already works

LOADOUT-7's own evidence records this on NeoForge 20.4.253 for Minecraft 1.20.4. It was not run again for this page.

- Minosoft answers NeoForge's channel negotiation and joins a server with the original Mekanism 10.5.20.41.
- It maps 24 registries and 29,124 block states from a file that a small server mod exports.
- Mekanism machines, factories, upgrades and generators work with their own screens in Minosoft. Coverage is partial.
- Immersive Engineering is started. Its recipes, models and power transfer have tests.
- Fabric and NeoForge packs feed the same content, recipe, energy and registry services. The engine does not know which
  loader a mod came from.

So other people's NeoForge mods can run as they are, but each one needs its own adapter in Minosoft. The Mekanism and
Immersive Engineering adapters take about 8,800 lines.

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
  Mekanism and Applied Energistics 2 for 1.20.4 both have them. LOADOUT-7 answers with a matching list for the mods it
  knows. Minosoft's main branch does not.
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

LOADOUT-7 has a registry catalog and an exporter for NeoForge. Extend those, and do not add a second format.

Minosoft's main branch now reads `RuntimeRegistryExport`'s file, which assumes Fabric and guesses shapes from our Java classes. That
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

## First step

Bring LOADOUT-7 onto Minosoft's main branch. It changes 836 files. A trial merge on 1 January conflicts in 12 of them.
Land it in parts that can be reviewed: shared services first, then the NeoForge join, then one mod at a time. Run its
tests and repeat the Mekanism join after the merge, because main has moved since December.

## Stages

| Stage | Slices | Done when |
| --- | --- | --- |
| 0. LOADOUT-7 on main | I | Minosoft joins NeoForge 1.20.4 with Mekanism from main, and Fabric still passes |
| 1. Contract on Fabric | A | Blocks, states and items match today's export, in LOADOUT-7's catalog |
| 2. Mojang names, one pack at a time | Owner of each pack | The same GameTests pass |
| 3. Split `forge-utilities` | J, F | Rules import no loader, and tests pass on both 1.20.4 loaders |
| 4. Neutral ID maps and saved schemas | G | Private totals on Fabric are unchanged |
| 5. Minecraft 1.21.1 in Minosoft | I, H | It joins a plain 1.21.1 server, then a bare NeoForge one |
| 6. Converted copy on NeoForge 1.21.1 | All | Block, machine and inventory totals match |

Stages 1 to 4 are useful even if we never leave Fabric. NeoForge 1.20.4 is a test bench and not a destination. Never
open one world with two loaders in turn.

## Decisions

- Change to Mojang names after the open branches land, because it touches every pack.
- Minecraft 1.21.1 in Minosoft is its own project. Packet tables for each version already exist in Minosoft. It has no
  tool that records traffic, so start with a recording proxy that decodes both sides with those tables.
- Still open: which mods run as they are, and which stay sources for our ports.
- Still open: whether Forge is needed. This design leaves room for it and plans no work.
