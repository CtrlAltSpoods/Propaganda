/** Small construction kit for the Print Works: walls with doorways, ramps, rails and so on. */
import * as THREE from 'three';
import { INK } from '../palette.ts';
import type { MapPiece, Part, Vec3 } from '../types.ts';

/** Height of the upper floor, the catwalks and the loft. */
export const UPPER = 3.2;
/** Thickness of every wall. Walls are centred on their line. */
export const WALL = 0.4;

export const deg = (d: number) => (d * Math.PI) / 180;

/** Yaw that turns a shape's +Z towards a compass side (north is -Z, east is +X). */
export const FACE = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 } as const;
export type Side = keyof typeof FACE;

type Extra = Partial<Omit<MapPiece, 'shape' | 'size' | 'pos' | 'color'>>;

/** Trim that is drawn but never bumped into. */
export const TRIM: Extra = { solid: false, shadow: false };

/** Box from its base centre. */
export function box(x: number, y: number, z: number, size: Vec3, color: string, extra: Extra = {}): MapPiece {
  return { shape: 'box', size, pos: [x, y + size[1] / 2, z], color, ...extra };
}

/** Box from its corners. */
export function span(min: Vec3, max: Vec3, color: string, extra: Extra = {}): MapPiece {
  return {
    shape: 'box', color, ...extra,
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
    pos: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
  };
}

/** Upright cylinder from its base centre. */
export function drum(x: number, y: number, z: number, d: number, h: number, color: string, extra: Extra = {}): MapPiece {
  return { shape: 'cylinder', size: [d, h, d], pos: [x, y + h / 2, z], color, ...extra };
}

/** Cylinder lying along x or z. `pos` is its centre. */
export function roller(axis: 'x' | 'z', pos: Vec3, d: number, length: number, color: string, extra: Extra = {}): MapPiece {
  const rot: Vec3 = axis === 'x' ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0];
  return { shape: 'cylinder', size: [d, length, d], pos, rot, color, ...extra };
}

export interface Opening {
  /** Centre along the wall. */
  at: number;
  width: number;
  /** Bottom and top. Upper doorways start just under the floor so the floor covers the sill. */
  y: number;
  top: number;
  frame?: string;
}

export const door = (at: number, width: number, height = 2.5, frame: string = INK.charcoal): Opening =>
  ({ at, width, y: 0, top: height, frame });
export const upperDoor = (at: number, width: number, height = 2.4, frame: string = INK.charcoal): Opening =>
  ({ at, width, y: UPPER - 0.1, top: UPPER + height, frame });

export interface WallSpec {
  /** Which way the wall runs. */
  axis: 'x' | 'z';
  /** Fixed coordinate of the centre line. */
  line: number;
  from: number;
  to: number;
  height: number;
  color: string;
  openings?: Opening[];
  /** Painted lower band on the low (north or west) and high (south or east) faces. */
  dado?: [low: string | null, high: string | null];
}

/** A straight wall with doorways cut out, frames and painted lower bands. */
export function wall(w: WallSpec): MapPiece[] {
  const out: MapPiece[] = [];
  const openings = w.openings ?? [];
  const put = (a: number, b: number, y0: number, y1: number, c0: number, c1: number, color: string, extra: Extra = {}) => {
    if (b - a < 0.001 || y1 - y0 < 0.001) return;
    out.push(w.axis === 'x'
      ? span([a, y0, w.line + c0], [b, y1, w.line + c1], color, extra)
      : span([w.line + c0, y0, a], [w.line + c1, y1, b], color, extra));
  };
  const cuts = [...new Set([w.from, w.to, ...openings.flatMap((o) => [o.at - o.width / 2, o.at + o.width / 2])])]
    .sort((a, b) => a - b);
  const h = WALL / 2;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i]!, b = cuts[i + 1]!, mid = (a + b) / 2;
    const holes = openings.filter((o) => Math.abs(o.at - mid) < o.width / 2).sort((p, q) => p.y - q.y);
    let y = 0;
    for (const o of holes) {
      put(a, b, y, o.y, -h, h, w.color);
      y = o.top;
    }
    put(a, b, y, w.height, -h, h, w.color);
    if (holes.some((o) => o.y < 1.1)) continue;
    const [low, high] = w.dado ?? [null, null];
    if (low) put(a, b, 0, 1.1, -h - 0.03, -h, low, TRIM);
    if (high) put(a, b, 0, 1.1, h, h + 0.03, high, TRIM);
  }
  for (const o of openings) {
    const color = o.frame ?? INK.charcoal;
    const a = o.at - o.width / 2, b = o.at + o.width / 2;
    const y0 = Math.max(o.y, o.y > 1 ? UPPER : 0);
    put(a - 0.14, a + 0.02, y0, o.top + 0.14, -h - 0.06, h + 0.06, color, TRIM);
    put(b - 0.02, b + 0.14, y0, o.top + 0.14, -h - 0.06, h + 0.06, color, TRIM);
    put(a + 0.02, b - 0.02, o.top - 0.02, o.top + 0.14, -h - 0.06, h + 0.06, color, TRIM);
  }
  return out;
}

