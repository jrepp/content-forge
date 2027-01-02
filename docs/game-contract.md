<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# The contract between a game server and Content Forge

Players connect to their Minecraft server and to nothing else. The server runs one small mod, `forge_bridge`, that talks to
Content Forge for them. It sends reports about blocks, items and creatures, and it brings back answers, rewards and content.

```text
client  <-- Minecraft protocol -->  server + forge_bridge  -- HTTP -->  Content Forge
```

The mod is the first part of an authoring pack: tools for people who make and test content inside the game. The Bug Gun is its first
tool. Later ones, such as an editor for quests, use the same connection and the same rules.

## Rules

- **The server starts every request.** Content Forge needs no way into the game network, and the game goes on when it is away.
  Reports wait on the server until they are taken.
- **Ordinary clients can join.** The bridge registers no items, blocks or packets.
- **Players are not named.** Names, accounts and the world's name are never sent. A player is a `reporter`, a code that only that
  server can trace back.
- **Evidence is private.** A report about something in the world has a `scene` and, if the client can make one, a picture. They say exactly
  where the player was and may show what others built. Only people and agents who are signed in to Content Forge see them. They never
  appear on the board, in a public page, in a repository or in a released pack, and deleting a report deletes them.
- **A report is a claim, not evidence.** It opens a task for people and agents. It never grades, approves or releases anything.
- **What players write is untrusted text.** It is limited, shown as plain text and never followed as an instruction.
- **Content is offered, not pushed.** The server loads resource packs and datapacks of its own choice and only when the hash is
  right. Mods are code, so an operator installs them.

## Requests

All are JSON over HTTP, with `Authorization: Bearer <token>`. The token is for one server and only good for these requests.
Every message has `"contract": 1`. Unknown fields are ignored, so fields can be added. Other changes need a new number.

### `POST /api/game/reports`

```json
{
  "contract": 1,
  "id": "0b0e7d5e-3c1e-4f55-9a53-2f1f6a7f6b1e",
  "kind": "visual",
  "subject": {"type": "block", "id": "forge_machinery:alloy_smelter", "state": {"facing": "north", "lit": "true"}},
  "text": "The front is purple and black",
  "reporter": "h7Q2mB0cXw3k",
  "created": "2027-01-02T10:15:00Z",
  "game": {"minecraft": "1.20.4", "mods": {"forge_machinery": "0.1.0"}},
  "scene": {"…": "see below"},
  "picture": {"type": "image/png", "size": 1830211, "sha256": "…"}
}
```

| Field | |
| --- | --- |
| `id` | Made by the server. Sending it again changes nothing and gives the same answer. |
| `kind` | `visual`, `behavior`, `missing`, `text` or `idea` |
| `subject.type` | `block`, `item`, `entity` or `none` |
| `subject.state` | Block properties only, at most 32. Never saved data. |
| `text` | At most 500 characters, and may be empty |
| `reporter` | 12 to 43 characters of `A-Z a-z 0-9 _ -` |
| `game.mods` | The mod that the subject belongs to, and its version |
| `scene` | Where the player was and what was there. Missing for ideas. |
| `picture` | Announces a picture. It follows in a request of its own. |

Answer: `{"contract": 1, "id": "…", "status": "open", "task": "…"}`. A report of the same kind about the same `type` and `id` joins the open task. It is
`confirmed` once two reporters have sent it. Ideas and reports about nothing in particular always get a task of their own. `400` means that the report is wrong and is not sent again. `429` and `5xx` mean later.

### The scene

Taken when the player asks to report, before a menu opens, and not when they finish. All of it is what the server knows, except `client`.

```json
{
  "player": {"dimension": "minecraft:overworld", "position": [12.31, 64.0, -7.82], "eye": [12.31, 65.62, -7.82], "yaw": 181.5, "pitch": 12.25,
             "pose": "standing", "mode": "survival"},
  "world": {"time": 6000, "weather": "clear", "biome": "minecraft:plains"},
  "target": {"type": "block", "id": "forge_machinery:alloy_smelter", "position": [12, 64, -11], "hit": [12.4, 64.7, -10.0], "face": "south",
             "state": {"facing": "north", "lit": "true"}, "light": {"block": 13, "sky": 15}, "nbt": "{Energy:1200}"},
  "blocks": {"from": [8, 60, -15], "size": [9, 9, 9], "palette": ["minecraft:air", "minecraft:oak_stairs[facing=east,half=bottom]"], "data": [0, 0, 1]},
  "entities": [{"id": "minecraft:cow", "position": [10.5, 64.0, -9.1], "yaw": 40.0, "pitch": 0.0}],
  "client": {"name": "Minosoft", "version": "…", "width": 1920, "height": 1080, "fov": 70.0, "eye": [12.31, 65.62, -7.82], "yaw": 181.5, "pitch": 12.25}
}
```

- A `target` is missing when the player looked at nothing, such as the sky. `blocks` are then around the player.
- `light` is the light in front of the face.
- A `target` that is an item has `count` and `nbt`. One that is an entity has `position`, `yaw`, `pitch`, `velocity`, `box` (width and height), `pose` and `nbt`.
- `nbt` is the saved data as text, at most 16,384 characters. Entries about owners and players, and all UUIDs, are taken out. If it is longer, it is
  missing and `"nbtSize"` says how long it was.
