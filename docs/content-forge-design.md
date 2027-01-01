<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Content Forge product design

Content Forge should let a person start with a question about a world, follow it to an asset, and see what changed, who reviewed it and which build used it. For example, a world builder inspecting a Shire location should be able to follow its party reference to the wizard, flag a staff collision at a specific pose and return to the same location with their filters intact.

**Status** — The live workspace supports character draft imports, review assignments, paired playback, clip history and rechecks. Practice exercises use separate data. Assignments apply within the current workspace. Related characters on placement templates are authoring references. Actual population and terrain behavior still require a game check.

See the [visual system and enforcement guide](design-system.md) for shared navigation, components and OverTruss Web checks.

## Try the workspace

The signed-in root is Home: live character previews, pack shortcuts and review filters. The header has six places, Home, the four production stages and Docs, and a second row with the views of the open place; see [workspace navigation](workspace-navigation.md). Use `/assets` for the catalog, `/journey` for the clip queue and `/#area=world` for placement. The local catalog without a login opens directly in Assets.

Publish the static guide at `/docs` from `docs/animation-journey/guides.html` and `/journey.css`. Its text and links work without JavaScript. Practice and the map run separately in the interactive application. Hosted access still requires sign-in.

| Destination | Try this |
| --- | --- |
| `/journey#map` | Choose one of five routes. Select any of the 18 steps, then open the destination or choose **Practice this step**. |
| `/journey#sample` | Available without sign-in locally. Choose pose four, enter feedback, step forward and request work. Check that the receipt still says 0.450 s. |
| `/journey#sample=wizard&view=sheet&pose=3` | Scrub the wizard and Glass Widow together, then select a card to inspect its fourth sample. |
| `/journey#sample=wizard&mode=offline` | Inspect the studio view and defer. Passing is unavailable. |
| `/journey#sample=wizard&mode=fix&pose=3` | Compare the fourth pose with an intentionally misselected sixth pose in the training history. Confirm the correction. Both views use one source revision. |
| `/journey#import` | Inspect a trusted animated .bbmodel and save it as a workspace draft. |
| `/journey#filter=Mine` | Open the assignments attached to your signed-in identity. |
| `/journey#queue` | Sign in, filter by pack, actor or status and open a real review. **Copy pose link** preserves the destination through sign-in. Share access separately through the [operator invitation workflow](local-workspace.md). |
| `/journey#pack=lantern_road&id=wizard&clip=animation.wizard.walk&pose=3` | Review the live wizard. Pose indices in links start at zero. Live decisions persist. |
| `/#area=world` | Open placement settings, inspect exclusion reasons and eligible weights, then open the pack’s actors in a separate tab. |

The practice exercises load a fixed [sample snapshot](animation-journey/sample.json) of the wizard and Glass Widow. They cannot submit live decisions. Practice import, access recovery, missing evidence and placement examples use simulated data. Live inventory reads configured packs and retained source indexes. Authors can download the exact current source and request renders. Authoring and export still use the [character workflow](character-export.md).

**Storage and permissions** — Signed-in reviewers and authors can write clip decisions. The server rechecks the source, clip, evidence fingerprint, image hashes and latest decision inside a transaction. The workspace SQLite database stores append-only clip events and deduplicated PNG evidence. Browser session storage holds live draft notes per person and clip. Local storage remembers the last pose per person. A changed fingerprint keeps the earlier draft visible for comparison. The review queue spans packs in this workspace. The operator manages invitations and hands off a pose link separately.

**Evidence limits** — Eight matching timestamps within one millisecond are required for a paired pass. Paired actions sample the start and seven subsequent eighths of the duration. One-shot playback stops on the final sample. Legacy mismatches and missing client evidence remain ineligible. Turnarounds support observations. An open motion finding needs a changed source or export and explicit confirmation before passing. No clip decision changes a catalog grade or release state.

### Reviewing a batch

Use **Sheet** to scan the filtered queue. The slider selects the same sample number across cards. Check the time or angle under each image because durations and camera conventions vary. On narrow screens, **Browse** expands the queue. **Detail** keeps the queue alongside the current clip. Use **J** and **K** to move through matches, **S** to switch views, the arrow keys to step and **Space** to play. Keyboard shortcuts pause while typing. **Draft** collects unfinished notes. Practice notes last until the page reloads.

