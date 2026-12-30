# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import hashlib
import importlib.util
import io
import json
import subprocess
import sys
import tempfile
import unittest
import warnings
import zipfile
from pathlib import Path
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/workspace/modpack-registry.py"
SPEC = importlib.util.spec_from_file_location("modpack_registry", SCRIPT)
REGISTRY = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(REGISTRY)


def jar(contents, metadata=None):
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as archive:
        if metadata is not None:
            contents = [("fabric.mod.json", json.dumps(metadata)), *contents]
        for path, value in contents:
            entry = zipfile.ZipInfo(path)
            entry.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(entry, value)
    return stream.getvalue()


def pack(sources):
    return {"packs": [{
        "id": "client", "minecraft": "1.20.4", "loader": "0.16.14", "java": "21",
        "sources": sources,
    }]}


def source(path, kind="mod", **kwargs):
    return {"path": str(path), "kind": kind, **kwargs}


class ModpackRegistryTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)

    def write(self, name, contents):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(contents)
        return path

    def cli(self, sources):
        result = subprocess.run(
            [sys.executable, SCRIPT], input=json.dumps(pack(sources)),
            text=True, capture_output=True, check=True,
        )
        self.assertNotIn(str(self.root), result.stdout)
        return json.loads(result.stdout)["packs"][0]

    def test_core_nested_jar_and_loose_pack(self):
        target = "data/minecraft/worldgen/biome/test.json"
        texture = "assets/minecraft/textures/block/test.png"
        dependency = jar([(texture, b"vanilla")], {"id": "helper", "version": "2.3.0", "provides": ["helper_alias"]})
        outer = jar([
            (target, b"modded"), ("META-INF/jars/dependency.jar", dependency),
            ("META-INF/jars/ignored.jar", jar([], {"id": "ignored", "version": "1"})),
        ], {
            "id": "extension", "version": "1.0.0+mc1.20.4",
            "jars": [{"file": "META-INF/jars/dependency.jar"}],
            "depends": {"minecraft": "~1.20.3", "fabricloader": ">=0.16.0 <0.17",
                        "java": [">=25", "21.x"], "helper_alias": "^2.2"},
        })
        core = self.write("1.20.4.jar", jar([
            ("version.json", '{"id":"1.20.4"}'), (target, b"original"), (texture, b"vanilla"),
            ("net/minecraft/client/Main.class", b"ignored"),
        ]))
        mods = self.write("mods/extension.jar", outer).parent
        self.write("mods/other.jar.disabled", outer)
        self.write(f"loose/{target}", b"modded")
        sources = [source(core, "core"), source(mods, "directory"), source(self.root / "loose", "resources", id="local")]
        scanned = self.cli(sources)
        self.assertEqual(scanned, self.cli(list(reversed(sources))))
        mods = {mod["id"]: mod for mod in scanned["mods"]}
        self.assertEqual(set(mods), {"extension", "helper", "local", "minecraft"})
        self.assertTrue(all(dep["status"] == "satisfied" for dep in mods["extension"]["dependencies"]))
        self.assertEqual(mods["helper"]["source"], "dependency.jar")
        self.assertEqual(mods["helper"]["sha256"], hashlib.sha256(dependency).hexdigest())
        self.assertEqual(mods["minecraft"]["content"], [
            {"target": texture, "sha256": hashlib.sha256(b"vanilla").hexdigest(), "size": 7},
            {"target": target, "sha256": hashlib.sha256(b"original").hexdigest(), "size": 8},
        ])
        self.assertEqual(len(scanned["issues"]), 2)
        self.assertTrue(any("collision (identical bytes)" in issue for issue in scanned["issues"]))
        self.assertTrue(any("collision (different bytes)" in issue for issue in scanned["issues"]))

    def test_issues_keep_duplicate_and_invalid_jar_rows(self):
        extension = self.write("extension.jar", jar([], {
            "id": "extension", "version": "1",
            "depends": {"missing": "*", "minecraft": ">=1.21", "fabricloader": "[0.15,0.17)", "duplicate": ">=2"},
            "conflicts": {"duplicate": "*"}, "breaks": {"absent": "*"},
            "jars": [{"file": "../bad.jar"}, {"file": "META-INF/lost.jar"}],
        }))
        copies = [
            self.write(f"copy-{number}.jar", jar([], {"id": "duplicate", "version": str(number)}))
            for number in (1, 2)
        ]
        broken = self.write("broken.jar", b"broken")
        scanned = self.cli([source(path) for path in [extension, *copies, broken, self.root / "missing.jar"]])
        self.assertEqual([mod["id"] for mod in scanned["mods"]], ["broken", "duplicate", "duplicate", "extension"])
        deps = {(dep["kind"], dep["id"]): dep["status"] for dep in scanned["mods"][-1]["dependencies"]}
        self.assertEqual(deps, {
            ("depends", "duplicate"): "unknown",
            ("depends", "fabricloader"): "unknown",
            ("depends", "minecraft"): "incompatible",
            ("depends", "missing"): "missing",
            ("breaks", "absent"): "satisfied",
            ("conflicts", "duplicate"): "incompatible",
        })
        for fragment in ("duplicate mod ID", "unreadable JAR", "JAR missing", "invalid nested JAR path",
                         "missing or ambiguous nested JAR"):
            self.assertTrue(any(fragment in issue for issue in scanned["issues"]), fragment)

    def test_data_tag_merge_candidates_and_replacements(self):
        mergeable = "data/minecraft/tags/items/mergeable.json"
        replacement = "data/minecraft/tags/items/replacement.json"
        invalid = "data/minecraft/tags/items/invalid.json"
        vanilla_tag = b'{"values":["minecraft:apple"]}'
        core = self.write("client.jar", jar([(target, vanilla_tag) for target in (mergeable, replacement, invalid)]))
        self.write(f"loose/{mergeable}", b'{"replace":false,"values":["minecraft:carrot"]}')
        self.write(f"loose/{replacement}", b'{"replace":true,"values":["minecraft:carrot"]}')
        self.write(f"loose/{invalid}", b'{"replace":false}')
        scanned = self.cli([source(core, "core"), source(self.root / "loose", "resources")])
        self.assertEqual(len(scanned["overlaps"]), 1)
        self.assertTrue(scanned["overlaps"][0].startswith(mergeable + ": data tag merge candidate"))
        self.assertEqual([issue.split(":")[0] for issue in scanned["issues"]], [invalid, replacement])

    def test_modrinth_bundle_inventory_and_external_verification(self):
        helper = jar([("data/helper/loot_tables/item.json", b"{}")], {"id": "helper", "version": "1"})
        mod = jar([("META-INF/jars/helper.jar", helper)], {
            "id": "clientmod", "version": "1",
            "jars": [{"file": "META-INF/jars/helper.jar"}], "depends": {"helper": "*"},
        })
        def reference(path, data, **kwargs):
            return {
                "path": path, "fileSize": len(data),
                "hashes": {name: hashlib.new(name, data).hexdigest() for name in ("sha1", "sha512")},
                "downloads": ["https://cdn.modrinth.com/data/fixture.jar"], **kwargs,
            }
        index = {
            "formatVersion": 1, "game": "minecraft", "name": "Client", "versionId": "1.2",
            "dependencies": {"minecraft": "1.20.4", "fabric-loader": "0.15.11"},
            "files": [
                reference("mods/dir/clientmod.jar", mod),
                reference("mods/remote.jar", b"remote"),
                reference("mods/server.jar", b"server", env={"client": "unsupported"}),
                reference("config/mod.json", b"wrong"),
                reference("../outside", b"outside"),
            ],
        }
        bundle_path = self.write("client.mrpack", jar([
            ("modrinth.index.json", json.dumps(index)),
            ("overrides/mods/dir/clientmod.jar", b"shadowed"),
            ("client-overrides/mods/dir/clientmod.jar", mod),
            ("server-overrides/mods/server.jar", helper),
            ("overrides/config/mod.json", b"{}"),
        ]))
        scanned = self.cli([source(bundle_path, "mrpack")])
        self.assertEqual([(item["id"], item["source"]) for item in scanned["mods"]],
                         [("clientmod", "clientmod.jar"), ("helper", "helper.jar")])
        self.assertEqual(scanned["mods"][0]["dependencies"][0]["status"], "satisfied")
        bundle, = scanned["bundles"]
        self.assertEqual((bundle["name"], bundle["version"], bundle["source"]), ("Client", "1.2", "client.mrpack"))
        self.assertEqual(bundle["sha256"], hashlib.sha256(bundle_path.read_bytes()).hexdigest())
        files = {(row["path"], row["kind"]): row for row in bundle["files"]}
        self.assertEqual(files[("mods/dir/clientmod.jar", "embedded")]["layer"], "client-overrides")
        self.assertEqual(files[("mods/dir/clientmod.jar", "external")]["status"], "verified")
        self.assertEqual(files[("mods/remote.jar", "external")]["status"], "unresolved")
        self.assertEqual(files[("mods/server.jar", "external")]["status"], "server-only")
        self.assertEqual(files[("config/mod.json", "external")]["status"], "mismatch")
        self.assertEqual(len(scanned["issues"]), 4)
        for fragment in ("Modrinth dependency fabric-loader", "unresolved external file", "invalid Modrinth file path",
                         "embedded file differs from external declaration"):
            self.assertTrue(any(fragment in issue for issue in scanned["issues"]), fragment)

    def test_limits_paths_and_duplicate_members(self):
        good = "data/ns/ok.json"
        large = "data/ns/oversize.json"
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            archive = jar([
                (good, b"one"), (good, b"two"), (large, b"big" * 100),
                ("data/ns/../unsafe.json", b"ignore"),
                ("META-INF/jars/nested.jar", jar([], {"id": "nested", "version": "1"})),
            ], {"id": "archive", "version": "1", "jars": [{"file": "META-INF/jars/nested.jar"}]})
        path = self.write("archive.jar", archive)
        with patch.multiple(REGISTRY, MAX_MEMBER=12, MAX_DEPTH=0):
            scanned = REGISTRY.scan(pack([source(path)]))["packs"][0]
        self.assertEqual([item["target"] for item in scanned["mods"][0]["content"]], [good, good])
        for fragment in ("invalid archive entry path", "member size limit", "duplicate archive entry",
                         "nested JAR depth limit"):
            self.assertTrue(any(fragment in issue for issue in scanned["issues"]), fragment)
        with patch.object(REGISTRY, "MAX_MEMBERS", 2):
            scanned = REGISTRY.scan(pack([source(path)]))["packs"][0]
        self.assertEqual(scanned["mods"][0]["content"], [])
        self.assertTrue(any("archive entry count limit" in issue for issue in scanned["issues"]))

    def test_predicates(self):
        examples = [
            ("0.16.14", "^0.15.0", True),
            ("1.20.4", "~1.19.4", False),
            ("1.20.4", "1.20.x", True),
            ("1.20.4", "1.x.x", True),
            ("1.20.4", ">=1.20.x", None),
            ("1.20.4-beta.01", ">1.20.4-beta.2", True),
            ("1.20.4-beta.10", ">1.20.4-beta.2", True),
            ("1.20.4-rc.1", "<1.20.4", True),
            ("1.20.4+foo", "=1.20.4+bar", True),
            ("hotfix", "=hotfix", True),
            ("hotfix", ">=1.0.0", None),
            ("1", ">=1 || 2", None),
        ]
        for version, predicate, expected in examples:
            with self.subTest(version=version, predicate=predicate):
                self.assertIs(REGISTRY.matches(version, predicate), expected)

    def test_forge_legacy_neoforge_toml_and_curseforge_pack(self):
        # 1. Forge 1.12.2 JAR with mcmod.info + Maven version ranges
        cofh = jar([
            ("mcmod.info", json.dumps([{"modid": "cofhcore", "version": "4.6.6", "name": "CoFH Core"}])),
            ("assets/cofh/textures/blocks/machine.png", b"png"),
        ])
        thermal = jar([
            ("mcmod.info", json.dumps([{
                "modid": "thermalexpansion",
                "version": "${version}",
                "useDependencyInformation": True,
                "dependencies": ["required-after:cofhcore@[4.6.0,4.7.0)"],
            }])),
            ("META-INF/MANIFEST.MF", "Manifest-Version: 1.0\nImplementation-Version: 5.5.7\n"),
            ("assets/thermalexpansion/blockstates/machine.json", b"{}"),
        ])
        cf_dir = self.root / "e2pack"
        (cf_dir / "mods").mkdir(parents=True)
        (cf_dir / "overrides/resources/assets/modpack/textures").mkdir(parents=True)
        (cf_dir / "manifest.json").write_text(json.dumps({
            "name": "Enigmatica 2", "version": "1.79",
            "minecraft": {"version": "1.12.2", "modLoaders": [{"id": "forge-14.23.5.2854"}]},
        }))
        (cf_dir / "mods/CoFHCore.jar").write_bytes(cofh)
        (cf_dir / "mods/ThermalExpansion.jar").write_bytes(thermal)
        (cf_dir / "overrides/resources/assets/modpack/textures/logo.png").write_bytes(b"logo")

        # 2. NeoForge 1.20.4 JAR with META-INF/neoforge.mods.toml
        mekanism = jar([
            ("META-INF/neoforge.mods.toml", (
                'modLoader="javafml"\nloaderVersion="[2,)"\nlicense="MIT"\n'
                '[[mods]]\nmodId="mekanism"\nversion="10.5.20"\n'
                '[[dependencies.mekanism]]\nmodId="neoforge"\ntype="required"\nversionRange="[20.4,)"\n'
            )),
            ("assets/mekanism/textures/block/osmium_block.png", b"osmium"),
        ])
        mek_path = self.write("Mekanism-1.20.4.jar", mekanism)

        e2_payload = {"packs": [{
            "id": "e2", "minecraft": "1.12.2", "loader": "forge-14.23.5.2854", "java": "8",
            "sources": [source(cf_dir, "curseforge")],
        }, {
            "id": "neo", "minecraft": "1.20.4", "loader": "neoforge-20.4.237", "java": "21",
            "sources": [source(mek_path, "mod")],
        }]}
        res = REGISTRY.scan(e2_payload)["packs"]
        e2_scanned = next(p for p in res if p["id"] == "e2")
        neo_scanned = next(p for p in res if p["id"] == "neo")
        self.assertEqual(e2_scanned["issues"], [])
        e2_mods = {m["id"]: m for m in e2_scanned["mods"]}
        self.assertIn("cofhcore", e2_mods)
        self.assertIn("thermalexpansion", e2_mods)
        self.assertIn("enigmatica_2_overrides", e2_mods)
        self.assertEqual(e2_mods["thermalexpansion"]["version"], "5.5.7")
        self.assertEqual(e2_mods["thermalexpansion"]["dependencies"][0]["status"], "satisfied")
        self.assertEqual(neo_scanned["issues"], [])
        self.assertEqual(neo_scanned["mods"][0]["id"], "mekanism")
        self.assertEqual(neo_scanned["mods"][0]["dependencies"][0]["status"], "satisfied")


if __name__ == "__main__":
    unittest.main()
