/**
 * Builds the castle for its tests: the real building with flat colours in
 * place of the scans and plain boxes the size of the props, compressed the way the baked
 * file is, and read by the game's own import code.
 */
import { buildNav } from '../server/game/bots.ts';
import { parseGlbMap } from '../shared/maps/glb.ts';
import { activeProps } from '../shared/maps/index.ts';
import { createCollisionWorld, type CollisionWorld } from '../shared/physics/index.ts';
import type { LoadedMap } from '../shared/types.ts';
import { boxCastle } from '../tools/realistic/castle_props.ts';
import { buildCastle, type Castle, flatMaterials, planCastle } from '../tools/realistic/castle_shell.ts';
import { Builder, compress, createIo } from '../tools/realistic/kit.ts';

export interface BuiltCastle {
  castle: Castle;
  bytes: Uint8Array;
  map: LoadedMap;
  warnings: string[];
  world: CollisionWorld;
  nav: ReturnType<typeof buildNav>;
}

let built: Promise<BuiltCastle> | null = null;

export function castleForTests(): Promise<BuiltCastle> {
  built ??= (async () => {
    const io = await createIo();
    const b = new Builder(io, 'Castle');
    const castle = planCastle();
    const material = flatMaterials(b);
    boxCastle(b, castle, material('planks'));
    buildCastle(b, castle, material);
    await b.finish();
    const { glb: bytes } = await compress(io, b.doc, null);
    const { map, warnings } = await parseGlbMap(bytes, { id: 'castle', name: 'Castle', glbUrl: '/packs/castle/map.glb', checkAll: true, packed: true });
    const world = createCollisionWorld(map, activeProps(map.def, 1));
    return { castle, bytes, map, warnings, world, nav: buildNav(world, map) };
  })();
  return built;
}
