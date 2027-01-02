<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Workspace navigation: six places, one row of views

The browser workspace is arranged by the four production stages of the [domain model](domain-and-interaction-model.md).
This page says why, what else was considered and where every earlier screen went.

## Who does what

| Person | Job | Screens they need |
| --- | --- | --- |
| Stack planner | Decide what to build for the target stack and in which order | Stack parity, E2 reference, trajectory, packs, dependencies |
| Artist and animator | Make and change textures, models and clips | Assets, pixel painter, textures, animation |
| World builder | Place structures and keep packs from colliding | Structures, world rules, ecology and shaders |
| Writer | Stories and lore | Writing |
| Reviewer | Judge studio previews and record grades | Clips, grades and cohorts, asset corners, mod lab |
| Play tester and maintainer | Run the game, look at captures, compose modpacks | Vistas, runtimes, modpacks |
| Anyone, and agents | See what needs attention | Home, agent tasks |

One person often does several of these jobs in an hour, and an agent does any of them.

## What was in the way

The header had nine tools and under it four stage shortcuts. Under "/" a sidebar listed seven "workbenches" named after
people, and one of those, Multi-mod, had twelve views of its own in three groups. That is four menus, 32 entries, arranged in
four different ways at once:

- **by tool** (Assets, Pixel painter), **by person** (Multi-mod author, Animator, Reviewer), **by artefact** (Vistas) and
  **by stage** (Brief, Author, Studio, In-game). A screen had to be looked for under each.
- **The same screen was in several menus.** Vistas was a tool, a stage and a Multi-mod view. Asset corners and the E2
  reference were each a stage and a view. The E2 index and the cohort sets were also built into the Assets page. World
  generation was a tool, a workbench and a view, with three different screens behind the one name.
- **"Review" meant clips only.** Grades, cohorts, corners and the mod lab are review too, and were in three other menus.
- **The stage row looked like progress but was a second menu**, each stage opening one arbitrary screen.
- **The pack filter was a list of fourteen buttons** above the workbenches, and a select in Multi-mod.

## Three concepts

**A. By stage.** The four stages are the menu: Brief, Author, Studio, In-game, with Home before and Docs after. The second
row shows the views of the stage that is open. Every screen is in one stage, and nothing else navigates.

- For: the stages already exist in the domain kernel (`JOURNEY_STAGES`), in the inspector and in the CLI, so the browser,
  the CLI and the documents use one vocabulary. Each stage has an evidence ceiling, so where a screen sits says what its
  results can prove: nothing under Studio is in-game evidence, and release is named only under In-game. People who change
  jobs move along one line instead of between unrelated tools.
- Against: a few screens serve more than one stage (packs, agent tasks) and need one home chosen for them.
- Cost: the header, the frame under "/" and the stack screen. Screens and addresses stay.

**B. By object.** The menu is the kinds of thing: Packs, Assets, Characters, Worlds, Mods. Each thing has one page that shows
its four stages, as the inspector does today.

- For: closest to "start with a question about a world and follow it to an asset" in the [product design](content-forge-design.md),
  and ForgeRefs become pages.
- Against: the screens people work in are batch screens (a sheet of clips, a table of world rules, a grid of corners), not
  pages of one thing. Each would have to be rebuilt as a tab of some object, and stack-wide screens such as parity and
  runtimes have no object.
- Cost: a new page per kind and a rewrite of most screens. Too large for the gain; the inspector already gives this view
  of one thing from anywhere.

**C. By person.** Keep the workbenches and make them the only menu: Planner, Artist, Animator, World builder, Reviewer,
Maintainer.

- For: smallest change, and a newcomer picks their title.
- Against: it is the present confusion made official. People have several roles and agents have none, so shared screens
  would be listed under several people or hidden from some. A role says nothing about evidence.
- Cost: low, and it fixes little.

Also considered: only a work queue plus the command palette. It is fast for experts and leaves nothing to browse, so a
screen nobody remembers the name of is lost. The queue and the palette are kept as parts of A.

## Decision: by stage

A is chosen. It is the only one that removes a way of arranging instead of adding one, it costs no screen and no address,
and it puts the domain rule that matters most, what a result may be taken as proof of, into the place people look first.

