# Parts

Each part is built on its own branch and touches only the files it owns.
Everything it needs from other parts exists as a typed stand-in.

| Part | Branch | Owns | Must export |
| --- | --- | --- | --- |
| Physics | `part/physics` | `shared/physics/` except `contract.ts` | `createCollisionWorld` |
| Rooms and rounds | `part/rooms` | `server/game/` except `bots*` | `createHub` |
| Bots | `part/bots` | `server/game/bots*` | `createBot`, `buildNav` |
| HTTP and Discord sign-in | `part/http-auth` | `server/index.ts`, `server/http/`, `server/auth/`, `.env.example`, `docs/DISCORD.md` | the routes in ARCHITECTURE.md |
| GLB map import | `part/glb-import` | `shared/maps/glb*`, `server/maps/`, `client/render/glb.ts`, `docs/MAPS.md`, `tools/sample-map*` | `parseGlbMap`, `createMapStore`, `loadGlbVisual` |
| Prop models | `part/props` | `shared/props/parts*` | `PROP_PARTS` for every catalogue id |
| Map: Print Works | `part/map-print-works` | `shared/maps/print_works*` | `printWorks` |
| Map: Contentment Square | `part/map-town` | `shared/maps/town*` | `town` |
| Map: Glorious Turnip Farm | `part/map-harvest` | `shared/maps/harvest*` | `harvest` |
| Map: Central Station | `part/map-metro` | `shared/maps/metro*` | `metro` |
| Renderer | `part/renderer` | `client/render/` except `glb.ts` | `createRenderer` |
| Client netcode and controls | `part/client-game` | `client/main.ts`, `client/net/`, `client/game/` | the running client |
| Interface | `part/ui` | `client/ui/`, `client/index.html`, `client/public/` | `createUi` |
| Sound | `part/audio` | `client/audio/` | `createAudio` |
| Touch controls | `part/touch-controls` | `client/game/touch.ts`, `client/ui/device.ts`, `client/public/manifest.webmanifest` and icons, `tools/playtest-touch.ts` | `createTouchControls` |
| Joining and playtesting | `main` | everything marked CONTRACT FILE, config, Docker and Unraid files, `docs/ARCHITECTURE.md`, `docs/PARTS.md`, `README.md`, `tools/dev.mjs`, `tests/content.test.ts` | |

Rules:

- Put tests in `tests/<part>*.test.ts`. `npm run typecheck` and `npm test` must pass before pushing.
- Do not edit contract files, `package.json` or another part's files. If a contract is wrong, say what must change and work around it.
- Do not add packages; everything needed is installed.
- Everything is original: no downloaded models, textures, fonts or sounds, and no real-world political symbols or people.
- Physics, bots and rooms depend on each other only through interfaces. Until physics lands, test with a small fake `CollisionWorld`.
- Built-in maps are about 45 to 65 m across, with 90 to 160 props of at least 18 kinds, some `optional`; 16 prop spawns and 8 hunter spawns; several routes between areas; ramps no steeper than 40 degrees; doorways at least 1.4 m wide and 2.3 m high; no spot a player can fall into and not leave.
