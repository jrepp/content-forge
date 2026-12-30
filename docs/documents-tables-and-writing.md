<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Documents: a table editor and a writing app

Status: proposed, 2026-12-30. Nothing here is implemented yet. It builds on the
domain kernel, directives and agent tokens, which have to reach `main` first.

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
| `suggestion` | `suggestion:<id>` | A proposed change to one revision of a document |

`table`, `story` and `passage` are documents and share storage and history.
`record` and `suggestion` point into one. Speakers are existing `actor`
references; an actor gains an optional `voice` note. Lore and research are
passages marked `reference`, which are never exported.

A line keeps its ID when it is edited, moved or reordered. Reviews, translations
and the game refer to that ID, so it is never reused.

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
to its resources, both through review like any other change.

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

Conditions come from a list, not from typed code. A runtime publishes that list as a
**vocabulary** file: events, their arguments and the facts that may be
tested. A pack names its vocabulary in `content-pack.json`. Content Forge knows no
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

- `workspace_people` gains `kind`: `person` or `agent`. Tokens minted for agents
  set `agent`; existing `agent-…` IDs are migrated.
- `document.save` and `suggestion.decide` need a signed-in `person`. The server checks
  this, not the page.
- Release approval should need a `person` too. Today a token with the reviewer role is
  enough.
- Passwordless local access cannot tell a person from a program on the same
  computer, so these two commands do not accept it. Writers sign in with an invitation.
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

## Order of work

1. Documents, revisions, `person` and `agent`, and the checks, through the CLI and HTTP.
2. The table editor, with one real pack.
3. The writing app and its preview.
4. Suggestions and the `writing` agent role.
5. Existing mods: their stats and messages move out of Java.

## Open questions

- How do the designers write scripts today? Two real ones should shape the editor
  and the import.
- Do they need player replies in the first version? This assumes not.
