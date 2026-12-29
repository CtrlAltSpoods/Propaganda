/**
 * Builds the Antarctic station for its tests: the real huts and snow with flat
 * colours in place of the scans, and a plain box the size of each prop,
 * compressed the way the baked file is, and read by the game's own import code.
 */
import { buildNav } from '../server/game/bots.ts';
import { activeProps } from '../shared/maps/index.ts';
import { parseGlbMap } from '../shared/maps/glb.ts';
import { createCollisionWorld, type CollisionWorld } from '../shared/physics/index.ts';
import type { LoadedMap } from '../shared/types.ts';
import { isProp, type Placement, planThings, STATION_ITEMS } from '../tools/realistic/antarctic_props.ts';
import { buildStation, flatMaterials, planStation, type Station } from '../tools/realistic/antarctic_shell.ts';
import { Builder, compress, createIo } from '../tools/realistic/kit.ts';

export interface BuiltStation {
  station: Station;
  things: Placement[];
  map: LoadedMap;
  warnings: string[];
  world: CollisionWorld;
  nav: ReturnType<typeof buildNav>;
}

let built: Promise<BuiltStation> | null = null;

export function stationForTests(): Promise<BuiltStation> {
  built ??= (async () => {
    const io = await createIo(), b = new Builder(io, 'Antarctic Station');
    const station = planStation(), things = planThings(station.rooms), material = flatMaterials(b);
    const first = new Map<string, ReturnType<Builder['box']>>(), copies = new Map<string, number>();
    for (const p of things.filter(isProp)) {
      const { name, size: [w, h, d] } = STATION_ITEMS[p.item], n = copies.get(name) ?? 0;
      copies.set(name, n + 1);
      const node = b.doc.createNode(`PROP_${name}${p.optional ? '_OPT' : ''}.${String(n).padStart(3, '0')}`);
      let shape = first.get(name);
      if (!shape) {
        shape = b.box('shape', [-w / 2, 0, -d / 2], [w / 2, h, d / 2], material('trim'), 1);
        b.scene.removeChild(shape);
        first.set(name, shape);
      }
      b.scene.addChild(node.setMesh(shape.getMesh()).setTranslation(p.pos).setRotation([0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)]));
    }
    for (const s of first.values()) s.dispose();
    buildStation(b, station, material);
    await b.finish();
    const { glb } = await compress(io, b.doc, null);
    const { map, warnings } = await parseGlbMap(glb, { id: 'antarctic', name: 'Antarctic Station', glbUrl: '/packs/antarctic/map.glb', checkAll: true, packed: true });
    const world = createCollisionWorld(map, activeProps(map.def, 1));
    return { station, things, map, warnings, world, nav: buildNav(world, map) };
  })();
  return built;
}
