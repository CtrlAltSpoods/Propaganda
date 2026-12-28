# How Propaganda is put together

A 3D multiplayer prop hunt. Props disguise themselves as furniture; hunters
stamp anything suspicious. The setting is the fictional, very silly Ministry of
Furniture: no real-world politics, symbols or people.

## Shape

- `shared/`: rules, message types, physics, props and maps. Runs in Node and the browser.
- `server/`: one Node process serving the built client, the HTTP API and `/ws`.
- `client/`: Vite + three.js, no UI framework.

Files marked `CONTRACT FILE` are the interfaces between modules.

## Authority and movement

The server owns everything. Clients simulate their own movement with the same
`CollisionWorld.step` at a fixed 60 Hz, send the `InputCmd`s, and on each
snapshot rewind to the server's state and replay unacknowledged commands. The
server runs at most 60 commands per second per player (with a small burst
allowance), so sending faster does not move faster. Other players are drawn
`INTERP_MS` in the past; shots are checked against that past.

## Round flow

lobby -> loading -> hiding -> hunting -> roundEnd -> (loading | matchEnd -> lobby)

- **loading**: server sends `round`; clients load the map and answer `loaded`.
- **hiding**: props pick disguises; hunters are frozen, blindfolded, and are sent no prop data.
- **hunting**: props win if any survive the clock; hunters win by catching all.
- Hitting an innocent object costs a hunter health. A hunter at zero health is out for the round.
- Hunters rotate between rounds so everyone gets a turn.

## HTTP API

| Route | Purpose |
| --- | --- |
| `GET /api/me` | `{ identity: Identity \| null, discordEnabled: boolean }` |
| `POST /api/guest` `{ name }` | Creates a guest session, returns `{ identity }` |
| `GET /api/auth/discord` | Starts Discord sign-in |
| `GET /api/auth/discord/callback` | Finishes it, redirects to `/` (or `/?error=discord`) |
| `POST /api/logout` | Ends the session |
| `GET /api/rooms` | `RoomSummary[]` |
| `GET /api/maps` | `MapSummary[]` |
| `POST /api/maps?name=...` | Raw GLB body, returns `{ summary, warnings }` |
| `GET /api/maps/:id/file.glb` | Imported map file (`MapDef.glbUrl`) |
| `DELETE /api/maps/:id` | Uploader only |

Errors are `{ error: string }` with a message fit for players. A share link is `/?room=CODE`.
