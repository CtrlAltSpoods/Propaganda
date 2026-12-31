/**
 * Builds the Wild West town for its tests: the real buildings and train with
 * plain colours in place of the scans and a block for every scanned prop,
 * compressed the way the baked file is, and read by the game's own import code.
 * Needs no downloads.
 */
import { buildNav } from '../server/game/bots.ts';
import { parseGlbMap } from '../shared/maps/glb.ts';
import { activeProps } from '../shared/maps/index.ts';
import { createCollisionWorld, type CollisionWorld } from '../shared/physics/index.ts';
import type { LoadedMap } from '../shared/types.ts';
import { compress, createIo } from '../tools/realistic/kit.ts';
import { type Built, buildWildwest, TITLE } from '../tools/realistic/wildwest.ts';

export interface Town {
  built: Built;
  map: LoadedMap;
  warnings: string[];
  world: CollisionWorld;
  nav: ReturnType<typeof buildNav>;
}

let made: Promise<Town> | null = null;

export function townForTests(): Promise<Town> {
  made ??= (async () => {
    const io = await createIo(), built = await buildWildwest(io, false);
    const { glb } = await compress(io, built.doc, null);
    const { map, warnings } = await parseGlbMap(glb, { id: 'wildwest', name: TITLE, glbUrl: '/packs/wildwest/map.glb', checkAll: true, packed: true });
    const world = createCollisionWorld(map, activeProps(map.def, 1));
    return { built, map, warnings, world, nav: buildNav(world, map) };
  })();
  return made;
}
