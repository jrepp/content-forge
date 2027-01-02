<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Multi-mod author journeys and stack orchestration

Use this guide alongside the [agent user guide](agent-user-guide.md) and
[mod audits and world generation](mod-audits.md) when authoring multiple content
packages simultaneously—combining a full Minecraft `core` asset replacement,
a target replacement stack for **Enigmatica 2 1.79** on the Minosoft client,
first-party content mods (`packs/*/content-pack.json`), and cross-pack world
generation upgrades.

## Persona context and boundaries

A **multi-mod author** works across dozens to hundreds of coordinated packages
rather than a single character family or single mod directory:

1. **Core replacement (`core`)** — Authoring complete replacement textures,
   models, blockstates, construction families, and entities for the `minecraft`
   namespace (`out/`), tracked against Minosoft consumer demand and release
   gates.
2. **Target stack parity (`stack-targets.json`)** — Re-creating a large modded
   experience (Enigmatica 2 1.79's full capability stack) on Minosoft by mapping
   legacy mods and gameplay/content domains to modern Minosoft-compatible
   packages, authored mods, and core overlays.
3. **First-party content mods (`packs/*`)** — Authoring and building domain mods
   (`veilstone`, `seven_kettles`, `lantern_road`, `ashen_winter`, and new packs)
   with retained Blockbench sources, procedural generators, budgets, and built
   JAR/`.mrpack` artifacts.
4. **Cross-pack world generation** — Coordinating structure templates, jigsaw
   pools, random-spread salts, spacing/avoidance rules, and biome tags across
   multiple mods without collisions or ungraded pool regressions.
5. **Agent-assisted production and testing** — Rapidly navigating packages and
   assets to emit structured, evidence-bounded **agent directives** that
   generation, worldgen, integration, and testing agents can pull via CLI or
   HTTP, execute, and hand back for verification.

### Evidence boundaries

Multi-mod orchestration connects existing records without collapsing their
authority:

| Record | Authority and limit |
| --- | --- |
| **Target stack mapping** (`stack-targets.json`) | Tracks intended parity against a reference stack (e.g., Enigmatica 2 1.79) and package readiness. Mapping a slot as `integrated` or `verified` is planning metadata, not asset or release approval. |
| **Registry & audit snapshots** (`.forge-workspace/registry.sqlite`, `mod-audit.sqlite`) | Hash installed JARs/bundles, dependency predicates, shared tags, overrides, and local build drift. They do not execute game classes or prove runtime playability. |
| **Agent directives** (`.forge-workspace/workspace.sqlite`) | Actionable work items and human feedback routed to `generation`, `testing`, `worldgen`, `integration`, or `audit` agents. Marking a directive `candidate-ready` or `verified` closes the task loop; it never substitutes for catalog grades, Minosoft consumer evidence, or `db/reviews.json` release approval. |
| **Studio previews & catalog grades** | Per-pack visual/structural assessment against a specific input fingerprint. Grades gate worldgen passing-only exports where configured, not global release. |
| **Minosoft consumer evidence & human approval** | Required for workspace candidate pack builds, `db/visual-feedback.json` defect closure, and `npm run gate` / `npm run release`. |

## Four core multi-mod author journeys

```mermaid
flowchart LR
    A["1. Stack & Parity Cockpit"] --> B["2. Dependency & Layer Tracer"]
    B --> C["3. Cross-Pack Content & Worldgen"]
    C --> D["4. Agent Directive & Verification Loop"]
    D --> A
```

### 1. Stack parity, build, and Minosoft integration cockpit

Open **Brief → Stack parity** at `http://127.0.0.1:8767/#area=stack`. The views named below are spread over the
stages of the header, see [workspace navigation](workspace-navigation.md).

- **Target stack progress**: Inspect [stack-targets.json](../stack-targets.json)
  (and local overrides in `.forge-workspace/stack-targets.local.json`) filtered
  by domain (`core`, `worldgen`, `magic`, `tech`, `building`, `storage`,
  `exploration`, `rendering`), replacement status (`unmapped`, `planned`,
  `in-progress`, `integrated`, `verified`), or package owner.
- **Package readiness matrix**: View `core`, every discovered `packs/<id>`
  authoring mod, and external `modpacks.json` sources side by side with:
  - Asset totals, owned namespaces, and explicit foreign-namespace overrides.
  - Artifact status (whether the declared `build/libs/*.jar` or `.mrpack` exists
    on disk and its byte size/digest presence) plus open `requests/*.json`
    counts.
  - Latest **Registry** and **Mod audit** snapshot health (missing dependencies,
    changed-since-export Blockbench sources, over-budget models, stale grades,
    and open core visual-feedback blockers).
  - Active **Agent directives** queued against each package.

### 2. Cross-package dependency and layer-override tracing

Select any package or target stack slot in **Brief → Packs** or **Stack parity** (or expand a mod
in `/assets#registry`) to trace both directions:

- **Upstream prerequisites (`dependsOn`)**: Target stack capabilities, Fabric
  loader/API predicates (`fabric.mod.json`), embedded JAR pins (`embeddedMods`),
  and cross-asset dependencies (`assetDependencies`).
- **Downstream impact (`usedBy` & bundles)**: Every target stack slot, modpack
  composition profile in [modpacks.json](../modpacks.json) (`forge`, `creative`,
  shader stacks, distribution bundles), and dependent mod affected by changing
  the selected package.
- **Cross-layer overlaps and overrides**: Shared mergeable `data/*/tags/*.json`
  across mods, duplicate bundled nested libraries, and explicit `minecraft:*` or
  foreign-namespace overrides layered on top of `core`.
- **1-click jump**: Follow any package, mod ID, or resource path directly into
  its scoped **Asset library** (`/assets#pack=...&q=...`), **Animation queue**
  (`/journey#queue=...`), or **Audit history** (`/assets#audit`).

### 3. Cross-pack world generation and progression alignment

In **Author → World rules** (and `/assets` placement tools):

- Compare all discovered `worldgen/structure_set` placement rules across every
  mod in one table: spacing, separation, placement salt, height bounds, biome
  selectors/tags, eligible vs. total templates, and linked `reviewActors`.
- Automatically flag **cross-pack worldgen conflicts**:
  - Duplicate placement `salt` integers across different mods or structure sets
    (which correlate structure coordinates in Minecraft random-spread placement
    and block combined `forge-placement.zip` export).
  - Zero-eligible pools (all templates zero-weighted, stale, or excluded by
    `passedOnly`).
  - Stale worldgen drafts whose underlying template or structure JSON changed.
- Jump straight from any row to `/assets#pack=<id>&kind=structures` to adjust
  weights, preview candidate seed maps, or export a verified datapack overlay.

### 4. Fast content navigation and unified agent feedback loop

While browsing a stack view or inspecting any target in the **Asset
library** (`/assets`), authors can queue an **Agent directive** in two clicks
without leaving their current filter state:

1. Click **Queue agent task** on any package, stack slot, worldgen rule, or
   selected asset in `/assets`.
2. Choose the **Agent role** (`generation`, `testing`, `worldgen`,
   `integration`, `audit`), **Priority** (`high`, `normal`, `low`), **Finding
   category** (`missing-replacement`, `visual-defect`, `dependency-conflict`,
   `worldgen-balance`, `budget-exceeded`, `minosoft-test-needed`,
   `style-guidance`), and concise instruction note.
3. The workspace records the exact `pack`, `scope`, `target`, optional input
   `fingerprint`, return URL, and recommended CLI checks in
   `.forge-workspace/workspace.sqlite`.
4. Generation and testing agents pull their queue via CLI or HTTP, update status
   (`claimed` → `candidate-ready`) with candidate paths/hashes, and the author
   uses **Open target →** on the directive card to verify the result in Studio,
   Catalog, or Minosoft before marking the task `verified` or `open` again.

## Target stack manifest (`stack-targets.json`)

[stack-targets.json](../stack-targets.json) tracks high-level stack replacement
goals. Add machine-local or work-in-progress entries in ignored
`.forge-workspace/stack-targets.local.json` using the same schema; local stacks
merge by `id` and local entries override or extend matching `entries` by `id`.

```json
{
  "schema": 1,
  "stacks": [
    {
      "id": "enigmatica_2_179",
      "name": "Enigmatica 2 1.79 Replacement Stack",
      "baseline": "Enigmatica 2 1.79 (MC 1.12.2)",
      "consumer": "Minosoft 1.20.4",
      "bundle": "forge",
      "entries": [
        {
          "id": "vanilla_core_replacement",
          "legacyMod": "Minecraft Core Assets & Construction",
          "domain": "core",
          "status": "in-progress",
          "priority": "high",
          "packages": ["core"],
          "dependsOn": [],
          "notes": "Full replacement of vanilla textures, block/item models, construction states, and survival entities."
        }
      ]
    }
  ]
}
```

## CLI and HTTP operations for agents

### Agent directives CLI

```sh
# List open tasks for generation or testing agents
npm run directives -- list --status open
node scripts/directives.mjs list --role generation --pack core

# Export a structured JSON brief with pack metadata and verification commands
node scripts/directives.mjs brief --status open --role testing > work/testing-brief.json

# Add a directive from terminal workflows
npm run directives -- add --pack seven_kettles --scope asset \
  --target assets/seven_kettles/textures/entity/glass_widow.png \
  --role generation --priority high --finding visual-defect \
  --note "Increase veil hem contrast against dark swamp water."

# Claim or hand back a candidate (requires matching --version)
npm run directives -- update --id DIRECTIVE_ID --version 1 \
  --status candidate-ready --resolution "Updated veil recipe and re-rendered sheet."
```

### Workspace HTTP endpoints

All routes require workspace authentication when the server runs with login
enabled, and mutations require same-origin `Content-Type: application/json`:

| Method and route | Purpose |
| --- | --- |
| `GET /api/multi-mod` | Unified package readiness, target stacks, dependency/conflict edges, cross-pack worldgen summary, and directive counts. |
| `GET /api/directives` | Query directives (`status`, `pack`, `role`, `priority`, `scope`, `q`, `limit`, `offset`). |
| `GET /api/directives.json` | Download full filtered agent work brief JSON with suggested verification commands. |
| `POST /api/directives` | Create an agent directive (`pack`, `scope`, `target`, `agentRole`, `priority`, `finding`, `note`, optional `fingerprint`, `returnUrl`). |
| `POST /api/directives/update` | Transition `status`, `priority`, `note`, or `resolutionNote` with optimistic `version` checking. |
| `GET /api/reviews` | Query generated 3D Three.js cohort review sheets under `work/reviews/` (`q`, `group`, `issues`, `limit`, `offset`). |
| `GET /reviews/<id>.html` | Serve snapshot-verified 3D Three.js cohort review sheet with live `/api/reviews/<id>/design` and `/api/reviews/<id>/captures` wiring. |
| `GET / PUT /api/reviews/<id>/design` | Read or save per-asset retained design properties (`db/design-properties.json`) with optimistic `version` checking. |
| `GET / POST /api/asset-design` | Link an individual `/assets` target to its 3D cohort sheets, Minosoft validation captures, and retained `db/design-properties.json` editor. |
| `GET /api/runtimes` | Live status of Java 21/25 & Gradle toolchains, Workspace & integrated 3D Cohort Reviews, Blockbench editor/CDP, Minosoft `play.sh` trajectory, and discovered Fabric/NeoForge Minecraft server instances. |
| `GET /api/runtimes/logs` | Tail managed runtime log lines (`?id=KEY&lines=120`). |
| `POST /api/runtimes/control` | Author-only lifecycle control for `minosoft` (`start`, `stop`, `compose`, `queue`, `diagnose`), `minecraft-server` (`start`, graceful RCON `stop`), and `minecraft-java` (`start`, `stop`). |
| `POST /api/runtimes/rcon` | Author-only loopback RCON command execution against a discovered Minecraft server (`id`, `command` or `commands`), without exposing `rcon.password`. |

### Runtime controls and automation CLI

Use **In-game → Runtimes** (`/#area=stack&sub=runtimes`)
in the browser to start/stop long-lived local processes under workspace
supervision, or inspect and automate runtimes from the CLI:

```sh
# Inspect live toolchains, support services, Minosoft trajectory, and Minecraft servers
npm run runtimes -- status --trajectory default
npm run runtimes -- instances

# Compose Minosoft stack, refresh demand queue, or capture diagnostics
npm run runtimes -- compose --manifest standalone
npm run runtimes -- queue --manifest standalone
npm run runtimes -- diagnose --trajectory default

# Send loopback RCON commands or gracefully save+stop a running Minecraft server
npm run runtimes -- rcon --id work:seven-kettles-state-final --cmd "list"
npm run runtimes -- stop-server --id work:seven-kettles-state-final
```