| Place | Views | Evidence ceiling |
| --- | --- | --- |
| Home | Overview, Work | none |
| 01 Brief | Stack parity, E2 reference, Trajectory, Packs, Dependencies | Guidance only, T2 |
| 02 Author | Assets, Pixel painter, Textures, Animation, Structures, World rules, Ecology & shaders, Writing | Drafts and tasks, T3 |
| 03 Studio | Clips, Grades & cohorts, Asset corners, Mod lab | Previews and grades, T4–T5, not in-game |
| 04 In-game | Vistas, Runtimes, Modpacks | Game captures, T6; release needs human approval, T7 |
| Docs | Guides, Journey map, Practice | none |

Rules that keep it simple:

1. **Two rows, no third.** The first row is the six places. The second is the views of the open place. A screen does not
   bring a menu of its own.
2. **One view, one place.** `PLACES` in `scripts/workspace/journey-navigation.js` is the whole map. A test fails if a view
   is listed twice or an address does not find its own entry.
3. **The pack is a filter, not a destination.** One picker in the bar of every screen under "/" narrows it to a pack, and
   the choice travels with the links of both rows.
4. **The ceiling is shown, never raised.** The second row ends with the most that evidence from that stage can show. It is
   a label on the place. Grades, captures and approval are still recorded only by their own commands.
5. **The palette reaches the same list.** `⌘K` opens with a field that goes to any view by name.

The location of a screen never stands for the state of a thing. What has been graded, captured or approved is read from
the selected ForgeRef, as before.

## Where things went

Addresses that are not in this table did not change.

| Before | Now |
| --- | --- |
| Workspace (tool) | Home → Overview, `/` |
| Multi-mod (tool and workbench) | Gone as a place. Its views are spread over the stages below. `/#area=stack` opens Stack parity. |
| Multi-mod → Stack parity, E2 reference, Trajectory | Brief |
| Multi-mod → Packages & builds, Dependencies | Brief → Packs, Dependencies |
| Multi-mod → World generation, Ecology & shaders | Author → World rules, Ecology & shaders |
| Multi-mod → Mod lab, Asset corners | Studio |
| Multi-mod → Biome vistas, and Vistas (tool, stage) | In-game → Vistas |
| Multi-mod → Runtimes | In-game → Runtimes |
| Multi-mod → Agent tasks | Home → Work |
| Workbench: Animator, Asset artist, World builder | Author → Animation, Textures, Structures |
| Workbench: Reviewer | Studio → Grades & cohorts |
| Workbench: Pack maintainer | In-game → Modpacks |
| Assets, Pixel painter, Writing (tools) | Author |
| Review (tool) | Studio → Clips |
| World generation (tool), `/journey#world` | Folded into Author → Structures, which has the same placement links. The old address opens `/#area=world`. |
| `/journey#packs` | Folded into Home → Overview, which lists the same packs. The old address opens `/`. |
| Cohort sets inside Assets, `/assets#cohorts` | Studio → Grades & cohorts only. The old address opens `/#area=quality`. |
| E2 index inside Assets, `/assets#enigmatica` | Brief → E2 reference only. The old address opens `/#area=stack&sub=e2index`. |
| Corner suites on the overview and on the reviewer screen | Studio → Asset corners only |
| Stage row: Brief, Author, Studio, In-game shortcuts | The first row |
| Content scope list, "Jump to pack", Multi-mod pack select | One pack picker in the bar |
| Workbenches list, Library links panel, Workspace links panel, narrow-screen view select | Removed. The header replaces them. |
| Mod registry, Inventory and audits | Unchanged: the lower panel of Assets, linked from the footer and from Packs |

## Work

Home → Work is the one queue for people, agents and players. Its design is in [the work queue](work-queue.md).

## Changing it

Add a view as one line in `PLACES`, choose its stage by the strongest evidence it records, and run `npm run design:sync`
to write the header into the static pages. `journeyLocation` maps an address to its place and view, and `movedRoute`
holds the addresses of folded screens. Run `node --test tests/design-system.test.mjs` and
`npm run workspace:journey-check`.

## Inside a page

- **One title.** The open tab and the heading name the view. The bar above it holds the pack filter and the actions of the page, and keeps the
  name for screen readers only.
- **View menu.** What is set once (keep the bar in sight, compact cards) is in "View" and is remembered for each tool.
- **One pack filter.** A page does not add a second one. `/#area=art&source=PACK` still narrows the textures.
- **Home says what waits**: open work items, reports from the game, items ready to verify, and clips that need attention.
- **Main actions are filled, others are outlined.** Clearing a filter is never the main action.
