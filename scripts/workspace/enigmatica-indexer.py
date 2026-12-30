# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Resolve, hydrate, and deeply index Enigmatica 2 1.79 (CurseForge + Forge 1.12.2 JARs + overrides)."""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import gzip
import hashlib
import html
import io
import json
import os
from pathlib import Path
import re
import shutil
import struct
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

USER_AGENT = "ContentForge-EnigmaticaIndexer/1.0"
CF_API_BASE = "https://api.curse.tools/v1/cf"

RELATION_TYPES = {
    1: "embedded",
    2: "optional",
    3: "required",
    4: "tool",
    5: "incompatible",
    6: "include",
}

BYTECODE_SIGNATURES = {
    "coremod-asm": (b"net/minecraft/launchwrapper/IClassTransformer", b"IFMLLoadingPlugin"),
    "mixin": (b"org/spongepowered/asm/mixin",),
    "kotlin-forgelin": (b"net/shadowfacts/forgelin", b"kotlin/Metadata"),
    "scala-runtime": (b"scala/ScalaObject", b"scala/Product$class"),
    "cofh-ecosystem": (b"cofh/core/", b"cofh/api/"),
    "redstone-flux-rf": (b"cofh/redstoneflux/api",),
    "codechickenlib": (b"codechicken/lib/",),
    "mcjty-ecosystem": (b"mcjty/lib/",),
    "mantle-tinkers": (b"slimeknights/mantle/", b"slimeknights/tconstruct/"),
    "llibrary-animation": (b"net/ilexiconn/llibrary/",),
    "ctm-connected-textures": (b"team/chisel/ctm/",),
    "forgemultipart": (b"codechicken/multipart/", b"mcmultipart/api/"),
    "baubles-equipment": (b"baubles/api/",),
    "bookshelf": (b"net/darkhax/bookshelf/",),
    "cyclops-core": (b"org/cyclops/cyclopscore/", b"org/cyclops/commoncapabilities/"),
    "autoreglib-quark": (b"vazkii/arl/",),
    "librarianlib": (b"com/teamwizardry/librarianlib/",),
    "placebo": (b"shadows/placebo/",),
    "chameleon": (b"com/jaquadro/minecraft/chameleon/",),
    "zerocore": (b"it/zerono/mods/zerocore/", b"erogenousbeef/core/"),
    "reborncore": (b"reborncore/",),
    "teslacorelib": (b"net/ndrei/teslacorelib/",),
    "bdlib": (b"net/bdew/lib/",),
    "valkyrielib": (b"com/valkyrieofnight/",),
    "guide-patchouli": (b"vazkii/patchouli/", b"amerifrance/guideapi/"),
    "crafttweaker-jei": (b"crafttweaker/api/", b"mezz/jei/api/"),
    "forge-energy-fe": (b"net/minecraftforge/energy/",),
    "ic2-eu-power": (b"ic2/api/energy/",),
    "ae2-me-network": (b"appeng/api/",),
    "mekanism-gas-api": (b"mekanism/api/gas/",),
    "forge-fluids": (b"net/minecraftforge/fluids/",),
    "thaumcraft-aspects": (b"thaumcraft/api/",),
    "botania-mana": (b"vazkii/botania/api/",),
    "astral-starlight": (b"hellfirepvp/astralsorcery/",),
    "custom-tesr-renderer": (b"TileEntitySpecialRenderer", b"FastTESR"),
    "custom-entity-renderer": (b"net/minecraft/client/renderer/entity/RenderLiving", b"ModelBase"),
    "custom-dimensions-biomes": (
        b"net/minecraft/world/DimensionType",
        b"net/minecraft/world/WorldProvider",
        b"net/minecraft/world/biome/Biome",
    ),
}

SUPPORT_SYSTEM_LABELS = {
    "coremod-asm": ("Coremod / ASM Transformer", "loader"),
    "access-transformer": ("Forge Access Transformer (AT)", "loader"),
    "mixin": ("Sponge Mixin Bytecode", "loader"),
    "kotlin-forgelin": ("Kotlin / Shadowfacts Forgelin", "language"),
    "scala-runtime": ("Scala Language Adapter", "language"),
    "cofh-ecosystem": ("CoFH Core / Thermal Framework", "framework"),
    "codechickenlib": ("CodeChickenLib Rendering & Math", "framework"),
    "mcjty-ecosystem": ("McJtyLib GUI & Machine Framework", "framework"),
    "mantle-tinkers": ("Mantle / Tinkers Modular System", "framework"),
    "llibrary-animation": ("LLibrary Skeletal Entity Animation", "framework"),
    "ctm-connected-textures": ("CTM Connected Textures Pipeline", "rendering"),
    "forgemultipart": ("ForgeMultipart / MCMultiPart Microblocks", "framework"),
    "baubles-equipment": ("Baubles Accessory Slots API", "capability"),
    "bookshelf": ("Bookshelf Library", "framework"),
    "cyclops-core": ("CyclopsCore / CommonCapabilities", "framework"),
    "autoreglib-quark": ("AutoRegLib (Vazkii)", "framework"),
    "librarianlib": ("LibrarianLib UI & Ribbons", "framework"),
    "placebo": ("Placebo Shared Core", "framework"),
    "chameleon": ("Chameleon Storage/Render Core", "framework"),
    "zerocore": ("ZeroCore Multiblock Framework", "framework"),
    "reborncore": ("RebornCore Tech Framework", "framework"),
    "teslacorelib": ("TeslaCoreLib Machine Framework", "framework"),
    "bdlib": ("BdLib (Advanced Generators / Gendustry)", "framework"),
    "valkyrielib": ("ValkyrieLib Multiblock Core", "framework"),
    "guide-patchouli": ("Patchouli / Guide-API In-Game Manuals", "capability"),
    "crafttweaker-jei": ("JEI / CraftTweaker Recipe & Plugin Hooks", "capability"),
    "forge-energy-fe": ("Forge Energy (FE)", "capability"),
    "redstone-flux-rf": ("Redstone Flux (RF)", "capability"),
    "ic2-eu-power": ("IndustrialCraft 2 Energy (EU)", "capability"),
    "ae2-me-network": ("Applied Energistics 2 ME Channels", "capability"),
    "mekanism-gas-api": ("Mekanism Gas & Chemical API", "capability"),
    "forge-fluids": ("Forge FluidRegistry & FluidTanks", "capability"),
    "thaumcraft-aspects": ("Thaumcraft Vis & Aspect API", "capability"),
    "botania-mana": ("Botania Mana Network API", "capability"),
    "astral-starlight": ("Astral Sorcery Starlight API", "capability"),
    "custom-tesr-renderer": ("Custom Java TESR / BlockEntity Renderer", "rendering"),
    "custom-entity-renderer": ("Custom Java Entity Renderer / ModelBase", "rendering"),
    "forge-blockstate-v1": ("Forge Blockstate v1 (forge_marker: 1)", "rendering"),
    "obj-b3d-meshes": ("OBJ / B3D 3D Mesh Models", "rendering"),
    "glsl-custom-shaders": ("Custom GLSL Shaders", "rendering"),
    "custom-dimensions-biomes": ("Custom Dimensions / WorldProviders / Biomes", "worldgen"),
}

DEP_SPEC_RE = re.compile(
    rb"(?:required-after|required-before|after|before):[A-Za-z0-9_.-]+(?:@[\[\(][^\]\)\x00-\x1f]{1,80}[\]\)])?(?:;(?:required-after|required-before|after|before):[A-Za-z0-9_.-]+(?:@[\[\(][^\]\)\x00-\x1f]{1,80}[\]\)])?)*"
)

ZS_BRACKET_RE = re.compile(r"<([a-zA-Z0-9_.-]+):([^>]+)>")
ZS_MODS_RE = re.compile(r"\bmods\.([a-zA-Z0-9_]+)\.")

