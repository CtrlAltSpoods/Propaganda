import { describe, expect, it } from 'vitest';
import { colliderFor, DISGUISE_RANGE, PERSON } from '../shared/constants.ts';
import { rayBox, yawOffset } from '../shared/geometry.ts';
import { showroom as map } from '../shared/maps/showroom.ts';
import { getProp, PROPS } from '../shared/props/catalog.ts';
import type { PropPlacement, Vec3 } from '../shared/types.ts';
import { buildSolid, firstHit, fits, walk } from './map-print-works-walk.ts';

const label = (p: PropPlacement) => `${p.prop} at ${p.pos.map((v) => v.toFixed(2)).join(', ')}`;
const size = (p: PropPlacement) => getProp(map, p.prop)!.size;
const bare = buildSolid(map, []);
const full = buildSolid(map, map.props);
const always = map.props.filter((p) => !p.optional);
const UPPER = 3.2;
const start = map.spawns.hunters[0]!.pos;

/** Upright boxes overlap unless some edge direction separates them. */
function overlap(a: PropPlacement, b: PropPlacement): boolean {
  if (a.pos[1] + size(a)[1] <= b.pos[1] + 0.01 || b.pos[1] + size(b)[1] <= a.pos[1] + 0.01) return false;
  const corners = [a, b].map((p) => ([[1, 1], [1, -1], [-1, 1], [-1, -1]] as const)
    .map(([x, z]) => yawOffset(p.pos, p.yaw, [x * (size(p)[0] / 2 - 0.01), 0, z * (size(p)[2] / 2 - 0.01)])));
  return [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].every((yaw) => {
    const [r, s] = corners.map((c) => c.map((v) => v[0] * Math.cos(yaw) - v[2] * Math.sin(yaw)));
    return Math.max(...r!) > Math.min(...s!) && Math.max(...s!) > Math.min(...r!);
  });
}

