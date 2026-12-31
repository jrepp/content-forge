<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Writing journeys

Status: steps 1 and 2 work in the workspace, at `/writing`: scripts, lore, people and places, outlines and history
([what works today](documents-tables-and-writing.md#what-works-today)). The other steps are a clickable prototype, which shares
those pages.

This follows one small story, *The Low Crossing*, from a secret only the writers
know to the moment a player works it out. Build the prototype and open the file
it names:

```sh
node docs/writing-journey/build.mjs
```

The [story](writing-journey/story.json) is made up. The [rules](../scripts/story.js)
are real code with a [test](../tests/writing-journey.test.mjs): the checks, what an
agent is given, what is published and what a player learns. The workspace uses the same ones.

## Who does what

| Persona | Wants | Fears | Access |
| --- | --- | --- | --- |
| **Lore keeper** | One place for what is true, and to know when players learn it | A secret that leaks, or that nobody can find | Author, sees secrets |
| **Scriptwriter** | A page to type on, and to hear the voice | Losing a line; a tool that asks for code | Author, sees secrets of their stories |
| **Table designer** | Many short texts and numbers side by side, with their limits | A change here that breaks something there | Author |
| **Reviewer** | To read it as a player would, and stand by a decision | Approving text that changes afterwards | Reviewer, sees secrets |
| **Writing agent** | A clear request and enough context | Nothing, which is why it needs limits | Agent: suggests, never decides, sees no secrets unless given |

One person is often the first three in an afternoon. These are ways to arrive, not
job titles, and only the last column is enforced. The **player** is the persona all
the others work for, and has a step of their own.

## The journey

```mermaid
flowchart LR
    L["Lore keeper<br>writes what is true"] --> C{Can players<br>find out?}
    C -->|no| W["Scriptwriter<br>marks or writes the reveal"]
    W --> C
    C -->|yes| T["Table designer<br>fits item texts"]
    T --> A["Agent<br>suggests"]
    A --> D["Scriptwriter<br>decides on each"]
    D --> R["Reviewer<br>reads it through"]
    R -->|marks a line| W
    R -->|approves| P["Try it<br>as two players"]
    P -->|something is off| W
    P --> E["Publish<br>for review"]
    E -->|text changed since| R
```

| Step | Arrives with | Does | Knows it worked when |
| --- | --- | --- | --- |
| 1. Lore | "What did we decide about the ferryman?" | Writes it, connects it, checks it | One sentence says whether players can find out |
| 2. Script | A place that needs a reveal | Types lines; marks what a block hints at, reveals or denies | The lore, and two things that depended on it, stop being reported |
| 3. Items | A text that does not fit | Shortens it while the count runs | The count is back under the limit |
| 4. Suggestions | Three edits from an agent | Accepts or rejects each, with its reason | None is left open |
| 5. Read-through | A request to review | Reads without the controls, marks lines or approves | The approval names this exact text |
| 6. Try it | A doubt about the order | Plays it as two players | One knows the secret, and both know the ferry runs |
| 7. Publish | An approved story | Sees what goes where | A change is ready for normal review |

## Writing

Lore and scripts share one page and one set of settings.
Writing, sorting and checking are different kinds of attention, so they are three
pages that look alike and never mix:

1. **Write.** A title and a text. No menus, counts, warnings or panels. What little there is
   at the top fades with the first key and returns when the mouse moves.
2. **Connect.** A few questions, once the text is there. For lore: what is it about, who knows it, how do
   players learn it, is it a secret? For each scene: when is it heard, and what do players learn from it? Names found in the text are offered first, so nobody
   stops writing to make a link.
3. **Check.** One sentence says whether players can find it out, or how much is unsettled, and one button leads to
   the place that needs work.

`⌘ ↵` goes on. A new entry opens on its title, and Enter leads into the text.

**Coming back costs nothing.** The caret returns to the same letter after every detour, and undo
is the browser's own. A stray thought goes into one line with `⌘ J` and waits
under Connect. Problems with an entry show in the list and under Check, never while someone writes.

**A script is typed as one text**, scene by scene, under the sentence that sets each off:

```text
The Ferryman: The ferry is not running.
[2s] You did not see a boot, did you? Small one.
(quietly) If you do, there is no need to look inside it.
or: Never mind.
```

A name and a colon says who speaks until somebody else does. Round brackets hold a note for staging, square ones
a pause, and `or:` another version of the line above. A name that nobody has is reported under Check. The
arrow keys go from one scene into the next. **Look up** shows voices and lore beside the text, only when asked.

Writers never see IDs, but every line keeps its own while it is edited, moved, split or joined, and
gets it back after an undo. Reviews and translations depend on that, so tests cover each case.

**The page belongs to the writer.** *Aa* opens it beside the text, and changes show at once:

| Setting | Choices | At first |
| --- | --- | --- |
| Page | Night, Dusk, Paper | Night |
| Typeface | Serif, sans, typewriter, or any font on the computer | Serif |
| Text size, line spacing, line length | 16–32 px, 1.3–2.2, 40–90 characters | 20 px, 1.7, 65 |
| Keep bright | Everything, this paragraph, this sentence | Everything |
| My line in the middle | On or off | Off |
| Curly quotes, word count, spelling marks | On or off | Quotes only |
| Full screen | On or off | Off |

A font of one's own matters most to people who read more easily in a particular one. The settings
follow the person, not the story, and are never part of a revision. On every page the text has a
contrast of at least 7:1 and dimmed text 4.5:1, which a test checks. Motion stops for those
who ask their system for less of it.

## When it goes wrong

| Situation | What the app does |
| --- | --- |
| Nothing written yet | Offers one passage and the example story, not an empty outline |
| Two people saved the same passage | Keeps both; the later one becomes a draft to compare |
| A suggested line has changed since | Says so and merges nothing |
| Text changed after approval | Withdraws the approval, and says which lines |
| A subject was deleted or renamed | Lists every text that names it. A rename breaks nothing, because links use IDs |
| Someone without access opens a secret | Says that it does not exist or is withheld, and whom to ask. Otherwise guessing a name would confirm it |
| The vocabulary changed in the game | Blocks that use a missing word are listed and cannot be published |
| The connection is lost | Text stays on the page and is saved with the same request when it returns |

## Decisions

- **Lore first, then text.** Lore states what is true once. Texts point to it and say how:
  they hint, reveal or deny. Denying matters, because characters lie, and
  otherwise a later reader "corrects" the lie.
- **"Can players find out?" is the main question.** It is worked out by trying
  everything a player could do. One unmarked block made four things unreachable in the
  sample, and marking it fixed all four.
- **Secrecy and discovery are separate.** Secrecy is about the team, discovery about
  players. Lore can be secret and discoverable, or known to the team and never told.
- **A player's knowledge is their own**, unless the lore says that everyone learns it at once.
- **Speakers are checked.** Someone who does not know a thing cannot reveal it.
- **The script looks like a script.** Conditions are sentences. IDs never show.
- **Secrets cost an agent quality, and the app admits it.** An agent that did not know the
  ferryman was lying suggested a line that spoiled the lie. The suggestion shows
  a warning beside it instead of telling the agent why.
- **The team's titles are not for players.** If the game gets a notebook, its texts are
  passages of their own.

## What the walk changed

- Hiding a secret entry from an agent was not enough: the lines that reveal it gave it
  away. Those are withheld too, and so is the mark that says a line is about a secret.
- An item's text is on every player's computer, where anyone can read it. A reveal
  belongs in a script, which stays on the server.
- Lore for the team only must not leave even as an ID.
- "Studio review", the third stage shown for art, means a read-through for text.
- The first lore page was a form between panels that opened with a warning. Nobody can write there.
- The first example item text broke its own limit. Limits have to show while typing.

## Not in the prototype

Creating subjects, roles played by anyone of a kind, moving whole scenes, comparing revisions, index cards,
sign-in, and saving the story. Settings are kept in the browser, not with an account. Suggestions are prepared, not made by an agent. Nobody has tried it with
a real writer yet. Watch one do steps 1, 2 and 4 without help before building it.
