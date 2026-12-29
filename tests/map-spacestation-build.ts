/**
 * Builds Halcyon Station for its tests: the real structure in flat colours,
 * with a plain box the size of each thing in place of the thing itself,
 * compressed the way the baked file is and read by the game's own import code.
 */
import { buildNav } from '../server/game/bots.ts';
import { parseGlbMap } from '../shared/maps/glb.ts';
import { activeProps } from '../shared/maps/index.ts';
import { createCollisionWorld, type CollisionWorld } from '../shared/physics/index.ts';
import type { LoadedMap } from '../shared/types.ts';
import { Builder, compress, createIo } from '../tools/realistic/kit.ts';
import { planProps } from '../tools/realistic/spacestation_layout.ts';
import { type ItemKey, itemSize, nameOf } from '../tools/realistic/spacestation_props.ts';
import { material, type Stuff } from '../tools/realistic/spacestation_shapes.ts';
import { buildStation, planStation, type Station } from '../tools/realistic/spacestation_shell.ts';

export interface BuiltStation {
  station: Station;
  map: LoadedMap;
  warnings: string[];
  world: CollisionWorld;
  nav: ReturnType<typeof buildNav>;
}

let built: Promise<BuiltStation> | null = null;

export function stationForTests(): Promise<BuiltStation> {
  built ??= (async () => {
    const io = await createIo(), b = new Builder(io, 'Halcyon Station'), station = planStation();
    const made = new Map<Stuff, ReturnType<typeof material>>();
    const flat = (id: Stuff) => {
      if (!made.has(id)) made.set(id, material(b.doc, id));
      return made.get(id)!;
    };
    const first = new Map<string, ReturnType<Builder['box']>>(), copies = new Map<ItemKey, number>();
    for (const p of planProps(station)) {
      const n = copies.get(p.item) ?? 0, name = `PROP_${nameOf(p.item)}${p.optional ? '_OPT' : ''}`, [w, h, d] = itemSize(p.item);
      copies.set(p.item, n + 1);
      const model = first.get(p.item);
      let node;
      if (model) b.scene.addChild(node = b.doc.createNode(`${name}.${String(n).padStart(3, '0')}`).setMesh(model.getMesh()));
      else first.set(p.item, node = b.box(name, [-w / 2, 0, -d / 2], [w / 2, h, d / 2], flat('white'), 1));
      node.setTranslation(p.pos).setRotation([0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)]);
    }
    buildStation(b, station, flat);
    await b.finish();
    const { glb } = await compress(io, b.doc, null);
    const { map, warnings } = await parseGlbMap(glb, { id: 'spacestation', name: 'Halcyon Station', glbUrl: '/packs/spacestation/map.glb', checkAll: true, packed: true });
    const world = createCollisionWorld(map, activeProps(map.def, 1));
    return { station, map, warnings, world, nav: buildNav(world, map) };
  })();
  return built;
}
