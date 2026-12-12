# Seven Kettles editable sources

`sources.json` is the source inventory. Each entity and gear item has its own
`model.bbmodel`, composite atlas, base/detail PNG layers and texture recipe with
per-cube UV regions, palettes and motifs. Item icons retain their PNG and pixel
shape recipe separately. `../tools/author-rigs.py` is the deterministic authoring
producer; run it into a new directory, review changes, and export with the pinned
Blockbench automation workflow. Never overwrite hand edits by regenerating in place.

Consumer resources belong under `../src/main/resources/`; immutable Blockbench
export manifests and captures belong in a new `work/` staging directory. Source,
export, reference-client evidence, Minosoft evidence and approval remain separate.
The first authoring revision and its visible apron defect are retained under
`work/seven-kettles-art-baseline/` in the repository workspace.
