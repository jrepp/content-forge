<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Asset workspace: edit, save, review, and build

The workspace connects retained item families to the real Blockbench web editor,
immutable source revisions, candidate exports, shared review records, Minosoft
capture, and approved resource-pack builds. The first compatibility profile is
Minosoft with Minecraft 1.20.4 and the configured standalone content stack.
Animated entities also support source editing and [APNG review builds](animation-review.md).
The wizard's hosted consumer-export action remains pending. A separate
[development exporter](character-export.md) supports Minosoft character tests.

## Start and sign in

```sh
npm run workspace:init
npm run workspace:editor-build
npm run workspace                         # http://127.0.0.1:8767
```

The server prints a one-time author access token, valid for 15 minutes. Paste it
into the sign-in form. Login creates a 12-hour HttpOnly, same-site session.

For solo local loopback development without expiring tokens, enable the durable
passwordless local dev override (stored in ignored `.forge-workspace/dev-access.json`
or `"workspace": {"devAuth": true}` in `forge.config.json`, or `FORGE_DEV_AUTH=1`):

```sh
node scripts/workspace.mjs dev-access --mode enable --author "Author name" --role author
npm run workspace                         # opens directly without token prompts
```

When active on `127.0.0.1`, open **Team / Role & access** in the workspace header
to switch in one click between `Author` (`local-dev-operator`) and `Reviewer`
(`local-dev-reviewer`) or toggle one-time token mode back on. Hosted HTTPS (`access`)
deployments reject `localDev` overrides.
Separate author, reviewer, and CLI/HTTP agent identities share the durable workspace database.
Create a browser reviewer invitation or a headless agent Bearer token from another terminal:

```sh
node scripts/workspace.mjs invite --author "Reviewer name" --role reviewer
node scripts/workspace.mjs agent-token --author "Generation Agent" --role author --hours 168
node scripts/workspace.mjs renew --person PERSON_ID
node scripts/workspace.mjs revoke-person --person PERSON_ID
```

