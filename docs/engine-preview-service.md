<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Engine previews at review scale

The review sheets' Three.js views are fast studio diagnostics. Minosoft captures
are a separate engine-context result; neither one grants release approval. This
work supports Minosoft's FORGE-11 and FORGE-12 deliverables.

## Current boundary

The local Vite review server can show retained Minosoft captures where every
sheet dependency matches a selected candidate output hash. These are historical:
their composition is identified but not asserted to be the current game stack.
Sheets without matching captures show that explicitly.

The authenticated workspace has a capture job for a candidate family. It
composes the selected stack, verifies candidate output hashes, refreshes the
consumer queue, and runs `play.sh content preview` for each member. That command
starts and stops a local graphical client for each asset. It strictly waits for
terrain and verifies the screenshot. This is reliable when it succeeds but is
not a persistent preview service. Failures have included terrain not reaching
its idle boundary. They must stay visible, not turn into successful previews.

On 2026-12-04 an isolated `forge-preview-probe` trajectory captured the existing
gold-ingot candidate with `--settle 30000 --strict`. The returned composition
fingerprint was `33e87c0e15cbc7be3804240cd9b71a3f798417c325c50dfc6f5519999bfd3b0f`;
its scene reported `minecraft:textures/item/gold_ingot.png`. The client and
parent were absent on the following `play.sh status --json`. This proves a
single capture on that composition, not batch isolation or reload correctness.

## Next implementation boundary

1. The Minosoft launcher supports `content preview ITEM --also ITEM ...` for
   1–64 distinct items on one composition. It replaces its tagged item display
   between captures and checks same-frame diagnostics for exactly the requested
   visible item. The workspace capture runner submits a family as one batch and
   checks each returned target, image path, and hash. This is a batch, not a
   long-running worker; blocks and changed compositions are not supported in
   the same batch. A failed member fails the batch rather than silently accepting
   partial captures.
2. Record each result's asset, selected dependency hashes, composition fingerprint,
   engine/toolchain identity, scene, screenshot hash, and same-frame diagnostics.
   Never reuse a result solely because an asset name matches. Capture errors and
   stale compositions are explicit states, not approvals.
3. Run a local single-owner worker with bounded job size and queue, cancellation,
   progress, crash cleanup, and a restart policy. Group jobs by immutable
   composition and reuse the client only while that identity remains unchanged.
   Keep existing authenticated workspace authorization at the mutation boundary.
4. Benchmark cold start and warm per-asset captures on a named workload. Compare
   the same targets and composition, with the same scene, readiness conditions,
   and image checks. Test scene isolation with alternating visibly different
   assets and failure/recovery, rather than assuming that a running process is
   faster or correct.
5. Investigate live block/item model and texture reload separately. The existing
   `render.reload-content` operation reloads skeletal content fidelity; it does
   not establish that ordinary block/item assets can be safely replaced. Until a
   transaction and generation check are demonstrated, a changed composition
   requires a new engine session.

For thousands of assets the review UI also needs a durable, paginated whole-content
view driven by the asset index and workspace records, change-based prioritization,
filterable capture state, and bulk findings. Local browser notes and historical
screenshots are not a shared review database. Retain per-asset evidence and
reviewer attribution even when actions are performed in bulk.
