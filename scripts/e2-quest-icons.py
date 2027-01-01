# Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Build a private display-only pack from a quest-check report and indexed JARs."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import tempfile
import zipfile

from PIL import Image

REPO = Path(__file__).resolve().parents[1]
ID = re.compile(r'([a-z0-9_][a-z0-9_.-]{0,63}):([a-z0-9_][a-z0-9_.-]{0,127})@0')


def sprite(jar, namespace, item):
    """Only a direct single static layer with a known flat parent is safe here."""
    prefix = 'assets/'+namespace+'/'
    def read(path):
        entry = jar.getinfo(prefix+path)
        if entry.file_size > 256*1024:
            raise ValueError('Oversized quest icon resource')
        return jar.read(entry)
    try:
        model = json.loads(read('models/item/'+item+'.json'))
        if set(model) != {'parent','textures'} or set(model['textures']) != {'layer0'}:
            return None
        parent = model['parent']
        if parent == namespace+':item/standard_item':
            base = json.loads(read('models/item/standard_item.json'))
            if set(base) != {'parent'}:
                return None
            parent = base['parent']
        if parent.removeprefix('minecraft:') not in ('item/generated','item/handheld'):
            return None
        path = model['textures']['layer0'].lower()
        if not path.startswith(namespace+':items/') or not re.fullmatch('[a-z0-9_./:-]+',path) or '..' in path:
            return None
        name = 'textures/'+path.split(':',1)[1]+'.png'
        if prefix+name+'.mcmeta' in jar.NameToInfo:
            return None
        data = read(name)
        with Image.open(io.BytesIO(data)) as image:
            if image.format!='PNG' or image.width!=image.height or image.width not in (16,32,64,128) or image.is_animated:
                return None
            image.verify()
        return data
    except (KeyError,json.JSONDecodeError):
        return None


def stage(root, report, index, mods):
    target = root/'quest-icons'
    if target.exists() or target.is_symlink():
        raise ValueError('Use a fresh private lab for quest icons')
    wanted = {match[0][:-2] for group in report['iconGaps'] for row in group['items']
              if row['tagVariants']==1 and (match:=ID.fullmatch(row['source']))}
    found = set()
    with tempfile.TemporaryDirectory(dir=root) as temp:
        pack = Path(temp)
        for mod in index['mods']:
            ns = mod['id']
            keys = sorted(key for key in wanted if key.split(':')[0]==ns)
            if not keys:
                continue
            source = mods/mod['jarFile']
            if source.parent!=mods or source.is_symlink() or not source.is_file():
                raise ValueError('Missing indexed archive for '+ns)
            with source.open('rb') as file:
                if hashlib.file_digest(file,'sha256').hexdigest()!=mod['sha256']:
                    raise ValueError('Changed archive for '+ns)
                file.seek(0)
                with zipfile.ZipFile(file) as jar:
                    for key in keys:
                        item = key.split(':')[1]
                        data = sprite(jar,ns,item)
                        if data is None:
                            continue
                        folder = pack/'assets/betterquesting/textures/quest_icons'/ns
                        folder.mkdir(parents=True,exist_ok=True)
                        (folder/(item+'.png')).write_bytes(data)
                        found.add(key)
        if not found or len(found)>1024:
            raise ValueError('Unexpected quest icon count')
        (pack/'icons.txt').write_text(''.join(key+'\n' for key in sorted(found)))
        (pack/'pack.mcmeta').write_text(json.dumps({'pack':{'pack_format':22,'description':'Quest display icons'}}))
        pack.rename(target)
    return {'icons':len(found),'namespaces':len({key.split(':')[0] for key in found})}


if __name__=='__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('report',type=Path)
    args.add_argument('--mods',type=Path,default=REPO/'work/enigmatica2-1.79/mods')
    opts = args.parse_args()
    root = Path(os.environ['E2_PRIVATE']).resolve(strict=True)
    if root.is_relative_to(REPO) or root.stat().st_mode & 0o077:
        raise ValueError('Expected an owner-only lab outside the checkout')
    os.umask(0o077)
    index = json.loads((REPO/'.forge-workspace/enigmatica2-1.79-index.json').read_text())
    print(json.dumps(stage(root,json.loads(opts.report.read_text()),index,opts.mods.resolve(strict=True))))
