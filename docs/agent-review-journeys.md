<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Agent-assisted asset review: proposed journeys

For implemented CLI, workspace, and grading interfaces, use the
[agent user guide](agent-user-guide.md).

Status: design, not implemented. This supports FORGE-11 (whole-content view),
FORGE-12 (Minosoft preview results), and FORGE-4 (accepted preview baselines)
in Minosoft's `doc/agents/program/workstreams.md`. The intent is a consistent
asset-generation loop, fast human review, and reusable theme guidance. Existing
studio sheets and workspace approvals do not yet provide this end-to-end flow.

## Shared preparation and evidence

The reviewer selects a theme, a profile and a small related cohort, or asks the
agent for the next reviewable assets. The agent resolves the exact composed pack,
asset dependencies, source revision, theme and palette revision, shader pack,
options and reference cohort. It prepares a native-scale texture, nearest-neighbor
enlargement, repeat tiling, relevant model views and states, and applicable
inventory/held views. It requests Minosoft captures for the selected profile and
reports absent or failed evidence. Studio images are labeled as studio previews;
they do not establish Minosoft fidelity or artistic approval.

The agent proposes findings, with links to the supporting views, for seams,
repeated patterns, material identity, silhouette, geometry, color and palette,
render states, and material properties. Findings include confidence and can be
corrected or dismissed. Automated measurements are cues, not aesthetic scores.
Properties and views are marked assessed, not applicable, unsupported, or blocked
with a reason. Never silently treat missing data, a neutral fallback, an untested
shader path or an agent suggestion as an assessment or user approval.

## Web: full-screen review

1. Open **Review**; select a theme and a saved queue or filter. The agent shows
   cohort size, evidence readiness, relevant references and the effect of the
   current filters. The user starts with one representative asset.
2. Show one asset full screen at useful scale. Lead with its rendered view;
   provide immediate toggles for texture, repeating surface, states, camera,
   inventory/held, Minosoft capture and reference comparison. Surface a compact
   evidence and findings summary, and allow zoom, rotation and annotations.
3. Swipe right for approve, left for needs work, or use skip/defer; equivalent
   buttons and keyboard controls are always available. Allow undo and an optional
   note or reason. The exact mapping is visible and configurable. Tapping a
   finding opens its supporting view without losing the review position.
4. Approval requires the current evidence and the existing reviewer and
   consumer-evidence requirements. If requirements are unmet, the interface
   explains the missing evidence and records a draft decision or defer; a swipe
   alone must never bypass the approval gate. Needs-work feedback becomes a
   revision brief. Preserve the source/evidence identity and reviewer on every
   committed decision; warn and re-evaluate if the snapshot changes.
5. After the cohort, show decisions, skipped assets and unresolved findings.
   The agent proposes reusable guidance and scope (asset, family, material, or
   theme); the user edits and explicitly saves it. Revisit or undo a decision
   through a new recorded event rather than rewriting review history.

## Web: contact sheet and filtering

Open **Explore** to see a large, virtualized contact sheet of assets with stable,
comparable thumbnails, scale and view labels. Select a common view, state,
lighting and profile where meaningful; mark unavailable comparisons rather than
filling them with unrelated images. Select two or more assets for a larger
matched comparison or open any item in the full-screen queue. Multi-select can
assign work or record a common finding; approval still validates each asset's
identity, evidence and authorization independently, with per-item outcomes.

Fast search and combinable filters cover resource ID/name, kind, family, theme,
palette revision and color roles, source and generation status, review decision,
rating, reviewer, issue and evidence status, dependency and provenance, shader
profile, block state, material type and all registered material-property values
or ranges. Missing, unknown, unsupported and not-applicable values are separately
filterable. Filter counts and sort order describe the chosen catalog and snapshot;
filter settings can be saved as a queue and shared. The property registry drives
both the filter controls and indexing so new contract properties cannot silently
be omitted. Indexed colors and classifications are derived data with provenance,
not replacements for the source records.

