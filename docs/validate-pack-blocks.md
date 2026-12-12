# Static checks for mod building kits

Run from the Content Forge root after staging Java Edition resources and before packaging.

```sh
node scripts/validate-pack-blocks.mjs --pack veilstone --expect-blocks 32
node scripts/validate-pack-blocks.mjs --pack seven_kettles
node --test tests/validate-pack-blocks.test.mjs
```

The CLI reads the selected mod manifest and scanned asset files. It writes a JSON report to stdout and exits with code 1 on validation failures. Invalid arguments, unknown packs and scan failures go to stderr. No grade, build, SQLite index or game session changes.

Use `--expect-blocks` to catch an incomplete batch even when all remaining references resolve. The default allows item-only packs. The checker expects a matching item model for each blockstate, validates variant and multipart model choices, follows local model parents and item overrides, and resolves texture aliases after child overrides. It checks Java 1.20.4 element bounds, rotations, explicit UVs in the 0–16 atlas range and PNG headers and trailers. PNG contents still need a decoder or visual review.

The report lists unchecked vanilla dependencies under `external` and models unreachable from blockstates and items under `unreferenced`. Both are informational. Other missing resources fail with the referring path. A pack that intentionally requires a separate mod's models or textures needs manual dependency review. Entity geometry, registry state coverage, client rendering, recipes and consumer approval remain separate checks.
