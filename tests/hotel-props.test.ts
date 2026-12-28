import { describe, expect, it } from 'vitest';
import { HOTEL_ITEMS } from '../tools/realistic/hotel_props.ts';
import { type HotelRoom, type Placement, placementFoot, planFurniture } from '../tools/realistic/hotel_sets.ts';
import { planHotel } from '../tools/realistic/hotel_shell.ts';

const rooms: HotelRoom[] = planHotel().rooms;
const { placements, lights, rugs } = planFurniture(rooms);
const props = placements.filter((p) => !HOTEL_ITEMS[p.item].scenery);
const roomOf = (p: Placement) => rooms.find((r) => r.id === p.room)!;
const label = (p: Placement) => `${p.item} in ${p.room} at ${p.pos}`;
/** Corners of a thing on the floor plan. */
const corners = (p: Placement) => {
  const f = placementFoot(p), c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  return [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => [f.x + a! * f.hx * c + b! * f.hz * s, f.z - a! * f.hx * s + b! * f.hz * c] as const);
};
/** Whether two things touch, by trying points all over each. Independent of the planner's own sum. */
function touch(a: Placement, b: Placement): boolean {
  const one = (p: Placement, q: Placement) => {
    const f = placementFoot(p), g = placementFoot(q);
    if (f.y1 <= g.y0 + 0.01 || g.y1 <= f.y0 + 0.01 || Math.hypot(f.x - g.x, f.z - g.z) > 4) return false;
    for (let i = 0; i <= 20; i++) {
      for (let j = 0; j <= 20; j++) {
        const u = (i / 10 - 1) * f.hx, v = (j / 10 - 1) * f.hz;
        const dx = f.x + u * Math.cos(f.yaw) + v * Math.sin(f.yaw) - g.x, dz = f.z - u * Math.sin(f.yaw) + v * Math.cos(f.yaw) - g.z;
        if (Math.abs(dx * Math.cos(g.yaw) - dz * Math.sin(g.yaw)) < g.hx - 0.005 && Math.abs(dx * Math.sin(g.yaw) + dz * Math.cos(g.yaw)) < g.hz - 0.005) return true;
      }
    }
    return false;
  };
  return one(a, b) || one(b, a);
}

