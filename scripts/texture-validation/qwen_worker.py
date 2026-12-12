# Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Persistent local vision judge; raw text is retained before strict Node parsing."""
import argparse
import contextlib
import importlib.metadata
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
    os.environ['HF_HUB_OFFLINE'] = '1'
    os.environ['TRANSFORMERS_OFFLINE'] = '1'
    with contextlib.redirect_stdout(sys.stderr):
        from mlx_vlm import load, generate
        from mlx_vlm.prompt_utils import apply_chat_template
        import mlx.core as mx
        model, processor = load(job['runtime']['model'])
    print(json.dumps({'event': 'loaded', 'mlx_vlm': importlib.metadata.version('mlx-vlm')}), flush=True)
    config = model.config
    # mlx-vlm accepts dict configurations for chat-template model-family dispatch.
    if hasattr(config, 'to_dict'):
        config = config.to_dict()
    elif not isinstance(config, dict):
        config = vars(config)
    for request in job['requests']:
        started = time.monotonic()
        prompt = apply_chat_template(processor, config, request['prompt'], num_images=1)
        with contextlib.redirect_stdout(sys.stderr):
            result = generate(model, processor, prompt, image=[request['image']],
                              max_tokens=job.get('maxTokens', 384), temperature=0.0, verbose=False)
        text = result.text if hasattr(result, 'text') else str(result)
        receipt = {'schema': 1, 'requestHash': request['requestHash'], 'text': text,
                   'seconds': time.monotonic()-started, 'peakMemoryBytes': mx.get_peak_memory()}
        path = Path(request['output'])
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.exists():
            raise RuntimeError('Raw judge response already exists: '+str(path))
        path.write_text(json.dumps(receipt, indent=2)+'\n')
        mx.clear_cache()
        print(json.dumps({'event': 'judged', 'id': request['id'], 'seconds': receipt['seconds']}), flush=True)


if __name__ == '__main__':
    main()
