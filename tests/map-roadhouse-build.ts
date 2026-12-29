/**
 * Builds the Roadhouse for its tests: the real plan with flat colours in place
 * of the scans, and a plain box of the right size for every prop, read by the
 * game's own import code. Nothing is downloaded.
 */
import { buildNav } from '../server/game/bots.ts';
import { parseGlbMap } from '../shared/maps/glb.ts';
import { activeProps } from '../shared/maps/index.ts';
import { createCollisionWorld, type CollisionWorld } from '../shared/physics/index.ts';
import type { LoadedMap } from '../shared/types.ts';
import { Builder, compress, createIo } from '../tools/realistic/kit.ts';
import { buildRoadhouse, flatMaterials, TITLE } from '../tools/realistic/roadhouse.ts';
import { planRoadhouse, type Roadhouse } from '../tools/realistic/roadhouse_plan.ts';
import { ITEMS, planProps, scenerySolids } from '../tools/realistic/roadhouse_props.ts';

export interface Built { plan: Roadhouse; map: LoadedMap; warnings: string[]; world: CollisionWorld; nav: ReturnType<typeof buildNav> }

let built: Promise<Built> | null = null;

export function roadhouseForTests(): Promise<Built> {
  built ??= (async () => {
    const io = await createIo(), b = new Builder(io, TITLE), plan = planRoadhouse(), material = flatMaterials(b);
    scenerySolids(plan);
    // Copies of one box are one kind of prop.
    const first = new Map<string, ReturnType<Builder['box']>>();
    planProps().forEach((p, i) => {
      const { name, size: [w, h, d] } = ITEMS[p.item], label = `PROP_${name}${p.optional ? '_OPT' : ''}.${String(i).padStart(3, '0')}`, known = first.get(name);
      const node = known ? b.doc.createNode(label).setMesh(known.getMesh()) : b.box(label, [-w / 2, 0, -d / 2], [w / 2, h, d / 2], material('timber'));
      if (known) b.scene.addChild(node);
      else first.set(name, node);
      node.setTranslation(p.pos).setRotation([0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)]);
    });
    buildRoadhouse(b, plan, material);
    await b.finish();
    const { glb } = await compress(io, b.doc, null);
    const { map, warnings } = await parseGlbMap(glb, { id: 'roadhouse', name: TITLE, glbUrl: '/packs/roadhouse/map.glb', checkAll: true, packed: true });
    const world = createCollisionWorld(map, activeProps(map.def, 1));
    return { plan, map, warnings, world, nav: buildNav(world, map) };
  })();
  return built;
}
