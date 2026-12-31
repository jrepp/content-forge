<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Documents: a table editor and a writing app

Status: stories, passages, subjects and lore can be written at `/writing`, with their history and checks
([what works today](#what-works-today)). The rest is proposed. It builds on the
domain kernel, directives and agent tokens. The [writing journeys](writing-journeys.md) show who
uses it and how, with a prototype.

Mods have stats, prices, conversations and messages as well as art. Today those
are literals in Java or JSON edited by hand. This adds two general editors, for
tables and for writing, on one new foundation: revisioned documents.

## Why the current model needs an addition

- `revisions` holds Blockbench families. `inspectSource` accepts only
  `.bbmodel` projects, and every row needs a family and its provenance.
- An access token for an agent creates an ordinary `author` or `reviewer`.
  Nothing records that the holder is not a person, so no rule can depend on it.
- Agent edits to art either write a separate draft or commit directly. Text
  needs a third way: a proposed change inside someone else's document.

## Domain

| Kind | Reference | What it is |
| --- | --- | --- |
| `table` | `table:<pack>/<name>` | Rows that share a schema |
| `record` | `table:<pack>/<name>#<key>` | One row |
| `story` | `story:<pack>/<name>` | An ordered outline of passages |
| `passage` | `passage:<pack>/<name>` | One scene, exchange, book page or short text |
| `subject` | `subject:<pack>/<id>` | A named character, item, place, group or event |
| `lore` | `lore:<pack>/<id>` | One thing that is true in the story |
| `suggestion` | `suggestion:<id>` | A proposed change to one revision of a document |

`table`, `story`, `passage`, `subject` and `lore` are documents and share storage and history.
`record` and `suggestion` point into one. Research is a passage marked `reference`,
which is never exported.

A line keeps its ID when it is edited, moved or reordered. Reviews, translations
and the game refer to that ID, so it is never reused.

## Lore and subjects

A **subject** is what a text can be about. It has a name and, for a character, a voice. It
may point to an `actor`, asset, structure or biome, but need not: writers name a
place before anyone builds it. Texts, casts and conditions refer to its ID.

**Lore** states one truth, and:

- `about`: the subjects it concerns. Opening a subject lists its lore, and the other way round.
- `known_by`: the characters who know it.
- `secret`: who on the team may read it. Off by default.
- `found`: `player` if each player finds out alone, `world` if everyone does at once, or `never`.

A block or an item text **tells** lore in one of three ways: it `hints`, `reveals` or
`denies`. A player goes from not knowing, to a hint, to knowing. A denial changes nothing. Conditions can ask
whether a player has a hint of something or knows it.

A runtime that supports this must save, for each player, what they know and which blocks
they have heard, and for the world what everyone knows. A vocabulary says whether it
does; without it, `tells` and these conditions are errors at save time.

Checks report lore that can never be found out, blocks that can never be heard, someone who reveals
what they do not know, a hint for players who already know, anything that tells
lore marked `never`, and secret wording in a text that does not reveal it. The last one compares
words, so it misses a paraphrase; the read-through is what catches that.

## Storage

New tables leave the retained families untouched:

- `documents`: ID, kind, pack and current revision.
- `document_revisions`: immutable content, parent, author, time and, when it
  came from one, the suggestion.
- `document_saves`: request IDs, so a repeated save has one effect.
- `suggestions` and append-only `suggestion_events`.

Saving works as it does for families: it names the revision it was based on,
and a stale save is kept as a conflict without replacing the current one.
Publishing writes documents to `source/documents/` in the pack and generated files
to its resources, both through review like any other change. Secret lore is left out of `source/`
in a public repository. Generated files never hold a truth, a title or a staging note, only
lore IDs, and scripts go to the server's files, never to the players'.

## Tables

A schema describes the columns: key, type, limits, allowed values, references to
other tables or assets, and which file each row or table exports to. The editor
is built from the schema, so a new table needs no new screen.

Before a save the whole pack is checked: types, limits, unique keys and references in both
directions. The author sees the rows and values that would change.

## Writing

The first version has an outline, a script editor, index cards with a synopsis
and status, notes, history and a preview of one line in the game. Writers see a script:

    When: the settlement's food per person is below 1
    FARMER: We hardly have anything to eat.
    FARMER: There is not enough for all of us.   (or)

A passage holds a cast and blocks; a block holds lines. The
[example scripts](writing-examples.md) show why each part is there:

- **Cast**: named roles, each played by one actor or by anyone of a kind.
- **Block**: what sets it off, its conditions and its lines. A page of a book is a block too.
  A block can require that another was heard, which the runtime has to remember for each player.
- **Line**: ID, text and, all optional, speaker, `direction` (a staging note that is never
  exported), `pause` and group. Lines in one group are versions, of which the game picks one.
- **Typed form**: a block is typed as plain text, with `Name:`, `(note)`, `[2s]` and `or:`, and stored as
  lines. When it is saved, each typed line is matched with the stored one it came from, so that IDs survive
  editing. An ID is given up only when its line is gone.
- **Limits**: characters and lines, set by the type of passage, such as a book page.

Conditions come from a list, not from typed code. A runtime publishes that list as a
**vocabulary** file: events, their arguments, the facts that may be
tested and the placeholders a text may use, such as `{count}`. A pack names its vocabulary in `content-pack.json`. Content Forge knows no
particular game's events, and an unknown name is an error at save time.

Rich formatting, print layouts, simultaneous editing, a branching graph and
player replies are left out. Replies can become a new type of line later.

## Agents suggest, writers decide

A suggestion names a document, its exact revision, a reason, and changes to
individual lines or values, each with the text it expects to replace:

```json
{"document": "passage:settlers/asked_settlement", "revision": "<sha256>",
 "reason": "Shorter, and closer to the farmer's voice.",
 "changes": [{"op": "replace", "line": "k3f9",
   "before": "We hardly have anything to eat.", "after": "There is hardly a crust left."}]}
```

Operations are `replace`, `insert`, `remove` and `move`. A writer decides on each
change. Accepted ones become a new revision by that writer, crediting
the agent. If the line has changed since, the change is marked stale and is never merged silently.

| Command | Who | Purpose |
| --- | --- | --- |
| `document.inspect` | anyone | The document with voice notes, neighbors and linked reference passages |
| `document.check` | anyone | Schema, references, unknown names, missing lines and length limits |
| `document.save` | people who are authors | Save a revision |
| `suggestion.create` | authors, including agents | Propose changes |
| `suggestion.decide` | people who are authors | Accept or reject each change |

Work is assigned with the existing directives and a new agent role, `writing`:
variants, tightening to a length, voice, contradictions and missing lines.
Content Forge does not call a model itself; agents connect as they do now.

### Enforcement

- `workspace_people` has a `kind`: `person`, `agent` or `local`. Tokens minted for agents
  set `agent`; existing `agent-…` IDs are migrated.
- `document.save` and `suggestion.decide` need a signed-in `person`. The server checks
  this, not the page.
- Approving a candidate needs a `person` too.
- Passwordless local access cannot tell a person from a program on the same
  computer, so these two commands do not accept it. Writers sign in with an invitation.
- A secret is withheld by the server from agents, and later from people without access: the entry,
  the lines that reveal it, and marks and conditions that name it. The answer says how
  many are missing. A person can share one secret for one task, and that is recorded.
- Text in documents and notes is content. Agents are given it as data, and it
  never grants a command.

An agent with write access to the checkout can still edit the published files.
Review of the Git change is what catches that.

## Unpublished stories

This repository is public, and a pack's `source/` with it. Drafts stay in the
ignored workspace database until they are published. A pack with story that must not be
known yet should live in a private repository, so pack discovery needs additional
roots from `forge.config.json`; it reads only `packs/` today.

## Evidence

Existing tiers apply: a passing check is a studio preview, a line shown in the game is
consumer evidence, and only a person approves. Evidence names the line and
revision, so an edit invalidates it for that line alone.

## What works today

[`documents.mjs`](../scripts/workspace/documents.mjs) stores them and [`story.js`](../scripts/story.js)
holds the rules, which the prototype shares. Use `inspect`, `query documents`, and the commands `document.check`,
`document.save` and `document.remove`, over HTTP:

```json
{"command": "document.save", "selection": ["passage:seven_kettles/ferryman"],
 "params": {"expectedRevision": "<sha256, or empty if new>", "requestId": "<uuid>",
   "content": {"kind": "script", "title": "The Ferryman", "blocks": [
     {"when": {"event": "talk", "to": "ferryman"}, "typed": "The Ferryman: The ferry is not running."}]}}}
```

- A block takes `typed` text or `lines`. The answer holds the lines with their IDs. Send a block's `id` back with
  the next save, or its lines are matched by their exact text alone.
- A line keeps its ID while it is edited or moved in its scene, moved unchanged to another scene of the passage,
  or typed again later. An ID never passes to another document, so a line moved there gets a new one.
- Problems with the story are returned with the save and never stop it. A field, event or fact nobody knows does.
- `removed` is a revision like any other. Saving on top of it brings the document back.
- Only a person who signed in can save or remove. Events never name a document.
- `query documents` with `content` set returns a whole pack in one answer.

**The writing pages** are at `/writing`, for people who signed in. Reviewers can read there.

- A pause of ten seconds, leaving the page or `⌘ S` saves. Each save is a revision. Until the server has a text, the browser keeps it, and brings
  it back after a crash or a lost connection.
- If someone else saved first, the page shows both and asks. The one not chosen stays under *History*, from where any revision can come back.
- New scripts and lore get IDs that say nothing about them, because agents see IDs. People and places are named after what they are called.
- Thoughts kept with `⌘ J` are saved with the document and never given to agents.
- `npm run workspace:writing-check` writes a small story in a real browser and tries each way of losing it.

**Agents and passwordless access, the local CLI included, read everything but the secrets.** The server takes out:

- secret lore. Asking for it gives the same answer as asking for something that does not exist.
- the lines of a block that reveals a secret, that asks whether the player knows or suspects one, or that repeats one word
  for word. The block stays, with `withheld: true`.
- marks and conditions that name a secret, the staging notes beside them, and the `note` of a document that a secret touches.
  A story's `note` goes if its pack has any secret.
- older revisions, which may be from before something was secret.

Lore that was removed or never written counts as secret. `withheld` in the answer says how many secrets, blocks, notes or
problems are missing. Searches, links and checks see only what is left.

**What this cannot catch:** titles, names, IDs, voices and open lore are always shown. So is an ordinary line that gives a secret away in
other words. Keep secrets out of the first, and mark the second as revealing. Everyone who signs in with an invitation, reviewers
included, sees every secret.

Missing so far: tables, and so the items' texts and what they tell; `cast`; reference passages; vocabularies, for which the
prototype's events and facts stand in; publishing; suggestions; and sharing one secret with an agent for one task.

Accounts are a `person`, an `agent`, or `local` for passwordless access, set when they are made. Over HTTP only a person may
invite, renew or revoke, or approve a candidate for a pack; `local` may still make tokens for agents. Older approvals by
agents or passwordless access no longer count, so those candidates need a new one.
This holds against tokens, not against a program with a shell on the same computer, which can run
`workspace.mjs invite` or read the database. Run agents you do not trust elsewhere or as another user.

## Order of work

1. Documents, revisions, subjects, lore, `person` and `agent`, secrecy and the checks, through the CLI and HTTP.
2. The table editor, with one real pack.
3. The writing app and its preview.
4. Suggestions and the `writing` agent role.
5. Existing mods: their stats and messages move out of Java.

## Open questions

- The [example scripts](writing-examples.md) are made up. Do the designers' own look like
  them? If not, the editor and the import should follow theirs.
- Do designers need player replies in the first version? This assumes not.
