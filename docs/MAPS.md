# Making maps

Any `.glb` (glTF 2.0 Binary) file can be a map, realistic or not. It keeps its
own materials, textures, vertex colours and lamps. A plain model with no
preparation works; names on your objects give you control.

A Source engine .bsp map (Half-Life 2, Counter-Strike: Source, Garry's Mod
and games of that age) can be imported too. See [Source engine maps](#source-engine-maps).

Two examples to import and take apart:

    npx tsx tools/sample-map.ts

writes `sample-workshop.glb` (realistic, uses everything below) and
`sample-hills.glb` (stylised, no special names) into `test-output/`.

## The basics

- **One unit is one metre.** A player is 1.75 m tall; doorways should be at
  least 1.4 m wide and 2.3 m high, and ramps no steeper than 40 degrees.
- Y is up in the file. Blender's exporter does this for you.
- Everything must be inside the one file: no linked pictures.
- Between 30 and 80 m across plays best.

## Special names

Name objects (not their meshes) like this, **in capitals**. Copies ending in
`.001`, `.002` and so on are fine. Anything inside such an object belongs to it.

| Name | Meaning |
| --- | --- |
| `PROP_Chair` | An object props can disguise as and hunters can shoot. Copies of the same model with the same name count as one kind. |
| `PROP_Chair_OPT` | The same, but left out of some rounds so the layout varies. A custom property `optional` set to true does it too. |
| `PROP_barrel` on an empty | Puts the game's own barrel there. Any id in `shared/props/catalog.ts` works. |
| `SPAWN_PROP` | Empty where a prop player starts. Use 8 to 16. |
| `SPAWN_HUNTER` | Empty where a hunter starts. Use 4 to 8. |
| `COL_Anything` | Invisible, solid. **If a map has any, only these are solid.** |
| `NOCOL_Anything` | Visible, not solid: leaves, cables, distant hills. |

Which way things face: a prop's front is +Z in the file, which is -Y in Blender
(the side seen in Blender's front view). A player starts looking along the
marker's green Y arrow in Blender (-Z in the file). Markers drop to the floor below them.

Props stand upright and collide as a box around the model, so chair-sized to
wardrobe-sized objects work best. Join a prop's pieces, or put them inside one object.

## What is filled in for you

| Missing | What happens |
| --- | --- |
| `COL_` | All visible scenery except `NOCOL_` is solid. |
| `SPAWN_` | Starting places are chosen on the largest open floor. |
| `PROP_` | The game's own props are scattered on that floor. Your own hide players far better, above all in a realistic map. |

The import tells you when it did any of this.

## Choosing props in the game

You need no special names to choose props. After an import, press **Choose its
props**, or later **Edit props** on the map's card. Only the player who imported
the map can. The editor shows a picture of every object; point at one to turn it.
Tick what players can disguise themselves as, then press Save props.

- Copies of one model are one entry: they share a mesh, or have the same name
  (`Crate.001`, `Crate.002`) and shape.
- An object without a mesh counts as one entry when its pieces carry its name,
  such as `Chair` holding `Chair_seat` and `Chair_legs`.
- Ticking an object takes it out of the scenery, with everything inside it. If
  the map has a `COL_` mesh around it, that stays, so leave props out of `COL_`.
- Unticking a `PROP_` object leaves it in the map as solid scenery. Unticking an
  empty that stands for one of the game's own props removes it.
- With nothing ticked, the game scatters its own furniture.
- Things over 8 m, characters with skeletons, and objects drawn many times by
  one instanced node cannot be ticked.

A change counts from the next round. Rounds being played keep their props.

## Detailed and realistic maps

- Add a few simple `COL_` boxes and planes for floors and walls. Players then
  move smoothly, and detailed scenery does not count towards the collision limit.
- Use KTX2 textures if you can. They take a quarter of the graphics memory or less.
- 2048-pixel textures are enough for nearly everything.
- Reuse models: copies that share a mesh cost far less than separate ones.
- The 16 brightest lamps are drawn. A sun light sets the map's sun.
- Lighting baked into the textures works well. Use unlit materials for it.

## Limits

| | |
| --- | --- |
| File | 200 MB |
| Objects | 20,000 |
| Visible triangles, counting copies | 5 million |
| Solid triangles | 1.5 million |
| Textures | 512, up to 8192 pixels a side |
| Size of the solid part | 1000 m |
| Props | 2000, of 400 kinds |

The server also keeps at most 20 maps for each player and 200 maps or 20 GB in
all (`STORE_LIMITS` in `server/maps/store.ts`).

PNG, JPEG, WebP, AVIF and KTX2 pictures work, and so do Draco and Meshopt
compression. Animations do not play, and characters with skeletons stand still
and are not solid.

## Changing the look

Give the **scene** custom properties. In Blender: Scene properties, Custom
Properties, and tick Include > Custom Properties when exporting.

- `tagline` and `description`: text shown in the map list.
- `suggestedPlayers`: for example `[4, 12]`.
- `suggestedHunt`: seconds to hunt, from 60 to 600, for a map where the usual
  210 is too short or too long. The host can still change it.
- `weather`: rain or snow, for example `{ "kind": "snow", "amount": 0.8, "wind": [12, 3] }`.
  `kind` is `rain` or `snow`; `amount` runs from 0 to 1, a downpour or a
  blizzard; `wind` is optional, metres per second along x and z, at most 30.
  It falls only where no solid shape is overhead, so give every roof and
  awning a `COL_` shape or leave it solid. Rain can be heard, and wind too.
- `look`: an object, or the same thing as JSON text. Every field is optional:

```json
{
  "style": "natural",
  "exposure": 1,
  "skyTop": "#4f86c6",
  "skyHorizon": "#dbe6ee",
  "fog": "#dbe6ee",
  "fogNear": 60,
  "fogFar": 400,
  "sunColor": "#fff4e0",
  "sunIntensity": 3,
  "sunDir": [0.45, 1, 0.35],
  "ambientSky": "#cfe0f2",
  "ambientGround": "#7d766a",
  "ambientIntensity": 1
}
```

`"style": "poster"` gives a map the game's own retro print look instead.
`sunDir` points towards the sun.

## Source engine maps

Upload the `.bsp` as it is. The server turns it into a GLB once and keeps only
that, so everything above and below applies to it afterwards, including
choosing props in the game.

A BSP holds the map's walls, floors and baked lighting, and where things stand.
It does not hold the game's textures or models, and the game neither bundles
nor downloads them. So:

| In the BSP | In the game |
| --- | --- |
| Brushes and displacements | The map's own shapes, each surface in its texture's average colour, lit by the map's own lightmaps |
| `prop_physics` and similar | The game's own furniture, picked by the model's name (`oildrum001` becomes an oil drum), standing on the floor below. Unknown names get something plain |
| `prop_static`, `prop_dynamic` | The same, but only where the name is recognised and the floor is close |
| `func_physbox`, `func_pushable` | Props with their own shape |
| `func_brush`, `func_breakable` and other visible brush entities | Solid scenery, each its own object, so it can be ticked as a prop |
| `func_door`, `func_door_rotating` | Left out, so doorways stay open |
| Player clip brushes | Invisible walls, as in the original |
| Terrorist, rebel and red spawns | Where props start |
| Counter-terrorist, combine and blue spawns | Where hunters start |
| `info_player_start` and `info_player_deathmatch` | Where props start, if the map has no teams |
| `light_environment` | The sun |
| Sky, triggers, tool textures, the miniature 3D skybox | Left out |

One Source unit is 1/72 of the player's height, about 2.4 cm, so rooms and
doorways feel the size they did. Ladders do not work, and water is only drawn.

BSP versions 19 to 21 are read, with or without LZMA compression. A compressed
map may unpack to at most 256 MB in all.

    npx tsx tools/sample-bsp.ts

writes `sample-hall.bsp` into `test-output/`. It is laid out here from scratch
and holds no game content.

## Exporting from Blender

1. Apply scale to your objects (Ctrl+A, Scale).
2. File > Export > glTF 2.0, format **glTF Binary (.glb)**.
3. Tick Include > Custom Properties, and Include > Punctual Lights if you want your lamps.
4. Tick Mesh > Apply Modifiers.

## If an import is refused

The message says what to change. The usual ones:

- *Only 0.4 m across* or *1500 m across*: the units are wrong. Scale the map.
- *Players would collide with ... triangles*: add `COL_` meshes.
- *Refers to separate files*: export as `.glb`, not `.gltf`.
- *This BSP is version ...*: see [Source engine maps](#source-engine-maps).

## How it works

The server checks the whole file before decoding any of it
(`shared/maps/glb-file.ts`), in a separate thread with a time limit, so a bad
upload cannot stall a game. Each player's browser then reads the same file with
the same code (`shared/maps/glb.ts`), so both sides build identical collision.
Avoid `Math.sin` and similar in that code where a result reaches a position:
browsers differ in the last digit. `client/render/glb.ts` loads what is seen.

The uploader's choices are saved in the map's `.json` file as two lists of node
numbers, `{ "on": [], "off": [] }`, holding only what differs from the file.
`shared/maps/glb-assets.ts` lists the assets and carries the choices out by
renaming nodes before anything else reads them, so nothing after it needs to
know. Each round tells its players which choices to use.

A BSP is converted by `server/maps/bsp.ts` in the same thread as the checks,
before them, and the result goes through every check a GLB upload gets. The
conversion happens once: node numbers in the stored GLB identify the assets, so
it is never made again. `server/maps/bsp-file.ts` checks the BSP's own tables,
and `server/maps/bsp-lzma.ts` unpacks compressed ones, checking each size
against the limits before it allocates.