## CLI: prepare, inspect and decide

The following commands are **proposed interface examples**, not existing npm
commands. They operate on the same catalog, decisions, permissions and evidence
as the web UI; the CLI does not claim to display images in every terminal.

1. `forge review queue --theme coastal --filter 'family=wood status=needs-review'`
   lists candidates, readiness, evidence gaps and a stable session identifier.
   The user can choose a bounded set or continue an existing session.
2. `forge review start --queue <id>` prepares evidence asynchronously and shows
   progress, failures and exact snapshot identities. `forge review next` prints
   the asset, agent findings, states and property coverage, and paths or URLs to
   its contact sheet and captures. Optionally open them in a browser; a
   terminal-capable image preview may be offered when supported.
3. `forge review show --view tile|states|consumer|material` lists or opens the
   chosen evidence. `forge review compare <id> <id>` opens or exports a matched
   comparison. `forge review filter ...` changes the session selection without
   losing decisions.
4. `forge review decide approve|needs-work|defer --note '...'` records a
   decision for the current asset and advances. `forge review undo` records a
   reversal; `forge review summary` reports decisions, pending captures, failures
   and any approval blockers. The same evidence and authorization rules apply as
   in the web flow. Batch operations return per-asset results and do not bypass
   gates. A noninteractive mode requires explicit IDs, reviewer and evidence;
   it must fail clearly on stale or missing prerequisites.
5. `forge theme show`, `forge theme palette edit`, and `forge design brief`
   inspect or author the same versioned records used by the web interface.
   Export machine-readable JSON for automation and stable, readable output for
   interactive use. These examples do not replace today's `npm run db` commands
   or imply that the workspace and global approval stores are already unified.

## Themes, palettes and material guidance

A theme has a stable identity, revisions and references. A palette names exact
colors and their roles, optional permissible ranges and rationale, with previews
on representative textures and models. The agent may propose colors from chosen
references; the user edits and accepts them. Material presets add desired surface
behavior, such as rough stone or polished metal, and connect that guidance to
profile-specific material properties. Theme defaults can be refined by material,
family and asset; record the resolved values and explicit overrides.

The authoring brief pins the theme, palette, material preset and design-property
revisions and identifies which producer inputs were actually consumed. Current
`db/design-properties.json` stores free-text per-asset guidance, and item plans
include it, but existing generators do not automatically interpret it. Palette
and material presets, inheritance, and generator integration are proposed.

## Material contract coverage

Inventory all core native programs and supported shader-pack profiles before
claiming complete material coverage. For each render path and profile, define
which diffuse and companion channels are read, their format, ranges, neutral and
missing behavior, alpha/sentinel semantics, transformations, animation, and
whether each property is authored, derived, shader- or block-ID-driven, or
unsupported. Cover normal, occlusion and height where applicable; reflectance,
smoothness, metalness, porosity, subsurface/transmission and emission; and
opacity, tint and render-layer behavior where relevant. Applicability must come
from the exact pack/version/options and program path rather than a universal
assumption that all shaders interpret LabPBR identically.

The authoritative contract should be executable code or a versioned asset that
is read by the runtime and review tooling, rather than a separately maintained
checklist. Where a third-party shader defines meaning, pin its version and
options and back the mapping with fixtures and explicit source references.
Generate the review property registry and searchable fields from this contract.
Tests must detect newly added programs, properties or profile changes without
coverage; validate representative encoded values, fallbacks and animation; and
compare known rendered fixtures in Minosoft. Runtime diagnostics and review
records should identify the contract version, pack hash, options, asset hashes,
consumer version and capture. If a property or path cannot be established, mark
it unknown and block any claim of complete coverage, while permitting explicitly
scoped review where policy allows.

Minosoft's `doc/rendering/ShaderContracts.md` is the entry point for the code,
resource and shader-profile references and the gaps that need this work. Existing
studio review covers geometry and diffuse inspection; it is not a PBR shader
verification. Minosoft capture framing also remains an open issue.