/** A solid ramp climbing towards `up`. (x, z) is the middle of its LOW edge. */
export function ramp(
  x: number, z: number, up: Side, width: number, rise: number, run: number, color: string, tread: string, y = 0,
): MapPiece[] {
  const yaw = FACE[up], dx = Math.sin(yaw), dz = Math.cos(yaw);
  const out: MapPiece[] = [{
    shape: 'wedge', size: [width, rise, run], color, rot: [0, yaw, 0],
    pos: [x + (dx * run) / 2, y + rise / 2, z + (dz * run) / 2],
  }];
  const n = Math.round(run / 0.45);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const across = Math.abs(dx) > 0.5;
    out.push(box(x + dx * run * t, y + rise * t - 0.02, z + dz * run * t,
      across ? [0.08, 0.05, width - 0.1] : [width - 0.1, 0.05, 0.08], tread, TRIM));
  }
  return out;
}

/** Handrail along a straight edge at floor height `y`. */
export function rail(x0: number, z0: number, x1: number, z1: number, y: number, color: string): MapPiece[] {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const size = (h: number): Vec3 => (alongX ? [len, h, 0.07] : [0.07, h, len]);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const out = [box(cx, y + 0.95, cz, size(0.08), color), box(cx, y + 0.48, cz, size(0.06), color, { shadow: false })];
  const n = Math.max(1, Math.round(len / 2.2));
  for (let i = 0; i <= n; i++) {
    out.push(box(x0 + ((x1 - x0) * i) / n, y, z0 + ((z1 - z0) * i) / n, [0.09, 1.03, 0.09], color));
  }
  return out;
}

/** Turns local parts by yaw and moves them to a base point. */
export function group(origin: Vec3, yaw: number, parts: (Part & Extra)[]): MapPiece[] {
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const round = (v: number) => Math.round(v * 1e5) / 1e5;
  return parts.map((p) => {
    const at = new THREE.Vector3(...p.pos).applyQuaternion(turn);
    const q = turn.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rot ?? [0, 0, 0]), 'XYZ')));
    const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
    return {
      ...p,
      pos: [round(origin[0] + at.x), round(origin[1] + at.y), round(origin[2] + at.z)] as Vec3,
      rot: [round(e.x), round(e.y), round(e.z)] as Vec3,
    };
  });
}

/** A glowing window with bars, laid on a wall face. `pos` is its centre on that face. */
export function windowPane(pos: Vec3, side: Side, w: number, h: number): MapPiece[] {
  const bar = (size: Vec3, at: Vec3): Part & Extra => ({ shape: 'box', size, pos: at, color: INK.charcoal, ...TRIM });
  const parts: (Part & Extra)[] = [
    { shape: 'box', size: [w, h, 0.04], pos: [0, 0, 0.02], color: '#ffe9b8', surface: 'glow', ...TRIM },
    bar([w + 0.16, 0.1, 0.1], [0, h / 2, 0.05]),
    bar([w + 0.16, 0.1, 0.1], [0, -h / 2, 0.05]),
    bar([0.1, h, 0.1], [-w / 2, 0, 0.05]),
    bar([0.1, h, 0.1], [w / 2, 0, 0.05]),
    bar([w, 0.05, 0.07], [0, 0, 0.04]),
  ];
  const n = Math.round(w / 0.8);
  for (let i = 1; i < n; i++) parts.push(bar([0.05, h, 0.07], [-w / 2 + (w * i) / n, 0, 0.04]));
  return group(pos, FACE[side], parts);
}

/** A flat roof split along z by strips of skylight. It lets the sun through, so rooms are lit. */
export function roof(x0: number, x1: number, z0: number, z1: number, y: number, skylights: number, color: string): MapPiece[] {
  const out: MapPiece[] = [];
  const glass = 1.8, solid = (z1 - z0 - glass * skylights) / (skylights + 1);
  let z = z0;
  for (let i = 0; i <= skylights; i++) {
    out.push(span([x0, y, z], [x1, y + 0.3, z + solid], color, { shadow: false }));
    z += solid;
    if (i === skylights) break;
    out.push(span([x0, y + 0.1, z], [x1, y + 0.2, z + glass], INK.sky, { surface: 'glass', shadow: false }));
    // Trusses along the skylight edges throw the long stripes of shade across the floor.
    for (const e of [z, z + glass]) out.push(span([x0, y - 0.35, e - 0.1], [x1, y, e + 0.1], INK.darkBrown));
    z += glass;
  }
  return out;
}

/** Hanging lamp: shade, flex and bulb. `y` is the bulb, `ceiling` where the flex ends. */
export function pendant(x: number, y: number, z: number, ceiling: number, shade: string): MapPiece[] {
  const out: MapPiece[] = [
    { shape: 'cone', size: [0.9, 0.4, 0.9], pos: [x, y + 0.25, z], color: shade, solid: false, seg: 12 },
    { shape: 'sphere', size: [0.26, 0.26, 0.26], pos: [x, y, z], color: '#ffe2a0', surface: 'glow', seg: 8, ...TRIM },
  ];
  if (ceiling - y > 0.5) out.push(span([x - 0.02, y + 0.4, z - 0.02], [x + 0.02, ceiling, z + 0.02], INK.black, TRIM));
  return out;
}
