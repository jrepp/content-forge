# Content Forge structure checks

Use `npm run structure` after changing JavaScript, CSS or HTML. CI runs the same gate. Run `npm run structure:map` to open the resulting [.overtruss/map.html](../.overtruss/map.html) offline. The browser map shows the web audit. The module check reports import edges in the terminal.

## Tool installation

The web checker and map renderer use the same [OverTruss revision](https://github.com/jrepp/overtruss/tree/faf2a059078a979aad5f026e98933c52b43ec1f5). With Rust 1.99.1 and Go 1.27.3 or newer, put Cargo and Go binary directories on PATH and run these commands.

```sh
rev=faf2a059078a979aad5f026e98933c52b43ec1f5
cargo +1.99.1 install --locked --git https://github.com/jrepp/overtruss --rev "$rev" overtruss-web
go install github.com/jrepp/overtruss/cmd/overtruss@"$rev"
npm run structure
npm run structure:map
```

## Git pre-commit hook

After installing dependencies and OverTruss Web, run `npm run hooks:install` once per clone. This sets the repository’s local `core.hooksPath` to `.githooks`, overriding any global hook directory for this repository. Run `npm run hooks:check` to invoke the installed hook without making a commit.

The hook exports the Git index to a temporary directory, reuses the checkout’s installed dependencies and runs the same module and OverTruss Web checks as CI against the staged snapshot. The checks include generated design files and compiled Tailwind utilities when their checker is staged. Missing tools and failed checks block the commit. The hook removes its temporary reports on exit and leaves staged and unstaged changes alone.

For persistent reports on the working tree, use `npm run structure`. If tokens or navigation changed, run `npm run design:sync` and stage the generated changes with the source.

## Ownership and enforcement

| Layer | Owns | Constraint |
| --- | --- | --- |
| Browser | Workspace interactions and review pages | Keep server modules and Node built-ins out of browser JavaScript. |
| HTTP and CLI | Identity, input validation, dispatch and response formats | Services cannot import the HTTP server. Browser checks and the standalone animation review launch it explicitly. |
| Catalog and services | Asset evidence, grades, membership, inventory history and generation settings | Shared libraries remain independent of the workspace and concrete packs. |
| Storage | Core index, workspace drafts, per-pack catalog, mod audit and registry | Only those modules open SQLite. |
| Producers and rendering | Editor automation, generation, proofs and previews | No imports from the workspace. Pack tools may orchestrate shared services. |

The module check parses static imports, re-exports and literal dynamic imports with es-module-lexer. It checks cycles in the production graph. Computed imports, global browser bindings, Python and Java are outside this graph. Test changes to these boundaries with `node --test tests/structure.test.mjs`.

OverTruss Web reads `overtruss-web.json`. The workspace uses a dark theme and the printable review sheets use a light theme. Each declares its own color tokens. Use the declared type sizes, weights, radii, grid proportions and two-pixel spacing grid. Run `overtruss-web check css.design.color-palette .` to investigate individual findings. All seven outcomes must pass with zero findings. The gate records a local report in `.overtruss/audit.json`. Generated outputs and third-party dependencies are excluded.

## Runtime maintenance

Pin the Node version in `.node-version` and `package.json`, and npm in `package.json` and CI. The local toolchain in this checkout can be selected with `export PATH="$PWD/.forge-workspace/toolchain/node_modules/.bin:$PATH"`. The SDK uses an immutable GitHub archive revision. npm 12 accepts direct URL dependencies via the repository's `allow-remote=root` setting. Use `npm ci`, `npm outdated`, `npm test` and `npm run review:build` to verify updates.

Use `uv sync --locked` from the repository root. `.python-version` selects the interpreter patch, `pyproject.toml` defines the generator dependencies, and `uv.lock` records the resolved wheels. Run scripts with `uv run --locked python`. The optional [texture workers](local-texture-validation.md) have separate wheel locks and model evidence. Use `npm run witches:test` and `npm run registry:test` for the Python suites.