Choose **Compare from here** to hold the current pose as a reference while stepping through the clip. You can also expand **Compare poses and revisions** in Detail. Pick a renderer and an archived review or the previous pose. Swipe places the reference on the left and current image on the right. Overlay adjusts the current image opacity. Difference highlights changed pixels, including lighting and framing changes. Archived sheets follow the current sample number. Check both timestamps before judging a change. The training fix deliberately substitutes the original sixth pose at sample four.

### Exact key poses

Choose **Key poses** in Detail to see the union of all authored bone times, zero and the end of the clip. Playback holds each image until the next time and stops at the endpoint. **8 samples** returns to the shared browsing timeline. A pinned note keeps its original track, time and archived images when switching views. Use the track shown in the feedback label when making a decision. The queue sheet always uses the uniform samples. It opens at the closest sample time. Returning to Detail preserves the exact key unless you moved the slider, in which case the closest key is selected. On phones, **Browse** opens the queue with the active clip in view.

Regenerate previews on the producer workstation with the updated Minosoft Serve checkout. Each renderer supports 32 distinct times per clip and 512 per actor for the extra sheets. Legacy samples remain readable. Practice fixtures come from verified local sheets via `node docs/animation-journey/build.mjs`.

Run `node scripts/workspace/animation-audit-check.mjs > /tmp/motion.json` to inspect the two kits or supply pack IDs as arguments. The browser uses a temporary reviewer and an in-memory database. It requires both tracks from both renderers. The JSON includes image hashes, times and pixel counts between successive poses. The first delta compares the last pose with the first. Check it for loops. Static poses, long holds and fast literal rotation changes are review cues. They leave approval and grades unchanged.

### From source to a review

