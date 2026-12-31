# The realistic map style

A third map style, `look.style = 'realistic'`, for maps built from photo-scanned
assets, and one map in it: an old hotel. This page is the plan the parts work
from. The test room on branch `part/realistic` proves each piece of it.

## What exists on this branch

| Piece | Where | State |
| --- | --- | --- |
| Style in the types and the importer | `shared/types.ts`, `shared/maps/glb.ts` | `'realistic'` is accepted |
| Asset downloader with a checksum record | `tools/realistic/fetch.ts`, `sources.lock.json` | Poly Haven and Rocketbox |
| Map baking kit | `tools/realistic/kit.ts` | textured boxes, scanned models as props, lamps, spawns, KTX2 and Meshopt output in two variants |
| Test room | `tools/realistic/bake-room.ts` | one hotel bedroom with 18 props |
| People converter | `tools/realistic/bake-people.ts`, `people-page.ts`, `people.html` | two characters with idle, walk and run |
| Renderer | `client/render/index.ts`, `look.ts`, `people.ts`, `characters.ts` | reflected light, corner shading, realistic people |
| Preview options | `client/render/preview.ts` | `?glb=`, `?cam=`, `?cast=` |
| Pictures | `tools/realistic/shot.ts` | writes `test-output/<name>.png` |
| Asset record | `docs/ASSETS.md`, written by `tools/realistic/ledger.ts` | every asset, source, author, licence |

To see the room:

    npx tsx tools/realistic/bake-room.ts
    npx tsx tools/realistic/bake-people.ts
    npm run dev
    # then open /render/preview.html?glb=/packs/realistic-room/map.glb&q=high

## Decisions

**A realistic map is a GLB, read by the import code.** The hotel is baked by a
script into one `.glb` with `PROP_`, `COL_`, `NOCOL_` and `SPAWN_` names, and
goes through `parseGlbMap` on the server and in the browser like an imported
map. That gives, with no new code: props whose hit box is the box around the
model, disguises and decoys that are copies of the very same model, collision
that is identical on both sides, bots that find their way on it, and the prop
picker's icons.

**`realistic` is `natural` plus three things.** Wherever the renderer asks
"poster or natural", a realistic map answers natural. On top of that:

1. People are scanned, skinned, animated characters instead of block figures.
2. The ambient light is a picture of the lit map itself (a reflection probe,
   three passes, so sunlight on the floor warms the ceiling). No hemisphere light.
3. Corners and contact lines are shaded in the post pass, from the depth
   buffer (not on Low). The sun keeps a 1024 shadow map on Low, because without
   one it shines through the ceiling.

Poster and natural maps take none of these paths. All 618 tests pass.

**A realistic map brings every prop itself.** The game's low-poly catalogue
props would stand out, so a realistic map may place none of them.

**Assets.** Rooms, furniture and surfaces come from Poly Haven (CC0). People
come from Microsoft Rocketbox (MIT): 115 rigged characters and 417 animations
on one skeleton, including security guards for the hunters. MIT is not CC0: it
needs the copyright notice kept with the copies, which `docs/ASSETS.md` holds
and the image must ship. Nothing needed an account or payment.

**Compression.** Textures are KTX2 (ETC1S, with mipmaps), geometry is Meshopt.
Each pack is baked twice from one scene: the lite variant differs only in
texture size and quality, so its geometry is byte-for-byte the desktop one and
every client builds the same collision as the server.

| | Desktop | Lite (phones, Low) |
| --- | --- | --- |
| Texture side | 1024 | 512 |
| Test room, 17 models and 5 surfaces | 15.3 MB | 6.1 MB |
| One person with three clips | 1.6 to 1.8 MB | 1.0 to 1.1 MB |
| **Budget for the hotel** | **35 MB** | **12 MB** |
| **Budget for all people** (8 characters) | **12 MB** | **7 MB** |

At 10 Mbit/s the desktop hotel and people take about 40 s, inside the 45 s a
round waits, and the lobby download below makes that wait rare. To hold the
hotel budget with about 45 kinds of model: small props get 512 textures on
desktop, quality 170, and no model over about 25,000 triangles.

**Storage: nothing binary in git.**

- Source files stay at their origin. `tools/realistic/sources.lock.json` pins
  each by address and SHA-256; a changed file stops the bake.