REPLACEMENT_MAP = {
    "minecraft": {"slot": "core_vanilla_replacement", "packages": ["core"], "status": "in-progress"},
    "chisel": {"slot": "architecture_masonry", "packages": ["veilstone", "core"], "status": "in-progress"},
    "architecturecraft": {"slot": "architecture_masonry", "packages": ["veilstone"], "status": "in-progress"},
    "quark": {"slot": "architecture_masonry", "packages": ["veilstone", "core"], "status": "in-progress"},
    "blockcraftery": {"slot": "architecture_masonry", "packages": ["veilstone"], "status": "in-progress"},
    "chiselsandbits": {"slot": "architecture_masonry", "packages": ["veilstone"], "status": "planned"},
    "ctm": {"slot": "rendering_shader_pipeline", "packages": ["sodium", "iris"], "status": "integrated"},
    "llibrary": {"slot": "animation_entity_runtime", "packages": ["fabric", "geckolib"], "status": "integrated"},
    "thaumcraft": {"slot": "coven_magic_progression", "packages": ["seven_kettles"], "status": "in-progress"},
    "astralsorcery": {"slot": "coven_magic_progression", "packages": ["seven_kettles"], "status": "in-progress"},
    "botania": {"slot": "coven_magic_progression", "packages": ["seven_kettles"], "status": "in-progress"},
    "bloodmagic": {"slot": "coven_magic_progression", "packages": ["seven_kettles"], "status": "in-progress"},
    "roots": {"slot": "coven_magic_progression", "packages": ["seven_kettles"], "status": "in-progress"},
    "psi": {"slot": "coven_magic_progression", "packages": ["seven_kettles"], "status": "planned"},
    "reccomplex": {"slot": "worldgen_surface_encounters", "packages": ["lantern_road", "seven_kettles"], "status": "in-progress"},
    "biomesoplenty": {"slot": "worldgen_surface_encounters", "packages": ["lantern_road", "terralith"], "status": "in-progress"},
    "waystones": {"slot": "worldgen_surface_encounters", "packages": ["lantern_road"], "status": "in-progress"},
    "twilightforest": {"slot": "endgame_frozen_encounters", "packages": ["ashen_winter"], "status": "in-progress"},
    "iceandfire": {"slot": "endgame_frozen_encounters", "packages": ["ashen_winter"], "status": "in-progress"},
    "mowziesmobs": {"slot": "endgame_frozen_encounters", "packages": ["ashen_winter"], "status": "in-progress"},
    "animania": {"slot": "worldgen_surface_encounters", "packages": ["naturalist"], "status": "in-progress"},
    "mekanism": {"slot": "tech_processing_tiers", "packages": ["forge_machinery", "mekanism_1_20_4"], "status": "in-progress"},
    "mekanismgenerators": {"slot": "power_generation_dimensions", "packages": ["forge_reactors", "mekanismgenerators_1_20_4"], "status": "in-progress"},
    "mekanismtools": {"slot": "tech_processing_tiers", "packages": ["forge_machinery", "mekanism_1_20_4"], "status": "in-progress"},
    "immersiveengineering": {"slot": "tech_processing_tiers", "packages": ["forge_machinery", "immersiveengineering_1_20_4"], "status": "in-progress"},
    "immersivepetroleum": {"slot": "tech_processing_tiers", "packages": ["forge_machinery", "immersiveengineering_1_20_4"], "status": "in-progress"},
    "thermalfoundation": {"slot": "tech_processing_tiers", "packages": ["forge_machinery"], "status": "in-progress"},
    "thermalexpansion": {"slot": "tech_processing_tiers", "packages": ["forge_machinery"], "status": "in-progress"},
    "thermaldynamics": {"slot": "tech_processing_tiers", "packages": ["forge_machinery"], "status": "in-progress"},
    "cofhcore": {"slot": "tech_processing_tiers", "packages": ["forge_machinery"], "status": "in-progress"},
    "redstoneflux": {"slot": "tech_processing_tiers", "packages": ["forge_machinery", "forge_reactors"], "status": "in-progress"},
    "enderio": {"slot": "tech_processing_tiers", "packages": ["forge_machinery"], "status": "in-progress"},
    "actuallyadditions": {"slot": "tech_processing_tiers", "packages": ["forge_machinery"], "status": "in-progress"},
    "tconstruct": {"slot": "modular_smeltery_foundry", "packages": ["forge_smeltery"], "status": "in-progress"},
    "mantle": {"slot": "modular_smeltery_foundry", "packages": ["forge_smeltery"], "status": "in-progress"},
    "conarm": {"slot": "modular_smeltery_foundry", "packages": ["forge_smeltery"], "status": "in-progress"},
    "ceramics": {"slot": "modular_smeltery_foundry", "packages": ["forge_smeltery"], "status": "in-progress"},
    "tinkertoolleveling": {"slot": "modular_smeltery_foundry", "packages": ["forge_smeltery"], "status": "in-progress"},
    "tinkersjei": {"slot": "modular_smeltery_foundry", "packages": ["forge_smeltery"], "status": "in-progress"},
    "plustic": {"slot": "modular_smeltery_foundry", "packages": ["forge_smeltery"], "status": "in-progress"},
    "nuclearcraft": {"slot": "power_generation_dimensions", "packages": ["forge_reactors"], "status": "in-progress"},
    "bigreactors": {"slot": "power_generation_dimensions", "packages": ["forge_reactors"], "status": "in-progress"},
    "zerocore": {"slot": "power_generation_dimensions", "packages": ["forge_reactors"], "status": "in-progress"},
    "ic2": {"slot": "power_generation_dimensions", "packages": ["forge_reactors"], "status": "in-progress"},
    "rftools": {"slot": "power_generation_dimensions", "packages": ["forge_reactors"], "status": "in-progress"},
    "rftoolspower": {"slot": "power_generation_dimensions", "packages": ["forge_reactors"], "status": "in-progress"},
    "rftoolsdim": {"slot": "power_generation_dimensions", "packages": ["forge_reactors"], "status": "in-progress"},
    "mcjtylib_ng": {"slot": "power_generation_dimensions", "packages": ["forge_reactors"], "status": "in-progress"},
    "environmentaltech": {"slot": "power_generation_dimensions", "packages": ["forge_reactors"], "status": "in-progress"},
    "valkyrielib": {"slot": "power_generation_dimensions", "packages": ["forge_reactors"], "status": "in-progress"},
    "forestry": {"slot": "agrarian_forestry_cuisine", "packages": ["forge_agrarian"], "status": "in-progress"},
    "gendustry": {"slot": "agrarian_forestry_cuisine", "packages": ["forge_agrarian"], "status": "in-progress"},
    "harvestcraft": {"slot": "agrarian_forestry_cuisine", "packages": ["forge_agrarian"], "status": "in-progress"},
    "cookingforblockheads": {"slot": "agrarian_forestry_cuisine", "packages": ["forge_agrarian"], "status": "in-progress"},
    "farmingforblockheads": {"slot": "agrarian_forestry_cuisine", "packages": ["forge_agrarian"], "status": "in-progress"},
    "industrialforegoing": {"slot": "agrarian_forestry_cuisine", "packages": ["forge_agrarian"], "status": "in-progress"},
    "mysticalagriculture": {"slot": "agrarian_forestry_cuisine", "packages": ["forge_agrarian"], "status": "in-progress"},
    "mysticalagradditions": {"slot": "agrarian_forestry_cuisine", "packages": ["forge_agrarian"], "status": "in-progress"},
    "agricraft": {"slot": "agrarian_forestry_cuisine", "packages": ["forge_agrarian"], "status": "in-progress"},
    "appliedenergistics2": {"slot": "logistics_storage_networks", "packages": ["forge_logistics"], "status": "in-progress"},
    "storagedrawers": {"slot": "logistics_storage_networks", "packages": ["forge_logistics"], "status": "in-progress"},
    "chameleon": {"slot": "logistics_storage_networks", "packages": ["forge_logistics"], "status": "in-progress"},
    "xnet": {"slot": "logistics_storage_networks", "packages": ["forge_logistics"], "status": "in-progress"},
    "integrateddynamics": {"slot": "logistics_storage_networks", "packages": ["forge_logistics"], "status": "in-progress"},
    "integratedtunnels": {"slot": "logistics_storage_networks", "packages": ["forge_logistics"], "status": "in-progress"},
    "cyclopscore": {"slot": "logistics_storage_networks", "packages": ["forge_logistics"], "status": "in-progress"},
    "jei": {"slot": "questing_recipe_unification", "packages": ["forge_unification", "jei_1_20_4"], "status": "cached-1.20.4"},
    "crafttweaker": {"slot": "questing_recipe_unification", "packages": ["forge_unification"], "status": "in-progress"},
    "modtweaker": {"slot": "questing_recipe_unification", "packages": ["forge_unification"], "status": "in-progress"},
    "mtlib": {"slot": "questing_recipe_unification", "packages": ["forge_unification"], "status": "in-progress"},
    "betterquesting": {"slot": "questing_recipe_unification", "packages": ["forge_unification"], "status": "in-progress"},
    "bq_standard": {"slot": "questing_recipe_unification", "packages": ["forge_unification"], "status": "in-progress"},
    "ftbquests": {"slot": "questing_recipe_unification", "packages": ["forge_unification"], "status": "in-progress"},
    "ftblib": {"slot": "questing_recipe_unification", "packages": ["forge_unification"], "status": "in-progress"},
    "patchouli": {"slot": "questing_recipe_unification", "packages": ["forge_unification"], "status": "in-progress"},
    "jaopca": {"slot": "questing_recipe_unification", "packages": ["forge_unification"], "status": "in-progress"},
    "unidict": {"slot": "questing_recipe_unification", "packages": ["forge_unification"], "status": "in-progress"},
    "extrautils2": {"slot": "utility_chests_draconic", "packages": ["forge_utilities"], "status": "in-progress"},
    "ironchest": {"slot": "utility_chests_draconic", "packages": ["forge_utilities"], "status": "in-progress"},
    "openblocks": {"slot": "utility_chests_draconic", "packages": ["forge_utilities"], "status": "in-progress"},
    "openmods": {"slot": "utility_chests_draconic", "packages": ["forge_utilities"], "status": "in-progress"},
    "cyclicmagic": {"slot": "utility_chests_draconic", "packages": ["forge_utilities"], "status": "in-progress"},
    "darkutils": {"slot": "utility_chests_draconic", "packages": ["forge_utilities"], "status": "in-progress"},
    "bookshelf": {"slot": "utility_chests_draconic", "packages": ["forge_utilities"], "status": "in-progress"},
    "draconicevolution": {"slot": "utility_chests_draconic", "packages": ["forge_utilities"], "status": "in-progress"},
    "brandonscore": {"slot": "utility_chests_draconic", "packages": ["forge_utilities"], "status": "in-progress"},
    "randomthings": {"slot": "utility_chests_draconic", "packages": ["forge_utilities"], "status": "in-progress"},
    "torchmaster": {"slot": "utility_chests_draconic", "packages": ["forge_utilities"], "status": "in-progress"},
    "enderstorage": {"slot": "utility_chests_draconic", "packages": ["forge_utilities"], "status": "in-progress"},
    "baubles": {"slot": "utility_chests_draconic", "packages": ["forge_utilities"], "status": "in-progress"},
    "opencomputers": {"slot": "computers_pneumatics_orbital", "packages": ["forge_cybernetics"], "status": "in-progress"},
    "computercraft": {"slot": "computers_pneumatics_orbital", "packages": ["forge_cybernetics"], "status": "in-progress"},
    "pneumaticcraft": {"slot": "computers_pneumatics_orbital", "packages": ["forge_cybernetics"], "status": "in-progress"},
    "advancedrocketry": {"slot": "computers_pneumatics_orbital", "packages": ["forge_cybernetics"], "status": "in-progress"},
    "libvulpes": {"slot": "computers_pneumatics_orbital", "packages": ["forge_cybernetics"], "status": "in-progress"},
    "compactmachines3": {"slot": "computers_pneumatics_orbital", "packages": ["forge_cybernetics"], "status": "in-progress"},
    "advgenerators": {"slot": "computers_pneumatics_orbital", "packages": ["forge_cybernetics"], "status": "in-progress"},
    "bdlib": {"slot": "computers_pneumatics_orbital", "packages": ["forge_cybernetics"], "status": "in-progress"},
}


