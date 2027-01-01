# Minosoft requirements for the NeoForge dual-loader recovery layer

Status: requirements draft — evidence-backed, pre-spike.
Decision underwritten: recovery packs build for **Fabric 1.20.4 (shipped default) and
NeoForge 1.20.4 (additive)** so the Minecraft version stays constant and Minosoft's
requirements do not change.

## Why the Minecraft version must stay constant

Minosoft's modded-server support is qualified per Minecraft version, per feature,
against pinned sources. Every new (version × mod × feature) triple is a new
qualification campaign. Keeping 1.20.4 means the recovery packs' second build
inherits the already-evidenced baseline:

- Protocol/registry/login: NeoForge **20.4.253** authority evidenced
  (`doc/agents/evidence/2026-12-11-mekanism-security-controls.md` — live join,
  login-identity retention, container/screen sync, `PacketGuiInteract` round-trips).
- Mod-JAR asset pipeline: item/world model loading from pinned mod JARs with
  element/face ExtraFaceData lighting and AO
  (`2026-12-11-neoforge-model-lighting.md`).
- Protocol versions: 1.7–1.20.4 fully supported; 1.21.1 supported but requires
  unpublished data (ReadMe) — so 1.20.4 is the safe constant.

## Requirements

| ID | Requirement | Evidence | Gap |
| --- | --- | --- | --- |
| R1 | Recovery packs produce NeoForge 1.20.4 builds from the same source tree (dual-loader layer) | Build-level work only; no client change | New build configs (ModDevGradle) + loader glue per pack |
| R2 | NeoForge registry sync, login identity retention, container/screen sync, interaction packets on a multi-mod 1.20.4 server | Mekanism LOADOUT-7 checkpoints | None for recovery packs (server-side mod, client renders from resource pack) |
| R3 | Mod-JAR asset loading (blockstates/models/textures) | Pinned Mekanism model pipeline | ForestryCE JAR assets are vanilla-style models + tint — low risk, must be re-qualified per the pinned-source methodology |
| R4 | Foliage tint rendering | Vanilla leaves tinting | ForestryCE leaves use biome/fixed tint — verify in the ForestryCE qualification pass |
| R5 | ForestryCE content on 1.20.4 | ForestryCE branches are 1.19.2/1.20.1/1.21.1 | **Backport the 1.20.1 branch to NeoForge 20.4.x** (bounded: one mod, adjacent version, same mappings family) |
| R6 | ForestryCE machine GUIs / custom renderers | Mekanism pattern: per-feature qualification lanes | **Out of scope for the first adoption** — the save-relevant Forestry surface is world blocks/saplings/fruit, not GUIs |
| R7 | World conversion: recovered leaf states → ForestryCE species blocks | Recovery already records species/variant per state (`original.species`, `@variant`) | Conversion pass over region files using the ID maps |
| R8 | Acceptance evidence re-run on NeoForge | Current evidence is Fabric-based | Lab sweep re-run after the NeoForge server swap |

## Non-requirements (explicit)

- Forestry genetics, bee pollination, breeding, farm engines: these are
  ForestryCE's own code running verbatim — no Minosoft work, no recovery work.
- Machine GUI qualification: deferred until after world-block acceptance.
- 1.21.1: revisit only if a ForestryCE feature requires it (protocol data gap
  makes it the expensive lane today).

## Validation plan (after the dual-loader spike)

1. Recovery packs (start: forge-smeltery) build both jars from one tree;
   Fabric jar byte-comparable to today's.
2. NeoForge 1.20.4 server hosts: recovery pack + ForestryCE 1.20.4 backport.
3. Minosoft joins; covers: world render of recovery blocks + converted Forestry
   species leaves; break/place; container interactions per R2 evidence class.
4. Lab acceptance sweep re-run against the NeoForge server (R8).

## Notes

- Forestry original (1.12.2) is LGPL v3; ForestryCE inherits it. Behavioral
  derivation into the GPL-3.0-or-later recovery packs is license-compatible;
  carry attribution in the packs that port ForestryCE logic.
- The existing Fabric-side NeoForge event-bus shim (`NeoPortEvents`,
  `net.neoforged:bus`) is reused inverted on the NeoForge build: real NeoForge
  events rebroadcast onto the packs' internal event surface.
