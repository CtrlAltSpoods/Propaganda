/**
 * Builds the abandoned theme park for its tests: the real rides, stalls and
 * plants with plain colours in place of the scans and a block for every
 * scanned prop, compressed the way the baked file is, and read by the game's
 * own import code. Needs no downloads.
 */
import { buildNav } from '../server/game/bots.ts';
import { parseGlbMap } from '../shared/maps/glb.ts';
import { activeProps } from '../shared/maps/index.ts';
import { createCollisionWorld, type CollisionWorld } from '../shared/physics/index.ts';
import type { LoadedMap } from '../shared/types.ts';
import { compress } from '../tools/realistic/kit.ts';
import { type Built, buildThemepark, parkIo } from '../tools/realistic/themepark.ts';

export interface Park {
  built: Built;
  map: LoadedMap;
  warnings: string[];
  world: CollisionWorld;
  nav: ReturnType<typeof buildNav>;
}

let made: Promise<Park> | null = null;

export function parkForTests(): Promise<Park> {
  made ??= (async () => {
    const io = await parkIo(), built = await buildThemepark(io, false);
    const { glb } = await compress(io, built.doc, null);
    const { map, warnings } = await parseGlbMap(glb, { id: 'themepark', name: 'Everjoy Park', glbUrl: '/packs/themepark/map.glb', checkAll: true, packed: true });
    const world = createCollisionWorld(map, activeProps(map.def, 1));
    return { built, map, warnings, world, nav: buildNav(world, map) };
  })();
  return made;
}