def find_default_source() -> Path:
    candidates = [
        Path.home() / "Downloads/Enigmatica2-1.79.zip",
        Path.home() / "Downloads/Enigmatica2-1",
        Path.home() / "Downloads/Enigmatica2-1.zip",
    ]
    for p in candidates:
        if p.exists():
            return p
    raise FileNotFoundError("Could not locate Enigmatica2-1.79.zip or Enigmatica2-1 in ~/Downloads")


def stage_pack(source: Path, work_dir: Path) -> None:
    work_dir.mkdir(parents=True, exist_ok=True)
    mods_dir = work_dir / "mods"
    mods_dir.mkdir(parents=True, exist_ok=True)
    manifest_dst = work_dir / "manifest.json"
    overrides_dst = work_dir / "overrides"

    if not manifest_dst.exists() or not overrides_dst.exists():
        if source.is_dir():
            shutil.copy2(source / "manifest.json", manifest_dst)
            if (source / "modlist.html").exists():
                shutil.copy2(source / "modlist.html", work_dir / "modlist.html")
            if (source / "overrides").exists() and not overrides_dst.exists():
                shutil.copytree(source / "overrides", overrides_dst)
        elif source.is_file() and zipfile.is_zipfile(source):
            with zipfile.ZipFile(source) as zf:
                names = [n for n in zf.namelist() if not n.startswith("__MACOSX")]
                prefix = ""
                if "manifest.json" not in names:
                    for n in names:
                        if n.endswith("/manifest.json"):
                            prefix = n[: -len("manifest.json")]
                            break
                for info in zf.infolist():
                    if info.filename.startswith("__MACOSX") or info.is_dir():
                        continue
                    if prefix and not info.filename.startswith(prefix):
                        continue
                    rel = info.filename[len(prefix) :]
                    if not rel or ".." in rel.split("/"):
                        continue
                    target = work_dir / rel
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with zf.open(info) as src, target.open("wb") as dst:
                        shutil.copyfileobj(src, dst)
        else:
            raise ValueError(f"Unsupported pack source: {source}")

    override_mods = overrides_dst / "mods"
    if override_mods.is_dir():
        for jar in override_mods.glob("*.jar"):
            dst = mods_dir / jar.name
            if not dst.exists():
                shutil.copy2(jar, dst)


def parse_modlist_html(path: Path) -> list[dict]:
    if not path.exists():
        return []
    raw = path.read_text(encoding="utf-8-sig", errors="replace")
    rows = []
    for url, label in re.findall(r'<a\s+href="([^"]+)">([^<]+)</a>', raw):
        text = html.unescape(label).strip()
        m = re.match(r"^(.*?)\s*\(by\s+([^)]+)\)\s*$", text)
        name, author = (m.group(1).strip(), m.group(2).strip()) if m else (text, "")
        slug = url.rstrip("/").split("/")[-1].lower()
        rows.append({"slug": slug, "name": name, "author": author, "url": url})
    return rows


def http_json(url: str, retries: int = 7) -> dict:
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=25) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            last_err = err
            if err.code == 429:
                ra = err.headers.get("Retry-After")
                wait = min(20.0, float(ra)) if (ra and ra.isdigit()) else min(18.0, 2.5 * (attempt + 1))
                time.sleep(wait)
                continue
            if err.code in (500, 502, 503, 504):
                time.sleep(1.5 * (attempt + 1))
                continue
            raise RuntimeError(f"HTTP {err.code} for {url}") from err
        except Exception as err:
            last_err = err
            time.sleep(1.2 * (attempt + 1))
    raise RuntimeError(f"Failed GET {url}: {last_err}")


def fallback_cdn_urls(file_id: int, file_name: str) -> list[str]:
    hi = file_id // 1000
    lo = file_id % 1000
    # CurseForge CDN strips leading zeros on the second segment in edge/mediafilez
    quoted = urllib.parse.quote(file_name)
    urls = [
        f"https://edge.forgecdn.net/files/{hi}/{lo}/{quoted}",
        f"https://mediafilez.forgecdn.net/files/{hi}/{lo}/{quoted}",
    ]
    if lo < 100:
        urls.append(f"https://mediafilez.forgecdn.net/files/{hi}/{lo:03d}/{quoted}")
    return urls


