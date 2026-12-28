import { describe, expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import { rayBox, yawOffset } from '../shared/geometry.ts';
import { printWorks as map } from '../shared/maps/print_works.ts';
import { getProp } from '../shared/props/catalog.ts';
import type { PropPlacement, Vec3 } from '../shared/types.ts';
import { buildSolid, firstHit, fits } from './map-print-works-walk.ts';

const label = (p: PropPlacement) => `${p.prop} at ${p.pos.map((v) => v.toFixed(2)).join(', ')}`;
const size = (p: PropPlacement) => getProp(map, p.prop)!.size;
const bare = buildSolid(map, []);
const full = buildSolid(map, map.props);
const always = map.props.filter((p) => !p.optional);

/** Corners of a prop's base, pulled in a little, plus its centre. */
function footprint(p: PropPlacement, inset = 0.02): Vec3[] {
  const [w, , d] = size(p);
  const x = w / 2 - inset, z = d / 2 - inset;
  return ([[0, 0], [x, z], [x, -z], [-x, z], [-x, -z], [x, 0], [-x, 0], [0, z], [0, -z]] as const)
    .map(([a, b]) => yawOffset(p.pos, p.yaw, [a, 0, b]));
}

/** Two upright boxes overlap unless some edge direction separates them. */
function overlap(a: PropPlacement, b: PropPlacement): boolean {
  if (a.pos[1] + size(a)[1] <= b.pos[1] + 0.01 || b.pos[1] + size(b)[1] <= a.pos[1] + 0.01) return false;
  const corners = [a, b].map((p) => footprint(p, 0.01).slice(1, 5));
  return [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].every((yaw) => {
    const [r, s] = corners.map((c) => c.map((v) => v[0] * Math.cos(yaw) - v[2] * Math.sin(yaw)));
    return Math.max(...r!) > Math.min(...s!) && Math.max(...s!) > Math.min(...r!);
  });
}

describe('Print Works layout', () => {
  it('has the agreed number of props, kinds and spawns', () => {
    expect(map.props.length).toBeGreaterThanOrEqual(90);
    expect(map.props.length).toBeLessThanOrEqual(160);
    expect(new Set(map.props.map((p) => p.prop)).size).toBeGreaterThanOrEqual(18);
    expect(map.props.some((p) => p.optional)).toBe(true);
    expect(map.spawns.props).toHaveLength(16);
    expect(map.spawns.hunters).toHaveLength(8);
  });

  it('stands every prop on something that is always there', () => {
    const floor = buildSolid(map, always);
    const bad = map.props.filter((p) => {
      const solid = p.optional ? floor : buildSolid(map, always.filter((q) => q !== p && q.pos[1] < p.pos[1]));
      const hit = firstHit(solid, [p.pos[0], p.pos[1] + 0.02, p.pos[2]], [0, -1, 0]);
      return !hit || Math.abs(hit.distance - 0.02) > 0.012;
    });
    expect(bad.map(label)).toEqual([]);
  });

  it('keeps props clear of the building and of each other', () => {
    const bad: string[] = [];
    for (const p of map.props) {
      const [w, h, d] = size(p);
      // Look across the prop from its middle: anything nearer than its own surface is inside it.
      for (const y of [0.04, h / 2, h - 0.03]) {
        const from: Vec3 = [p.pos[0], p.pos[1] + y, p.pos[2]];
        for (let a = 0; a < 32; a++) {
          const dir: Vec3 = [Math.cos((a * Math.PI) / 16), 0, Math.sin((a * Math.PI) / 16)];
          const back: Vec3 = [from[0] + dir[0] * 5, from[1], from[2] + dir[2] * 5];
          const edge = 5 - rayBox(back, [-dir[0], 0, -dir[2]], p.pos, p.yaw, [w, h, d])!;
          const hit = firstHit(bare, from, dir);
          if (hit && hit.distance < edge - 0.02) {
            bad.push(`${label(p)} is ${(edge - hit.distance).toFixed(2)} into the building towards ${dir[0].toFixed(1)}, ${dir[2].toFixed(1)}`);
            break;
          }
        }
      }
      const up = firstHit(bare, [p.pos[0], p.pos[1] + 0.05, p.pos[2]], [0, 1, 0]);
      if (up && up.distance < h - 0.05) bad.push(`${label(p)} pokes through a ceiling`);
    }
    map.props.forEach((p, i) => map.props.slice(i + 1).forEach((q) => {
      if (overlap(p, q)) bad.push(`${label(p)} overlaps ${label(q)}`);
    }));
    expect([...new Set(bad)]).toEqual([]);
  });

  it('gives every player a clear place to start', () => {
    for (const s of [...map.spawns.props, ...map.spawns.hunters]) {
      expect(fits(full, ...s.pos, PERSON), `${s.pos}`).toBe(true);
      const down = firstHit(full, [s.pos[0], s.pos[1] + 0.1, s.pos[2]], [0, -1, 0]);
      expect(down!.distance, `${s.pos}`).toBeCloseTo(0.1, 1);
      const ahead = firstHit(full, [s.pos[0], s.pos[1] + 1.5, s.pos[2]], [-Math.sin(s.yaw), 0, -Math.cos(s.yaw)]);
      expect(ahead!.distance, `${s.pos} faces a wall`).toBeGreaterThan(1.5);
    }
  });

  it('hangs posters flat on walls with nothing in front', () => {
    const bad: string[] = [];
    for (const p of map.posters) {
      const w = p.width / 2, h = p.height / 2;
      for (const [a, b] of [[0, 0], [w, h], [w, -h], [-w, h], [-w, -h]] as const) {
        const at = yawOffset(p.pos, p.yaw, [a, b, 0]);
        const out: Vec3 = [Math.sin(p.yaw), 0, Math.cos(p.yaw)];
        const back = firstHit(bare, at, [-out[0], 0, -out[2]]), front = firstHit(bare, at, out);
        if (!back || back.distance > 0.1) bad.push(`poster ${p.art} at ${p.pos}: no wall behind ${at}`);
        if (front && front.distance < 1.2) bad.push(`poster ${p.art} at ${p.pos}: covered at ${at}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