1. From a live actor, select **Import linked draft**, or open **Packs → Import .bbmodel** for an independent study. Choose a trusted Bedrock or Free project up to 8 MiB with embedded PNGs and 1–32 timed clips. Confirm the ID, front angle, clip names and hash. Reusing an ID adds a revision after the inspected head. Download earlier bytes from **Draft history**.
2. Choose **Render Blockbench**. Workspace drafts use the isolated studio renderer. Their files and revision history live in the workspace database. No repository files change. For paired verification, integrate the chosen revision into the pack through its normal authoring and export process and regenerate both previews on the original actor.
3. As author, open a pose, expand **Assign this pose**, choose an existing member and add a question. Share the pose link separately. The [operator](local-workspace.md#start-and-sign-in) can renew an invitation against the original person ID. The assignee can select **Assigned to me** to find the question. Defer keeps it assigned. A pass or change request by the assignee completes the assignment and preserves the question in the receipt.
4. For a changed clip, compare the original pinned pose in history against the new sheet. Explicitly confirm resolution or record another finding. Each submission rechecks the latest evidence, assignment and decision.
5. From the placement panel, expand **Related characters** on a hut or Lantern Road site. The pack manifest’s `reviewActors` maps template IDs to retained character IDs. Review opens in another tab so unsaved placement settings remain in place. These references leave generation weights and spawn rules untouched.

Run `node scripts/workspace/journey-check.mjs` for a Chrome check using an in-memory review database and existing sheets for both example actors and the core wizard. Run `node --test tests/clip-reviews.test.mjs` for isolated decision and history tests.

## Where to start

Today the workspace opens on **Asset families**. A reviewer can sign in, choose a pack, filter by geometry or animation, select a retained actor and open **Character previews**. The renderer selector keeps a shared clip selected. This works well when the reviewer knows the pack and asset type. The new design makes that knowledge optional.

Give each arrival a different first screen. Resolve a specific destination before showing the general home page.

| Arrival | First useful action | Recovery |
| --- | --- | --- |
| Curious visitor | Try a sample review and play the wizard’s walk without setup | Start over clears the example. Offer a separate path into a real workspace. |
| Author with zero indexed packs | Choose a starter kit or connect a mod. Preview the scan before linking source files. | Keep exported assets browsable when source is missing. Explain what file the author can link. |
| Invited reviewer | After authentication, open the assigned character and clip with the question visible | Preserve the destination through link renewal. Check permissions before showing private content. |
| Returning contributor | Resume the last draft, assigned change or blocked job | Compare revisions before restoring a pose. Keep the original note if the clip changed. |
| World builder | Start from a location or pack. Inspect eligibility, references and dependencies. | Show the excluded template and the reason. Return to the same settings after inspecting a dependency. |

An empty workspace, a filter with no results and a failed scan need different actions. Offer **Connect a mod**, **Clear filters** or **Retry scan** respectively. Preserve the last successful scan with its date when a refresh fails.

## Branching journey map

Follow the arrows back through review after a change. The interactive map also lets a reader enter individual screens.

```mermaid
flowchart TD
    A[Open Content Forge] --> B{Arrival}
    B -->|Explore| C[Sample kits]
    B -->|Empty workspace| D[Connect mod or try starter]
    B -->|Invitation| E{Access valid?}
    E -->|Renew link| E
    E -->|Yes| F[Assigned clip]
    B -->|Returning| G[Queue or saved view]
    D --> H[Pack catalog]
    G --> H
    G --> F
    H -->|Author| I[Link or edit retained source]
    H -->|World builder| J[Audit location and references]
    J -->|Inspect actor| F
    J -->|Tune placement| K[Check eligibility and export]
    K --> L[Verify in new terrain]
    C --> M{Evidence current?}
    F --> M
    I --> N[Author prepares previews]
    N --> M
    M -->|Missing or stale| O[Request render or defer]
    O --> N
    O --> G
    M -->|Studio only| P[Leave feedback or defer]
    P --> G
    M -->|Matched pair| Q[Compare poses and check loop]
    Q -->|Needs work| R[Pin note and assign]
    R --> I
    Q -->|Unclear intent| G
    Q -->|Pass clip| S[Record revision and continue]
    S --> G
    S -->|Return to location| J
```

## How the app fits together

Keep workspace, pack, revision and role visible while moving between tasks. A link should reopen a subject and view. Store access credentials separately. A return link should restore the originating search, selected row and unsaved settings.

| Proposed surface | User question | Existing capability to build on |
| --- | --- | --- |
| Home and work queue | What needs my attention? | Assignments, collections, stale grades and audit findings |
| Catalog | Which asset is this and where is it used? | Core asset index, mod resources, search, families and archived previews |
| Studio | Which source can I change? | Retained revisions, hosted Blockbench editing for supported families, export receipts |
| Review | What can I verify on this revision? | Character sheets, studio cohorts, candidate review and catalog grades |
| Packs and dependencies | What is installed or missing? | Registry snapshots of Minecraft, loaders, mod versions, dependency constraints and conflicts |
| World generation | Where can this appear and why? | Placement configuration, template grades, weights and datapack export |

### What counts as the source of truth

Content Forge connects the records below. Each answers a different question. Share stable identifiers between views and retain the exact bytes or hashes a decision used.

- **Inventory** records what a profile contained at scan time. Distinguish a compiled mod from a modpack profile and an installed instance. Scans cannot prove which code the loader ran.
- **Authoring** links an editable family or pack character to retained source, generator inputs and exports. Keep editable files separate from output. Blockbench owns active geometry, texture and animation edits. A generated preview can be replaced without changing the source.
- **Review** identifies the pack, target path, content fingerprint, review version and reviewer. A catalog grade applies to its resource. A proposed clip decision applies to a smaller unit. Preserve historical decisions when inputs change.
- **World generation** records settings against the input fingerprint. Recheck eligible templates at export. For the current supported jigsaw pools, zero weight excludes a template. With the passing-only filter enabled, exclude stale and ungraded templates as well. Show the denominator for eligible weights and block empty exports. Verify placement in fresh terrain.
- **Acceptance** distinguishes sample fixtures, studio images, exported client renders, in-world behavior and human approval. Keep evidence provenance visible throughout. A successful render cannot grant release approval.

See [workspace ownership](workspace-architecture.md), [registry and audit storage](mod-audits.md) and [release checks](agent-user-guide.md#check-global-quality-and-release) for implementation boundaries.

## Animation review

**First useful task** — Open Walk, play the eight samples, pause at pose four and explain what should change. The Lantern Road wizard reaches this sample at 0.45 seconds. The Glass Widow offers a different question. Check that her veil follows the rise and fall of the hovering body.

1. **Orient.** Show pack, actor, clip, source revision, assignment and evidence status above the stage. Open the requested clip directly. If it disappeared, show its history and ask for a replacement.
2. **Compare.** Put Blockbench and Minosoft side by side with independent camera labels and one time cursor. Keep playback opt-in. Expose previous, next and individual pose buttons. Show the final-to-first transition. These are discrete samples. A fast event between them needs a denser capture or a runtime check.
3. **Inspect shape.** Turnaround switches the axis from elapsed time to yaw. Label each camera angle and base pose independently. Studio idle and client neutral can differ. A silhouette finding can go to the author. Return to a timed clip for a motion decision.
4. **Describe.** Typing pauses playback. Pin the first keystroke to the selected time or view. Moving the cursor should leave the pin intact. Include expected motion, observed behavior and the affected renderer. Allow the author to open the same pose.
5. **Decide.** Pass the current clip, request work with a note, or defer an open question. Show a receipt with the scope and the next outstanding item. Return to the original assignment or location on completion.

### Decision and recovery rules

| Condition | Action | Return path |
| --- | --- | --- |
| Both sheets match the current source and sample times | Enable the paired review decision | Revalidate at submission and show the recorded revision |
| Client unavailable or unsupported | Allow studio feedback and defer the paired decision | Reviewer requests help. Author retries where supported. |
| Render running, corrupt, stale or mismatched | Keep the last verified view visibly historical and disable passing | Author checks diagnostics and prepares fresh evidence |
| Different camera or uncertain movement intent | Record the question without assigning a defect automatically | Ask the author or obtain a runtime capture |
| Source changes during review | Preserve note and old evidence. Reject the stale submission. | Open the new revision alongside the original |
| Fix ready | Compare old and new poses. Require explicit resolution or reopen. | If timing changed, show both time scales and confirm the new anchor |

The proposed decision record includes workspace, pack, actor, full clip identity, source and export digests, renderer versions, sheet digests, sample time or yaw, reviewer, time, outcome, note and prior decision reference. Validate permissions and revisions on the server. Keep comments and decisions in history. A re-render alone cannot close a finding. Existing catalog grades and human release approval retain their own controls.

## Try the prototype

From the repository root with the configured Node toolchain and verified Blockbench and Minosoft sheets for both actors, run

```sh
node docs/animation-journey/build.mjs
```

Open `work/reviews/animation-journey/index.html` or `work/reviews/animation-journey/map.html` directly in a browser. Once built, each file works offline. If input sheets are absent, see [render setup](animation-review.md#character-sheets-and-minosoft-serve). The builder reads local sheets and embeds the source digests and images in the HTML. Treat the files as copies of those previews.

The [prototype source](animation-journey/) simulates sign-in, import, queue, render recovery and decisions. It writes no grades. Reloading clears notes. It includes one revision per character, so the fix path stops at the original pose. The current demo uses the same revision and matching times within one millisecond for each pair. It does not simulate a successful fix, run the game or change a world.

## How to test the design

| Give someone this task | Observe whether they can succeed |
| --- | --- |
| Review a walk from a blank start | Reach playback without knowing a pack ID, installing tools or creating a workspace |
| Follow an expired assignment | Return to the intended actor after renewal without a catalog search |
| Flag the wizard’s fourth pose | Recover the note at 0.45 seconds from the author handoff |
| Review with a missing client render | Leave a useful observation and explain why passing is unavailable |
| Review a changed clip | Identify both revisions and avoid closing a finding against old evidence |
| Trace a placement exclusion | Identify the blocking template grade, inspect the resource and return with settings intact |

The practice fix tests the interaction. Use a distinct exported revision to verify an actual asset fix. Verify terrain and spawn behavior separately in a new area of a test world.
