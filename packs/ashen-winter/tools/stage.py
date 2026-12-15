"""Stage verified Ash Regent geometry, animation and embedded texture for Fabric."""
import hashlib
import json
from pathlib import Path
import shutil
import sys

pack = Path(__file__).resolve().parents[1]
source = pack.parents[1] / "producers/blockbench/entities/ash_regent"
export = Path(sys.argv[1])
assets = pack / "src/main/resources"
actor = pack / "source/entities/ash_regent"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write(path, data):
    path.write_text(json.dumps(data, indent=2)+"\n")


manifest = json.loads((export/"manifest.json").read_text())
for file, expected in manifest["files"].items():
    if digest(export/file) != expected:
        raise ValueError(file)
if digest(source/"model.bbmodel") != digest(export/"source.bbmodel"):
    raise ValueError("Export does not match retained source")
if digest(source/"textures/ash_regent.png") != digest(export/"textures/texture-01.png"):
    raise ValueError("Texture differs")
model = json.loads((source/"model.bbmodel").read_text())
geo = json.loads((export/"fixture.geo.json").read_text())["minecraft:geometry"][0]
animations = json.loads((export/"fixture.animation.json").read_text())["animations"]
if sum(len(b.get("cubes", [])) for b in geo["bones"]) != len(model["elements"]):
    raise ValueError("Geometry loss")
if {b["name"] for b in geo["bones"]} != {b["name"] for b in model["groups"]}:
    raise ValueError("Bone loss")
if set(animations) != {"animation.ash_regent."+c for c in ("idle","walk","slash","guard","cast")}:
    raise ValueError("Unexpected animation set")
for clip in model["animations"]:
    out = animations[clip["name"]]
    if clip["length"] != out["animation_length"] or bool(out.get("loop")) != (clip["loop"]=="loop"):
        raise ValueError(clip["name"])

actor.mkdir(parents=True,exist_ok=True)
for file in ("model.bbmodel","texture-recipe.json"):
    shutil.copyfile(source/file,actor/file)
shutil.copytree(source/"textures",actor/"textures",dirs_exist_ok=True)
for file in ("studio.png","studio.json","manifest.json"):
    shutil.copyfile(export/file,actor/("export.json" if file=="manifest.json" else file))
paths = {"fixture.geo.json":"geo/ash_regent.geo.json",
         "fixture.animation.json":"animations/ash_regent.animation.json",
         "textures/texture-01.png":"textures/entity/ash_regent.png"}
receipt = {key:manifest[key] for key in ("editorBuild","editorCommit","editorVersion","revision")}
receipt.update(sourceSha256=digest(actor/"model.bbmodel"),studioSha256=digest(actor/"studio.png"),exports={})
for file, path in paths.items():
    dest = assets/"assets/ashen_winter"/path
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(export/file,dest)
    receipt["exports"][dest.relative_to(assets).as_posix()] = digest(dest)
rigs = {"ash_regent":receipt}
entities = {}
for name in ("ash_regent","raven","frost_scorpion"):
    folder=actor.parent/name
    base=f"entities/{name}/"
    entities[name]=dict(nativeFront=180,blockbench=base+"model.bbmodel",atlas=base+f"textures/{name}.png",
                        studio=base+"studio.png",textureRecipe=base+"texture-recipe.json",
                        textureLayers=[base+"textures/base.png",base+"textures/details.png"])
    if name=="ash_regent":
        continue
    exported=json.loads((folder/"export.json").read_text())
    exported=exported.get("acceptance",exported)
    files=exported["files"]
    rig={key:exported[key] for key in ("editorBuild","editorCommit","editorVersion","revision")}
    rig.update(sourceSha256=digest(folder/"model.bbmodel"),studioSha256=digest(folder/"studio.png"),exports={})
    if files["source.bbmodel"]!=rig["sourceSha256"] or files["studio.png"]!=rig["studioSha256"]:
        raise ValueError(f"Outdated studio export for {name}")
    for file,path in paths.items():
        dest=assets/"assets/ashen_winter"/path.replace("ash_regent",name)
        if files[file]!=digest(dest):
            raise ValueError(f"Outdated export {dest}")
        rig["exports"][dest.relative_to(assets).as_posix()]=files[file]
    rigs[name]=rig
write(assets/"ashen-winter-provenance.json",dict(schema=1,rigs=rigs,
    files={p.relative_to(assets).as_posix():digest(p) for p in sorted(assets.rglob("*"))
           if p.is_file() and p.name not in ("fabric.mod.json","ashen-winter-provenance.json",".DS_Store")}))
write(pack/"source/sources.json",dict(schema=1,pack="ashen_winter",entities=entities))
