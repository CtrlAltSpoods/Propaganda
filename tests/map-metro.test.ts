import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { describe, expect, it } from 'vitest';
import { PERSON, STEP_HEIGHT } from '../shared/constants.ts';
import { partGeometry } from '../shared/geometry.ts';
import { metro } from '../shared/maps/metro.ts';
import { getProp } from '../shared/props/catalog.ts';
import type { Collider, Part, PropPlacement, Vec3 } from '../shared/types.ts';

function bvhOf(parts: Part[]): MeshBVH {
  const xyz: number[] = [];
  for (const p of parts) for (const v of partGeometry(p).getAttribute('position').array) xyz.push(v);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  return new MeshBVH(g);
}

const solids = metro.pieces.filter((p) => p.solid !== false);
const world = bvhOf(solids);
const sizeOf = (p: PropPlacement) => getProp(metro, p.prop)!.size;
const label = (p: PropPlacement) => `${p.prop} at ${p.pos}`;
const DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);

function dropTo(bvh: MeshBVH, x: number, y: number, z: number): number {
  const hit = bvh.raycastFirst(new THREE.Ray(new THREE.Vector3(x, y, z), DOWN), THREE.DoubleSide);
  return hit ? hit.point.y : -Infinity;
}

/** Overlap of two footprints (rotated rectangles), by separating axes. */
function footprintsOverlap(a: PropPlacement, b: PropPlacement, slack = 0.02): boolean {
  const [sa, sb] = [sizeOf(a), sizeOf(b)];
  const axes = [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].map((t) => [Math.cos(t), -Math.sin(t)] as const);
  const reach = (s: Vec3, yaw: number, [x, z]: readonly [number, number]) =>
    (Math.abs(x * Math.cos(yaw) - z * Math.sin(yaw)) * s[0] + Math.abs(x * Math.sin(yaw) + z * Math.cos(yaw)) * s[2]) / 2;
  return axes.every((n) => {
    const gap = Math.abs((b.pos[0] - a.pos[0]) * n[0] + (b.pos[2] - a.pos[2]) * n[1]);
    return gap < reach(sa, a.yaw, n) + reach(sb, b.yaw, n) - slack;
  });
}

/** A prop as the box players bump into. */
function solidBox(p: PropPlacement): Part {
  const size = sizeOf(p);
  return { shape: 'box', size, pos: [p.pos[0], p.pos[1] + size[1] / 2, p.pos[2]], rot: [0, p.yaw, 0], color: '#fff' };
}

