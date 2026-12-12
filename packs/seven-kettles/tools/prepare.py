#!/usr/bin/env python3
"""Resolve verified dependencies and create an isolated Seven Kettles dojo run."""
import argparse
import hashlib
import json
from pathlib import Path
import secrets
import shutil
from urllib.request import urlopen
from zipfile import ZipFile

PROFILE = json.loads(Path(__file__).resolve().parent.parent.joinpath("profile.json").read_text())


def get(entry, directory):
    destination = directory / entry["file"]
    with urlopen(entry["url"], timeout=60) as response:
        contents = response.read(40 * 1024 * 1024 + 1)
    if hashlib.sha512(contents).hexdigest() != entry["sha512"]:
        raise ValueError(f"Download digest mismatch for {entry['file']}")
    destination.write_bytes(contents)
    return destination


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--server-port", type=int, default=25672)
    parser.add_argument("--rcon-port", type=int, default=25682)
    parser.add_argument("--accept-eula", action="store_true")
    args = parser.parse_args()
    if not args.accept_eula:
        parser.error("--accept-eula is required to prepare a Minecraft server")
    if args.server_port == args.rcon_port or not all(1024 <= port <= 65535 for port in (args.server_port, args.rcon_port)):
        parser.error("Choose distinct, unprivileged server and RCON ports")
    root = args.output.resolve()
    root.mkdir(mode=0o700)
    try:
        deps, server, client = (root / part for part in ("dependencies", "server", "client"))
        for part in (deps, server, client, client / "config", client / "shaderpacks"):
            part.mkdir()
        files = {key: get(entry, deps) for key, entry in PROFILE["artifacts"].items()}
        with ZipFile(files["geckolib"]) as archive:
            (deps / "mclib-20.jar").write_bytes(archive.read("META-INF/jars/mclib-20.jar"))
        with ZipFile(files["iris"]) as archive:
            for name in ("antlr4-runtime-4.13.1.jar", "glsl-transformer-2.0.1.jar", "jcpp-1.4.14.jar"):
                (deps / name).write_bytes(archive.read(f"META-INF/jars/{name}"))
        shutil.copyfile(files["bliss"], client / "shaderpacks" / files["bliss"].name)
        shutil.copyfile(files["server_launcher"], server / "fabric-server.jar")
        (server / "mods").mkdir()
        for key in ("fabric_api", "geckolib"):
            shutil.copyfile(files[key], server / "mods" / files[key].name)
        (client / "dojocapture").mkdir()
        (client / "config" / "iris.properties").write_text(f"enableShaders=false\nshaderPack={files['bliss'].name}\n")
        (client / "options.txt").write_text("version:3700\nonboardAccessibility:false\npauseOnLostFocus:false\ntutorialStep:none\nshowSubtitles:true\nrenderDistance:8\nsimulationDistance:5\nfov:0.0\n")
        (server / "eula.txt").write_text("eula=true\n")
        (server / "server.properties").write_text("\n".join((
            "server-ip=127.0.0.1", f"server-port={args.server_port}", f"rcon.port={args.rcon_port}",
            "enable-rcon=true", f"rcon.password={secrets.token_hex(20)}", "enable-query=false",
            "level-name=Seven Kettles Dojo", "level-type=minecraft:flat", "level-seed=72727",
            'generator-settings={"biome":"minecraft:plains","lakes":false,"features":false,"layers":[{"height":1,"block":"minecraft:bedrock"}],"structure_overrides":[]}',
            "generate-structures=false", "spawn-protection=0", "force-gamemode=false",
            "online-mode=false", "max-players=5", "difficulty=normal", "motd=Seven Kettles Dojo",
            "view-distance=8", "simulation-distance=5", "enable-command-block=false", "",
        )))
        (root / "run.json").write_text(json.dumps({
            "schema": 1, "profile": PROFILE["name"], "server": f"127.0.0.1:{args.server_port}",
            "rconPort": args.rcon_port, "runtimeArtifacts": {key: str(path.relative_to(root)) for key, path in files.items()},
        }, indent=2) + "\n")
    except BaseException:
        shutil.rmtree(root)
        raise
    print(root)


if __name__ == "__main__":
    main()
