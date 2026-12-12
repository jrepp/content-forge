#!/usr/bin/env python3
"""Create isolated Minosoft client inputs from the verified dojo artifact."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import shutil
from zipfile import ZipFile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path)
    parser.add_argument("--profiles-template", type=Path, required=True)
    parser.add_argument("--assets", type=Path, required=True)
    parser.add_argument("--fabric-view", type=Path, required=True)
    args = parser.parse_args()
    run = args.run.resolve()
    metadata = json.loads((run / "run.json").read_text())
    if metadata.get("profile") != "Seven Kettles Dojo" or not metadata.get("server", "").startswith("127.0.0.1:"):
        parser.error("Expected a prepared loopback Seven Kettles Dojo")
    root = run / "minosoft"
    jar = next((run / "server" / "mods").glob("seven-kettles-dojo-*.jar"))
    items = ["assets/seven_kettles/", "seven-kettles-provenance.json", "pack.mcmeta"]
    if any(not entry.resolve().is_dir() for entry in (args.profiles_template, args.assets, args.fabric_view)):
        parser.error("Profiles template, asset cache, and resolved Fabric view must be local directories")
    root.mkdir()
    try:
        profiles = root / "profiles"
        shutil.copytree(args.profiles_template, profiles)
        pack = root / "pack"
        pack.mkdir()
        with ZipFile(jar) as archive:
            for info in archive.infolist():
                if not info.is_dir() and any(info.filename.startswith(p) for p in items):
                    relative = PurePosixPath(info.filename)
                    if relative.is_absolute() or ".." in relative.parts or info.file_size > 2 ** 22:
                        raise ValueError(f"Invalid dojo asset path {info.filename}")
                    destination = pack / relative
                    destination.parent.mkdir(parents=True, exist_ok=True)
                    destination.write_bytes(archive.read(info))
        provenance = json.loads((pack / "seven-kettles-provenance.json").read_text())
        for relative, digest in provenance["files"].items():
            if relative.startswith("assets/"):
                if hashlib.sha256((pack / relative).read_bytes()).hexdigest() != digest:
                    raise ValueError(f"Pack output differs from provenance: {relative}")
        resources = profiles / "minosoft" / "resources" / "Default.json"
        config = json.loads(resources.read_text())
        if not config["assets"]["disable_jar_assets"] or not config["assets"]["disable_index_assets"]:
            raise ValueError("Use the standalone local resource profile template")
        config["assets"]["resource_packs"].append({"type": "DIRECTORY", "path": str(pack)})
        resources.write_text(json.dumps(config, indent=2) + "\n")
        home = root / "home"
        home.mkdir()
        argv = [
            "--no-eros", "--connect", f"--address={metadata['server']}", "--protocol-version=1.20.4",
            "--mod-trajectory=seven-kettles-dojo-native", "--hot-reload-generation=1",
            f"--fabric-pack={args.fabric_view.resolve()}", f"--home={home}", f"--profiles={profiles}",
            f"--assets={args.assets.resolve()}",
        ]
        (root / "args.json").write_text(json.dumps(argv, indent=2) + "\n")
        (root / "jar.sha256").write_text(hashlib.sha256(jar.read_bytes()).hexdigest() + "\n")
    except BaseException:
        shutil.rmtree(root)
        raise
    print(root)


if __name__ == "__main__":
    main()
