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
| `GET /api/health` | `{ ok: true }` with status 200 once the server can take players |
| `GET /api/rooms` | `RoomSummary[]` |
| `GET /api/maps` | `MapSummary[]` |
| `POST /api/maps?name=...` | Raw GLB body, returns `{ summary, warnings }` |
| `GET /api/maps/:id/file.glb` | Imported map file (`MapDef.glbUrl`) |
| `DELETE /api/maps/:id` | Uploader only |

Errors are `{ error: string }` with a message fit for players. A share link is `/?room=CODE`.

## Settings and hosting

It ships as one Docker container for Unraid ([UNRAID.md](UNRAID.md)). The server reads:

- `PORT` (3000) and `DATA_DIR` (`./data`; `/data` in Docker). Write nothing outside `DATA_DIR`.
- `PUBLIC_URL` (`http://localhost:PORT`): builds the Discord redirect; `https:` turns on Secure cookies. Empty means unset.
- `TRUST_PROXY=1`: take the client address from `X-Forwarded-For`. Otherwise ignore that header.
- `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`: both or neither; empty means unset.
- `SESSION_SECRET`: if unset, create a random one and keep it in `DATA_DIR`, so restarts do not sign players out.

On `SIGTERM` the server closes rooms and exits within five seconds. Runtime code may
import only `dependencies`, not `devDependencies`.