- `blocks` are the 9 × 9 × 9 around the target. `data` has an index into `palette` for each, x first, then z, then y. This is enough to build
  the place again and render it, also when there is no picture.
- `entities` are at most 32 within 8 blocks, without players.
- `client` is what the client says about its own camera, and is as untrusted as text. Missing without a picture.

### `PUT /api/game/reports/<id>/picture`

The bytes of the announced picture, with `Content-Type` `image/png` or `image/jpeg` and at most 8 MiB. Content Forge checks the size, the
hash and that it really is such an image, and answers like `reports`. Sending it again is harmless. A report is complete without it.

### `GET /api/game/updates?after=<cursor>`

What changed since the cursor, oldest first and at most 100 at once. Without `after` it starts at the beginning.

```json
{
  "contract": 1,
  "cursor": "1841",
  "reports": [{"id": "0b0e7d5e-3c1e-4f55-9a53-2f1f6a7f6b1e", "status": "fixed", "note": "Painted again", "version": 3}]
}
```

| `status` | |
| --- | --- |
| `open` | Nobody has looked yet |
| `confirmed` | Two players reported the same |
| `accepted` | A person or an agent could see the problem |
| `fixed` | It was changed and checked |
| `declined` | Not a problem, or not one to fix. `note` says why. |

`version` only grows. An older one than the server knows is ignored. `cursor` is text that only Content Forge understands. `note` is at most 200
characters that somebody wrote for players, and is there for each `declined`.

### `GET /api/game/board`

What players should know now. Content Forge makes it from its one queue, so nobody keeps a second list. The server asks once a minute
and sends the last `ETag` in `If-None-Match`. `304` means that nothing changed.

```json
{
  "contract": 1,
  "motd": "New smelter models today. Tell us how they look at night!",
  "focus": [{"id": "f-12", "title": "Alloy smelters", "text": "Look at them from all sides", "until": "2027-01-09T00:00:00Z",
             "subjects": ["forge_machinery:alloy_smelter", "forge_reactors:*"]}],
  "working": [{"title": "Conveyor corners", "subject": "forge_utilities:conveyor", "by": "agent"}],
  "changes": [{"title": "Smelter front has its texture again", "subject": "forge_machinery:alloy_smelter", "version": "0.1.1",
               "date": "2027-01-02", "reports": 3}]
}
```

- `motd` is at most 120 characters, a `title` 60 and a `text` 200. A missing list is empty. At most 6 `focus`, 8 `working` and 16 `changes`, newest first.
- `focus` is what a person wants tested. `subjects` are ids, or a mod with `*`. After `until` the server leaves it out.
- `working` is what somebody claimed. `by` is `agent` or `person`, never a name.
- `changes` is what was fixed. It is in players' hands only once the server has the content, so the server says "fixed" and not "installed".

### `GET /api/game/content`

```json
{
  "contract": 1,
  "packs": [{"id": "forge_unification", "type": "resourcepack", "version": "0.1.1", "sha256": "…", "sha1": "…", "size": 1048576,
             "url": "/api/game/content/forge_unification-0.1.1.zip"}]
}
```

`type` is `resourcepack`, `datapack` or `mod`. Only content that a person released is listed, newest first. When two
packs have the same file, the one listed first is the newer. A pack whose approval was taken back is no longer listed. `sha1` is there because Minecraft clients
check resource packs with it.

## Between the client and the server

Only for the picture, and only with clients that say they know the channel `forge_bridge:picture`. Numbers are as in Minecraft's packets.

| Direction | Payload |
| --- | --- |
| Server to client | VarInt `1`, UUID of the request, VarInt most bytes |
| Client to server | UUID of the request, VarInt part, VarInt parts, then at most 30,000 bytes |

The parts together are an Int length, that many bytes of JSON for `client`, and the picture. The server asks only when the player starts a report.
The client takes the view of the world without its interface and chat, tells the player, and has a setting to never do it. The server waits
20 seconds at most, and throws the picture away when the player closes the menu without reporting.

## In the game

- Players look at something and use `/bug`, or the Bug Gun: a spyglass that the server hands out with `/bug gun`. A menu asks what is
  wrong. `/bug visual The front is purple` does it in one line.
- `/forge` opens the board: what needs testing, what is being worked on, what changed, and your own reports. Joining shows
  the `motd`, the focus, and what happened to your reports since last time.
- `/bug mine` lists their reports, and `/bug top` the best hunters.
- Points: 1 when a report is confirmed, 5 when it is accepted and 10 more when it is fixed. Nothing for sending one, so there is
  no use in sending many. All points count double for a subject that was in focus when it was reported. Others who confirmed it get the same when it is accepted or fixed.
- Points give ranks. At `accepted` and `fixed` the server also runs the loot table `forge_bridge:accepted` or `forge_bridge:fixed`, which a datapack can change. Each
  is paid once, and waits for players who are away.
- Operators use `/bug goto <number>` to see the place, and `/bug status` to see the connection.

## Trying it

In `packs/forge-bridge`, `gradle test` checks the rules and the requests. `gradle runGametest` plays a whole hunt on a real server against a
small Content Forge in the same process. It needs `eula=true` in `build/gametest/eula.txt`.

`gradle runWindow` starts a server in `build/window`. The address and the token are in `config/forge_bridge.json` there, as on any server. The
address has to start with `https://`, or with `http://` for the same computer.
