<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Seven Kettles

**Planned opt-in survival modpack · `seven_kettles` · 2026-12-11**

A stilt hut has started walking. Follow its trail of spilled potions from a
one-room apothecary to a witch who wears an entire village of huts as a crown.
Each victory teaches one piece of counter-magic. By the seventh kettle, the
player can read a witch's next spell from the shape of her hat.

This is the [content backlog](quality-backlog.md) design for the opt-in Seven
Kettles mod pack. All seven new witches use GeckoLib, including the first. A
[runnable isolated dojo](seven-kettles-dojo.md), Fabric gameplay module and
original retained artwork now exist; see that guide for exact reference/native
evidence and remaining routes. Seven furnished swamp huts now use a jigsaw structure set. Multi-hut settlements and ambient survival
spawning remain planned. Keep development evidence separate from release
approval, current loadouts and standalone missing-asset counts.

See also the [material direction](seven-kettles-materials.md) and
[behavior/collision validation contract](seven-kettles-behavior-validation.md).

## What stays and what changes

Use Java Edition 1.20.4 as the behavior reference. The [Mojang hut
description](https://www.minecraft.net/en-us/article/swamp-hut) places a spruce
cabin on log stilts in ordinary swamp, with a high entrance, crafting table,
flower pot, cauldron, witch and cat. The [Java hut](https://minecraft.wiki/w/Swamp_hut)
and [witch mechanics](https://minecraft.wiki/w/Witch) describe a persistent
initial witch and black cat, a structure-defined witch-only hostile spawn volume,
situational splash attacks and defensive drinking. Verify exact bounds, light
checks, potion choices and timings on the pinned server before tuning.

- Preserve `minecraft:swamp_hut`, its spawn rules even after renovation, its
  residents, vanilla witch drops, raids, transformations and existing farms.
  Leave all vanilla IDs, loot tables and render routes alone.
- Reuse the stilt cabin, alchemy furniture and difficult entrance as a layout
  principle for **new** structures. Build original templates, rigs, skins and
  sounds. Implement the behavior with server rules. No extracted models, code,
  structure files or textures. Cats are never targets or recipe ingredients.
- In each new settlement, give the central cabin a defined 7 × 9 footprint
  and seven-block-high spawn box starting one block below its floor. Store
  orientation and bounds on generation. Place a persistent tier I resident
  and black cat once. Within this box allow only tier I natural monster
  spawns under normal hostile conditions. Do not replace an absent resident
  on load. Higher encounters need a deliberate invitation.

### Finding a coven

Start with one candidate per 16 × 16 chunk region in swamp or mangrove swamp.
Reject sites within 96 blocks of a vanilla hut or village or overlapping other
structures. Each accepted site has three cabins, a dry 25 × 25 court and a
cauldron ring. Choose three distinct cabin designs from the tier table, one
central and two satellites. Any ring supports the whole ladder regardless of
architecture. Use the tier VII design as a rare court surround.

At night add tier I patrols of two on valid dark ground in those biomes.
At occupied sites try one satellite pair every 120 seconds under the same
conditions. Share a ceiling of six pack witches within 96 blocks across
ambient sources, include residents in the count, respect the hostile cap
and suppress patrols during a court fight. Recheck at spawn time. Never
spawn on Peaceful, with mob spawning disabled, or inside vanilla structures.
Natural patrols despawn normally. Target **at least triple** the distinct
witches seen per swamp night on paired routes versus vanilla. Measure total
hostiles and frame time too, so density gains do not hide crowding.

For old worlds or unlucky seeds, surround a water-filled cauldron with eight
planks in a clear outdoor Overworld court. Use a glass bottle on it while
sneaking to request a temporary ring. Show the footprint, obstruction or
overlap error and require a second use. No terrain replacement. The ring
offers tier I for free and the same progression as a generated court.
This path needs no biome, structure, random drop, moon phase or world reset.

## Magic schools and silhouettes

Each school changes movement and attack language as well as outfit. The witch
must read at a distance and remain distinctive without color or sound. The
current denser source rigs have 118–148 cubes, 14–21 bones and faceted clothing,
face and equipment details; current catalog ingest supplies actual counts and
[model-budget comparisons](content-packs.md) rather than manual estimates.

| Witch | School | Silhouette and movement/shooting language |
| --- | --- | --- |
| Reedwife | Traditional hedge alchemy | Bent pointed hat, patchwork shawl and bottle belt; potion lobs, kiting and drinking pauses. |
| Tallow Aunt | Candle/fire | Broad melting wax mantle and candle spire; fan shots, hot ground and a relighting pause. |
| Briar Midwife | Nature | Branching antlers, leaf mantle, basket skirt and root tassels; root lanes, growth and bounded regeneration. |
| Looking-Glass Widow | Lunar illusion | Long split veils, crescent points and mirror wings; hovering feints, echoes and delayed shots. |
| Bellweather, the Blood Cantor | Blood ritual | Horned ritual headdress, crimson stole and orbiting vials; siphon pulses, three tolls and interruptible healing. |
| Housewalker | Storm / living-house | Chimney stilts, cabin hat and lightning rod; long strides, predicted landings and storm arcs. |
| Mother of Midnight | Cosmic synthesis | Constellation mantle, broad night train and six orbiting roofs; hovering three-phase ritual combining earlier spell languages. |

Audio can use development fallbacks while original sounds are requested. The
pack-owned audio queue retains warning, cast and movement requests for every
school and shared counter/phase cues. Text and shape must still carry the tells.

## Seven encounters

Values are starting targets for solo Normal at 20 ticks per second. IDs below
are the entity and asset basenames. Each named drop is guaranteed per eligible
player. Every tier adds a readable motion to the preceding brewing vocabulary.

| Tier · ID · HP | Silhouette and home | Threat, protection and player response | Unique harvest |
| --- | --- | --- | --- |
| I · Reedwife · `reedwife` · 26 | Bent reed brim, bottle apron. A low marsh still with a ladder missing its last rung. | Lob Slowness at range, Poison on healthy targets, Weakness up close, otherwise Harming. Drink to heal or resist hazards. Close in during the raised-bottle pause. No ward. | Reed wick |
| II · Tallow Aunt · `tallow_aunt` · 40 | A tall cone runs with wax. Three candle stubs mark the mangrove chandlery. | A fan of three hot splashes leaves a dry lane. A wax mantle seals her while she relights it. Aim the **Snuffer** at her raised brim when the candles lean inward. | Cold tallow |
| III · Briar Midwife · `briar_midwife` · 56 | Basket skirt, root fingers and a thorn arch. Her nursery hangs over a flooded bank. | Root lines slow, then a poison circle blooms. A vine cage catches incoming hits. Use the **Unpicker** on the knotted root beneath her pointing hand, then step across the broken line. | Heart knot |
| IV · Looking-Glass Widow · `glass_widow` · 76 | Split veil and two back-to-back hats. A reflection pool divides her twin huts. | Two harmless echoes mimic a delayed splash. Only the real witch tips her bottle before the echo. Point the **Trueglass** at that body to dispel both and strip the mirror ward. | Silvered tear |
| V · Bellweather · `bellweather` · 104 | Bell-shaped cloak with a swinging clapper. A leaning belfry rises above the reeds. | Three tolls send ground rings with a gap under the lifted hem. The last heals her behind a sound ward. Use the **Mute Bobbin** on the clapper between the second and third toll to cancel the heal. | Silent tongue |
| VI · Housewalker · `housewalker` · 144 | A witch on crooked chimney stilts with a cabin for a hat. Her roost stands on giant footprints. | Stomp marks predict the next two landings. A walking threshold diverts hits. Stand outside the prints and use the **Hobble** on the planted foot during the second landing to ground the cabin. | Threshold key |
| VII · Mother of Midnight · `mother_midnight` · 320 | Mega god-tier witch, six blocks tall. Six tiny roofs orbit a seventh cauldron hat above a sweeping night skirt. Her court resembles a drowned village. | She brews the sky in three phases. Use the **Dawn Spindle** to unwind each ward, then attack the exposed witch. | Midnight Crown, Everfull Kettle and treasure |

### Crafting and recovery

On first use, the ring lists the next opponent, the required recipe and a
sketch of the opening. Show a practice tell at no cost. Use ordinary shapeless
crafting-table recipes, one of each listed ingredient for one reusable tool.
The ring checks the highest consecutive clear recorded for that player and
possession of the matching tool. The tool must also be **used successfully**
during combat. A borrowed tool alone cannot skip tiers.

| To face | Clear first | Craft | Ingredients |
| --- | --- | --- | --- |
| I | None | None | Ordinary survival equipment |
| II | I | Snuffer | Reed wick + iron ingot + stick |
| III | II | Unpicker | Cold tallow + iron ingot + string |
| IV | III | Trueglass | Heart knot + glass + gold ingot |
| V | IV | Mute Bobbin | Silvered tear + wool + string |
| VI | V | Hobble | Silent tongue + chain + leather |
| VII | VI | Dawn Spindle | Threshold key + gold ingot + redstone dust + amethyst shard |

A direct player kill of an ambient Reedwife also earns I. Record each clear
and its reward entitlement atomically by player and encounter UUID. Claim at
any ring with inventory space. Retain unclaimed items across logout, death
and restart. Reissue a lost tier I–VI ingredient to its owner at a ring once
per day after that clear, or replay any cleared encounter immediately for a
fresh drop. Keep all earlier tools. No recipe consumes a prior tool or its
own target's loot. The final fight needs only the Spindle.

### Running the court

- Require a court clear of hostiles before starting.
  Confirm the tier and opt in one to four players within 12 blocks. Each must
  qualify. Lock one encounter per court and exclude other courts within 96
  blocks. Add 50% base HP per extra participant. Exclude outsiders from
  encounter damage and rewards. Show a return boundary before a player exits.
- Repeat a signature tell every 12 seconds while shielded. Give at least two
  seconds to respond with a shape, sound and subtitle. Use a six-block,
  line-of-sight interaction against the indicated target. Project high cues
  onto reachable ground markers. Wrong uses explain the miss and retry after
  one second. A correct use by anyone opens the ward for eight seconds for
  the party. Show time remaining. Cap healing at 10% of starting HP per fight.
- For tiers II through VII the server checks ward state before **all** damage,
  including indirect damage, falls and hazards. During openings accept participant damage and attributed
  projectiles only. Leash to the court and recover stuck entities to safe
  floor. Death, disconnect or retreat of the whole party for 30 seconds
  cancels the fight without rewards or tool loss from use. Clear hazards and
  locks on cancellation, difficulty change, unload or restart. Preserve clear
  records. Never destroy blocks or summon persistent minions.

### The seventh brew

Clamp damage at ⅔ and ⅓ HP and close the ward at each transition. An open
window can never skip a phase. Allow only one damaging pattern at a time.
Repeat the current tell if the window expires.

1. **Skim the wax.** Roof candles tilt over a thorn spiral. Dodge through the
   unlit wedge and use the Spindle on its wick mark before the spiral shuts.
2. **Still the bell.** Reflections ring out of step. Follow the only veil
   that lifts early and use the Spindle on its shadow after toll two.
3. **Stitch the dawn.** The whole village rises. Two footprints fall, then
   the cauldron pours a widening night pool. Touch the second footprint with
   the Spindle from the dry edge to reverse the pour and expose her heart.

On first clear give each participant **both pack-exclusive relics**, eight
diamonds and one enchanted golden apple. The wearable **Midnight Crown**
converts one incoming harmful potion every 60 seconds into four HP of healing.
The **Everfull Kettle** fills one empty bottle with a chosen Healing II,
Fire Resistance or Swiftness potion per Minecraft day. Persist cooldowns per
player across swaps and relogs. Neither opens wards. Repeat clears grant one
diamond and four glowstone dust per participant once per game day, otherwise
practice only. Reserve the best rewards in the pack for this fight.

## Production contract

Target Java 1.20.4, Fabric Loader 0.15.11 and
[GeckoLib Fabric 4.4.4](https://modrinth.com/mod/geckolib/version/4.4.4).
These follow the sibling Minosoft checkout's `modpacks/fabric-stack/pack.toml`
and `mods/geckolib.pw.toml` within that pack. Pin Fabric API, editor, codec,
JAR hashes and client/server revisions in the new profile before implementation.

- **Content Forge** retains original Bedrock Entity `.bbmodel` sources and
  exports, templates, item art, sound and localization inputs, ownership,
  hashes and review evidence. Follow [GeckoLib acceptance](geckolib-acceptance.md)
  and the [asset standard](asset-style-standards.md).
- **Fabric gameplay prototype** implements the dojo/ring slice and owns registries, structures, AI, crafting,
  damage, loot, persistence and party synchronization on the server. A reference
  client supplies GeckoLib models, controllers and renderers. A resource pack
  alone cannot implement these mechanics.
- **Minosoft integration prototype** maps the same IDs and state to native
  routes. Use the dojo evidence guide for verified routes. Inspect sibling `doc/Assets.md`, `doc/agents/areas/08-modding.md`
  and `doc/agents/acceptance/geckolib-coverage.md`. The existing `Witch.kt`
  reads vanilla drinking state. It does not provide custom encounter logic.
  The source-native adapter covers selected geometry, animation and controller
  cases. Custom registry synchronization, living entity factories, interactions,
  equipment, HUD and live event parity all need proof. Keep incomplete routes out of compatibility claims; the dojo guide records
  the implemented handshake and its current version/route limits.
  Do not assume an unchanged Fabric client JAR runs in Minosoft.

### Models, motion and events

Under `assets/seven_kettles/` pair `geo/<id>.geo.json` with
`animations/<id>.animation.json` and `textures/entity/<id>.png` for **each**
witch. Bind `geometry.<id>` explicitly in both runtimes following
[GeckoLib 4 model resources](https://github.com/bernie-g/geckolib/wiki/Geckolib-4-Changes).
Use the same basename rule for tools and relics with `textures/item/` or
`textures/armor/` and unique IDs. Use cubes, opaque pixel art, linear keys,
positive scale and one atlas per rig. Keep boots planted at the root. Parent
head and hat to torso, bottle to right hand, focus to left and skirt and legs
to root. Add named pivots for each signature tell. Widow echoes reuse her
geometry. The boss roofs are bones. Use vanilla projectiles, blocks and
particles for world effects.

| Controller | Required clips per witch under `animation.<id>.` | Timing at 20 Hz |
| --- | --- | --- |
| Base | `idle`, `walk` | 40 and 20 tick loops |
| Action | `drink`, `throw`, `signature`, `break_ward`, `hurt`, `death` | 32, 24, 80, 12, 6 and 20 ticks, once. Tier I uses a bottle feint and a stagger in the two ward slots. |
| Boss action variants | `still_bell`, `stitch_dawn`, `ascend` | Phase one uses signature. Next two use 80 ticks each. Transition takes 40 ticks. |

Action owns the upper body during casting. Death overrides everything.
Suppress hurt motion during a tell. For signature clips mark warning at tick
4, target reveal at 20, counter valid at 20–59, release at 60 and recovery
through 79. Bell tolls at 4, 20 and 60. Footfalls at 4 and 20. Cancel release
on a valid counter. Throw releases at 16 and drink resolves at 32. Server
broadcasts encounter ID, entity ID, action sequence, start tick, phase, target
position and ward expiry. Clients seek on late join, ignore stale sequences
and deduplicate cue IDs per sequence. Keyframes drive cosmetic sound and
particles only. Server time controls all hits and rewards. Test interruption,
dropped frames and reload against server logs.

### Estimated first release inventory

| Deliverable | Planned quantity |
| --- | --- |
| GeckoLib witch sets | 7 sources, 7 geometry files, 7 animation files with 59 clips, 7 atlases |
| GeckoLib gear | 6 tools and 2 relics with 8 more source/geometry/animation/texture sets and two clips each, idle and activate |
| Inventory | 14 item definitions with static GUI models and icons for six ingredients, six tools and two relics. Test held, dropped and worn routes separately. |
| World and data | 7 cabin/court designs, 1 settlement placement set, 1 temporary ring rule, 6 recipes, 7 reward tables and 7 progress records per player |
| Feedback | 7 distinct warning sounds, 3 shared success/miss/phase sounds, subtitles, one English language file and 7 field-guide entries |

## Delivery and acceptance

1. **Prove the route.** Lock an isolated profile. Export Reedwife and Snuffer,
   validate hashes and bones, compare poses and cue timestamps with upstream
   at rest, warning, release and recovery. Confirm a live server spawn, tool
   use and reload on both clients before multiplying rigs.
2. **Ship a test slice of I–II.** Compare matching seeds with the pack off
   and on. Check original hut residents, bounding boxes, renovated farms
   and raid behavior. Test the temporary ring from an empty save, a blocked
   site, wrong tools, forced losses and repeated claims.
3. **Complete III–VI.** Run the whole recipe graph solo without lucky drops.
   Test cap pressure across ten paired swamp nights, four-player concurrency,
   spectators, lag, logout, chunk unload and restart. Check each ward rejects
   bypasses and every tell can be identified with sound or color disabled.
4. **Finish VII and review.** Demonstrate all three transitions, no phase
   skips and exactly one first-clear payout under duplicate requests. Aim for
   a 3–6 minute equipped solo finale. Compare all 15 rigs in motion with
   matched reference and Minosoft captures, including inventory, hands, armor,
   native and pinned shader scenes. Record per-route failures, versions,
   drivers, hashes and human decisions separately. Fixture success, studio
   previews and catalog grades cannot substitute for consumer evidence.

Track time to first encounter, retry counts, missed tells by latency, potion
income, hostile displacement and frame cost. Reduce satellite frequency if
density starves other mobs. Widen windows before lowering HP if players miss
readable tells under latency. Decide the registry transport and HUD fallback
during the first slice, then tune court spacing, gear cooldowns and party
scaling from playtests. Hold unsupported routes out of compatibility claims.

The [Witch Hall and cabin kit](seven-kettles-cabin.md) includes a manual exhibition, seven generated huts and the original Crooked Still.