def resolve_manifest(work_dir: Path) -> dict:
    resolved_path = work_dir / "resolved-manifest.json"
    manifest = json.loads((work_dir / "manifest.json").read_text(encoding="utf-8"))
    modlist = parse_modlist_html(work_dir / "modlist.html")
    modlist_by_slug = {row["slug"]: row for row in modlist}

    existing_by_key = {}
    if resolved_path.exists():
        try:
            cached = json.loads(resolved_path.read_text(encoding="utf-8"))
            for entry in cached.get("files", []):
                if entry.get("fileName"):
                    existing_by_key[(entry["projectID"], entry["fileID"])] = entry
        except Exception:
            existing_by_key = {}

    todo = [
        item for item in manifest.get("files", [])
        if (item["projectID"], item["fileID"]) not in existing_by_key
    ]

    def save_checkpoint() -> dict:
        ordered = [
            existing_by_key[(item["projectID"], item["fileID"])]
            for item in manifest.get("files", [])
            if (item["projectID"], item["fileID"]) in existing_by_key
        ]
        total_bytes = sum(row.get("fileLength", 0) for row in ordered)
        doc_now = {
            "schema": 1,
            "name": manifest.get("name", "Enigmatica 2"),
            "version": manifest.get("version", "1.79"),
            "author": manifest.get("author", ""),
            "minecraft": (manifest.get("minecraft") or {}).get("version", "1.12.2"),
            "modLoaders": (manifest.get("minecraft") or {}).get("modLoaders", []),
            "totalFiles": len(ordered),
            "totalBytes": total_bytes,
            "files": ordered,
            "modlistHtmlCount": len(modlist),
        }
        tmp = resolved_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(doc_now, indent=2) + "\n", encoding="utf-8")
        tmp.replace(resolved_path)
        return doc_now

    def fetch_one(item: dict) -> dict:
        pid = int(item["projectID"])
        fid = int(item["fileID"])
        file_info = http_json(f"{CF_API_BASE}/mods/{pid}/files/{fid}").get("data", {})
        mod_widget = {}
        try:
            mod_widget = http_json(f"https://api.cfwidget.com/{pid}", retries=2)
        except Exception:
            mod_widget = {}
        hashes = {}
        for h in file_info.get("hashes", []) or []:
            if h.get("algo") == 1:
                hashes["sha1"] = h.get("value", "").lower()
            elif h.get("algo") == 2:
                hashes["md5"] = h.get("value", "").lower()
        file_name = file_info.get("fileName") or f"{pid}-{fid}.jar"
        dl = file_info.get("downloadUrl")
        candidates = ([dl] if dl else []) + [u for u in fallback_cdn_urls(fid, file_name) if u != dl]
        cf_url = ((mod_widget.get("urls") or {}).get("curseforge") or "").rstrip("/")
        slug = cf_url.split("/")[-1].lower() if cf_url else ""
        if not slug:
            # Match against modlist.html by normalized title or filename prefix
            title_norm = re.sub(r"[^a-z0-9]", "", (mod_widget.get("title") or file_name.split("-")[0]).lower())
            for ml_slug, ml_row in modlist_by_slug.items():
                if re.sub(r"[^a-z0-9]", "", ml_row["name"].lower()) == title_norm or re.sub(r"[^a-z0-9]", "", ml_slug) == title_norm:
                    slug = ml_slug
                    break
        ml = modlist_by_slug.get(slug, {})
        return {
            "projectID": pid,
            "fileID": fid,
            "required": bool(item.get("required", True)),
            "name": mod_widget.get("title") or ml.get("name") or file_info.get("displayName") or file_name,
            "slug": slug,
            "summary": mod_widget.get("summary") or "",
            "authors": ([ml["author"]] if ml.get("author") else []),
            "categories": [str(c) for c in (mod_widget.get("categories") or []) if isinstance(c, str)],
            "websiteUrl": ml.get("url") or cf_url or "",
            "fileName": file_name,
            "displayName": file_info.get("displayName") or file_name,
            "fileLength": int(file_info.get("fileLength") or 0),
            "fileDate": file_info.get("fileDate") or "",
            "hashes": hashes,
            "downloadUrl": dl,
            "downloadCandidates": candidates,
            "cfDependencies": [
                {
                    "projectID": dep.get("modId"),
                    "relation": RELATION_TYPES.get(dep.get("relationType"), "unknown"),
                }
                for dep in (file_info.get("dependencies") or [])
                if dep.get("modId")
            ],
        }

    if todo:
        print(f"Resolving {len(todo)} CurseForge mod + file descriptors for Enigmatica 2 {manifest.get('version')}...", file=sys.stderr)
        done_count = 0
        try:
            with ThreadPoolExecutor(max_workers=4) as pool:
                futures = {pool.submit(fetch_one, item): item for item in todo}
                for fut in as_completed(futures):
                    entry = fut.result()
                    existing_by_key[(entry["projectID"], entry["fileID"])] = entry
                    done_count += 1
                    if done_count % 20 == 0 or done_count == len(todo):
                        save_checkpoint()
                        print(f"  resolved {done_count}/{len(todo)}", file=sys.stderr)
        finally:
            if existing_by_key:
                save_checkpoint()

    return save_checkpoint()


def verify_file_hash(path: Path, hashes: dict) -> bool:
    if not path.is_file():
        return False
    if "sha1" in hashes and hashes["sha1"]:
        h = hashlib.sha1()
        with path.open("rb") as f:
            while chunk := f.read(1024 * 1024):
                h.update(chunk)
        return h.hexdigest().lower() == hashes["sha1"].lower()
    if "md5" in hashes and hashes["md5"]:
        h = hashlib.md5()
        with path.open("rb") as f:
            while chunk := f.read(1024 * 1024):
                h.update(chunk)
        return h.hexdigest().lower() == hashes["md5"].lower()
    return path.stat().st_size > 0


def download_jars(work_dir: Path) -> dict:
    resolved_path = work_dir / "resolved-manifest.json"
    doc = json.loads(resolved_path.read_text(encoding="utf-8")) if resolved_path.exists() else resolve_manifest(work_dir)
    mods_dir = work_dir / "mods"
    mods_dir.mkdir(parents=True, exist_ok=True)

    missing = []
    verified = 0
    for entry in doc["files"]:
        target = mods_dir / entry["fileName"]
        if verify_file_hash(target, entry.get("hashes") or {}):
            verified += 1
        else:
            missing.append(entry)

    failures = []

    def grab(entry: dict) -> tuple[str, bool, str]:
        target = mods_dir / entry["fileName"]
        part = mods_dir / (entry["fileName"] + ".part")
        hashes = entry.get("hashes") or {}
        last_err = "no download candidates"
        for url in entry.get("downloadCandidates") or []:
            for attempt in range(3):
                try:
                    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
                    with urllib.request.urlopen(req, timeout=45) as resp, part.open("wb") as out:
                        shutil.copyfileobj(resp, out)
                    if verify_file_hash(part, hashes):
                        part.replace(target)
                        return entry["fileName"], True, ""
                    last_err = f"hash mismatch from {url}"
                except Exception as err:
                    last_err = f"{url}: {err}"
                    time.sleep(0.5 * (attempt + 1))
        if part.exists():
            part.unlink(missing_ok=True)
        return entry["fileName"], False, last_err

    if missing:
        print(f"Downloading {len(missing)} Enigmatica 2 1.79 mod JARs ({verified} already cached)...", file=sys.stderr)
        done_count = 0
        with ThreadPoolExecutor(max_workers=12) as pool:
            futures = [pool.submit(grab, entry) for entry in missing]
            for fut in as_completed(futures):
                fname, ok, err = fut.result()
                done_count += 1
                if ok:
                    verified += 1
                else:
                    failures.append({"fileName": fname, "error": err})
                if done_count % 25 == 0 or done_count == len(missing):
                    print(f"  downloaded {done_count}/{len(missing)} (verified={verified}, failed={len(failures)})", file=sys.stderr)

    return {"total": len(doc["files"]), "verified": verified, "failures": failures}


def parse_manifest_mf(raw: bytes) -> dict[str, str]:
    text = raw.decode("utf-8", errors="replace")
    unfolded = re.sub(r"\r?\n ", "", text)
    headers = {}
    for line in unfolded.splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            headers[k.strip()] = v.strip()
    return headers


def parse_mcmod_info(raw: bytes) -> list[dict]:
    text = raw.decode("utf-8-sig", errors="replace")
    # Forge 1.12.2 mcmod.info files occasionally contain raw control chars (newlines/tabs) in string literals
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", " ", text)
    try:
        parsed = json.loads(cleaned, strict=False)
    except Exception:
        # Try stripping trailing commas before ] or }
        repaired = re.sub(r",\s*([\]}])", r"\1", cleaned)
        try:
            parsed = json.loads(repaired, strict=False)
        except Exception:
            return []
    if isinstance(parsed, list):
        return [x for x in parsed if isinstance(x, dict)]
    if isinstance(parsed, dict):
        if isinstance(parsed.get("modList"), list):
            return [x for x in parsed["modList"] if isinstance(x, dict)]
        if "modid" in parsed:
            return [parsed]
    return []


def parse_dep_string(spec: str) -> list[dict]:
    out = []
    for part in str(spec or "").split(";"):
        part = part.strip()
        if not part:
            continue
        if ":" in part and part.split(":", 1)[0] in ("required-after", "required-before", "after", "before"):
            rel, rest = part.split(":", 1)
            kind = "required" if rel.startswith("required") else "optional"
        else:
            rel, rest, kind = "required-after", part, "required"
        if "@" in rest:
            dep_id, ver_range = rest.split("@", 1)
        else:
            dep_id, ver_range = rest, "*"
        dep_id = dep_id.strip().lower()
        if dep_id and dep_id not in ("*", "forge", "fml", "minecraft"):
            out.append({"id": dep_id, "kind": kind, "order": rel, "range": ver_range.strip()})
        elif dep_id in ("forge", "fml"):
            out.append({"id": "forge", "kind": "loader", "order": rel, "range": ver_range.strip()})
    return out


