/**
 * Builds the hospital for its tests: the real building with flat colours in
 * place of the scans and plain boxes the size of the props, compressed the way the baked
 * file is, and read by the game's own import code.
 */
import { buildNav } from '../server/game/bots.ts';
import { parseGlbMap } from '../shared/maps/glb.ts';
import { activeProps } from '../shared/maps/index.ts';
import { createCollisionWorld, type CollisionWorld } from '../shared/physics/index.ts';
import type { LoadedMap } from '../shared/types.ts';
import { boxHospital } from '../tools/realistic/hospital_props.ts';
import { buildHospital, flatMaterials, type Hospital, planHospital } from '../tools/realistic/hospital_shell.ts';
import { Builder, compress, createIo } from '../tools/realistic/kit.ts';

export interface BuiltHospital {
  hospital: Hospital;
  bytes: Uint8Array;
  map: LoadedMap;
  warnings: string[];
  world: CollisionWorld;
  nav: ReturnType<typeof buildNav>;
}

let built: Promise<BuiltHospital> | null = null;

export function hospitalForTests(): Promise<BuiltHospital> {
  built ??= (async () => {
    const io = await createIo();
    const b = new Builder(io, 'Hospital');
    const hospital = planHospital();
    const material = flatMaterials(b);
    boxHospital(b, hospital, material('planks'));
    buildHospital(b, hospital, material);
    await b.finish();
    const { glb: bytes } = await compress(io, b.doc, null);
    const { map, warnings } = await parseGlbMap(bytes, { id: 'hospital', name: 'Hospital', glbUrl: '/packs/hospital/map.glb', checkAll: true, packed: true });
    const world = createCollisionWorld(map, activeProps(map.def, 1));
    return { hospital, bytes, map, warnings, world, nav: buildNav(world, map) };
  })();
  return built;
}