- Baked packs go in `packs/` (ignored by git and Docker's build context) and
  are published as assets of a GitHub release tagged `packs-<n>`. That tag does
  not match `v*`, so no image is published by it.
- A `Packs` workflow, started by hand, bakes on a GitHub runner and uploads
  the release, so no token is needed on anyone's computer.
- `packs.lock.json` in the repository names the release and its SHA-256. The
  Dockerfile downloads and checks it in the build stage; `npm run packs` does
  the same on a developer's computer, and `npm run packs:bake` bakes locally.
- In the image the packs are their own layer at `/app/packs`, so an update
  that leaves them alone does not download them again.

**Hunter models.** `packs/hunters/` holds the bodies of the hunter models that
need one: `police`, `gander` and `gorilla`, each with a `.lite.glb`, baked by
`npx tsx tools/realistic/bake-people.ts police gander gorilla`. The robot and the
knight are built in code on the shared skeleton. A file is fetched only when
somebody wears the model, and without it that hunter is drawn as a guard.
`tools/playtest-hunters.ts` shows them all in a real round.

**Loading.** `packs/index.json` lists every file with a hash of its content,
and the hash goes in the address (`/packs/hotel/map.glb?v=3fa9c1d2...`), so files
can be cached for a year like `/assets/`. An address with an old hash is not
found, and the client then reads the index again. A packed map starts downloading in the
lobby as soon as it is chosen, as imported maps do. The client takes the lite
variant on a touch device or on Low.

## Contract changes for `main`

1. `shared/types.ts`: `MapStyle` gains `'realistic'` (on this branch).
   `MapDef` gains `packed?: true` (ships with the game, not an upload) and
   `glbLiteUrl?: string`. `MapSummary` gains `style?: MapStyle` and
   `download?: { bytes: number; liteBytes: number }`.
2. `shared/maps/index.ts`: `summarise` sets `imported` to
   `map.glbUrl !== undefined && !map.packed`.
3. `shared/maps/glb.ts`: `readLook` accepts `'realistic'` (on this branch).
   `parseGlbMap` takes `packed?: boolean` and then refuses catalogue props.
4. `docs/ARCHITECTURE.md`, Map styles: add the realistic style, the packs
   folder and the `/packs/` route.
5. `docs/PARTS.md`: replace the "Everything is original" rule with: *Everything
   is original, except in the realistic style, which may use downloaded assets
   whose licence clearly allows redistribution. CC0 is preferred; anything else
   is asked about first. Each asset is pinned in
   `tools/realistic/sources.lock.json` and listed in `docs/ASSETS.md`. No
   downloaded or baked file is committed.* Add the parts below.
6. `package.json`: dev dependencies `sharp`, `ktx2-encoder` and
   `@gltf-transform/functions` (on this branch), scripts `packs` and
   `packs:bake`. None is needed at run time.
7. `.gitignore` and `.dockerignore`: `packs/` and `.asset-cache/`.
8. `Dockerfile`, `.github/workflows/packs.yml`, `vite.config.ts` (proxy
   `/packs` to the server in development): see Storage.
9. On this branch the baked files sit in `client/public/packs/` so the dev
   server can show them. The loading part moves them to `packs/`.

All of these are on `main`, and `UiState` in `client/contracts.ts` gained an optional `download`.

## Parts

Each owns the files listed and nothing else. Hard ones are marked.

| Part | Branch | Owns | Hard |
| --- | --- | --- | --- |
| Realistic renderer | `part/real-render` | `client/render/` except `glb.ts` and `people.ts` | yes |
| Realistic people | `part/real-people` | `client/render/people.ts`, `tools/realistic/bake-people.ts`, `people-page.ts`, `people.html`, `tests/people*.test.ts` | yes |
| Hotel: building | `part/hotel-shell` | `tools/realistic/hotel.ts`, `hotel_shell.ts`, `kit.ts`, `tests/map-hotel*.test.ts` | yes |
| Hotel: furnishing | `part/hotel-props` | `tools/realistic/hotel_props.ts`, `hotel_sets.ts` | no |
| Space station | `part/real-spacestation` | `tools/realistic/spacestation*.ts`, `tests/map-spacestation*.ts` | no |
| Packs and loading | `part/packs` | `tools/realistic/fetch.ts`, `ledger.ts`, `tools/packs.ts`, `server/maps/packs.ts`, the packed-map lines of `server/maps/store.ts`, `server/http/static.ts`, `client/game/maps.ts`, `docs/ASSETS.md` | no |
| Joining | `main` | the contract changes above, Dockerfile, workflow | no |

**Realistic renderer.** One probe suits one room; a hotel needs one per room
or zone, each surface lit by the nearest. Smooth the corner shading (it is
grainy close up) and keep it cheap. Soft shadows from the nearest lamps. A
realistic stamp for the hunter's first-person view. Glass in windows. Hold 60
frames a second on a mid-range phone on Low: measure, then cut. Must not
change a single pixel of poster or natural maps.

**Moving pictures.** A material in a baked map may carry `anim` in its extras,
and the renderer then moves its pictures (`findMoving` in
`client/render/world.ts`): `{ frames, fps }` steps down a sheet of that many
pictures stacked top to bottom, at most four a second; `{ scroll: [u, v] }`
slides the picture that many repeats a second. Players who ask their device
for less motion see them still. Hyperglow Arcade's screens and running lamps
use it (`tools/realistic/arcade_paint.ts`).

**Realistic people.** About eight characters: guests of both sexes for
undisguised props, security guards of both sexes for hunters. Clips shared
between characters instead of copied into each file. Jump and fall. The hunter
holds the stamp and aims it up and down with `pitch`; the head follows. Name
tag height. Sixteen on screen at once must stay fast. The female skeleton has
its own clips.

**Hotel: building.** A medium map by the rules in `docs/PARTS.md` (45 to 65 m,
several routes, stairs no steeper than 40 degrees, 16 prop and 8 hunter
spawns): lobby with front desk, lounge, dining room, bar, kitchen, corridors
and bedrooms over two floors, a staircase. Walls, floors, ceilings, doors and
windows from the kit; simple `COL_` shapes for all of it; lamps; the look.
Exports each room's box, kind and doorways for the furnishing part, which works
against that list from the start.

**Hotel: furnishing.** 90 to 160 props of at least 18 kinds, some optional,
every one a `PROP_` scan, laid out per kind of room, plus scenery that is not
a prop (chandeliers, pictures, mirrors). Stays inside the hotel's download
budget.

**Packs and loading.** The server reads `packs/index.json` at start, parses
each packed map as it would an import and lists it as built in. Serves
`/packs/` with long caching. The client picks the variant, starts the download
in the lobby and shows progress. `npm run packs`. Bots' playtest covers packed
maps. The map list shows the style and the download size.

## Not proven yet

- Nothing has run on a real phone. The phone picture is Chrome at a phone's
  size on this computer's graphics card.
- Bots and a full round on a realistic map: the import path is the tested one,
  but no round has been played on the room.
- The bake has only run on Windows. The workflow needs it on Linux.
- Rocketbox normal maps are used as they are; their green channel may need
  flipping. Hair is cut out, not blended.
