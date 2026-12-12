# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Prepare pinned, isolated model artifacts; no serving policy or worker changes."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess

REPO = Path(__file__).resolve().parents[2]
WORKER_PYTHON = '3.15.3'
RUNTIME_REVISION = '5ba5abdb5f07f8fe0c5a292c25b36a18a984d85b'
MODELS = [
    ('rdflow', 'Retro-Diffusion/rd-flow-64', '417cbc4a2719ea016ec2d56c75ee5092dec3985e'),
    ('qwen', 'mlx-community/Qwen3-VL-8B-Instruct-4bit', 'defcdea7cc7a4b0858fea563cbbce171d328e457'),
]
ENVIRONMENT_CODE = '''
import importlib.metadata
import json
import platform
import re

packages = {
    re.sub(r"[-_.]+", "-", dist.metadata["Name"]).lower(): dist.version
    for dist in importlib.metadata.distributions()
}
print(json.dumps({"python": platform.python_version(), "packages": dict(sorted(packages.items()))}))
'''


def run(*args, **kwargs):
    return subprocess.check_output([str(a) for a in args], text=True, **kwargs).strip()


def environments(root):
    result = {}
    for name, _, _ in MODELS:
        lock = Path(__file__).with_name(name + '-requirements.txt')
        identity = hashlib.sha256(lock.read_bytes()).hexdigest()[:12]
        directory = root / f'{name}-py{WORKER_PYTHON}-{identity}'
        result[name] = {
            'lock': lock,
            'directory': directory,
            'python': directory / 'bin' / 'python',
            'receipt': directory / 'environment.json',
        }
    return result


def setup_environment(environment):
    lock = environment['lock']
    directory = environment['directory']
    python = environment['python']
    expected = dict(line.split('==', 1) for line in lock.read_text().splitlines() if line)
    if not directory.exists():
        subprocess.run(['uv', 'venv', '--python', WORKER_PYTHON, str(directory)], check=True)
        subprocess.run(['uv', 'pip', 'sync', '--python', str(python), '--only-binary', ':all:', str(lock)], check=True)
    if not python.is_file():
        raise RuntimeError('Missing interpreter in preserved environment: ' + str(directory))
    identity = json.loads(run(python, '-c', ENVIRONMENT_CODE))
    if identity != {'python': WORKER_PYTHON, 'packages': expected}:
        raise RuntimeError('Environment differs from the lock; preserved existing environment: ' + str(directory))
    receipt = environment['receipt']
    if receipt.exists():
        if json.loads(receipt.read_text()) != identity:
            raise RuntimeError('Environment receipt differs; preserved existing receipt: ' + str(receipt))
    else:
        receipt.write_text(json.dumps(identity, indent=2) + '\n')


def configuration(lm_root, worker_environments):
    config = json.loads((REPO / 'texture-validation.example.json').read_text())
    for key, environment in worker_environments.items():
        for field in ['runtime', 'weights', 'model', 'manifest']:
            if field in config[key]:
                relative = Path(config[key][field]).relative_to('../lm-based')
                config[key][field] = str(lm_root / relative)
        config[key]['python'] = str(environment['python'])
        config[key]['environment'] = str(environment['receipt'])
    return config


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--lm-root', type=Path, default=REPO.parent / 'lm-based')
    parser.add_argument('--install', action='store_true', help='Create environments and download pinned weights; default only prints the plan')
    parser.add_argument('--config-output', type=Path, default=REPO / 'texture-validation.local.json',
                        help='Write a setup configuration if the path does not already exist')
    args = parser.parse_args()
    lm_root = args.lm_root.expanduser().resolve()
    root = lm_root / 'artifacts' / 'texture-validation'
    worker_environments = environments(root)
    config = configuration(lm_root, worker_environments)
    print(json.dumps({'modelRoot': str(root), 'runtimeRevision': RUNTIME_REVISION, 'models': MODELS,
                      'workerPython': WORKER_PYTHON, 'configuration': config, 'inference': False}, indent=2))
    if not args.install:
        return
    if not (lm_root / 'AGENTS.md').is_file():
        raise RuntimeError('Expected an existing lm-based checkout')
    root.mkdir(parents=True, exist_ok=True)
    runtime = lm_root / 'artifacts' / 'rd-flow-64-runtime'
    if not runtime.exists():
        subprocess.run(['git', 'clone', 'https://github.com/Retro-Diffusion/rd-flow-64.git', str(runtime)], check=True)
        subprocess.run(['git', '-C', str(runtime), 'checkout', '--detach', RUNTIME_REVISION], check=True)
    if run('git', '-C', runtime, 'rev-parse', 'HEAD') != RUNTIME_REVISION or run('git', '-C', runtime, 'diff', '--name-only', 'HEAD'):
        raise RuntimeError('Runtime differs from the pinned checkout; preserve it and use a separate location')
    for environment in worker_environments.values():
        setup_environment(environment)
    # Execute download code inside the isolated environment owning huggingface_hub.
    downloader = r'''
import hashlib,json,sys
from pathlib import Path
from huggingface_hub import HfApi,snapshot_download
root=Path(sys.argv[1]); models=json.loads(sys.argv[2])
for name,repo,revision in models:
    directory='rdflow-weights' if name=='rdflow' else 'qwen-vlm-weights'
    manifest_path=root/(directory+'-manifest.json')
    if manifest_path.exists():
        old=json.loads(manifest_path.read_text())
        if old['repo']!=repo or old['revision']!=revision:raise RuntimeError('Existing model identity differs; preserved')
        for entry in old['files']:
            existing=root/directory/entry['path']
            digest=hashlib.sha256()
            with existing.open('rb') as stream:
                for chunk in iter(lambda:stream.read(8*1024*1024),b''):digest.update(chunk)
            if digest.hexdigest()!=entry['sha256']:raise RuntimeError('Existing artifact changed; preserved: '+str(existing))
        print('Verified retained model',repo,revision,flush=True)
        continue
    info=HfApi().model_info(repo,revision=revision,files_metadata=True)
    path=Path(snapshot_download(repo_id=repo,revision=revision,local_dir=root/directory,
        allow_patterns=['*.json','*.safetensors','*.txt','*.md','*.jinja','*.model','LICENSE*','NOTICE*','text_encoder/*']))
    files=[]
    for f in sorted(path.rglob('*')):
        if not f.is_file() or '.cache' in f.parts:continue
        digest=hashlib.sha256()
        with f.open('rb') as stream:
            for chunk in iter(lambda:stream.read(8*1024*1024),b''):digest.update(chunk)
        remote=next((x for x in info.siblings if x.rfilename==str(f.relative_to(path))),None)
        expected=getattr(getattr(remote,'lfs',None),'sha256',None)
        if expected and digest.hexdigest()!=expected:raise RuntimeError('Checksum mismatch: '+str(f))
        files.append({'path':str(f.relative_to(path)),'bytes':f.stat().st_size,'sha256':digest.hexdigest(),'publishedSha256':expected})
    manifest_path.write_text(json.dumps({'schema':1,'repo':repo,'revision':revision,'files':files},indent=2)+'\n')
    print('Retained and checksummed',repo,revision,flush=True)
'''
    subprocess.run([str(worker_environments['qwen']['python']), '-u', '-c', downloader, str(root), json.dumps(MODELS)], check=True)
    try:
        with args.config_output.open('x') as output:
            json.dump(config, output, indent=2)
            output.write('\n')
    except FileExistsError:
        print('Preserved existing configuration at ' + str(args.config_output))
    print('Ready. Existing configuration and serving policies preserved.')


if __name__ == '__main__':
    main()