Passwordless access can create agent tokens, but only a signed-in person can invite, renew or revoke
from the browser, approve a candidate or open [documents](documents-tables-and-writing.md#what-works-today). Use the commands above for the first one.

Browser invitations are single-use (`12h` HttpOnly cookie); agent tokens (`cf_...`)
authenticate headless scripts via `Authorization: Bearer <token>` without sharing
browser cookies, and can be revoked independently at any time.
The operator manages invitations locally; this server binds only to loopback.
Public DNS, fleet deployment, and organization SSO are separate hosting work.

`workspace:init -- --author "Name"` overrides the importer's local Git name.
Repeated initialization preserves existing revisions. `workspace -- --port 8768`
selects a different port. Use the printed `127.0.0.1` address.

## Edit and save

Choose **Edit in Blockbench** on the ingot family. A dedicated tab opens the pinned
web build, verifies the retained source hash, and loads the exact revision into
an owned Blockbench project. Ordinary modeling tools, texture editing, display
settings, and Undo remain available.

**Save to content-forge** checkpoints the pending request in browser IndexedDB,
then sends the source bytes with their expected previous revision. A shared save
is acknowledged only after the SQLite transaction commits. Retry after a lost
response reuses the request ID. The original repository file is unchanged.

Two sessions may open the same base. The first save advances the current source;
a later stale save retains a conflict draft without replacing that source. Both
revisions remain downloadable from history. Open the current source in a fresh
editor session and merge the changes explicitly.

Browser checkpoints retain unsaved edits after Undo operations and every two
seconds, including display-setting changes. Reload restores the retained draft;
it does not claim the draft has been saved to the workspace. Browser storage
failures are shown in the editor toolbar. A pending shared save is checkpointed
before the request is sent. Keep the browser profile until these edits are saved.

The session binds the authenticated author, family, saved revision, pinned build,
browser instance, attachment generation, and active project UUID. A project
switch, wrong instance, revoked session, or stale attachment cannot save/export.
The workspace only accepts informational messages from its exact editor popup;
browser messages cannot execute arbitrary editor commands.

Source downloads and the manual file-upload form remain available. Sources must
use the family's `java_block` format, embed their PNG textures, and fit within
8 MiB. External texture dependencies need a future declared-dependency adapter.

## Export and review

Save edits, then choose **Build review candidate** in Blockbench. The extension
uses the real project, model-group, and texture codecs. It checks for edits during
export; the server also compares the compiled source to the saved revision.
The candidate retains source/family/toolchain identities, exact output hashes,
source downloads, and a portable model/texture review sheet. Repeated exports
verify identical artifacts rather than replacing an existing candidate.

In the workspace, open the candidate sheet and inspect the models, texture pixels,
and display transforms. A signed-in reviewer records findings against the exact
candidate snapshot and sheet hash. Findings persist in the shared database.
The review sheet's own downloadable notes remain a separate portable mechanism.

**Validate in Minosoft** starts a tracked capture job. It materializes the selected
candidate as the last content layer, composes the stack, verifies that every
candidate output is selected, refreshes consumer demand, and launches isolated
local item previews in one bounded same-composition engine session. The consumer's content fingerprint and screenshot hashes
must match the captured files. Every family member needs an image. The runner
checks for existing clients before launch and verifies cleanup after capture.
It uses Minosoft's Java 25 launcher and supported preview commands.
The consumer checkout must include the item-preview fixture mounting and camera
restoration fixes. A missing placement function fails the job; its execution
record must belong to the captured image. Captures include same-frame scene
diagnostics, and the bundle records launcher and fixture hashes.

The workspace displays job progress and any failure. It never converts a failed
capture into approval. An existing `evidence.json` bundle produced by this runner
can also be attached. The importer verifies exact candidate/source identity,
composition identity, member coverage, capture metadata, and image hashes, then
retains the evidence bytes. Review the linked Minosoft images before approval.

Only reviewer accounts can approve. Approval requires matching consumer evidence
and the current source revision; author accounts cannot grant approval. New source
revisions and later `needs-work` findings hold future builds. Historical findings
and completed builds remain intact.
Running Minosoft validation does not make a reviewer the candidate's export author.

## Approved pack selection

Select approved candidates and choose **Build selected approved pack**. The build
requires one current approved version per family, consistent consumer profiles,
non-overlapping output ownership, complete local model/texture dependencies,
matching evidence, and intact artifact bytes.

The downloadable resource-pack ZIP includes `pack.mcmeta`, assets, provenance,
retained source/lineage records, and `forge-lock.json`. The lock selects exact
source/candidate/approval/evidence/toolchain versions. Entries are ordered with
fixed ZIP timestamps and permissions; rebuilding the same selection must produce
identical bytes. This is an authored resource-pack selection for the declared
managed modpack profile, not a redistribution of the managed mod dependencies.

The existing global `npm run gate` / `release` pipeline remains separate. Workspace
builds do not mark unrelated assets approved or replace the global release
manifest. The ingot artwork still requires a real artistic review; automated
acceptance uses isolated test identities and explicitly labeled test approvals.

## Durable storage and editor pinning

`.forge-workspace/workspace.sqlite` holds source bytes, family/lineage snapshots,
accounts, editor sessions, jobs, candidates, reviews, animation review files, evidence, and pack builds.
It is durable local state excluded from Git. Stop the server before copying the
entire `.forge-workspace/` directory for backup, or download retained artifacts.
Do not treat it as a regenerable report directory.

Each source records its parent, author, imported checkout hash, base Git commit,
and embedded texture hashes. The commit identifies the base, while the imported
bytes may include uncommitted changes. Draft saves never commit or overwrite the
checkout automatically.

The editor build copies the current Blockbench checkout, builds its web target in
staging, and retains a manifest-hashed static bundle and extension. It does not
replace the sibling repo's desktop build or modify its source. Runtime file hashes
are checked on serving; sessions retain the selected build identity. Restart the
workspace after deliberately building a new editor version. Existing sessions
bound to an unavailable old build are refused; their local drafts remain intact.

## Verification

```sh
npm test
npm run workspace:browser-check
npm run workspace:editor-check
npm run workspace:wizard-check
FORGE_CONSUMER_CHECK=1 npm run workspace:editor-check
```

The unit suite covers source/asset integrity, two independent writers, stale and
retried editor saves, authentication/binding/revocation, exact review snapshots,
evidence rejection, approval gates, and deterministic ZIP builds. The browser
checks exercise actual UI uploads and the real hosted editor. `CHROME_BIN` can
select a Chrome executable outside the standard macOS application location.
The consumer option additionally runs real Minosoft previews and exercises a
clearly labeled test approval and pack build in an isolated database.

Diagnostic receipts and screenshots are under `work/reviews/`; consumer captures
and their logs are under `.forge-workspace/validation/`. These prove workflow
behavior, not artistic approval of the shipped ingots.
See the [five-item acceptance audit](workspace-acceptance.md) for the verified run
and its source, review, capture, and pack evidence.

## Asset sheets and batch grading

The workspace now includes a contact sheet over the full SQLite asset index,
independent of the retained editable families. Refresh that index with
`npm run db -- index` after pipeline outputs change. Search words combine with
kind, workflow status, family, tag, design property, classification, and grade
filters. Sheets show 60–480 assets, load thumbnails lazily, and offer adjustable
tile sizes, pagination, property inspection, and URLs that retain filters.
Facet counts describe the current matching set. A property filter such as
`material=oak` matches that property's text, ignoring case. Thumbnails for models
and blockstates show their first available dependency texture. They are source
images, not rendered model views or consumer evidence.

The CLI uses the same index and filters:

```sh
npm run catalog -- list --kind textures --tag published --property material=oak --limit 120
npm run catalog -- export --kind textures --grade ungraded --limit 120 --offset 0 --output work/grading/batch-01
```

`export` creates a new directory containing:

- `manifest.json`: selected targets, catalog metadata, properties, tags, input fingerprints, grade
  versions, dependency hashes, image locations, missing-evidence issues, and the
  next pagination offset.
- `files/`: exact selected asset bytes and recursively collected model,
  blockstate, parent, texture, and animation metadata dependencies.
- `sheet.html`: a standalone source-image sheet with properties.
- `grades.json`: the editable grading and classification template.

Fill in `by` and each submitted row's `grade` (`pass`, `needs-work`, or `reject`),
`classification`, `tags`, and `note`. Tags use letters, numbers, underscores,
periods, colons, slashes, or hyphens. Classification and note may be empty.
For example, a row can have `"grade": "needs-work"`,
`"classification": "wood-construction"`, `"tags": ["uv-stretch", "oak"]`,
and `"note": "Side grain stretches across the joint"`.

```sh
npm run catalog -- import --input work/grading/batch-01/grades.json --dry-run
npm run catalog -- import --input work/grading/batch-01/grades.json
npm run catalog -- list --classification wood-construction --tag uv-stretch --grade needs-work
```

Import validates all submitted rows before committing them in one transaction.
It rejects changed source or dependency bytes, changed design properties, missing
evidence, unknown/duplicate targets, invalid grades, and grades changed since
export. Identical retries return success without creating duplicate history.
A batch can be imported once; a different second submission is rejected. You may
remove rows you cannot grade before importing; those assets remain unchanged and
can be selected in a new export. With `--grade ungraded`, new exports should use
`--offset 0` as imports shrink the matching set; offsets are for paging an
unchanging selection.

Grades and classifications appear immediately in the sheet and CLI filters.
Each grade retains its author, timestamp, batch, version, and input fingerprint;
the sheet labels grades stale when their inputs change. Grade filters include
historical grades whose inputs became stale. `ungraded` means no recorded grade.
Grading never changes workflow status, human approval, or release gates.

The derived search mirror, batches, current grades, and append-only grade history
live in `.forge-workspace/catalog.sqlite`. Back up `.forge-workspace` using a
SQLite-aware backup or while the workspace is stopped; grade history is local
state and is not regenerated by `db index`. Keep exported manifests and results
with your grading evidence. Imports must run against the catalog that exported
the batch. Existing `db/reviews.json`, design properties, consumer evidence, and
approval records remain independent.

## Pixel painter

Open **Pixel painter** at `/paint` or choose **Paint copy** on a texture.
Try the animated example or choose **New** for a transparent canvas.
Draw with the pencil (B), erase (E or right-click), sample (I or Alt-click)
and fill (G). The line (L), rectangle (R) and ellipse (O) tools preview
while dragging. Pixel perfect removes extra corners from 1 px pencil strokes.

Add or duplicate a frame, then turn on **Previous** or **Next** to trace
the adjacent poses. Use the opacity slider to adjust the ghosts. Left and
right arrows step through frames. Playback and export hide the ghosts.
**Export PNG** saves the current frame. **Sprite sheet** saves one horizontal
strip. **Save project** preserves frames, palette and speed in a JSON file.
**Open** accepts a project or a PNG. A PNG opens as a single frame.

The painter keeps one IndexedDB draft for the standalone page and one per
pack and texture in this browser profile. New and Open replace the current
draft. Download a project before switching work or clearing site data.
Anyone using the same browser profile and origin can see these drafts.
The editor accepts up to 64 frames, 2048 pixels per side and 1,048,576
pixels across the project. Editing and downloading leave pack files,
retained source revisions and grading records unchanged.

## Pack studios and animation studies

The [shared tool shell](workspace-tools.md) remembers collapsed panels on
this browser. Toggle a panel in the top bar to regain space without
losing the selection.

Start at `/`. Select a content pack to keep its namespace, asset types,
characters and modpack memberships together. Choose **All packs** to
compare the same type of work across owners. These areas change the tools
in view. Workspace permissions still control writes.

- **Animator** opens strips with individual pose links. Choose a motion
  chip for an exact match across characters. Use **Compare grid** and
  **Play all** to watch the displayed samples together. One comparison
  cycle lasts 2.4 seconds regardless of the original clip duration. Open
  **Review** to inspect actual timing, authored keys or a turnaround.
- **Asset artist** lets you search textures, select up to four across
  packs and compare their dimensions and sampled colors. Sampling skips
  nearly transparent pixels and uses at most 128 × 128 samples. Open
  a tile for its catalog record or **Models and grades** for pack tools.
- **World builder** lists the indexed structures, including sites without
  actors. Search for a character or structure, switch between exterior
  and cutaway views, or sort by block count or height. Each site links
  to its grade and any actors declared for review.
- **Reviewer** prioritizes assignments, session drafts and requested
  changes. Choose a status to narrow the list, then open a row to review
  its evidence. Asset grades are separate from clip decisions.
- **Pack maintainer** compares configured source membership between two
  builds. Select a source to see which builds include it. Run a registry
  scan to check actual installed versions and dependencies.

The command below renders a fresh study into a new output directory and
registers the verified result in the local workspace automatically.

```sh
node scripts/workspace/character-sheets.mjs ashen_winter ash_regent work/regent-study --playback
```

Hosted releases collect current sheets from all discovered content packs.
Run `node scripts/workspace/studies.mjs NEW_DIRECTORY` to stage that same
snapshot locally. Only referenced PNGs and manifests are copied. Workspace
drafts and historical versions stay private. A matching local render on the
host takes precedence over the release snapshot. Stale sources and invalid
exports cannot become current evidence. Playback files do not count as
review decisions or client validation.

### Biome vistas

Open [Vistas](http://127.0.0.1:8767/#area=stack&sub=vistas) to review the six Enigmatica 2 corners captured in Minosoft with Bliss. The gallery reads installed evidence under `work/vista-stage5` through `work/vista-stage8`. It does not require a running game. Stage 8 is the development baseline. The source layouts in [Studio corners](http://127.0.0.1:8767/#area=stack&sub=corners) have their own diagnostics.

- Use the arrow keys or thumbnails to change scenes. The URL records the scene, time, camera and comparison stage.
- Play cycles through the four wide shots. Close shots cover midday and midnight. Sunrise and sunset switch to wide.
- Compare splits the frame with an earlier stage. Drag the divider or focus it and press the arrow keys. Zoom doubles the image and lets you drag to pan.
- The three links below the scene open full-resolution sheets. The camera changes by 4° between the earlier and current mill close-ups.

Use `node scripts/forge.mjs query corners --stage vista-stage8` to recompute the staged diagnostics. The gallery displays the saved audit and development grade. Human release approval remains separate.
