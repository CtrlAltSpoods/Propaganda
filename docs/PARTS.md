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
| Map: furniture showroom (small) | `part/map-showroom` | `shared/maps/showroom*` | `showroom` |
| Map: museum (small) | `part/map-museum` | `shared/maps/museum*` | `museum` |
| Map: harbour (big) | `part/map-harbour` | `shared/maps/harbour*` | `harbour` |
| Map: holiday resort (big) | `part/map-resort` | `shared/maps/resort*` | `resort` |
| Renderer | `part/renderer` | `client/render/` except `glb.ts` | `createRenderer` |
| Client netcode and controls | `part/client-game` | `client/main.ts`, `client/net/`, `client/game/` | the running client |
| Interface | `part/ui` | `client/ui/`, `client/index.html`, `client/public/` | `createUi` |
| Sound | `part/audio` | `client/audio/` | `createAudio` |
| Touch controls | `part/touch-controls` | `client/game/touch.ts`, `client/ui/device.ts`, `client/public/manifest.webmanifest` and icons, `tools/playtest-touch.ts` | `createTouchControls` |
| Realistic renderer | `part/real-render` | `client/render/` except `glb.ts` and `people.ts` | realistic maps drawn well and fast |
| Realistic people | `part/real-people` | `client/render/people.ts`, `tools/realistic/bake-people.ts`, `people-page.ts`, `people.html` | `People` |
| Hotel: building | `part/hotel-shell` | `tools/realistic/hotel.ts`, `hotel_shell.ts`, `kit.ts`, `tests/map-hotel*` | the hotel's rooms |
| Hotel: furnishing | `part/hotel-props` | `tools/realistic/hotel_props.ts`, `hotel_sets.ts` | the hotel's props |
| Abandoned theme park | `part/real-themepark` | `tools/realistic/themepark*.ts`, `park_mesh.ts`, `park_plants.ts`, `tests/map-themepark*` | the `themepark` pack |
| Wild West town | `part/real-wildwest` | `tools/realistic/wildwest*.ts`, `tests/map-wildwest*` | the `wildwest` pack |
| Neon arcade | `part/real-arcade` | `tools/realistic/arcade*.ts`, `tests/map-arcade*` | the `arcade` pack |
| Packs and loading | `part/packs` | `tools/packs.ts`, `tools/realistic/fetch.ts`, `ledger.ts`, `pack-index.ts`, `shared/packs.ts`, `client/net/packs.ts`, `client/ui/download.ts`, `server/maps/packs.ts`, the packed-map lines of `server/maps/store.ts`, `server/http/static.ts` and `app.ts`, `client/game/maps.ts`, `docs/ASSETS.md` | `packs/index.json`, `/packs/`, `packFile` |
| Joining and playtesting | `main` | everything marked CONTRACT FILE, config, Docker and Unraid files, `packs.lock.json`, `.github/`, `docs/ARCHITECTURE.md`, `docs/PARTS.md`, `README.md`, `tools/dev.mjs`, `tests/content.test.ts` | |

Rules:

- Put tests in `tests/<part>*.test.ts`. `npm run typecheck` and `npm test` must pass before pushing.
- Do not edit contract files, `package.json` or another part's files. If a contract is wrong, say what must change and work around it.
- Do not add packages; everything needed is installed.
- Everything is original, except in the realistic style, which may use downloaded assets whose licence clearly allows redistribution. CC0 is preferred; anything else is asked about first. Each asset is pinned in `tools/realistic/sources.lock.json` and listed in [ASSETS.md](ASSETS.md). No downloaded or baked file is committed.
- No real-world political symbols or people.
- Physics, bots and rooms depend on each other only through interfaces. Until physics lands, test with a small fake `CollisionWorld`.
- Built-in maps are medium (about 45 to 65 m across, 90 to 160 props), small (about 24 to 35 m, 60 to 100 props) or big (about 85 to 105 m, 200 to 300 props). Set `suggestedPlayers` to suit: about [2, 8], [6, 16] and [10, 16].
- Keep `bounds` tight and no longer than 109 m a side, or bots see the floor on a coarser grid than 0.5 m. Scenery out of reach may lie outside them. A spot may have at most four floors above each other, counting roofs a player could stand on.
- Every map, small ones too, has at least 18 kinds of prop, some `optional`; 16 prop spawns and 8 hunter spawns, because a full room may pick any map; several routes between areas; ramps no steeper than 40 degrees; doorways at least 1.4 m wide and 2.3 m high; no spot a player can fall into and not leave.