describe('Central Station', () => {
  it('meets the size and variety rules', () => {
    expect(metro.props.length).toBeGreaterThanOrEqual(90);
    expect(metro.props.length).toBeLessThanOrEqual(160);
    expect(new Set(metro.props.map((p) => p.prop)).size).toBeGreaterThanOrEqual(18);
    expect(metro.props.some((p) => p.optional)).toBe(true);
    expect(metro.spawns.props).toHaveLength(16);
    expect(metro.spawns.hunters).toHaveLength(8);
  });

  it('rests every prop on something, clear of the walls and of each other', () => {
    const problems: string[] = [];
    for (const p of metro.props) {
      const s = sizeOf(p);
      const lift = 0.03;
      const box = new THREE.Box3(
        new THREE.Vector3(-s[0] / 2 + 0.01, lift, -s[2] / 2 + 0.01), new THREE.Vector3(s[0] / 2 - 0.01, s[1], s[2] / 2 - 0.01),
      );
      const m = new THREE.Matrix4().makeRotationY(p.yaw).setPosition(...p.pos);
      if (world.intersectsBox(box, m)) problems.push(`${label(p)} cuts into the map`);
      const onFloor = Math.abs(dropTo(world, p.pos[0], p.pos[1] + 0.05, p.pos[2]) - p.pos[1]) < 0.02;
      const under = metro.props.find((q) => q !== p && Math.abs(q.pos[1] + sizeOf(q)[1] - p.pos[1]) < 0.02
        && dropTo(bvhOf([solidBox(q)]), p.pos[0], p.pos[1] + 0.05, p.pos[2]) > -Infinity);
      if (!onFloor && !under) problems.push(`${label(p)} floats`);
      if (!onFloor && under?.optional) problems.push(`${label(p)} stands on an optional prop`);
      for (const q of metro.props) {
        if (q === p) break;
        const apart = p.pos[1] >= q.pos[1] + sizeOf(q)[1] - 0.02 || q.pos[1] >= p.pos[1] + s[1] - 0.02;
        if (!apart && footprintsOverlap(p, q)) problems.push(`${label(p)} overlaps ${label(q)}`);
      }
    }
    expect(problems).toEqual([]);
  });

  // Walks a grid over every floor in the map, with all props in place.
  const everything = bvhOf([
    ...solids,
    ...metro.props.map(solidBox),
  ]);
  const CELL = 0.25;

  function explore(who: Collider, start: Vec3, climb: number) {
    const [x0, , z0] = metro.bounds.min, [x1, , z1] = metro.bounds.max;
    const nx = Math.round((x1 - x0) / CELL), nz = Math.round((z1 - z0) / CELL);
    const cells: { x: number; y: number; z: number }[] = [];
    const columns: number[][] = [];
    const point = new THREE.Vector3(), near = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };
    for (let i = 0; i < nx * nz; i++) {
      const x = x0 + ((i % nx) + 0.5) * CELL, z = z0 + (Math.floor(i / nx) + 0.5) * CELL;
      const column: number[] = [];
      const hits = everything.raycast(new THREE.Ray(new THREE.Vector3(x, 7.9, z), DOWN), THREE.DoubleSide);
      for (const h of hits) {
        const y = h.point.y;
        if (column.some((c) => Math.abs(cells[c]!.y - y) < 0.02) || Math.abs(h.face!.normal.y) < 0.6) continue;
        const up = everything.raycastFirst(new THREE.Ray(new THREE.Vector3(x, y + 0.01, z), UP), THREE.DoubleSide);
        // Too low, or inside something solid (the first face above looks up, away from us).
        if (up && (up.distance < who.height || up.face!.normal.y > 0.01)) continue;
        // Steps and slopes may touch the lowest part of the capsule.
        const low = y + who.radius + Math.min(STEP_HEIGHT, who.height - 2 * who.radius);
        let free = true;
        for (let c = low; free; c = Math.min(c + who.radius, y + who.height - who.radius)) {
          near.distance = Infinity;
          const d = everything.closestPointToPoint(point.set(x, c, z), near)!.distance;
          if (d < who.radius - 0.01) free = false;
          if (c >= y + who.height - who.radius - 1e-6) break;
        }
        if (!free) continue;
        column.push(cells.length);
        cells.push({ x, y, z });
      }
      columns.push(column);
    }
    const forward: number[][] = cells.map(() => []), back: number[][] = cells.map(() => []);
    columns.forEach((column, i) => {
      for (const j of [i + 1, i - 1, i + nx, i - nx]) {
        if (j < 0 || j >= columns.length || (Math.abs(j - i) === 1 && Math.floor(i / nx) !== Math.floor(j / nx))) continue;
        for (const a of column) for (const b of columns[j]!) {
          const rise = cells[b]!.y - cells[a]!.y;
          if (rise > climb) continue;
          // Dropping needs open air down to the lower floor.
          const lower = rise < 0 ? cells[b]! : cells[a]!, top = Math.max(cells[a]!.y, cells[b]!.y);
          if (Math.abs(rise) > STEP_HEIGHT && dropTo(everything, lower.x, top + 0.1, lower.z) > lower.y + 0.05) continue;
          forward[a]!.push(b);
          back[b]!.push(a);
        }
      }
    });
    const flood = (from: number, edges: number[][]) => {
      const seen = new Set([from]);
      for (const c of seen) for (const n of edges[c]!) seen.add(n);
      return seen;
    };
    const find = (p: Vec3) => {
      let best = -1, distance = 0.6;
      cells.forEach((c, k) => {
        const d = Math.hypot(c.x - p[0], (c.y - p[1]) * 3, c.z - p[2]);
        if (d < distance) [best, distance] = [k, d];
      });
      return best;
    };
    const home = find(start);
    return { cells, find, out: flood(home, forward), home: flood(home, back) };
  }

  const start = metro.spawns.hunters[0]!.pos;

  it('lets a person walk between all the rooms without jumping', () => {
    const { find, out, home, cells } = explore(PERSON, start, STEP_HEIGHT);
    const rooms: Record<string, Vec3> = {
      ticketOffice: [0, 4, -21.5], teaRoom: [-21.5, 4, -14.5], teaRoomBar: [-20, 4, -22.5], stationmaster: [16.5, 4, -19], waiting: [18, 4, -11.5],
      staffLanding: [24, 4, -23], staffStairs: [24, 2, -18.5], lostProperty: [-17, 0, -21.5], confiscated: [-5, 0, -20], boiler: [15, 0, -18.5],
      newsagent: [-17, 0, -10.5], maintenance: [18, 0, -10.5], servicePassage: [29, 0, -9], eastTunnel: [29, -0.9, 6], westTunnel: [-29, -0.9, 6],
      train: [-7, 0.04, 4], island: [-3, 0, 7.2], kiosk: [-17, 0, 9.5], bridge: [0, 4, 9], platformThree: [2, 0, 18], parcels: [-18, 0, 21.5], signals: [18.5, 0, 21.5],
    };
    metro.spawns.props.forEach((s, i) => { rooms[`propSpawn${i}`] = s.pos; });
    metro.spawns.hunters.forEach((s, i) => { rooms[`hunterSpawn${i}`] = s.pos; });
    const bad = Object.entries(rooms).filter(([, p]) => {
      const c = find(p);
      return !out.has(c) || !home.has(c);
    }).map(([name, p]) => `${name} ${find(p) < 0 ? 'has no standing room' : 'is cut off'} at ${p}`);
    expect(bad).toEqual([]);
    expect(cells.length).toBeGreaterThan(5000);
  }, 60_000);

  it.each([
    ['a person', PERSON],
    ['a teapot', { radius: 0.14, height: 0.32 }],
  ] as [string, Collider][])('never traps %s', (_name, who) => {
    const { cells, out, home } = explore(who, start, 1.1);
    const stuck = [...out].filter((c) => !home.has(c)).map((c) => {
      const { x, y, z } = cells[c]!;
      return [x, y, z].map((v) => v.toFixed(1)).join(' ');
    });
    expect(stuck).toEqual([]);
  }, 60_000);
});