describe('hotel furnishing', () => {
  it('has enough props, kinds and copies to hide among', () => {
    expect(props.length).toBeGreaterThanOrEqual(90);
    expect(props.length).toBeLessThanOrEqual(160);
    const count = new Map<string, number>();
    for (const p of props) count.set(p.item, (count.get(p.item) ?? 0) + 1);
    expect(count.size).toBeGreaterThanOrEqual(30);
    expect([...count.values()].filter((n) => n >= 3).length).toBeGreaterThanOrEqual(12);
    const optional = props.filter((p) => p.optional).length;
    expect(optional).toBeGreaterThan(props.length * 0.08);
    expect(optional).toBeLessThan(props.length * 0.35);
  });

  it('offers small, middling and big things to be', () => {
    const volume = props.map((p) => HOTEL_ITEMS[p.item].size.reduce((n, v) => n * v, 1));
    expect(volume.filter((v) => v < 0.05).length).toBeGreaterThanOrEqual(20);
    expect(volume.filter((v) => v >= 0.05 && v < 0.6).length).toBeGreaterThanOrEqual(30);
    expect(volume.filter((v) => v >= 0.6).length).toBeGreaterThanOrEqual(15);
  });

  it('furnishes every room but the stairwells', () => {
    for (const r of rooms) if (!r.id.endsWith('_stairs')) expect(props.filter((p) => p.room === r.id).length, r.id).toBeGreaterThanOrEqual(r.kind === 'corridor' ? 2 : 3);
  });

  it('keeps everything inside its room, apart, and out of doorways', () => {
    const problems: string[] = [];
    for (const [i, p] of placements.entries()) {
      const r = roomOf(p), f = placementFoot(p);
      if (corners(p).some(([x, z]) => x < r.min[0] || x > r.max[0] || z < r.min[2] || z > r.max[2]) || f.y0 < r.min[1] || f.y1 > r.max[1] + 0.001) problems.push(`${label(p)} leaves the room`);
      for (const q of placements.slice(0, i)) if (q.room === p.room && touch(p, q)) problems.push(`${label(p)} touches ${label(q)}`);
      if (HOTEL_ITEMS[p.item].scenery) continue;
      for (const o of r.openings) {
        if (o.kind !== 'door') continue;
        const flat = o.wall === 'n' || o.wall === 's';
        for (const [x, z] of corners(p)) {
          const along = flat ? x : z, off = Math.abs((flat ? z : x) - { n: r.min[2], s: r.max[2], w: r.min[0], e: r.max[0] }[o.wall]);
          if (along > o.from && along < o.to && off < 1) problems.push(`${label(p)} stands in a doorway`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('keeps clear of stairs, pillars, counters and starting places', () => {
    const problems: string[] = [];
    for (const p of placements) {
      const r = roomOf(p), y = placementFoot(p);
      for (const b of [...(r.blocked ?? []), ...(r.counters ?? [])]) {
        if (y.y0 >= b.max[1] - 0.001 || y.y1 <= b.min[1]) continue;
        // A chandelier may hang over a starting place.
        if (HOTEL_ITEMS[p.item].scenery && y.y0 > r.min[1] + 2.1) continue;
        if (corners(p).some(([x, z]) => x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2])) problems.push(`${label(p)} is in the way`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('puts nothing against the open side of a gallery', () => {
    for (const p of placements.filter((q) => q.room === 'gallery_w' && !q.on)) expect(p.pos[0], label(p)).toBeLessThan(-6);
    for (const p of placements.filter((q) => q.room === 'gallery_e' && !q.on)) expect(p.pos[0], label(p)).toBeGreaterThan(6);
  });

  it('stands everything on the floor, a counter, or something that is always there', () => {
    const problems: string[] = [];
    for (const p of props) {
      const r = roomOf(p);
      if (p.on) {
        const h = placementFoot(p.on);
        if (!placements.includes(p.on) || p.on.optional) problems.push(`${label(p)} may lose its table`);
        if (Math.abs(p.pos[1] - h.y1) > 0.01) problems.push(`${label(p)} floats`);
      } else if (Math.abs(p.pos[1] - r.min[1]) > 0.001) {
        const c = r.counters?.find((b) => Math.abs(b.max[1] - p.pos[1]) < 0.001 && p.pos[0] > b.min[0] && p.pos[0] < b.max[0] && p.pos[2] > b.min[2] && p.pos[2] < b.max[2]);
        if (!c) problems.push(`${label(p)} floats`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('uses the worktops in the kitchen and the linen cupboard, below its shelves', () => {
    const onTop = (id: string) => props.filter((p) => p.room === id && !p.on && rooms.find((r) => r.id === id)!.counters!.some((c) => Math.abs(p.pos[1] - c.max[1]) < 0.001));
    expect(onTop('kitchen').length).toBeGreaterThanOrEqual(12);
    expect(onTop('linen').length).toBeGreaterThanOrEqual(3);
    for (const p of onTop('linen')) expect(HOTEL_ITEMS[p.item].size[1], label(p)).toBeLessThan(0.43);
  });

  it('gives neighbouring bedrooms different beds and pictures', () => {
    const bedrooms = rooms.filter((r) => r.kind === 'bedroom').map((r) => placements.filter((p) => p.room === r.id));
    const beds = bedrooms.map((r) => r.find((p) => /bed$/i.test(p.item))?.item);
    expect(new Set(beds).size).toBe(4);
    for (let i = 1; i < beds.length; i++) expect(beds[i]).not.toBe(beds[i - 1]);
    const pictures = bedrooms.map((r) => r.filter((p) => /picture$|^landscape$/i.test(p.item)).map((p) => p.item).join());
    expect(pictures.every(Boolean)).toBe(true);
    expect(new Set(pictures).size).toBeGreaterThanOrEqual(5);
  });

  it('gives the same plan every time, and lights where the chandeliers are', () => {
    expect(planFurniture(rooms)).toEqual({ placements, lights, rugs });
    expect(lights.length).toBe(placements.filter((p) => p.item === 'chandelier' || p.item === 'grandChandelier').length);
  });

  it('copes with a room too small for its furniture', () => {
    const cupboard: HotelRoom = { id: 'x', kind: 'bedroom', min: [0, 0, 0], max: [2, 2.6, 2], openings: [{ wall: 's', from: 0.3, to: 1.7, kind: 'door' }] };
    expect(planFurniture([cupboard]).placements.every((p) => p.pos[0] > 0 && p.pos[0] < 2)).toBe(true);
  });
});