def parse_lang_bytes(raw: bytes, is_json: bool) -> dict[str, list[dict]]:
    blocks, items, entities, fluids, enchantments, effects, tabs = [], [], [], [], [], [], []
    entries = {}
    if is_json:
        try:
            doc = json.loads(raw.decode("utf-8", errors="replace"))
            if isinstance(doc, dict):
                entries = {str(k): str(v) for k, v in doc.items()}
        except Exception:
            entries = {}
    else:
        for line in raw.decode("utf-8-sig", errors="replace").splitlines():
            s = line.strip()
            if not s or s.startswith("#") or "=" not in s:
                continue
            k, v = s.split("=", 1)
            entries[k.strip()] = v.strip()

    for k, v in entries.items():
        kl = k.lower()
        if (kl.startswith("tile.") and kl.endswith(".name")) or kl.startswith("block."):
            obj = k[5:-5] if (kl.startswith("tile.") and kl.endswith(".name")) else k[6:]
            blocks.append({"key": obj, "name": v})
        elif (kl.startswith("item.") and kl.endswith(".name")) or (kl.startswith("item.") and "." in k[5:] and not kl.startswith("itemgroup.")):
            obj = k[5:-5] if kl.endswith(".name") else k[5:]
            items.append({"key": obj, "name": v})
        elif (kl.startswith("entity.") and kl.endswith(".name")) or kl.startswith("entity."):
            obj = k[7:-5] if kl.endswith(".name") else k[7:]
            if obj and not obj.endswith(".desc"):
                entities.append({"key": obj, "name": v})
        elif kl.startswith("fluid.") or (kl.startswith("gas.")):
            obj = k.split(".", 1)[1].removesuffix(".name")
            fluids.append({"key": obj, "name": v})
        elif kl.startswith("enchantment.") and not kl.endswith(".desc") and "level." not in kl:
            enchantments.append({"key": k[12:], "name": v})
        elif (kl.startswith("potion.") or kl.startswith("effect.")) and not kl.startswith("potion.potency"):
            effects.append({"key": k.split(".", 1)[1], "name": v})
        elif kl.startswith("itemgroup."):
            tabs.append({"key": k[10:], "name": v})

    return {
        "totalKeys": len(entries),
        "blocks": blocks,
        "items": items,
        "entities": entities,
        "fluids": fluids,
        "enchantments": enchantments,
        "effects": effects,
        "creativeTabs": tabs,
    }


