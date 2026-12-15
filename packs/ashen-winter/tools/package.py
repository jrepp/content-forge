"""Build a Modrinth pack that downloads official dependencies and embeds Ashen Winter."""

from __future__ import annotations

import json
import zipfile
from pathlib import Path


PACK_ROOT = Path(__file__).resolve().parents[1]
JAR = PACK_ROOT / "build/libs/ashen-winter-0.1.0.jar"
OUTPUT = JAR.with_suffix(".mrpack")

# These are pinned Modrinth version files. Their identities and hashes were
# checked against https://api.modrinth.com/v2/version/{version_id}.
DEPENDENCIES = (
    {
        "filename": "fabric-api-0.97.3+1.20.4.jar",
        "url": "https://cdn.modrinth.com/data/P7dR8mSH/versions/BPX6fK06/fabric-api-0.97.3%2B1.20.4.jar",
        "sha1": "a21f3c7e700b9fc3a28e896979a07ec489507143",
        "sha512": "ea1e47672a1e0fef7fa3fd7f7b396b5a8fb2c46e6ce33dbc4cc2b8d320bc7b775a0de42a478302419c8063c47fbc18bb2ad7551772f54af8059132ac2cb4f108",
        "size": 2187523,
    },
    {
        "filename": "geckolib-fabric-1.20.4-4.4.4.jar",
        "url": "https://cdn.modrinth.com/data/8BmcQJ2H/versions/9xn1SoTo/geckolib-fabric-1.20.4-4.4.4.jar",
        "sha1": "aafc8faff836f5d834be584e945a3d0ae9307d7f",
        "sha512": "6b4a56e58019fd59e2b63cfd703525d837e21f82657a5c81e27f2900db5ef624f1938a33032ec4157e3e87083847f62c0f37e0dd21aec676953b577db0ac2568",
        "size": 1017746,
    },
)


def load_fabric_mod(jar_path: Path) -> dict:
    if not jar_path.is_file():
        raise SystemExit(f"Missing custom mod jar: {jar_path}\nBuild it first with packs/ashen-winter/tools/build.sh build")
    try:
        with zipfile.ZipFile(jar_path) as jar:
            if jar.testzip() is not None:
                raise SystemExit(f"Invalid ZIP entry in custom mod jar: {jar_path}")
            metadata = json.loads(jar.read("fabric.mod.json"))
    except (zipfile.BadZipFile, KeyError, json.JSONDecodeError) as exc:
        raise SystemExit(f"Cannot read fabric.mod.json from {jar_path}: {exc}") from exc
    if metadata.get("id") != "ashen_winter":
        raise SystemExit(f"Expected mod id 'ashen_winter' in {jar_path}; found {metadata.get('id')!r}")
    if metadata.get("version") != "0.1.0":
        raise SystemExit(f"Expected Ashen Winter version 0.1.0 in {jar_path}; found {metadata.get('version')!r}")
    return metadata


def verify_bundled_mclib() -> None:
    """Check the selected GeckoLib artifact bundles the required mclib jar."""
    candidates = (
        PACK_ROOT.parents[1] / "work/seven-kettles-creative/dependencies/geckolib-fabric-1.20.4-4.4.4.jar",
        Path.home() / ".gradle/caches/modules-2/files-2.1/software.bernie.geckolib/geckolib-fabric-1.20.4/4.4.4",
    )
    gecko = next((path for path in candidates if path.is_file()), None)
    if gecko is None:
        # The distribution metadata and pinned version are fixed above; allow
        # packaging on machines that do not have a local dependency cache.
        return
    try:
        with zipfile.ZipFile(gecko) as jar:
            fabric_mod = json.loads(jar.read("fabric.mod.json"))
            nested = {entry.get("file") for entry in fabric_mod.get("jars", [])}
            if "META-INF/jars/mclib-20.jar" not in nested:
                raise SystemExit(f"Pinned GeckoLib does not declare nested mclib: {gecko}")
            if "META-INF/jars/mclib-20.jar" not in jar.namelist():
                raise SystemExit(f"Pinned GeckoLib is missing its declared mclib payload: {gecko}")
    except (zipfile.BadZipFile, KeyError, json.JSONDecodeError) as exc:
        raise SystemExit(f"Cannot validate GeckoLib's nested mclib payload in {gecko}: {exc}") from exc


def main() -> None:
    mod_metadata = load_fabric_mod(JAR)
    verify_bundled_mclib()

    index = {
        "formatVersion": 1,
        "game": "minecraft",
        "versionId": "0.1.0",
        "name": "Ashen Winter",
        "files": [
            {
                "path": f"mods/{dependency['filename']}",
                "hashes": {"sha1": dependency["sha1"], "sha512": dependency["sha512"]},
                "env": {"client": "required", "server": "required"},
                "downloads": [dependency["url"]],
                "fileSize": dependency["size"],
            }
            for dependency in DEPENDENCIES
        ],
        "dependencies": {
            "minecraft": "1.20.4",
            "fabric-loader": "0.15.11",
        },
    }

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    custom_path = f"overrides/mods/{JAR.name}"
    with zipfile.ZipFile(OUTPUT, "w", zipfile.ZIP_DEFLATED) as pack:
        pack.writestr("modrinth.index.json", json.dumps(index, indent=2) + "\n")
        pack.write(JAR, custom_path)

    with zipfile.ZipFile(OUTPUT) as pack:
        if pack.testzip() is not None:
            raise SystemExit(f"Invalid ZIP entry in generated pack: {OUTPUT}")
        names = pack.namelist()
        mod_jars = [name for name in names if name.startswith("overrides/mods/") and name.endswith(".jar")]
        if mod_jars != [custom_path]:
            raise SystemExit(f"Expected only the Ashen Winter custom jar in overrides/mods; found {mod_jars}")
        if pack.read(custom_path) != JAR.read_bytes():
            raise SystemExit("Packaged Ashen Winter jar differs from the build output")
        packaged_index = json.loads(pack.read("modrinth.index.json"))
        if packaged_index["dependencies"] != index["dependencies"]:
            raise SystemExit("Generated pack dependencies differ from the requested Minecraft/Fabric versions")
        expected = {f"mods/{dependency['filename']}": dependency for dependency in DEPENDENCIES}
        actual = {entry["path"]: entry for entry in packaged_index["files"]}
        if set(actual) != set(expected):
            raise SystemExit(f"Unexpected Modrinth dependency entries: {sorted(actual)}")
        for path, dependency in expected.items():
            entry = actual[path]
            if entry["downloads"] != [dependency["url"]] or entry["hashes"] != {
                "sha1": dependency["sha1"],
                "sha512": dependency["sha512"],
            }:
                raise SystemExit(f"Incorrect pinned download metadata for {path}")
    print(f"{OUTPUT} (mod id {mod_metadata['id']}, {len(DEPENDENCIES)} remote dependencies)")


if __name__ == "__main__":
    main()
