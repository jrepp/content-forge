"""Bundle the remapped mod and unmodified Fabric API with its license."""
import hashlib, json, zipfile
from pathlib import Path
from nbtlib import load
jar=Path('build/libs/veilstone-0.1.0.jar')
api=next(Path.home().glob('.gradle/caches/modules-2/files-2.1/net.fabricmc.fabric-api/fabric-api/0.97.3+1.20.4/*/fabric-api-0.97.3+1.20.4.jar'))
assert hashlib.sha1(api.read_bytes()).hexdigest()=='a21f3c7e700b9fc3a28e896979a07ec489507143'
inventory=json.loads(Path('source/inventory.json').read_text())
with zipfile.ZipFile(jar) as mod:
    assert mod.testzip() is None
    names=json.loads(mod.read('veilstone.json'))
    assert len(set(names))==len(names)==32
    for name in names:
        model='assets/veilstone/models/block/'+name+'.json'
        row=inventory['models'][name]
        assert hashlib.sha256(mod.read(model)).hexdigest()==row['runtime']
        assert hashlib.sha256(Path('source',name+'.bbmodel').read_bytes()).hexdigest()==row['project']
        variants=json.loads(mod.read('assets/veilstone/blockstates/'+name+'.json'))['variants']
        assert len(variants)==6 and all(v['model']=='veilstone:block/'+name for v in variants.values())
    for p in mod.namelist():
        if p.endswith('.json'):json.loads(mod.read(p))
    path='data/veilstone/structures/crypt.nbt'
    template=load('src/main/resources/'+path)
    assert mod.read(path)==Path('src/main/resources',path).read_bytes()
    assert {str(template['palette'][int(b['state'])]['Name']) for b in template['blocks']}=={'minecraft:air',*('veilstone:'+n for n in names)}
index=dict(formatVersion=1,game='minecraft',versionId='0.1.0',name='Veilstone',files=[],dependencies={'minecraft':'1.20.4','fabric-loader':'0.15.11'})
target=jar.with_suffix('.mrpack')
with zipfile.ZipFile(target,'w',zipfile.ZIP_DEFLATED) as pack:
    pack.writestr('modrinth.index.json',json.dumps(index,indent=2))
    for f in (jar,api):pack.write(f,'overrides/mods/'+f.name)
with zipfile.ZipFile(target) as pack:
    assert pack.testzip() is None
    for f in (jar,api):assert pack.read('overrides/mods/'+f.name)==f.read_bytes()
print(target)
