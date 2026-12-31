<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Example scripts for the writing app

These are made-up examples in the form a designer would type them. They stand in
for real scripts while the [document format](documents-tables-and-writing.md) is
designed. Nothing here is in a game yet. If your own scripts look different,
that is the most useful correction this page can get.

## How to read them

- `WHEN` says what sets the text off, `IF` what must also be true. Both use
  words from the game's vocabulary, never code.
- `CAST` names the roles. A role is played by an actor, or by anyone of a kind.
- `NAME: text` is a line. `(…)` before the text is a note for whoever stages it.
- `OR` starts another version of the line above it. The game picks one.
- `[2s]` is a pause before the next line.
- `{name}` is filled in by the game.
- `#` starts a note that players never see.

IDs are left out, because writers should not have to see them. The app gives every line
one when it is first saved.

## 1. A scene between two people

    # The Gate Is Closed
    # Status: draft. First scene in which anyone mentions the hut.

    WHEN   night falls
    IF     a player is near
    CAST   GUARD: any guard
           CARTER: any trader

    CARTER: One more cart. It is one cart.
    GUARD:  (not looking up) The gate is closed.
    CARTER: You are standing in it.
    GUARD:  Then I am closed.
    [2s]
    CARTER: There was a hut on the road tonight.
    GUARD:  There are huts on every road.
    CARTER: This one was walking.
    [3s]
    GUARD:  Bring the cart in.

## 2. One-line hits

Short lines someone says in passing. Most text in a game is of this kind, and a
writer wants to see twenty at once.

    # Innkeeper, passing remarks

    WHEN a player comes in
    INNKEEPER: Boots. Mat. In that order.
           OR: You look like soup.
           OR: Sit anywhere that is not on fire.

    WHEN a player comes in
    IF   it is raining
    INNKEEPER: Do not shake. You are not a dog.
           OR: The dog is allowed to shake.

    WHEN a player comes in
    IF   the player has slept here before
    INNKEEPER: Your room is as you left it. I was hoping you would come back and fix that.

    WHEN a player leaves
    INNKEEPER: Mind the step.
           OR: Mind the other step.

## 3. Something that is told in stages

    # Wet Boots
    # The player never gets a quest log entry. The boots are the log.

    1. WHEN a player talks to FERRYMAN
       FERRYMAN: You did not see a boot, did you? Left one.

    2. WHEN a player talks to FERRYMAN
       IF   the player carries "Wet Boot"
       FERRYMAN: That is a right boot.
       FERRYMAN: So there are two of us.

    3. WHEN a player talks to FERRYMAN
       IF   stage 2 was heard
       AND  it is night
       FERRYMAN: (quietly) He went in after the lantern. I went in after him.
       [3s]
       FERRYMAN: One of us came out with the boots.

## 4. Items

    # Name: at most 24 characters. Text: at most two lines of 36.

    WET BOOT
    Still wet. No rain in weeks.

    NIGHT LEDGER
    Every guest is written down.
    Some have not arrived yet.

    LADLE, SECOND BEST
    Ask where the best one is.

## 5. A book in the world

    # The Night Ledger. Found under the counter. 4 pages, at most 14 short lines each.
    # Hand: neat until page 3.

    --- page 1
    Room 1. A tinker. Paid in spoons.
    Room 2. Two sisters. Quiet.
    Room 3. Nobody. Left a tip.

    --- page 2
    Room 1. The tinker again. Wants the spoons back.
    Room 3. Nobody. Asked for a second blanket.

    --- page 3
    I have nailed Room 3 shut.
    Room 3 rang for breakfast.

    --- page 4
    We have only ever had two rooms.

## 6. Messages from the game itself

Not spoken by anyone. Players read them hundreds of times, so they have to be
short, clear and never funny.

    The kettle is empty. It refills at dawn.
    You need an empty bottle.
    Your reward is waiting in this ring.
    {count} of {total} lanterns are lit.

## 7. What an agent might propose

Asked for: "Tighten scene 1. The guard says as little as possible."

    In "The Gate Is Closed"

    GUARD:  There are huts on every road.
         -> Huts do not move.
    Reason: Shorter, and it sets up the carter's next line.

    CARTER: One more cart. It is one cart.
         -> It is one cart.
    Reason: Says it once.

A writer might take the first and reject the second, because the repetition is the
carter's voice. That is why each change is decided alone, and why the
reason is shown with it.

## What these ask of the format

| Example | Needs | In the design? |
| --- | --- | --- |
| 1, 3 | Pauses and staging notes beside a line | Added: a line has `pause` and `direction` |
| 1 | Roles played by anyone of a kind, besides named actors | Added: a passage has a `cast` |
| 1, 2 | Versions of one line, each with an ID of its own | Added: each version is a line, in a group |
| 2 | Many small blocks with their own conditions, on one page | Added: a passage holds blocks |
| 3 | A block that depends on another having been heard | Added, but the runtime must remember it for each player. The [prototype](writing-journeys.md) uses lore for this |
| 3, 4 | A reference to an item that breaks visibly when it is renamed | Yes: references are checked |
| 4, 5 | Limits on length, by characters and lines | Added: limits belong to the type of passage |
| 4 | Several fields for each entry | Yes: this is a table, shown as cards |
| 5 | Pages | Added: a block can be a page |
| 6 | Text without a speaker | Added: the speaker is optional |
| 6 | Checks that a translation keeps `{count}` | Added: the vocabulary lists placeholders |
| 7 | Accepting one change and rejecting another | Yes |

Three things are deliberately absent. Players do not answer; every example works
without it. Nothing branches; stages with conditions cover example 3. There is
no emphasis in the text, because the game can show little of it.
