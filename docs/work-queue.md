<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# One queue for people, agents and the game

People in the workspace, agents on the command line and players in the game all ask for work and answer each other. This page
says where that happens, why it is one place, and what it can never do. The game's side is in [the game contract](game-contract.md).

## What was in the way

Work was asked for in one list (agent directives), answered in a note field, and coordinated outside Content Forge. There was no
place to write "I looked, it is the texture, not the model", and an agent that stopped kept its claim for ever. Players had no way in.

Eight other stores look like queues but are not requests for work. They are decisions bound to evidence:

| Store | What it is | What happens to it |
| --- | --- | --- |
| `agent_directives`, `agent_directive_events` | Requests for work | **This is the queue.** It gains a thread, a lease and a source. |
| `clip_assignments`, `clip_events`, `animation_reviews` | Who reviews which clip, and what they decided (T4) | Stay. A decision is not a task. Studio → Clips. |
| `cohort_decisions`, `catalog_grades` | Grades (T5) | Stay. Studio → Grades & cohorts. |
| `workspace_reviews` | Human approval (T7) | Stays. Only this releases. |
| `workspace_jobs` | Running programs, such as a scan | Stay. A job is a machine's work and ends by itself. |
| `./forge lab next` | The next mod to port, computed from coverage | Stays a computed list. |

To ask somebody to make one of those decisions, queue a work item about the same ForgeRef. The item says "please grade this";
the grade is still made in Studio and still needs its evidence.

## Options

**A. One item with a thread, on the store that exists (chosen).** A directive becomes a work item: anybody signed in can write
in its thread, a claim is a lease, and a game report opens one. No new service and no second list. Cost: one store module, three
commands, one view.

**B. A message bus or chat beside the queues.** Channels for agents and people, and links from messages to tasks. It is what
teams reach for first, but it is a second place to look, its messages belong to nothing, and it needs a service and
moderation. Rejected: more to run, and "where was that said?" gets harder, not easier.

**C. Fold every store into one table of "things to do".** Clip assignments, grades and approvals would become tasks with a
type. Rejected: it mixes a request with a decision. The rule that a finished task is never evidence would then depend on
every reader checking a type field, and the move would rewrite records that must stay as they were written.

**D. A game inbox of its own.** Reports in their own list with their own statuses, copied into tasks by hand. Rejected: two
queues for the same problem, and a player's answer would depend on somebody keeping them in step.

## How it works

An item is about one thing: a ForgeRef target in a pack. It has a status, a thread, and a history that is never rewritten.

```text
open ──claim──▶ claimed ──▶ candidate-ready ──▶ verified
  ▲               │  lease ends or "hand back"        (or dismissed at any time)
  └───────────────┘
```

- **Claiming.** `directive.claim-next` takes the best open item in one database transaction, so two agents never get the same
  one. The loser of a race simply gets the next item.
- **A claim is a lease** of two hours (`leaseMinutes`, at most a day). Writing in the thread or updating the item renews it.
  When it runs out, the item is open again and the thread says whose claim ended. An agent that stops needs to do nothing, and
  cannot finish the item later over the new holder, because the version has moved on.
- **The thread** is plain text of at most 2,000 characters a message and 500 messages an item. A message changes no status and
  no version. It is shown as text and is never run, whoever wrote it.
- **Nothing here is evidence.** Every command of the queue is `T3 directive-task`. A message, a claim, a report or a finished item
  grades, approves and releases nothing.
- **Live.** Every change sends `directive:updated` on `GET /api/events`, so open pages and waiting agents see it.

| To do this | Command | Who |
| --- | --- | --- |
| Ask for work | `directive.queue` | reviewer |
| Take the next item | `directive.claim-next` | reviewer |
| Write in the thread | `directive.message --param text=…` | reviewer |
| Move it on, hand it back (`status=open`), answer players (`answer=…`) | `directive.transition` | reviewer |
| Ask players to test it | `directive.focus --param subjects=… --param until=…` | author, a person |
| Set the message of the day | `board.motd --param text=…` | author, a person |

All run the same way from `./forge act … [--remote URL]`, `POST /api/domain/act` and Home → Work.

Items made before this change need no migration. They have no lease, so their claims are left alone until somebody
touches them, and their history reads as before.

## Reports from the game

A game server sends what players report with `/bug`. A report opens an item about the block, item or creature, in the pack of
its mod, or joins the open item of the same kind about the same thing. A report about nothing in particular, such as an idea or the
sky, opens its own. From there it is an ordinary item.

| In the queue | The player hears |
| --- | --- |
| open, one player | `open` |
| open, more players | `confirmed` |
| claimed, candidate-ready | `accepted` |
| verified | `fixed` |
| dismissed | `declined`, with the answer |

- **The answer** is the only text of an item that a player is told, at most 200 characters. It is its own field, so a working
  note never leaves by accident. A report cannot be declined without one.
- **What a player sent stays apart.** Words, scene and picture are kept with the report, not in the item or its history. Only
  signed-in people and agents read them, in the item's thread: the picture large, and beside it the target, the pose and what
  was near. All of it is shown as text. The item's own note is written by Content Forge from the kind and the id.
- **Deleting a report** (an author, a person) deletes its words, scene and picture. The item stays.
- **The picture** is checked before it is kept: announced size and SHA-256, type, at most 4096 × 4096 from the header before
  anything is unpacked. A PNG is unpacked in full. A JPEG is walked through its segments to the end marker, and its pixels
  are not decoded, because that would need a decoder we do not have.
- **The scene** is validated in shape and size and kept as it came. The 9 × 9 × 9 blocks are stored and not yet drawn.
- **Players are not named.** A report carries a code that only the game server can trace back. Content Forge stores no
  names, no points and no rewards.

### The board

`GET /api/game/board` is computed from the queue each time: *to test* is every item a person gave a focus that has not
ended, *in work* is what is claimed, *fixed* is what is verified. Only the message of the day is text of its own. An item
shows only if it is about a block, item, creature or mod id, under a title a person wrote for players or else the id's own
name. Notes, threads, names of people and agents, and items about anything internal never appear. Home → Work shows the
same board above the queue, so you see what players see.

### The server's token

```bash
node scripts/workspace.mjs game-token --name "Test world" [--days 365]   # prints the token once
node scripts/workspace.mjs game-servers
node scripts/workspace.mjs revoke-game-server --server game-…
```

A token is for one server, lasts a year unless told (at most two), and opens `/api/game/*` and nothing else. No person's or
agent's token opens those requests. Each token may send 240 requests, 60 reports and 20 pictures a minute; a report is at most
256 KiB and a picture 8 MiB. The server must call the workspace by its own address (its origin), like every other client.

### Content

`GET /api/game/content` lists the pack builds, newest first. A build holds a selection of at most 12 families, so an older one stays
listed while it has a family that no newer one has, and goes when the approval of anything in it is taken back. A pack build can only be made from candidates that a person approved on
in-game evidence (T7), so nothing else can be listed, and the list is empty until there is one.

## Changing it

The store is in `scripts/workspace/store.mjs` (`claimNextDirective`, `releaseExpiredClaims`, `addDirectiveMessage`), the
game's requests in `scripts/workspace/game-bridge.mjs`, the view in `scripts/workspace/work-queue.js`, and the sketch of the
blocks around a report in `scripts/workspace/scene-blocks.js`. Run
`node --test tests/work-queue.test.mjs tests/game-bridge.test.mjs tests/scene-blocks.test.mjs`.
