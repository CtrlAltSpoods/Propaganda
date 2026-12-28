# Making maps

Any `.glb` (glTF 2.0 Binary) file can be a map, realistic or not. It keeps its
own materials, textures, vertex colours and lamps. A plain model with no
preparation works; names on your objects give you control.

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