def inspect_one_jar(jar_path: Path, cf_meta: dict | None) -> dict:
    raw_bytes = jar_path.read_bytes()
    sha256 = hashlib.sha256(raw_bytes).hexdigest()
    sha1 = hashlib.sha1(raw_bytes).hexdigest()
    size_bytes = len(raw_bytes)

    manifest_headers = {}
    mcmod_entries = []
    systems = set()
    bytecode_deps = []
    namespaces = set()
    class_count = 0
    top_packages = set()

    asset_counts = {
        "textures": 0,
        "textureMcmeta": 0,
        "blockstates": 0,
        "forgeBlockstates": 0,
        "blockModelsJson": 0,
        "itemModelsJson": 0,
        "objMeshes": 0,
        "b3dMeshes": 0,
        "recipes": 0,
        "advancements": 0,
        "lootTables": 0,
        "structures": 0,
        "soundsOgg": 0,
        "soundEvents": 0,
        "shaders": 0,
        "langFiles": 0,
        "otherAssets": 0,
    }
    texture_categories = {
        "blocks": 0,
        "items": 0,
        "entity": 0,
        "gui": 0,
        "models": 0,
        "particle": 0,
        "environment": 0,
        "other": 0,
    }
    blockstate_ids = []
    item_model_ids = []
    recipe_ids = []
    mesh_files = []
    shader_files = []
    sample_textures = []
    sound_event_ids = []
    lang_objects = {
        "totalKeys": 0,
        "blocks": [],
        "items": [],
        "entities": [],
        "fluids": [],
        "enchantments": [],
        "effects": [],
        "creativeTabs": [],
    }
    english_candidates = []

    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            infos = zf.infolist()
            for info in infos:
                if info.is_dir():
                    continue
                name = info.filename
                if name == "META-INF/MANIFEST.MF":
                    manifest_headers = parse_manifest_mf(zf.read(info))
                elif name == "mcmod.info" or (name.endswith("/mcmod.info") and not mcmod_entries):
                    mcmod_entries = parse_mcmod_info(zf.read(info))
                elif name.startswith("META-INF/") and name.endswith("_at.cfg"):
                    systems.add("access-transformer")
                elif name.endswith(".class"):
                    class_count += 1
                    parts = name.split("/")
                    if len(parts) >= 3:
                        top_packages.add(".".join(parts[:3]))
                    if info.file_size <= 512 * 1024:
                        cdata = zf.read(info)
                        for sys_key, needles in BYTECODE_SIGNATURES.items():
                            if sys_key not in systems and any(n in cdata for n in needles):
                                systems.add(sys_key)
                        for m in DEP_SPEC_RE.findall(cdata):
                            bytecode_deps.extend(parse_dep_string(m.decode("ascii", errors="ignore")))
                elif name.startswith("assets/"):
                    parts = name.split("/")
                    if len(parts) < 3:
                        continue
                    ns = parts[1]
                    namespaces.add(ns)
                    sub = parts[2]
                    lower = name.lower()

                    if lower.endswith(".png"):
                        asset_counts["textures"] += 1
                        tcat = parts[3].lower() if (sub == "textures" and len(parts) > 4) else "other"
                        if tcat in ("block", "blocks"):
                            texture_categories["blocks"] += 1
                            if len(sample_textures) < 24:
                                sample_textures.append(name)
                        elif tcat in ("item", "items"):
                            texture_categories["items"] += 1
                            if len(sample_textures) < 24:
                                sample_textures.append(name)
                        elif tcat in ("entity", "entities"):
                            texture_categories["entity"] += 1
                            if len(sample_textures) < 18:
                                sample_textures.append(name)
                        elif tcat == "gui":
                            texture_categories["gui"] += 1
                        elif tcat in ("model", "models"):
                            texture_categories["models"] += 1
                        elif tcat in ("particle", "particles"):
                            texture_categories["particle"] += 1
                        elif tcat == "environment":
                            texture_categories["environment"] += 1
                        else:
                            texture_categories["other"] += 1
                    elif lower.endswith(".png.mcmeta"):
                        asset_counts["textureMcmeta"] += 1
                        if info.file_size <= 65536:
                            raw_mc = zf.read(info)
                            if b'"ctm"' in raw_mc:
                                systems.add("ctm-connected-textures")
                    elif sub == "blockstates" and lower.endswith(".json"):
                        asset_counts["blockstates"] += 1
                        bs_id = f"{ns}:{Path(name).stem}"
                        blockstate_ids.append(bs_id)
                        if info.file_size <= 262144:
                            raw_bs = zf.read(info)
                            if b'"forge_marker"' in raw_bs:
                                asset_counts["forgeBlockstates"] += 1
                                systems.add("forge-blockstate-v1")
                    elif sub == "models":
                        if lower.endswith(".obj"):
                            asset_counts["objMeshes"] += 1
                            mesh_files.append(name)
                            systems.add("obj-b3d-meshes")
                        elif lower.endswith(".b3d"):
                            asset_counts["b3dMeshes"] += 1
                            mesh_files.append(name)
                            systems.add("obj-b3d-meshes")
                        elif lower.endswith(".json"):
                            if len(parts) > 3 and parts[3] == "item":
                                asset_counts["itemModelsJson"] += 1
                                item_model_ids.append(f"{ns}:{Path(name).stem}")
                            else:
                                asset_counts["blockModelsJson"] += 1
                    elif sub == "recipes" and lower.endswith(".json") and not Path(name).name.startswith("_"):
                        asset_counts["recipes"] += 1
                        recipe_ids.append(f"{ns}:{Path(name).stem}")
                    elif sub == "advancements" and lower.endswith(".json"):
                        asset_counts["advancements"] += 1
                    elif sub == "loot_tables" and lower.endswith(".json"):
                        asset_counts["lootTables"] += 1
                    elif sub == "structures" and (lower.endswith(".nbt") or lower.endswith(".rcst")):
                        asset_counts["structures"] += 1
                    elif lower.endswith(".ogg"):
                        asset_counts["soundsOgg"] += 1
                    elif sub == "sounds.json" and info.file_size <= 1024 * 1024:
                        try:
                            sdoc = json.loads(zf.read(info).decode("utf-8", errors="replace"))
                            if isinstance(sdoc, dict):
                                asset_counts["soundEvents"] += len(sdoc)
                                sound_event_ids.extend(f"{ns}:{k}" for k in list(sdoc.keys())[:60])
                        except Exception:
                            pass
                    elif sub == "shaders" or lower.endswith((".vsh", ".fsh", ".glsl")):
                        if lower.endswith((".vsh", ".fsh", ".glsl", ".json")):
                            asset_counts["shaders"] += 1
                            shader_files.append(name)
                            if lower.endswith((".vsh", ".fsh", ".glsl")):
                                systems.add("glsl-custom-shaders")
                    elif sub == "lang" and lower.endswith((".lang", ".json")):
                        asset_counts["langFiles"] += 1
                        stem = Path(name).stem.lower()
                        if stem == "en_us":
                            english_candidates.append((info, lower.endswith(".json")))
                    else:
                        asset_counts["otherAssets"] += 1

            for info, is_json in english_candidates:
                if info.file_size <= 4 * 1024 * 1024:
                    parsed_lang = parse_lang_bytes(zf.read(info), is_json)
                    lang_objects["totalKeys"] += parsed_lang["totalKeys"]
                    for k in ("blocks", "items", "entities", "fluids", "enchantments", "effects", "creativeTabs"):
                        lang_objects[k].extend(parsed_lang[k])
    except Exception as err:
        return {
            "jarFile": jar_path.name,
            "error": str(err),
            "sha256": sha256,
            "sha1": sha1,
            "sizeBytes": size_bytes,
        }

    if "FMLCorePlugin" in manifest_headers:
        systems.add("coremod-asm")
    if "FMLAT" in manifest_headers:
        systems.add("access-transformer")
    if "MixinConfigs" in manifest_headers:
        systems.add("mixin")

    primary_meta = mcmod_entries[0] if mcmod_entries else {}
    mod_ids = [str(m.get("modid", "")).strip().lower() for m in mcmod_entries if str(m.get("modid", "")).strip()]
    fallback_slug = (cf_meta or {}).get("slug") or re.sub(r"[^a-z0-9_]", "_", jar_path.stem.split("-")[0].lower())
    non_Owned = {"minecraft", "forge", "fml"}
    non_vanilla_ns = sorted(ns for ns in namespaces if ns not in non_Owned)
    if not mod_ids:
        if non_vanilla_ns:
            mod_ids = [non_vanilla_ns[0]]
        else:
            mod_ids = [fallback_slug.replace("-", "_")]
    primary_id = mod_ids[0]

    raw_ver = str(primary_meta.get("version") or "").strip()
    if not raw_ver or raw_ver.startswith("${"):
        raw_ver = (
            manifest_headers.get("Implementation-Version")
            or manifest_headers.get("Specification-Version")
            or (cf_meta or {}).get("displayName")
            or jar_path.stem
        )

    # Merge dependencies from mcmod.info + @Mod bytecode + manifest
    dep_map: dict[str, dict] = {}
    for m in mcmod_entries:
        for req in m.get("requiredMods") or []:
            for d in parse_dep_string(f"required-after:{req}" if ":" not in str(req) else str(req)):
                dep_map[d["id"]] = d
        if m.get("useDependencyInformation") or m.get("dependencies"):
            for dep in m.get("dependencies") or []:
                for d in parse_dep_string(f"after:{dep}" if ":" not in str(dep) else str(dep)):
                    if d["id"] not in dep_map or d["kind"] == "required":
                        dep_map[d["id"]] = d
    for d in bytecode_deps:
        if d["id"] not in dep_map or (d["kind"] == "required" and dep_map[d["id"]]["kind"] != "required"):
            dep_map[d["id"]] = d

    name = (
        (cf_meta or {}).get("name")
        or str(primary_meta.get("name") or "").strip()
        or jar_path.stem
    )
    description = (
        (cf_meta or {}).get("summary")
        or str(primary_meta.get("description") or "").strip()
    )
    authors = (
        (cf_meta or {}).get("authors")
        or primary_meta.get("authorList")
        or primary_meta.get("authors")
        or []
    )
    if isinstance(authors, str):
        authors = [authors]

    # Deduplicate object summaries while keeping full counts
    def dedup_named(items: list[dict], limit: int = 80) -> tuple[int, list[dict]]:
        seen = set()
        unique = []
        for row in items:
            key = (row["key"], row["name"])
            if key in seen:
                continue
            seen.add(key)
            unique.append(row)
        return len(unique), unique[:limit]

    lang_block_count, lang_blocks_sample = dedup_named(lang_objects["blocks"], 80)
    lang_item_count, lang_items_sample = dedup_named(lang_objects["items"], 80)
    entity_count, entities_sample = dedup_named(lang_objects["entities"], 60)
    fluid_count, fluids_sample = dedup_named(lang_objects["fluids"], 60)
    ench_count, ench_sample = dedup_named(lang_objects["enchantments"], 40)
    eff_count, eff_sample = dedup_named(lang_objects["effects"], 40)
    tab_count, tab_sample = dedup_named(lang_objects["creativeTabs"], 20)

    effective_blocks = max(len(blockstate_ids), lang_block_count)
    effective_items = max(len(item_model_ids), lang_item_count)

    # Classify architectural role of the mod
    total_assets = sum(asset_counts.values())
    if "coremod-asm" in systems and total_assets == 0:
        arch_role = "coremod-transformer"
    elif total_assets == 0 and class_count > 0:
        arch_role = "code-library-or-server-logic"
    elif effective_blocks == 0 and effective_items == 0 and asset_counts["textures"] > 0:
        arch_role = "client-ui-or-overlay"
    else:
        arch_role = "content-mod"

    replacement = REPLACEMENT_MAP.get(primary_id) or REPLACEMENT_MAP.get((cf_meta or {}).get("slug", ""), None)

    return {
        "id": primary_id,
        "modIds": sorted(set(mod_ids)),
        "name": name,
        "slug": (cf_meta or {}).get("slug") or primary_id,
        "version": raw_ver,
        "mcversion": str(primary_meta.get("mcversion") or "1.12.2"),
        "description": description,
        "authors": [str(a) for a in authors if a][:8],
        "categories": (cf_meta or {}).get("categories") or [],
        "websiteUrl": (cf_meta or {}).get("websiteUrl") or str(primary_meta.get("url") or ""),
        "projectID": (cf_meta or {}).get("projectID"),
        "fileID": (cf_meta or {}).get("fileID"),
        "origin": "curseforge" if cf_meta else "override-jar",
        "jarFile": jar_path.name,
        "sizeBytes": size_bytes,
        "sha256": sha256,
        "sha1": sha1,
        "classCount": class_count,
        "topPackages": sorted(top_packages)[:16],
        "archRole": arch_role,
        "coremodPlugin": manifest_headers.get("FMLCorePlugin"),
        "accessTransformer": manifest_headers.get("FMLAT"),
        "mixinConfigs": manifest_headers.get("MixinConfigs"),
        "supportSystems": sorted(systems),
        "namespaces": sorted(namespaces),
        "overridesMinecraft": "minecraft" in namespaces and primary_id != "minecraft",
        "jarDependencies": sorted(dep_map.values(), key=lambda d: (d["kind"], d["id"])),
        "cfDependencies": (cf_meta or {}).get("cfDependencies") or [],
        "assets": asset_counts,
        "textureCategories": texture_categories,
        "sampleTextures": sample_textures,
        "meshFiles": mesh_files[:40],
        "shaderFiles": shader_files[:30],
        "objects": {
            "blockCount": effective_blocks,
            "blockstateCount": len(blockstate_ids),
            "forgeBlockstateCount": asset_counts["forgeBlockstates"],
            "itemCount": effective_items,
            "itemModelCount": len(item_model_ids),
            "entityCount": entity_count,
            "fluidCount": fluid_count,
            "recipeCount": asset_counts["recipes"],
            "advancementCount": asset_counts["advancements"],
            "lootTableCount": asset_counts["lootTables"],
            "structureCount": asset_counts["structures"],
            "enchantmentCount": ench_count,
            "effectCount": eff_count,
            "creativeTabCount": tab_count,
            "soundEventCount": asset_counts["soundEvents"],
            "langKeyCount": lang_objects["totalKeys"],
            "samples": {
                "blockstates": blockstate_ids[:60],
                "blocks": lang_blocks_sample,
                "items": lang_items_sample,
                "itemModels": item_model_ids[:60],
                "entities": entities_sample,
                "fluids": fluids_sample,
                "recipes": recipe_ids[:50],
                "enchantments": ench_sample,
                "effects": eff_sample,
                "creativeTabs": tab_sample,
                "soundEvents": sound_event_ids[:40],
            },
        },
        "replacement": replacement or {"slot": None, "packages": [], "status": "unmapped"},
    }


def read_schematic_dimensions(path: Path) -> dict:
    info = {"name": path.stem, "group": path.parent.name, "path": path.name, "sizeBytes": path.stat().st_size}
    try:
        raw = gzip.decompress(path.read_bytes())
        # Classic NBT TAG_Short (type 2) lookup for Width, Height, Length
        for field in ("Width", "Height", "Length"):
            needle = b"\x02" + struct.pack(">H", len(field)) + field.encode("ascii")
            idx = raw.find(needle)
            if idx != -1 and idx + len(needle) + 2 <= len(raw):
                info[field.lower()] = struct.unpack(">h", raw[idx + len(needle) : idx + len(needle) + 2])[0]
    except Exception:
        pass
    return info


