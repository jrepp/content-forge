# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""File-based local RD Flow adapter. No cloud inference or pack publication."""
import argparse
import contextlib
import json
import os
from pathlib import Path
import sys
import time


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--job', required=True)
    args = parser.parse_args()
    job = json.loads(Path(args.job).read_text())
    config = job['runtime']
    os.environ['HF_HUB_OFFLINE'] = '1'
    os.environ['TRANSFORMERS_OFFLINE'] = '1'
    sys.path.insert(0, config['runtime'])
    from rdflow import Pipeline
    import rdflow.text
    # Bind the prompt reader to the same retained snapshot as the drawing model.
    # Upstream otherwise resolves its own unpinned main snapshot.
    rdflow.text._snapshot = lambda cache_dir=None: Path(config['weights']) / 'text_encoder'
    started = time.monotonic()
    with contextlib.redirect_stdout(sys.stderr):
        pipe = Pipeline.load(str(Path(config['weights']) / 'rd-flow-64.safetensors'),
                             text_device=config.get('textDevice', 'mps'),
                             model_device='mps', precision='fp32')
    print(json.dumps({'event': 'loaded', 'seconds': time.monotonic()-started}), flush=True)
    for asset in job['assets']:
        started = time.monotonic()
        with contextlib.redirect_stdout(sys.stderr):
            images = pipe(asset['caption'], n=job['variants'], seed=asset['seed'],
                          transparent=asset['role'] != 'opaque-tile', palette=asset.get('palette'),
                          steps=16, guidance=4)
        outputs = []
        for index, image in enumerate(images):
            path = Path(asset['outputs'][index])
            path.parent.mkdir(parents=True, exist_ok=True)
            # Immutable outputs prevent an interrupted retry replacing completed images.
            if path.exists():
                from PIL import Image
                with Image.open(path) as old:
                    if old.convert('RGBA').tobytes() != image.convert('RGBA').tobytes():
                        raise RuntimeError('Replayed generation differs: '+str(path))
            else:
                with path.open('xb') as stream:
                    image.convert('RGBA').save(stream, format='PNG')
            outputs.append(str(path))
        result = {'id': asset['id'], 'outputs': outputs, 'seconds': time.monotonic()-started,
                  'timings': pipe.timings, 'placement': str(pipe.placement)}
        result_path = Path(asset['receipt'])
        temp = result_path.with_suffix('.tmp')
        temp.write_text(json.dumps(result, indent=2)+'\n')
        temp.replace(result_path)
        print(json.dumps({'event': 'generated', **result}), flush=True)


if __name__ == '__main__':
    main()
