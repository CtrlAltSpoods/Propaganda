// The Sunken Tomb: its plan, what stands in it, and how it walks.
import { describe, expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import type { MoveState, Vec3 } from '../shared/types.ts';
import { DEEP, EDGE, floorAt, planTomb } from '../tools/realistic/tomb_plan.ts';
import { ITEMS, liteTriangles, type Placement, planProps, scenerySolids } from '../tools/realistic/tomb_props.ts';
import { solidOf, stroll } from './map-hotel-build.ts';
import { firstHit, walk } from './map-print-works-walk.ts';
import { tombForTests } from './map-tomb-build.ts';

const plan = planTomb(), props = planProps();
scenerySolids(plan);
const label = (p: Placement) => `${p.item} at ${p.pos.map((v) => v.toFixed(2)).join(', ')}`;

type Corner = readonly [number, number];
/** The outline of a prop on the ground, a little inside its box: scans are rarely as full as that. */
const outline = (p: Placement, inset = 0.03): Corner[] => {
  const [w, , d] = ITEMS[p.item].size, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => {
    const a = i * (w / 2 - inset), b = j * (d / 2 - inset);
    return [p.pos[0] + a * c + b * s, p.pos[2] - a * s + b * c] as const;
  });
};
const rect = (min: readonly number[], max: readonly number[]): Corner[] => [[min[0]!, min[2]!], [max[0]!, min[2]!], [max[0]!, max[2]!], [min[0]!, max[2]!]];
/** Whether two convex outlines overlap: no side of either parts them. */
function overlap(a: Corner[], b: Corner[]): boolean {
  for (const shape of [a, b]) {
    for (let i = 0; i < shape.length; i++) {
      const p = shape[i]!, q = shape[(i + 1) % shape.length]!, nx = q[1] - p[1], nz = p[0] - q[0];
      const span = (s: Corner[]) => s.map(([x, z]) => x * nx + z * nz);
      const [u, v] = [span(a), span(b)];
      if (Math.max(...u) <= Math.min(...v) + 1e-9 || Math.max(...v) <= Math.min(...u) + 1e-9) return false;
    }
  }
  return true;
}
const top = (p: Placement) => p.pos[1] + ITEMS[p.item].size[1];
const heights = (p: Placement, y0: number, y1: number) => p.pos[1] + 0.03 < y1 && top(p) - 0.03 > y0;

describe('Tomb plan', () => {
  it('is a medium map with doorways a sofa can use', () => {
    expect(EDGE.x * 2).toBeLessThanOrEqual(65);
    expect(EDGE.south + 14).toBeGreaterThanOrEqual(37);
    expect(plan.doorways.length).toBeGreaterThanOrEqual(18);
    expect(plan.doorways.filter((d) => d.width < 1.4 || d.height < 2.3)).toEqual([]);
  });

  it('has 16 prop and 8 hunter starting places, well apart', () => {
    expect(plan.spawns.props).toHaveLength(16);
    expect(plan.spawns.hunters).toHaveLength(8);
    const all = [...plan.spawns.props, ...plan.spawns.hunters];
    for (const a of all) for (const b of all) if (a !== b) expect(Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2])).toBeGreaterThan(1.5);
  });

  it('gives each place its own light, within what the renderer allows', () => {
    expect(plan.zones.length).toBeLessThanOrEqual(32);
    const clash: string[] = [];
    for (const a of plan.zones) for (const b of plan.zones) {
      if (a.id < b.id && [0, 1, 2].every((i) => a.min[i]! < b.max[i]! - 1e-6 && b.min[i]! < a.max[i]! - 1e-6)) clash.push(`${a.id} and ${b.id}`);
    }
    expect(clash).toEqual([]);
    const power = plan.lamps.map((l) => l.candela);
    expect(power).toEqual([...power].sort((a, b) => b - a));
  });
});