def inspect_overrides(work_dir: Path) -> dict:
    overrides = work_dir / "overrides"
    if not overrides.is_dir():
        return {"scripts": [], "questChapters": [], "schematics": [], "cofhOres": [], "resources": []}

    # 1. CraftTweaker scripts (.zs)
    scripts = []
    mod_script_refs: dict[str, set[str]] = {}
    oredict_tags = set()
    fluid_refs = set()
    modtweaker_handlers = set()
    scripts_dir = overrides / "scripts"
    if scripts_dir.is_dir():
        for zs in sorted(scripts_dir.rglob("*.zs")):
            text = zs.read_text(encoding="utf-8", errors="replace")
            rel = zs.relative_to(scripts_dir).as_posix()
            touched_mods = set()
            item_refs = 0
            for prefix, body in ZS_BRACKET_RE.findall(text):
                p = prefix.lower()
                if p == "ore":
                    oredict_tags.add(body)
                elif p in ("liquid", "fluid"):
                    fluid_refs.add(body)
                else:
                    touched_mods.add(p)
                    item_refs += 1
                    mod_script_refs.setdefault(p, set()).add(rel)
            handlers = sorted(set(m.lower() for m in ZS_MODS_RE.findall(text)))
            for h in handlers:
                modtweaker_handlers.add(h)
                touched_mods.add(h)
                mod_script_refs.setdefault(h, set()).add(rel)
            scripts.append({
                "file": rel,
                "lines": len(text.splitlines()),
                "sizeBytes": zs.stat().st_size,
                "itemRefs": item_refs,
                "modsTouched": sorted(touched_mods),
                "machineHandlers": handlers,
            })

    # 2. BetterQuesting chapters & gated mod objects
    quest_chapters = []
    mod_quest_counts: dict[str, int] = {}
    mod_quest_chapters: dict[str, set[str]] = {}
    bq_file = overrides / "config/betterquesting/DefaultQuests.json"
    if bq_file.exists():
        try:
            bq = json.loads(bq_file.read_text(encoding="utf-8", errors="replace"))
            qdb = bq.get("questDatabase:9") or {}
            quest_by_id = {}
            id_re = re.compile(r'"id:8"\s*:\s*"([a-z0-9_]+):([a-zA-Z0-9_./-]+)"')
            for _, qobj in qdb.items():
                qid = qobj.get("questID:3")
                qname = ((qobj.get("properties:10") or {}).get("betterquesting:10") or {}).get("name:8", "")
                qraw = json.dumps(qobj)
                refs = id_re.findall(qraw)
                quest_by_id[qid] = {"name": qname, "refs": refs}
                for ns, _ in refs:
                    if ns != "minecraft":
                        mod_quest_counts[ns] = mod_quest_counts.get(ns, 0) + 1

            qlines = bq.get("questLines:9") or {}
            for _, line in qlines.items():
                props = (line.get("properties:10") or {}).get("betterquesting:10") or {}
                cname = props.get("name:8") or "Chapter"
                cdesc = props.get("desc:8") or ""
                icon = ((props.get("icon:10") or {}).get("id:8")) or ""
                qentries = line.get("quests:9") or {}
                chapter_mods: dict[str, int] = {}
                for _, qe in qentries.items():
                    qid = qe.get("id:3")
                    for ns, _ in (quest_by_id.get(qid) or {}).get("refs", []):
                        if ns != "minecraft":
                            chapter_mods[ns] = chapter_mods.get(ns, 0) + 1
                            mod_quest_chapters.setdefault(ns, set()).add(cname)
                top_mods = [m for m, _ in sorted(chapter_mods.items(), key=lambda kv: (-kv[1], kv[0]))[:8]]
                quest_chapters.append({
                    "name": cname,
                    "description": cdesc,
                    "icon": icon,
                    "questCount": len(qentries),
                    "primaryMods": top_mods,
                })
        except Exception:
            pass

    # 3. Schematics
    schematics = []
    schem_dir = overrides / "schematics"
    if schem_dir.is_dir():
        for sp in sorted(schem_dir.rglob("*.schematic")):
            schematics.append(read_schematic_dimensions(sp))

    # 4. CoFH World custom ore-gen deposits
    cofh_ores = []
    cofh_dir = overrides / "config/cofh/world"
    if cofh_dir.is_dir():
        for wf in sorted(cofh_dir.glob("*.json")):
            try:
                wdoc = json.loads(wf.read_text(encoding="utf-8", errors="replace"))
                populate = wdoc.get("populate") or {}
                for vein_id, vein in populate.items():
                    if not isinstance(vein, dict):
                        continue
                    blocks = vein.get("block")
                    cofh_ores.append({
                        "file": wf.name,
                        "id": vein_id,
                        "distribution": vein.get("distribution"),
                        "generator": (vein.get("generator") or {}).get("type") if isinstance(vein.get("generator"), dict) else None,
                        "clusterSize": (vein.get("generator") or {}).get("cluster-size") if isinstance(vein.get("generator"), dict) else None,
                        "numClusters": vein.get("num-clusters"),
                        "minHeight": vein.get("min-height"),
                        "maxHeight": vein.get("max-height"),
                        "block": blocks,
                    })
            except Exception:
                pass

    # 5. Pack custom resources
    pack_resources = []
    res_dir = overrides / "resources"
    if res_dir.is_dir():
        for rp in sorted(res_dir.rglob("*")):
            if rp.is_file():
                pack_resources.append({
                    "path": rp.relative_to(res_dir).as_posix(),
                    "sizeBytes": rp.stat().st_size,
                })

    config_files = [
        p.relative_to(overrides / "config").as_posix()
        for p in sorted((overrides / "config").rglob("*"))
        if p.is_file()
    ] if (overrides / "config").is_dir() else []

    return {
        "configFileCount": len(config_files),
        "scriptCount": len(scripts),
        "oreDictTagCount": len(oredict_tags),
        "oreDictSample": sorted(oredict_tags)[:80],
        "fluidHookCount": len(fluid_refs),
        "fluidHookSample": sorted(fluid_refs)[:60],
        "modtweakerHandlers": sorted(modtweaker_handlers),
        "scripts": scripts,
        "questChapters": quest_chapters,
        "schematics": schematics,
        "cofhOres": cofh_ores,
        "packResources": pack_resources,
        "_modScriptRefs": {k: sorted(v) for k, v in mod_script_refs.items()},
        "_modQuestCounts": mod_quest_counts,
        "_modQuestChapters": {k: sorted(v) for k, v in mod_quest_chapters.items()},
    }


