/**
 * What object names in an imported map mean, and how a prop object becomes a
 * prop. Shared by the importer and the client's loader, so both agree.
 */
import type { Vec3 } from '../types.ts';
import type { Json } from './glb-file.ts';

export type NodeKind = 'scenery' | 'nocol' | 'col' | 'prop' | 'spawnProp' | 'spawnHunter';

/** Kind given by the object's own name, or null when the name says nothing. */
export function kindOfName(name: unknown): NodeKind | null {
  if (typeof name !== 'string') return null;
  if (/^SPAWN_PROPS?(?![A-Za-z])/.test(name)) return 'spawnProp';
  if (/^SPAWN_HUNTERS?(?![A-Za-z])/.test(name)) return 'spawnHunter';
  if (/^PROP_./.test(name)) return 'prop';
  if (/^NOCOL(?![A-Za-z])/.test(name)) return 'nocol';
  if (/^COL(?![A-Za-z])/.test(name)) return 'col';
  return null;
}

/** Applies the parent's kind: what is inside a prop, marker or collision object belongs to it. */
export function kindOf(name: unknown, parent: NodeKind): NodeKind {
  const own = kindOfName(name);
  if (parent === 'prop') return own === 'col' ? 'col' : 'prop';
  if (parent === 'col' || parent === 'spawnProp' || parent === 'spawnHunter') return parent;
  return own ?? parent;
}

/** PROP_Old_Chair_OPT.003 -> { base: 'Old_Chair', optional: true } */
export function parsePropName(name: string): { base: string; optional: boolean } {
  let base = name.slice(5).replace(/\.\d+$/, '');
  const optional = /_OPT(?:IONAL)?(?:_?\d+)?$/i.test(base);
  if (optional) base = base.replace(/_OPT(?:IONAL)?(?:_?\d+)?$/i, '');
  base = base.replace(/[._ ]\d+$/, '');
  return { base: base || 'Prop', optional };
}

/** Names in a file need not be unique, so repeated ones get their node number added. */
export function nodeKeys(json: Json): string[] {
  const seen = new Set<string>();
  return json.nodes.map((n: Json, i: number) => {
    let key = typeof n.name === 'string' ? n.name : `node`;
    if (seen.has(key)) key = `${key}#${i}`;
    seen.add(key);
    return key;
  });
}

/**
 * Direction an object's front (+Z) faces, from its column-major world matrix,
 * as [sin, cos]. Found without trigonometry, whose last digit differs between
 * browsers and Node.
 */
export function matrixFacing(m: ArrayLike<number>): [number, number] {
  let x = m[8]!, z = m[10]!;
  const flat = Math.sqrt(x * x + z * z), length = Math.sqrt(flat * flat + m[9]! * m[9]!);
  if (!(flat > 1e-3 * length)) {
    // The front points straight up or down: use the object's right-hand side.
    x = -m[2]!;
    z = m[0]!;
  }
  const size = Math.sqrt(x * x + z * z);
  return size > 1e-6 ? [x / size, z / size] : [0, 1];
}

export function facingYaw([s, c]: readonly [number, number]): number {
  return Math.round(Math.atan2(s, c) * 1e5) / 1e5 + 0;
}

export const matrixYaw = (m: ArrayLike<number>): number => facingYaw(matrixFacing(m));
/** The first directional light becomes the map's sun, so it is not also drawn as a lamp. */
export function sunNode(json: Json, order: Iterable<number>): number {
  const lights = json.extensions?.KHR_lights_punctual?.lights ?? [];
  let best = -1, brightest = 0;
  for (const i of order) {
    const light = lights[json.nodes[i].extensions?.KHR_lights_punctual?.light];
    if (light?.type === 'directional' && (light.intensity ?? 1) > brightest) {
      best = i;
      brightest = light.intensity ?? 1;
    }
  }
  return best;
}

// ------------------------------------------------ small column-major 4x4 maths

export type Mat4 = Float64Array;

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float64Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!;
    }
  }
  return out;
}

export function compose(t: ArrayLike<number>, q: ArrayLike<number>, s: ArrayLike<number>): Mat4 {
  const x = q[0]!, y = q[1]!, z = q[2]!, w = q[3]!;
  return Float64Array.of(
    (1 - 2 * (y * y + z * z)) * s[0]!, 2 * (x * y + z * w) * s[0]!, 2 * (x * z - y * w) * s[0]!, 0,
    2 * (x * y - z * w) * s[1]!, (1 - 2 * (x * x + z * z)) * s[1]!, 2 * (y * z + x * w) * s[1]!, 0,
    2 * (x * z + y * w) * s[2]!, 2 * (y * z - x * w) * s[2]!, (1 - 2 * (x * x + y * y)) * s[2]!, 0,
    t[0]!, t[1]!, t[2]!, 1,
  );
}

export function nodeMatrix(node: Json): Mat4 {
  if (node.matrix) return Float64Array.from(node.matrix);
  return compose(node.translation ?? [0, 0, 0], node.rotation ?? [0, 0, 0, 1], node.scale ?? [1, 1, 1]);
}

/** Turns +Z towards [sin, cos]. */
export function turnMatrix(s: number, c: number): Mat4 {
  return Float64Array.of(c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1);
}

export function apply(m: Mat4, x: number, y: number, z: number): Vec3 {
  return [
    m[0]! * x + m[4]! * y + m[8]! * z + m[12]!,
    m[1]! * x + m[5]! * y + m[9]! * z + m[13]!,
    m[2]! * x + m[6]! * y + m[10]! * z + m[14]!,
  ];
}

// ------------------------------------------------------------- scene walking

export interface WalkedNode {
  index: number;
  kind: NodeKind;
  /** Nearest object named PROP_ at or above this one, or -1. */
  prop: number;
  world: Mat4;
}

/** Every object in the active scene with its meaning and world matrix, in file order. */
export function walkScene(json: Json): WalkedNode[] {
  const out: WalkedNode[] = [];
  const identity = compose([0, 0, 0], [0, 0, 0, 1], [1, 1, 1]);
  const stack: { index: number; parent: WalkedNode | null }[] = [];
  const push = (list: number[], parent: WalkedNode | null) => {
    for (let i = list.length - 1; i >= 0; i--) stack.push({ index: list[i]!, parent });
  };
  push(json.scenes[json.scene].nodes, null);
  while (stack.length > 0) {
    const { index, parent } = stack.pop()!;
    const node = json.nodes[index];
    const kind = kindOf(node.name, parent?.kind ?? 'scenery');
    const inProp = parent && parent.prop >= 0;
    const walked = {
      index, kind,
      prop: inProp ? parent.prop : kind === 'prop' ? index : -1,
      world: multiply(parent?.world ?? identity, nodeMatrix(node)),
    };
    out.push(walked);
    push(node.children, walked);
  }
  return out;
}