describe('Tomb props', () => {
  it('has enough props and kinds to hide among, small and large', () => {
    expect(props.length).toBeGreaterThanOrEqual(120);
    expect(props.length).toBeLessThanOrEqual(160);
    expect(new Set(props.map((p) => p.item)).size).toBeGreaterThanOrEqual(35);
    const optional = props.filter((p) => p.optional).length;
    expect(optional).toBeGreaterThanOrEqual(8);
    const volume = props.map((p) => ITEMS[p.item].size.reduce((n, v) => n * v, 1));
    expect(volume.filter((v) => v < 0.08).length).toBeGreaterThanOrEqual(25);
    expect(volume.filter((v) => v > 0.6).length).toBeGreaterThanOrEqual(15);
    for (const item of Object.values(ITEMS)) expect(liteTriangles(item.name), item.name).toBeLessThanOrEqual(7000);
  });

  it('keeps props apart from each other', () => {
    const problems: string[] = [];
    props.forEach((p, i) => {
      for (const q of props.slice(0, i)) if (heights(p, q.pos[1], top(q)) && overlap(outline(p), outline(q))) problems.push(`${label(p)} touches ${label(q)}`);
    });
    expect(problems).toEqual([]);
  });

  it('keeps props out of walls, cars and rocks', () => {
    const problems: string[] = [];
    for (const p of props) {
      for (const s of plan.solids) if (heights(p, s.min[1], s.max[1]) && overlap(outline(p), rect(s.min, s.max))) problems.push(`${label(p)} is in ${s.min.map((v) => v.toFixed(1))} to ${s.max.map((v) => v.toFixed(1))}`);
      for (const w of plan.solidWedges) {
        const ys = [...w.bottom, ...w.top].map((v) => v[1]);
        // Roofs and stairs slope, so only what stands on the ground counts here.
        if (Math.min(...ys) > 1.4 || Math.max(...ys) > 2.8) continue;
        if (heights(p, Math.min(...ys), Math.max(...ys)) && overlap(outline(p), w.bottom.map((v) => [v[0], v[2]] as const))) problems.push(`${label(p)} is in the solid by ${w.bottom[0]!.map((v) => v.toFixed(1))}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('stands every prop on the ground or on something that is always there', () => {
    const problems: string[] = [];
    for (const p of props) {
      if (p.pos[1] === DEEP || Math.abs(p.pos[1] - floorAt(p.pos[0], p.pos[2])) < 0.011) continue;
      const on = [
        ...plan.columns.filter((c) => Math.hypot(c.x - p.pos[0], c.z - p.pos[2]) < 0.1).map((c) => c.y1),
        ...plan.solids.filter((s) => p.pos[0] > s.min[0] && p.pos[0] < s.max[0] && p.pos[2] > s.min[2] && p.pos[2] < s.max[2]).map((s) => s.max[1]),
        ...props.filter((q) => q !== p && !q.optional && overlap(outline(q), outline(p))).map(top),
      ];
      if (!on.some((y) => Math.abs(y - p.pos[1]) < 0.02)) problems.push(`${label(p)} floats; under it: ${on.map((v) => v.toFixed(2))}`);
    }
    expect(problems).toEqual([]);
  });

  it('leaves doorways and starting places free', () => {
    const problems: string[] = [];
    for (const p of props) {
      for (const d of plan.doorways) {
        const [x, y, z] = d.pos;
        const box = d.alongX ? rect([x - d.width / 2 + 0.2, 0, z - 0.8], [x + d.width / 2 - 0.2, 0, z + 0.8]) : rect([x - 0.8, 0, z - d.width / 2 + 0.2], [x + 0.8, 0, z + d.width / 2 - 0.2]);
        if (heights(p, y, y + 2) && overlap(outline(p), box)) problems.push(`${label(p)} blocks ${d.name}`);
      }
      for (const s of [...plan.spawns.props, ...plan.spawns.hunters]) {
        if (heights(p, s.pos[1], s.pos[1] + 1.8) && overlap(outline(p), rect([s.pos[0] - 0.4, 0, s.pos[2] - 0.4], [s.pos[0] + 0.4, 0, s.pos[2] + 0.4]))) problems.push(`${label(p)} is on the start at ${s.at}`);
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('Tomb as the game reads it', () => {
  it('is accepted as a packed realistic map, with tight bounds and only its own props', async () => {
    const { map, warnings } = await tombForTests();
    expect(warnings.filter((w) => !/16 brightest lamps/.test(w))).toEqual([]);
    expect(map.def.look.style).toBe('realistic');
    expect(map.def.props).toHaveLength(props.length);
    expect(map.def.customProps).toHaveLength(new Set(props.map((p) => p.item)).size);
    const { min, max } = map.def.bounds;
    expect(max[0] - min[0]).toBeLessThan(66);
    expect(max[2] - min[2]).toBeLessThan(56);
  });

  it('lets bots walk from the track to every start, room and corner', async () => {
    const { map, world, nav } = await tombForTests();
    const from = map.def.spawns.hunters[0]!.pos;
    for (const s of [...map.def.spawns.props, ...map.def.spawns.hunters]) expect(world.fits(s.pos, PERSON), s.pos.join()).toBe(true);
    const places: [string, Vec3][] = [
      ...map.def.spawns.props.map((s, i) => [plan.spawns.props[i]!.at, s.pos] as [string, Vec3]),
      ['behind the sarcophagus', [0, DEEP, -15.6]], ['under the shaft', [10.7, DEEP, -19]], ['tunnel', [20, DEEP, -0.7]], ['sap', [-6, DEEP, 10.3]], ['back stair', [-16.8, DEEP, -21]],
      ['north-east corner', [26.5, floorAt(26.5, -10), -10]], ['south-east corner', [26.5, floorAt(26.5, 22), 22]], ['north-west corner', [-26.5, floorAt(-26.5, -10.5), -10.5]],
    ];
    const lost = places.filter(([, p]) => {
      const end = nav.path(from, p)?.at(-1);
      return !end || Math.hypot(end[0] - p[0], end[2] - p[2]) > 1 || Math.abs(end[1] - p[1]) > 0.5;
    }).map(([name]) => name);
    expect(lost).toEqual([]);
  });

  it('joins camp and tomb by every one of its ways', async () => {
    const h = await tombForTests();
    const ways: [string, Vec3, Vec3][] = [
      ['stair', [-27.2, 0.1, 1.7], [-14.5, DEEP + 0.1, 1.7]], ['breach', [5.3, 0.1, 19], [5.3, DEEP + 0.1, 8.8]], ["robbers' tunnel", [21.35, 0.1, 10.2], [19, DEEP + 0.1, -0.7]], ['back stair', [-3.6, 0.1, -21.05], [-16.7, DEEP + 0.1, -15.6]],
    ];
    for (const [name, up, down] of ways) for (const [a, b] of [[up, down], [down, up]] as const) {
      // Straight there would be a shorter way than any other.
      const path = h.nav.path(a, b)!, long = path.reduce((n, p, i) => n + (i ? Math.hypot(p[0] - path[i - 1]![0], p[2] - path[i - 1]![2]) : 0), 0);
      expect(long, name).toBeLessThan(32);
      expect(stroll(h, a, b).arrived, `${name} from ${a}`).toBe(true);
    }
    // The shaft only goes down.
    const state: MoveState = { pos: [10.7, 0.1, -17.8], vel: [0, 0, 0], grounded: false }, params = { collider: PERSON, walkSpeed: 4.6, sprintSpeed: 6.4, jumpSpeed: 7.6, frozen: false };
    for (let i = 0; i < 150; i++) h.world.step(state, { seq: i, mx: 0, mz: i < 24 ? 1 : 0, yaw: 0, pitch: 0, buttons: 0 }, params);
    expect(state.pos[1]).toBeCloseTo(DEEP, 1);
  });

  it('lets no one out at the edge or up the cliff', async () => {
    const { map } = await tombForTests(), solid = solidOf(map);
    for (let x = -28; x <= 28; x += 2) expect(firstHit(solid, [x, 2.4, 23], [0, 0, 1])!.distance, `${x}`).toBeLessThan(2);
    for (let z = -11; z <= 23; z += 2) for (const dir of [-1, 1] as const) expect(firstHit(solid, [dir * 28, 2.4, z], [dir, 0, 0])!.distance, `${dir}, ${z}`).toBeLessThan(2);
    const w = walk(map.def, solid, PERSON, map.def.spawns.hunters[0]!.pos, 0.3);
    expect(w.walked.size).toBeGreaterThan(18_000);
    // Behind the cliff's face there is stone that nobody can reach.
    const behind = (x: number, y: number, z: number) => z < -13 && y > -0.5 && (y > 1.2 || Math.abs(x) > 12.3 || (Math.abs(x) > 8 && z > -17.2));
    // Nor under the heaps of sand, where the level stone goes on.
    const under = (x: number, y: number, z: number) => y > -0.1 && y < floorAt(x, z) - 0.5;
    const inside = w.trapped.filter(([x, y, z]) => Math.abs(x) < EDGE.x && z < EDGE.south && !behind(x, y, z) && !under(x, y, z));
    expect([...new Set(inside.map((p) => p.map((v) => v.toFixed(1)).join(', ')))], 'places to get stuck').toEqual([]);
  }, 120_000);
});