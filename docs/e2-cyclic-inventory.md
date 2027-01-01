# Cyclic block inventory

This is the source ID list for slice J of the E2 port plan. It covers every block the restored pack registered under `cyclicmagic`, whether or not anyone placed it.

| Count | Blocks |
| ---: | --- |
| 93 | registered in the saved pack |
| 46 | ported. The machines cover all 140 placements in the restored world |
| 47 | remaining, with no saved placement |

The IDs come from the block registry in the saved `level.dat`, and the placements from the private block count of the whole save. The pack used Cyclic 1.20.8. Behavior was read from branch `trunk/1.12` at `6f43f36`, which is MIT licensed.

## Ported

| Source ID | Forge Utilities ID |
| --- | --- |
| `auto_crafter` | `auto_crafter` |
| `block_anvil` | `powered_diamond_anvil` |
| `block_hydrator` | `hydrator` |
| `block_library` | `ender_bookshelf` |
| `block_library_ctrl` | `ender_library` |
| `block_storeempty` | `fluid_storage_tank` |
| `block_workbench` | `stone_workbench` |
| `dice` | `dice` |
| `fan` | `fan` |
| `fire_starter` | `fire_starter` |
| `harvester_block` | `harvester` |
| `imbuer` | `imbue_station` |
| `melter` | `melter` |
| `placer_block` | `block_placer` |
| `trash` | `trash_void` |

The 17 plates keep their source IDs:

- Slime plates: `plate_launch_small`, `plate_launch_med`, `plate_launch_large`, `plate_launch_extra`
- Conveyor belts: `plate_push`, `plate_push_corner`, `plate_push_med_angle`, `plate_push_slow`, `plate_push_slow_corner`, `plate_push_slow_angle`, `plate_push_slowest`, `plate_push_slowest_corner`, `plate_push_slowest_angle`, `plate_push_fast`, `plate_push_fast_corner`, `plate_push_fast_angle`
- Aerial Faith Plate, with saved settings: `plate_vector`

### Simple blocks

The module registers the 14 simple blocks. Craft the Fire Starter and connect it to a flux cell
or power grid to ignite normal, dark, or frost fire. Select the fire type, offsets and optional
redstone control from the machine panel.
They keep their source IDs. Planting `sprout_seed` creates the magic bean sprout.

- Scaffolding: `block_fragile`, `block_fragile_auto`, `block_fragile_weak`
- Contact damage and shearing: `spikes_iron`, `spikes_diamond`, `block_shears`
- Fires: `fire_dark`, `fire_frost`
- Plants: `apple`, `sprout`
- Others: `glass_strong`, `button_large`, `doorbell_simple`, `block_soundproofing`

## Remaining

The groups follow what each block needs. All of them need registration through slice A.

| Group | Count | Needs |
| --- | ---: | --- |
| Redstone | 8 | nothing else |
| Area effects | 4 | nothing else |
| Unpowered machines | 3 | the machine screen already in the module |
| Powered machines | 13 | machine power, already in the module. Three also hold fluid |
| Fluid machines | 4 | fluid blocks for some of their work |
| Fluid blocks | 6 | slice F, for the shared fluid registry |
| Batteries and transfer nodes | 5 | slice F, for the network contract |
| Client display | 4 | slice I and a Minosoft renderer or sound hook |

### Redstone

`clock`, `moon_sensor`, `target`, `entity_detector`, `wireless_transmitter`, `wireless_receiver`, `password_block`, `beacon_redstone`

### Area effects

`magnet_block`, `magnet_anti_block`, `water_candle`, `sprinkler`

### Unpowered machines

`block_miner`, `block_vacuum`, `beacon_potion`

### Powered machines

- Items only: `auto_packager`, `block_disenchanter`, `block_fishing`, `block_forester`, `block_miner_smart`, `block_user`, `builder_block`, `builder_pattern`, `dropper_exact`, `void_anvil`
- With a tank: `block_enchanter`, `dehydrator`, `fluid_drain`

### Fluid machines

`block_anvil_magma`, `exp_pylon`, `fluid_placer`, `solidifier`

### Fluid blocks

`amber`, `biomass`, `crystal`, `milk`, `poison`, `xpjuice`

### Batteries and transfer nodes

`battery`, `battery_infinite`, `cable_wireless`, `cable_wireless_energy`, `cable_wireless_fluid`

### Client display

`block_screen`, `screen_target`, `laser`, `sound_player`

## Not in this pack

Cyclic also contains pipes, pumps, peat machines, an uncrafting grinder and ores for other dimensions. The saved registry has none of them, so they are outside this port. The mod has settings that turn them off. The pack's own settings file was not available to confirm that.

## Newer content

Cyclic's 1.20.1 version, also MIT, treats these blocks much as 1.12 did. It adds fire and curse spikes, and diamond
and emerald apple sprouts. They are not in the save, so they can follow as new content.

## Order of work

1. Redstone and area effects. These 12 blocks need no shared interface.
2. The 17 powered and unpowered machines, on the machine base that the first fourteen use.
3. Fluid blocks, fluid machines, batteries and transfer nodes, after slice F settles its contracts.
4. Client displays, with slice I.

Import Cyclic's original art with each block, and list any stand-in in the same change.

## Gaps

- The count covers placed blocks only. Cyclic blocks stored as items in chests or player inventories belong to slice G's audit.
- Cyclic's items are not listed here. The seven that restored players carried have first behavior tests.
- The groups come from reading the source. No remaining block has been tested.
