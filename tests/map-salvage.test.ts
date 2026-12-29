// The Breaker's Yard as the game reads it: built with flat colours, compressed the way the baked file is.
import { describe, expect, it } from 'vitest';
import { buildNav } from '../server/game/bots.ts';
import { moveParams, PERSON } from '../shared/constants.ts';
import { parseGlbMap } from '../shared/maps/glb.ts';
import { activeProps } from '../shared/maps/index.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import type { MoveState, PropDef, Vec3 } from '../shared/types.ts';
import { Builder, compress, createIo } from '../tools/realistic/kit.ts';
import { boxOf, planProps, YARD_ITEMS, yardTriangles } from '../tools/realistic/salvage_props.ts';
import { buildYard, flatMaterials, STARTS, TITLE } from '../tools/realistic/salvage_yard.ts';
import { solidOf } from './map-hotel-build.ts';
import { walk } from './map-print-works-walk.ts';

const props = planProps();
const built = (async () => {
  const io = await createIo(), b = new Builder(io, TITLE), yard = buildYard(b, flatMaterials(b));
  yard.flush();
  // A plain box the size of the real thing stands in for each prop.
  for (const p of props) {
    const [w, h, d] = YARD_ITEMS[p.item].size;
    b.box(`PROP_${YARD_ITEMS[p.item].name}${p.optional ? '_OPT' : ''}.${props.indexOf(p)}`, [-w / 2, 0, -d / 2], [w / 2, h, d / 2], b.plain('stand_in', [0.5, 0.5, 0.5]))
      .setTranslation(p.pos).setRotation([0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)]);
  }
  await b.finish();
  const { glb } = await compress(io, b.doc, null);
  const { map, warnings } = await parseGlbMap(glb, { id: 'salvage', name: TITLE, glbUrl: '/packs/salvage/map.glb', checkAll: true, packed: true });
  const world = createCollisionWorld(map, activeProps(map.def, 1));
  return { yard, map, warnings, world, nav: buildNav(world, map) };
})();

const small: PropDef = { id: 'can', name: 'Can', size: [0.35, 0.46, 0.17], parts: [] };
const GATE = STARTS.hunters[1]!.pos;

/** Places people should be able to get to, by name. */
const PLACES: Record<string, Vec3> = {
  'after hold': [-8.5, 0.2, 2], 'after second deck': [-10.5, 2.8, -3], 'engine room': [-15.2, 0.2, 2.6], 'fore hold': [6, 0.2, 0], 'fore second deck': [2.9, 2.8, 2.6],
  locker: [14.2, 0.2, 0], forepeak: [14.2, 2.8, 0], 'fore deck': [9.5, 5.4, 0.6], forecastle: [14.4, 6.6, 2.4], 'after deck': [-5, 5.4, 0], stern: [-21.8, 5.4, 2.4], 'head of the engine room stairs': [-19.8, 5.4, -4.4], cabins: [-18.4, 5.4, 1.6],
  bridge: [-15.4, 8, 0.2], 'bridge terrace': [-19.5, 8, 4.2], 'first box': [3, 2.59, -11.6], 'top box': [11.4, 5.18, -11.6], 'inside the first box': [4, 0.14, -11.4], 'inside the tunnel': [11, 0.14, -17],
  workshop: [17, 0.02, 19], 'recovered goods': [7, 0.02, 18], loft: [10, 3, 15], 'loft office': [6.6, 3, 21.4], 'site office': [25, 0.16, 8.9], 'buoy store': [-10.4, 0.02, -22],
  slice: [-17, 0.2, 17], 'behind the workshop': [27.4, 0, 17], 'foot of the slip': [-28, -0.857, 0], 'under the stern': [-20, 0, 3],
};