def build_index(work_dir: Path, out_file: Path) -> dict:
    resolved_path = work_dir / "resolved-manifest.json"
    resolved = json.loads(resolved_path.read_text(encoding="utf-8"))
    cf_by_filename = {entry["fileName"]: entry for entry in resolved.get("files", [])}
    cf_by_pid = {entry["projectID"]: entry for entry in resolved.get("files", [])}

    mods_dir = work_dir / "mods"
    jar_files = sorted(p for p in mods_dir.glob("*.jar") if p.is_file())
    print(f"Indexing {len(jar_files)} JARs in {mods_dir}...", file=sys.stderr)

    mods = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = {pool.submit(inspect_one_jar, jp, cf_by_filename.get(jp.name)): jp for jp in jar_files}
        for fut in as_completed(futures):
            mods.append(fut.result())

    mods.sort(key=lambda m: m.get("id", m.get("jarFile", "")))

    # Map projectID -> primary mod id and alias modIds -> primary mod record
    pid_to_modid = {m["projectID"]: m["id"] for m in mods if m.get("projectID") and m.get("id")}
    alias_to_mod = {}
    for m in mods:
        if "id" not in m:
            continue
        for mid in m.get("modIds", [m["id"]]):
            alias_to_mod[mid] = m["id"]
        for ns in m.get("namespaces", []):
            if ns != "minecraft" and ns not in alias_to_mod:
                alias_to_mod[ns] = m["id"]

    overrides_info = inspect_overrides(work_dir)
    mod_script_refs = overrides_info.pop("_modScriptRefs", {})
    mod_quest_counts = overrides_info.pop("_modQuestCounts", {})
    mod_quest_chapters = overrides_info.pop("_modQuestChapters", {})

    # Merge CurseForge dependency edges into unified dependencies & compute reverse dependents
    dependents_req: dict[str, set[str]] = {}
    dependents_opt: dict[str, set[str]] = {}

    for m in mods:
        if "id" not in m:
            continue
        mid = m["id"]
        unified: dict[str, dict] = {}
        for d in m.get("jarDependencies", []):
            target = alias_to_mod.get(d["id"], d["id"])
            if target == mid:
                continue
            unified[target] = {
                "id": target,
                "kind": d["kind"],
                "range": d["range"],
                "source": "jar",
                "installed": target in alias_to_mod or target == "forge",
            }
        for cfd in m.get("cfDependencies", []):
            target = pid_to_modid.get(cfd["projectID"])
            if not target or target == mid:
                continue
            rel = cfd["relation"]
            kind = "required" if rel in ("required", "embedded", "include") else "optional"
            if target not in unified or (kind == "required" and unified[target]["kind"] != "required"):
                unified[target] = {
                    "id": target,
                    "kind": kind,
                    "range": "*",
                    "source": "curseforge",
                    "installed": True,
                }
        deps_list = sorted(unified.values(), key=lambda x: (0 if x["kind"] == "required" else 1, x["id"]))
        m["dependencies"] = deps_list
        for d in deps_list:
            if d["id"] == "forge":
                continue
            if d["kind"] == "required":
                dependents_req.setdefault(d["id"], set()).add(mid)
            else:
                dependents_opt.setdefault(d["id"], set()).add(mid)

        # Attach pack-level override references (scripts, quests)
        scripts_touching = set()
        quest_refs = 0
        chapters_touching = set()
        for key in set([mid, *m.get("modIds", []), *m.get("namespaces", [])]):
            if key == "minecraft":
                continue
            scripts_touching.update(mod_script_refs.get(key, []))
            quest_refs += mod_quest_counts.get(key, 0)
            chapters_touching.update(mod_quest_chapters.get(key, []))
        m["packIntegration"] = {
            "craftTweakerScripts": sorted(scripts_touching),
            "questItemRefs": quest_refs,
            "questChapters": sorted(chapters_touching),
        }

    for m in mods:
        if "id" not in m:
            continue
        mid = m["id"]
        m["requiredBy"] = sorted(dependents_req.get(mid, set()))
        m["optionalFor"] = sorted(dependents_opt.get(mid, set()) - dependents_req.get(mid, set()))

    # Aggregate support systems summary & foundation libraries (ranked by downstream dependents!)
    system_summary = []
    for sys_id, (label, group) in SUPPORT_SYSTEM_LABELS.items():
        members = [m["id"] for m in mods if sys_id in m.get("supportSystems", [])]
        if members:
            system_summary.append({
                "id": sys_id,
                "label": label,
                "group": group,
                "modCount": len(members),
                "mods": members,
            })
    system_summary.sort(key=lambda s: (-s["modCount"], s["id"]))

    foundation_libs = [
        {
            "id": m["id"],
            "name": m["name"],
            "version": m["version"],
            "requiredByCount": len(m.get("requiredBy", [])),
            "optionalForCount": len(m.get("optionalFor", [])),
            "requiredBy": m.get("requiredBy", []),
            "archRole": m.get("archRole"),
        }
        for m in mods
        if "id" in m and (len(m.get("requiredBy", [])) > 0 or len(m.get("optionalFor", [])) >= 3)
    ]
    foundation_libs.sort(key=lambda x: (-x["requiredByCount"], -x["optionalForCount"], x["id"]))

    totals = {
        "modsIndexed": len(mods),
        "manifestMods": resolved.get("totalFiles", 0),
        "totalJarBytes": sum(m.get("sizeBytes", 0) for m in mods),
        "classes": sum(m.get("classCount", 0) for m in mods),
        "namespaces": len({ns for m in mods for ns in m.get("namespaces", [])}),
        "coremods": sum(1 for m in mods if "coremod-asm" in m.get("supportSystems", [])),
        "accessTransformers": sum(1 for m in mods if "access-transformer" in m.get("supportSystems", [])),
        "mixins": sum(1 for m in mods if "mixin" in m.get("supportSystems", [])),
        "textures": sum((m.get("assets") or {}).get("textures", 0) for m in mods),
        "blockstates": sum((m.get("assets") or {}).get("blockstates", 0) for m in mods),
        "forgeBlockstates": sum((m.get("assets") or {}).get("forgeBlockstates", 0) for m in mods),
        "blockModelsJson": sum((m.get("assets") or {}).get("blockModelsJson", 0) for m in mods),
        "itemModelsJson": sum((m.get("assets") or {}).get("itemModelsJson", 0) for m in mods),
        "objMeshes": sum((m.get("assets") or {}).get("objMeshes", 0) for m in mods),
        "b3dMeshes": sum((m.get("assets") or {}).get("b3dMeshes", 0) for m in mods),
        "shaders": sum((m.get("assets") or {}).get("shaders", 0) for m in mods),
        "soundsOgg": sum((m.get("assets") or {}).get("soundsOgg", 0) for m in mods),
        "soundEvents": sum((m.get("assets") or {}).get("soundEvents", 0) for m in mods),
        "blocks": sum((m.get("objects") or {}).get("blockCount", 0) for m in mods),
        "items": sum((m.get("objects") or {}).get("itemCount", 0) for m in mods),
        "entities": sum((m.get("objects") or {}).get("entityCount", 0) for m in mods),
        "fluids": sum((m.get("objects") or {}).get("fluidCount", 0) for m in mods),
        "recipes": sum((m.get("objects") or {}).get("recipeCount", 0) for m in mods),
        "advancements": sum((m.get("objects") or {}).get("advancementCount", 0) for m in mods),
        "lootTables": sum((m.get("objects") or {}).get("lootTableCount", 0) for m in mods),
        "structures": sum((m.get("objects") or {}).get("structureCount", 0) for m in mods),
        "langKeys": sum((m.get("objects") or {}).get("langKeyCount", 0) for m in mods),
    }

    parity_counts: dict[str, int] = {}
    for m in mods:
        st = (m.get("replacement") or {}).get("status", "unmapped")
        parity_counts[st] = parity_counts.get(st, 0) + 1

    result = {
        "schema": 1,
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "pack": {
            "id": "enigmatica_2_179",
            "name": resolved.get("name", "Enigmatica 2"),
            "version": resolved.get("version", "1.79"),
            "author": resolved.get("author", "NillerMedDild"),
            "minecraft": resolved.get("minecraft", "1.12.2"),
            "loader": ((resolved.get("modLoaders") or [{}])[0]).get("id", "forge-14.23.5.2854"),
            "workDir": str(work_dir),
        },
        "totals": totals,
        "parityCounts": parity_counts,
        "supportSystems": system_summary,
        "foundationLibraries": foundation_libs[:40],
        "overrides": overrides_info,
        "mods": mods,
    }

    out_file.parent.mkdir(parents=True, exist_ok=True)
    tmp = out_file.with_suffix(".tmp")
    tmp.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    tmp.replace(out_file)
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="Enigmatica 2 1.79 modpack loader & deep object indexer")
    parser.add_argument("action", choices=["sync", "resolve", "download", "index", "extract-asset"])
    parser.add_argument("--source", type=Path, default=None)
    parser.add_argument("--work-dir", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=None)
    parser.add_argument("--jar", type=str, default="")
    parser.add_argument("--entry", type=str, default="")
    args = parser.parse_args()

    if args.action == "extract-asset":
        jar_path = (args.work_dir / "mods" / Path(args.jar).name).resolve()
        if not jar_path.is_file() or jar_path.parent != (args.work_dir / "mods").resolve():
            sys.exit(2)
        if ".." in args.entry.split("/") or not args.entry.startswith(("assets/", "data/", "mcmod.info")):
            sys.exit(3)
        with zipfile.ZipFile(jar_path) as zf:
            info = zf.getinfo(args.entry)
            if info.file_size > 16 * 1024 * 1024:
                sys.exit(4)
            sys.stdout.buffer.write(zf.read(info))
        return

    src = args.source or (args.work_dir if (args.work_dir / "manifest.json").exists() else find_default_source())
    stage_pack(src, args.work_dir)

    if args.action in ("resolve", "sync"):
        doc = resolve_manifest(args.work_dir)
        if args.action == "resolve":
            print(json.dumps({"totalFiles": doc["totalFiles"], "totalBytes": doc["totalBytes"]}))
            return

    if args.action in ("download", "sync"):
        dl = download_jars(args.work_dir)
        if args.action == "download":
            print(json.dumps(dl))
            return

    if args.action in ("index", "sync"):
        out_path = args.out or (args.work_dir.parent.parent / ".forge-workspace/enigmatica2-1.79-index.json")
        idx = build_index(args.work_dir, out_path)
        print(json.dumps({"out": str(out_path), "totals": idx["totals"], "parityCounts": idx["parityCounts"]}))


if __name__ == "__main__":
    main()