describe('The Model Home', () => {
  it('is small, but has enough props and spawns for a full room', () => {
    const { min, max } = map.bounds;
    expect(max[0] - min[0]).toBeLessThan(35);
    expect(max[2] - min[2]).toBeLessThan(35);
    expect(map.props.length).toBeGreaterThanOrEqual(60);
    expect(map.props.length).toBeLessThanOrEqual(100);
    expect(new Set(map.props.map((p) => p.prop)).size).toBeGreaterThanOrEqual(18);
    expect(map.props.some((p) => p.optional)).toBe(true);
    expect(map.spawns.props).toHaveLength(16);
    expect(map.spawns.hunters).toHaveLength(8);
  });

  it('stands every prop on something that is always there', () => {
    const bad = map.props.filter((p) => {
      const solid = buildSolid(map, always.filter((q) => q !== p && q.pos[1] < p.pos[1]));
      const hit = firstHit(solid, [p.pos[0], p.pos[1] + 0.02, p.pos[2]], [0, -1, 0]);
      return !hit || Math.abs(hit.distance - 0.02) > 0.012;
    });
    expect(bad.map(label)).toEqual([]);
  });

  it('keeps props clear of the building and of each other', () => {
    const bad = new Set<string>();
    for (const p of map.props) {
      const h = size(p)[1];
      for (const y of [0.04, h / 2, h - 0.03]) for (let a = 0; a < 32; a++) {
        const from: Vec3 = [p.pos[0], p.pos[1] + y, p.pos[2]];
        const dir: Vec3 = [Math.cos((a * Math.PI) / 16), 0, Math.sin((a * Math.PI) / 16)];
        // Measured from outside, because a ray from within a box starts at distance 0.
        const edge = 5 - rayBox([from[0] + dir[0] * 5, from[1], from[2] + dir[2] * 5], [-dir[0], 0, -dir[2]], p.pos, p.yaw, size(p))!;
        const hit = firstHit(bare, from, dir);
        if (hit && hit.distance < edge - 0.02) bad.add(`${label(p)} cuts into the building`);
      }
      const up = firstHit(bare, [p.pos[0], p.pos[1] + 0.05, p.pos[2]], [0, 1, 0]);
      if (up && up.distance < h - 0.05) bad.add(`${label(p)} pokes through a ceiling`);
    }
    map.props.forEach((p, i) => map.props.slice(i + 1).forEach((q) => {
      if (overlap(p, q)) bad.add(`${label(p)} overlaps ${label(q)}`);
    }));
    expect([...bad]).toEqual([]);
  });

  it('gives every player a clear place to start, facing into the room', () => {
    for (const s of [...map.spawns.props, ...map.spawns.hunters]) {
      expect(fits(full, ...s.pos, PERSON), `${s.pos}`).toBe(true);
      const ahead = firstHit(full, [s.pos[0], s.pos[1] + 1.5, s.pos[2]], [-Math.sin(s.yaw), 0, -Math.cos(s.yaw)]);
      expect(ahead!.distance, `${s.pos} faces a wall`).toBeGreaterThan(1.5);
    }
  });

  it('hangs posters flat on walls with nothing in front', () => {
    const bad: string[] = [];
    for (const p of map.posters) {
      const w = p.width / 2, h = p.height / 2;
      const out: Vec3 = [Math.sin(p.yaw), 0, Math.cos(p.yaw)];
      for (const [a, b] of [[0, 0], [w, h], [w, -h], [-w, h], [-w, -h]] as const) {
        const at = yawOffset(p.pos, p.yaw, [a, b, 0]);
        const back = firstHit(bare, at, [-out[0], 0, -out[2]]), front = firstHit(full, at, out);
        if (!back || back.distance > 0.1) bad.push(`poster ${p.art} at ${p.pos}: no wall behind ${at}`);
        if (front && front.distance < 0.5) bad.push(`poster ${p.art} at ${p.pos}: covered at ${at}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('lets a person walk to every room, spawn and prop, and never traps them', () => {
    const w = walk(map, full, PERSON, start, 0.2);
    const places: Record<string, Vec3> = {
      living: [-11, 0, -6.5], wardrobe: [-5, 0, -9.3], kitchen: [-2.5, 0, -9], bathroom: [8, 0, -8], study: [-10, 0, 8],
      'under the Great Chair': [-2, 0.3, 2.4], 'behind the till': [5.4, 0, 5.2], warehouse: [10.6, 0, 3], stairs: [-13, 1.6, -0.65],
      ramp: [13, 1.6, 0], 'café': [-8.6, UPPER, -7.8], 'behind the café bar': [-10.5, UPPER, -10.5], bedroom: [3.2, UPPER, -8], returns: [8, UPPER, -8.6],
      balcony: [0, UPPER, -4.6],
    };
    [...map.spawns.props, ...map.spawns.hunters].forEach((s, i) => { places[`spawn ${i}`] = s.pos; });
    expect(Object.entries(places).filter(([, p]) => !w.walked.has(w.nearest(p))).map(([name]) => name)).toEqual([]);
    const floor = [...w.walked].map((n) => w.nodes[n]!);
    const far = map.props.filter((p) => !floor.some((n) => Math.hypot(n[0] - p.pos[0], n[1] - p.pos[1], n[2] - p.pos[2]) < DISGUISE_RANGE - 1));
    expect(far.map(label)).toEqual([]);
    expect([...new Set(w.trapped.map((p) => p.map((v) => v.toFixed(1)).join(', ')))]).toEqual([]);
  }, 60_000);

  it.each([['sofa', 0.2], ['telephone', 0.15]] as const)('has nowhere a %s can get stuck', (id, cell) => {
    const w = walk(map, full, colliderFor(PROPS.get(id)!), start, cell);
    expect([...new Set(w.trapped.map((p) => p.map((v) => v.toFixed(1)).join(', ')))]).toEqual([]);
  }, 120_000);
});
