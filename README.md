# content-forge

Content Forge connects Blockbench asset production to Minosoft consumer demand.
It provides a searchable asset catalog, batch grading, retained editable sources,
bounded review sheets, consumer evidence, and reproducible approved pack builds.

Open the workspace to review live characters, browse assets or configure a pack.
**Docs** opens the static guides, with links to the journey map and practice sessions. See the [review walkthrough](docs/content-forge-design.md#try-the-workspace)
and [product design](docs/content-forge-design.md).

Start with the [agent user guide](docs/agent-user-guide.md) for current CLI and
HTTP interfaces, identifiers, filtering, grading, and evidence requirements.

[Domain & composable interaction model](docs/domain-and-interaction-model.md) · [Content generation pipeline](docs/content-generation-pipeline.md) · [Multi-mod author journeys](docs/multi-mod-author-journeys.md) · [Modpack registry and audits](docs/mod-audits.md) · [Architecture checks](docs/structure.md) · [Seven Kettles](docs/seven-kettles-cabin.md) · [The Lantern Road and placement rules](docs/lantern-road.md) · [Table editor and writing app (proposed)](docs/documents-tables-and-writing.md) · [Writing journeys and prototype](docs/writing-journeys.md) · [Example scripts](docs/writing-examples.md) · [Character preview sheets](docs/animation-review.md#character-sheets-and-minosoft-serve)

For the Minecraft 1.20.4 pack, see the [E2 lab launch and gallery checks](docs/e2-runtime.md).

## Start locally

Use Node 26.15.0 (`.node-version`), npm 12.2.3 and uv 0.13.15.
Run `uv sync --locked` to install CPython 3.15.3 and the asset tools.
Run `npm ci`, then inspect
`npm run config`. If needed, copy `forge.config.example.json` to the ignored
`forge.config.json` and configure the local Blockbench, Minosoft, and output paths.

```sh
npm run db -- index                 # rebuild the full asset index
npm run catalog -- list --limit 60  # inspect targets and available facets
npm run workspace:init             # import retained families without replacing drafts
npm run workspace                  # unified studio, asset workspace, 3D cohorts & docs
```

For hosted editing, run `npm run workspace:editor-build` before starting the
workspace. Browsing, 3D cohort inspection (`/assets#cohorts`, `/reviews/<id>.html`),
Enigmatica 2 reference indexing (`npm run enigmatica`), runtime controls (`npm run runtimes`),
and agent directives (`npm run directives`) all run inside the single workspace server.

## Find the right context

| Work | Guide |
| --- | --- |
| Browse assets, filter properties/tags, grade batches, use APIs | [Agent user guide](docs/agent-user-guide.md) |
| Route demand, run the 10 producer lanes, use workspace generation skills, seal provenance | [Content generation pipeline](docs/content-generation-pipeline.md) |
| Manage target mod stacks, trace cross-pack dependencies, queue agent tasks | [Multi-mod author journeys](docs/multi-mod-author-journeys.md) · [Mod audits](docs/mod-audits.md) |
| Edit sources, handle conflicts, review candidates, build approved packs | [Local workspace](docs/local-workspace.md) · [Architecture](docs/workspace-architecture.md) |
| Inspect models, textures, and bounded cohorts | [Item families and reviews](docs/item-family-review.md) · [Asset style standard](docs/asset-style-standards.md) |
| Produce construction assets from properties and demand | [Construction workflow](docs/construction-workflow.md) · [Wood structure coverage](docs/wood-structure-coverage.md) |
| Test local texture generation and advisory visual grading | [Local texture validation](docs/local-texture-validation.md) |
| Review animations and export characters | [Animation review](docs/animation-review.md) · [Character export](docs/character-export.md) · [GeckoLib acceptance](docs/geckolib-acceptance.md) |
| Understand producer/consumer ownership | [Queue](contract/queue.md) · [Handoff](contract/handoff.md) · [Visual feedback](contract/visual-feedback.md) |
| Check quality, acceptance gaps, and planned work | [Quality backlog](docs/quality-backlog.md) · [Workspace acceptance](docs/workspace-acceptance.md) · [Rendering acceptance plan](docs/rendering-acceptance-plan.md) |
| Package and host review artifacts | [Hosting](docs/hosting.md) |

```sh
npm run audit
npm run gate
npm test
```

Catalog grades, studio previews, consumer evidence, and human approval are
separate. The global gate checks current bytes and evidence; publishing a
candidate does not grant release approval. Local drafts and grades live under
`.forge-workspace/` and need backups. See the agent guide for storage ownership.