describe("Breaker's Yard", () => {
  it('is accepted as a packed realistic map', async () => {
    const { map, warnings } = await built;
    expect(warnings.filter((w) => !/16 brightest lamps/.test(w))).toEqual([]);
    expect(map.def.look.style).toBe('realistic');
    expect(map.def.spawns.props).toHaveLength(16);
    expect(map.def.spawns.hunters).toHaveLength(8);
    const { min, max } = map.def.bounds;
    expect(max[0] - min[0]).toBeLessThan(66);
    expect(max[2] - min[2]).toBeLessThan(60);
  });

  it('has 120 to 160 props of many kinds, some of them left out of each round, and a phone budget for every one', () => {
    expect(props.length).toBeGreaterThanOrEqual(120);
    expect(props.length).toBeLessThanOrEqual(160);
    expect(new Set(props.map((p) => p.item)).size).toBeGreaterThanOrEqual(40);
    expect(props.filter((p) => p.optional).length).toBeGreaterThanOrEqual(12);
    for (const p of props) expect(yardTriangles(YARD_ITEMS[p.item].name), p.item).toBeLessThanOrEqual(5000);
  });

  it('puts no prop inside a wall or another prop', async () => {
    const { yard } = await built, clash: string[] = [];
    const meet = (a: { min: Vec3; max: Vec3 }, b: { min: Vec3; max: Vec3 }, slack: number) => [0, 1, 2].every((i) => a.min[i]! < b.max[i]! - slack && b.min[i]! < a.max[i]! - slack);
    props.forEach((p, i) => {
      const box = boxOf(p);
      if (yard.solids.some((s) => meet(box, s, 0.03))) clash.push(`${p.item} at ${p.pos} in a wall`);
      props.slice(i + 1).forEach((q) => { if (meet(box, boxOf(q), 0.02)) clash.push(`${p.item} at ${p.pos} in ${q.item}`); });
    });
    expect(clash).toEqual([]);
  });

  it('has stairs no steeper than 40 degrees', async () => {
    const { yard } = await built;
    expect(yard.flights.length).toBeGreaterThanOrEqual(10);
    for (const f of yard.flights) expect((Math.atan2(f.rise, f.run) * 180) / Math.PI, f.name).toBeLessThanOrEqual(40);
  });

  it('keeps its zones within what the renderer can light, each lit from a clear spot', async () => {
    const { yard } = await built;
    expect(yard.zones.length).toBeLessThanOrEqual(32);
    const inside = yard.zones.filter((z) => { const c = z.min.map((v, i) => (v + z.max[i]!) / 2); return yard.solids.some((s) => c.every((v, i) => v > s.min[i]! && v < s.max[i]!)); });
    expect(inside.map((z) => z.id)).toEqual([]);
  });

  it('lets a person stand at every starting place', async () => {
    const { map, world } = await built;
    [...map.def.spawns.props, ...map.def.spawns.hunters].forEach((s, i) => {
      expect(s.pos[1]).toBeCloseTo([...STARTS.props, ...STARTS.hunters][i]!.pos[1], 1);
      expect(world.fits(s.pos, PERSON), `start ${i}`).toBe(true);
    });
  });

  it('gives bots a way from the gate to every place and starting point, and back', async () => {
    const { map, nav } = await built;
    const places: [string, Vec3][] = [...Object.entries(PLACES), ...map.def.spawns.props.map((s, i): [string, Vec3] => [`start ${i}`, s.pos])];
    const reaches = (from: Vec3, to: Vec3) => { const end = nav.path(from, to)?.at(-1); return !!end && Math.hypot(end[0] - to[0], end[2] - to[2]) < 1 && Math.abs(end[1] - to[1]) < 0.6; };
    expect(places.filter(([, p]) => !reaches(GATE, p)).map(([n]) => n)).toEqual([]);
    expect(places.filter(([, p]) => !reaches(p, GATE)).map(([n]) => n)).toEqual([]);
  });

  it.each([['a person', null], ['a small prop', small]] as const)('%s can walk to every place', async (_name, prop) => {
    const { nav, world } = await built, lost: string[] = [];
    for (const [name, to] of Object.entries(PLACES)) {
      const path = nav.path(GATE, to) ?? [], params = moveParams(prop ? 'prop' : 'hunter', prop, false);
      const state: MoveState = { pos: [...GATE], vel: [0, 0, 0], grounded: false };
      let next = 0, held = 0;
      for (let step = 0; step < 90 * 60 && next < path.length; step++) {
        const t = path[next]!, dx = t[0] - state.pos[0], dz = t[2] - state.pos[2];
        if (Math.hypot(dx, dz) < 0.3) { next++; continue; }
        // The bots' routes may hop over something low, so a walker that is held up jumps.
        const [x, , z] = state.pos;
        world.step(state, { seq: step, mx: 0, mz: 1, yaw: Math.atan2(-dx, -dz), pitch: 0, buttons: held > 30 && held % 60 < 35 ? 1 : 0 }, params);
        held = Math.hypot(state.pos[0] - x, state.pos[2] - z) < 0.015 ? held + 1 : 0;
      }
      if (next < path.length || !path.length || Math.abs(state.pos[1] - to[1]) > 0.7) lost.push(`${name}: stopped at ${state.pos.map((v) => v.toFixed(1))}`);
    }
    expect(lost).toEqual([]);
  }, 60_000);

  it('has nowhere a person can get stuck', async () => {
    const { map } = await built;
    const w = walk(map.def, solidOf(map), PERSON, GATE, 0.25);
    expect(w.walked.size).toBeGreaterThan(20_000);
    expect([...new Set(w.trapped.map((p) => p.map((v) => Math.round(v)).join(', ')))]).toEqual([]);
  }, 120_000);
});