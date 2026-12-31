/**
 * Prop Heist: finds the places for eggs on every map, over several layouts, and reports maps where there are too
 * few, where they are bunched up, or where one cannot be walked to and away from.
 *
 *   npx tsx tools/heist-spots.ts [map id] [layouts] [folder of imported maps]
 */
import { PERSON } from '../shared/constants.ts';
import { eggsOut } from '../shared/modes/heist.ts';
import { activeProps } from '../shared/maps/index.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import { createRng } from '../shared/rng.ts';
import { buildNav } from '../server/game/bots.ts';
import { eggSpots } from '../server/game/heist.ts';
import { createMapStore } from '../server/maps/store.ts';

const [only, layouts = '4', dir = 'data/maps'] = process.argv.slice(2);
const quiet = { info() {}, warn: console.warn, error: console.error };
const maps = await createMapStore({ dir, packsDir: 'packs', log: quiet });
const between = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
let bad = 0;

for (const { id } of maps.list()) {
  if (only && only !== 'all' && id !== only) continue;
  const map = (await maps.get(id))!;
  for (let seed = 1; seed <= Number(layouts); seed++) {
    const active = activeProps(map.def, seed);
    const world = createCollisionWorld(map, active);
    const nav = buildNav(world, map);
    const from = performance.now();
    let slowest = 0, spots: ReturnType<ReturnType<typeof eggSpots>['next']>['value'];
    for (const work = eggSpots(nav, map, active, createRng(seed)); ;) {
      const t = performance.now();
      const step = work.next();
      slowest = Math.max(slowest, performance.now() - t);
      if (step.done) { spots = step.value; break; }
    }
    const list = spots ?? [];
    const took = performance.now() - from;
    const lost = list.filter((s) => [...map.def.spawns.props, ...map.def.spawns.hunters].some((h) => {
      const there = nav.path(h.pos, s.pos), back = nav.path(s.pos, h.pos);
      return !there || !back || between(there.at(-1)!, s.pos) > 0.6;
    }));
    const tight = list.filter((s) => !world.fits([s.pos[0], s.pos[1] + 0.05, s.pos[2]], PERSON));
    const nearest = list.map((s) => Math.min(...list.filter((o) => o !== s).map((o) => between(o.pos, s.pos))));
    const bare = list.filter((s) => s.cover === 0).length;
    const few = list.length < eggsOut(12) + 2;
    if (few || lost.length) bad++;
    console.log(`${id.padEnd(16)} layout ${seed}: ${String(list.length).padStart(2)} places${few ? ' (TOO FEW)' : ''}, closest pair ${Math.min(...nearest).toFixed(1)} m, `
      + `${bare} without cover, ${lost.length} cut off, ${tight.length} tight, ${took.toFixed(0)} ms (slowest step ${slowest.toFixed(1)} ms)`);
    world.dispose();
  }
}
console.log(bad ? `\n${bad} layouts have a fault.` : '\nEvery layout has enough places, all of which can be walked to and away from.');
process.exitCode = bad ? 1 : 0;
