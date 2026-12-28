/**
 * Writes two example maps to import, both made here from scratch:
 *
 *   npx tsx tools/sample-map.ts [folder]     (default: test-output)
 *
 * sample-workshop.glb  realistic: textures with bumps and roughness, lamps, its
 *                      own props, COL_ collision and spawn markers.
 * sample-hills.glb     stylised, and no special names at all: the game adds
 *                      collision, props and starting places by itself.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';
import { Document, type Material, type Node, NodeIO, type Scene } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRLightsPunctual, Light } from '@gltf-transform/extensions';
import { partGeometry } from '../shared/geometry.ts';
import { createRng } from '../shared/rng.ts';
import type { Part, Vec3 } from '../shared/types.ts';

type Shape = Omit<Part, 'color'>;

// ---------------------------------------------------------------- pictures

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

export function png(size: number, pixel: (x: number, y: number) => Vec3): Uint8Array {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0, at = 0; y < size; y++) {
    raw[at++] = 0;
    for (let x = 0; x < size; x++) for (const v of pixel(x, y)) raw[at++] = Math.max(0, Math.min(255, Math.round(v)));
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    let c = 0xffffffff;
    for (const b of body) c = CRC[(c ^ b) & 255]! ^ (c >>> 8);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE((c ^ 0xffffffff) >>> 0, body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Smooth random values that repeat every `size` pixels. */
function noise(size: number, seed: number): (x: number, y: number) => number {
  const layers = [8, 16, 32, 64].map((cells, i) => {
    const rng = createRng(seed + i);
    return { cells, grid: Float32Array.from({ length: cells * cells }, rng), weight: 0.5 ** (i + 1) };
  });
  return (x, y) => {
    let sum = 0;
    for (const { cells, grid, weight } of layers) {
      const u = (((x / size) % 1) + 1) % 1 * cells, v = (((y / size) % 1) + 1) % 1 * cells;
      const i = Math.floor(u), j = Math.floor(v);
      const fu = (u - i) ** 2 * (3 - 2 * (u - i)), fv = (v - j) ** 2 * (3 - 2 * (v - j));
      const g = (a: number, b: number) => grid[(b % cells) * cells + (a % cells)]!;
      sum += weight * ((g(i, j) * (1 - fu) + g(i + 1, j) * fu) * (1 - fv) + (g(i, j + 1) * (1 - fu) + g(i + 1, j + 1) * fu) * fv);
    }
    return sum;
  };
}

interface Surface {
  colour: (x: number, y: number) => Vec3;
  height: (x: number, y: number) => number;
  rough: (x: number, y: number) => number;
  metal?: number;
}

const SIZE = 256;

function surfaces(): Record<string, Surface> {
  const a = noise(SIZE, 1), b = noise(SIZE, 50);
  const mix = (p: Vec3, q: Vec3, t: number): Vec3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  const brick = (x: number, y: number) => {
    const row = Math.floor(y / 32), u = (x + (row % 2) * 32) % 64, v = y % 32;
    return { mortar: u < 4 || v < 4, id: (Math.floor(((x + (row % 2) * 32) % SIZE) / 64) * 7 + row * 13) % 11 };
  };
  const board = (x: number) => ({ gap: x % 64 < 2, id: Math.floor(x / 64) });
  return {
    brick: {
      colour: (x, y) => {
        const { mortar, id } = brick(x, y);
        return mortar ? mix([150, 142, 130], [110, 104, 96], a(x, y)) : mix(mix([142, 62, 44], [98, 40, 32], id / 11), [60, 34, 28], a(x, y) * 0.6);
      },
      height: (x, y) => (brick(x, y).mortar ? 0 : 5 + a(x, y) * 3),
      rough: () => 230,
    },
    concrete: {
      colour: (x, y) => mix([128, 124, 116], [82, 80, 76], a(x, y) * 1.1),
      height: (x, y) => b(x, y) * 4,
      rough: (x, y) => 120 + a(x, y) * 130,
    },
    wood: {
      colour: (x, y) => (board(x).gap ? [36, 24, 16] : mix([150, 104, 62], [92, 58, 32], a(x * 4 + board(x).id * 37, y / 4) * 1.2)),
      height: (x, y) => (board(x).gap ? 0 : 4 + a(x * 4, y / 4) * 2),
      rough: (x, y) => 130 + b(x, y) * 80,
    },
    metal: {
      colour: (x, y) => mix([120, 128, 130], [112, 70, 44], Math.max(0, a(x, y) - 0.45) * 3),
      height: (x, y) => a(x, y) * 2,
      rough: (x, y) => 70 + a(x, y) * 150,
      metal: 0.85,
    },
  };
}

// ---------------------------------------------------------------- building

class Builder {
  readonly doc = new Document();
  readonly scene: Scene;
  private buffer = this.doc.createBuffer();

  constructor(name: string) {
    this.scene = this.doc.createScene(name);
    this.doc.getRoot().setDefaultScene(this.scene);
  }

  textured(name: string, s: Surface): Material {
    const texture = (kind: string, pixel: (x: number, y: number) => Vec3) =>
      this.doc.createTexture(`${name}_${kind}`).setMimeType('image/png').setImage(png(SIZE, pixel) as Uint8Array<ArrayBuffer>);
    const h = (x: number, y: number) => s.height((x + SIZE) % SIZE, (y + SIZE) % SIZE);
    return this.doc.createMaterial(name)
      .setBaseColorTexture(texture('colour', s.colour))
      .setNormalTexture(texture('normal', (x, y) => {
        const dx = (h(x - 1, y) - h(x + 1, y)) / 4, dy = (h(x, y + 1) - h(x, y - 1)) / 4;
        const l = Math.sqrt(dx * dx + dy * dy + 1);
        return [127.5 + (127.5 * dx) / l, 127.5 + (127.5 * dy) / l, 127.5 + 127.5 / l];
      }))
      .setMetallicRoughnessTexture(texture('rough', (x, y) => [255, s.rough(x, y), 255 * (s.metal ?? 0)]))
      .setMetallicFactor(1).setRoughnessFactor(1);
  }

  plain(name: string, rgb: Vec3, roughness = 0.9): Material {
    return this.doc.createMaterial(name).setBaseColorFactor([...rgb, 1]).setMetallicFactor(0).setRoughnessFactor(roughness);
  }

  /** One mesh from simple shapes, one primitive for each material. */
  mesh(name: string, groups: [Material | null, Shape[]][]) {
    const mesh = this.doc.createMesh(name);
    for (const [material, shapes] of groups) {
      const pos: number[] = [], nor: number[] = [], uv: number[] = [];
      for (const s of shapes) {
        const g = partGeometry({ ...s, color: '#ffffff' });
        const p = g.getAttribute('position').array, n = g.getAttribute('normal').array;
        for (let i = 0; i < p.length; i += 3) {
          pos.push(p[i]!, p[i + 1]!, p[i + 2]!);
          nor.push(n[i]!, n[i + 1]!, n[i + 2]!);
          // Project the texture along whichever axis the face points; 2 m per repeat.
          const [ax, ay, az] = [Math.abs(n[i]!), Math.abs(n[i + 1]!), Math.abs(n[i + 2]!)];
          if (ay >= ax && ay >= az) uv.push(p[i]! / 2, p[i + 2]! / 2);
          else if (ax >= az) uv.push(p[i + 2]! / 2, -p[i + 1]! / 2);
          else uv.push(p[i]! / 2, -p[i + 1]! / 2);
        }
      }
      const list = (type: 'VEC2' | 'VEC3', values: number[]) =>
        this.doc.createAccessor().setType(type).setArray(new Float32Array(values)).setBuffer(this.buffer);
      const primitive = this.doc.createPrimitive().setAttribute('POSITION', list('VEC3', pos));
      if (material) {
        primitive.setMaterial(material).setAttribute('NORMAL', list('VEC3', nor)).setAttribute('TEXCOORD_0', list('VEC2', uv));
      }
      mesh.addPrimitive(primitive);
    }
    return mesh;
  }

  node(name: string, pos: Vec3 = [0, 0, 0], yaw = 0): Node {
    const n = this.doc.createNode(name).setTranslation(pos).setRotation([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)]);
    this.scene.addChild(n);
    return n;
  }

  async write(): Promise<Uint8Array> {
    return new NodeIO().registerExtensions(ALL_EXTENSIONS).writeBinary(this.doc);
  }
}

const box = (size: Vec3, pos: Vec3, rot?: Vec3): Shape => ({ shape: 'box', size, pos, ...(rot && { rot }) });
const tube = (d: number, h: number, pos: Vec3, seg = 20): Shape => ({ shape: 'cylinder', size: [d, h, d], pos, seg });

/** A brick workshop with a gallery, in the style of a realistic game map. */
export function workshop(): Builder {
  const b = new Builder('Workshop');
  const s = surfaces();
  const brick = b.textured('Brick', s.brick!), concrete = b.textured('Concrete', s.concrete!);
  const wood = b.textured('Wood', s.wood!), metal = b.textured('Metal', s.metal!);
  const glass = b.plain('Glass', [0.7, 0.85, 0.9], 0.05).setAlphaMode('BLEND').setBaseColorFactor([0.7, 0.85, 0.9, 0.3]);
  const cloth = b.plain('Cloth', [0.12, 0.22, 0.2]);

  const W = 26, D = 20, H = 6;
  const floor = box([W, 0.4, D], [0, -0.2, 0]);
  const walls = [
    box([W, H, 0.4], [0, H / 2, -D / 2]), box([0.4, H, D], [-W / 2, H / 2, 0]), box([0.4, H, D], [W / 2, H / 2, 0]),
    // The front wall has a row of windows.
    box([W, 1.2, 0.4], [0, 0.6, D / 2]), box([W, 2, 0.4], [0, H - 1, D / 2]),
    ...[-13, -8, -3, 3, 8, 13].map((x) => box([1.2, 2.8, 0.4], [x, 2.6, D / 2])),
    // Partition with two doorways.
    box([7, H, 0.3], [-9.5, H / 2, -2]), box([6, H, 0.3], [0.5, H / 2, -2]), box([4, H - 2.6, 0.3], [-4.2, 4.3, -2]),
  ];
  const gallery = [box([8, 0.25, 6], [9, 2.875, -7]), { shape: 'wedge', size: [2, 3, 6], pos: [6.2, 1.5, -1], rot: [0, Math.PI, 0] } as Shape];
  const roof = box([W, 0.2, D], [0, H + 0.1, 0]);
  const windows = box([W, 2.8, 0.05], [0, 2.6, D / 2]);

  b.node('Building').setMesh(b.mesh('Building', [
    [concrete, [floor, roof]], [brick, walls], [wood, gallery], [glass, [windows]],
    [metal, [-10, -5, 0, 5, 10].map((x) => box([0.15, 0.3, D], [x, H - 0.2, 0]))],
  ]));
  // Fine detail to look at, with nothing to bump into.
  const rail = [5.2, 6.4, 7.6, 8.8, 10, 11.2, 12.4].map((x) => tube(0.05, 1, [x, 3.5, -4.05], 12));
  b.node('NOCOL_Rail').setMesh(b.mesh('Rail', [[metal, [...rail, box([7.6, 0.06, 0.06], [9, 4, -4.05])]]]));
  // What players bump into: the same building, without the details.
  b.node('COL_Building').setMesh(b.mesh('Collision', [[null, [floor, roof, ...walls, ...gallery, windows, box([5.6, 1, 0.1], [10.1, 3.5, -4.05])]]]));

  const crate = b.mesh('Crate', [
    [wood, [box([0.9, 0.9, 0.9], [0, 0.5, 0])]],
    [metal, [-0.42, 0.42].flatMap((x) => [-0.42, 0.42].map((z) => box([0.12, 1, 0.12], [x, 0.5, z])))],
  ]);
  const drum = b.mesh('Drum', [[metal, [tube(0.6, 0.9, [0, 0.45, 0], 28), tube(0.64, 0.04, [0, 0.3, 0], 28), tube(0.64, 0.04, [0, 0.6, 0], 28)]]]);
  const stool = b.mesh('Stool', [
    [wood, [tube(0.4, 0.06, [0, 0.6, 0], 24)]],
    [metal, [-0.12, 0.12].flatMap((x) => [-0.12, 0.12].map((z) => tube(0.03, 0.58, [x, 0.29, z], 10)))],
  ]);
  const chair = b.mesh('Chair', [
    [cloth, [box([0.6, 0.18, 0.6], [0, 0.45, 0]), box([0.6, 0.6, 0.14], [0, 0.8, -0.25], [-0.12, 0, 0])]],
    [wood, [-0.26, 0.26].flatMap((x) => [-0.26, 0.26].map((z) => box([0.06, 0.38, 0.06], [x, 0.19, z])))],
  ]);
  const shelf = b.mesh('Shelf', [
    [wood, [0.1, 0.7, 1.3, 1.9].map((y) => box([1.4, 0.05, 0.45], [0, y, 0]))],
    [metal, [-0.7, 0.7].map((x) => box([0.05, 2, 0.45], [x, 1, 0]))],
  ]);
  const rng = createRng(4);
  const kinds = { Crate: crate, Drum: drum, Stool: stool, Armchair: chair, Shelf: shelf };
  const names = Object.keys(kinds) as (keyof typeof kinds)[];
  const spots: Vec3[] = [];
  while (spots.length < 48) {
    const up = spots.length < 6;
    const p: Vec3 = up ? [8 + rng() * 4, 3, -9 + rng() * 4] : [-11.8 + rng() * 23.6, 0, -8.6 + rng() * 17.2];
    // Clear of the partition, the ramp, the space below the gallery's edge, and the starting places.
    if (!up && (Math.abs(p[2] + 2) < 1.1 || (p[0] > 4 && p[0] < 8.2 && p[2] < 3) || (Math.abs(p[0]) < 3 && p[2] > 3 && p[2] < 6.5))) continue;
    if (spots.some((q) => (q[0] - p[0]) ** 2 + (q[2] - p[2]) ** 2 < 2 && Math.abs(q[1] - p[1]) < 1)) continue;
    spots.push(p);
  }
  spots.forEach((p, i) => {
    const kind = names[i % names.length]!;
    b.node(`PROP_${kind}${i % 4 === 3 ? '_OPT' : ''}.${String(i).padStart(3, '0')}`, p, rng() * 6.28).setMesh(kinds[kind]);
  });
  // An empty named after one of the game's own props puts that prop there.
  b.node('PROP_gramophone', [-3, 0, 8.6], Math.PI);

  for (let i = 0; i < 8; i++) b.node(`SPAWN_HUNTER.${i}`, [-2.1 + (i % 4) * 1.4, 0.2, 4 + Math.floor(i / 4) * 1.4], 0);
  for (let i = 0; i < 12; i++) b.node(`SPAWN_PROP.${i}`, [-11 + (i % 6) * 2.6, 0.2, i < 6 ? -3.3 : -0.7], i < 6 ? 0 : Math.PI);

  const lights = b.doc.createExtension(KHRLightsPunctual);
  const light = (name: string, type: 'point' | 'directional', intensity: number, colour: Vec3) =>
    lights.createLight(name).setType(Light.Type[type.toUpperCase() as 'POINT' | 'DIRECTIONAL']!).setIntensity(intensity).setColor(colour);
  const lamp = light('Lamp', 'point', 40, [1, 0.78, 0.5]).setRange(14);
  for (const [x, z] of [[-8, 4], [2, 4], [-6, -6], [9, 5]] as const) b.node('Lamp', [x, 4.8, z]).setExtension('KHR_lights_punctual', lamp);
  const sun = b.doc.createNode('Sun').setRotation([-0.38, 0.2, 0.08, 0.9]).setExtension('KHR_lights_punctual', light('Sun', 'directional', 3, [1, 0.93, 0.8]));
  b.scene.addChild(sun);
  b.scene.setExtras({
    tagline: 'Example of a realistic map',
    description: 'A brick workshop with its own textures, lamps and furniture.',
    look: { exposure: 1.1, ambientIntensity: 0.7 },
  });
  return b;
}

/** Bright low-poly hills made without the game in mind: no special names. */
export function hills(): Builder {
  const b = new Builder('Hills');
  const grass = b.plain('Grass', [0.25, 0.5, 0.16]), leaf = b.plain('Leaf', [0.1, 0.32, 0.18]);
  const bark = b.plain('Bark', [0.28, 0.15, 0.08]), wall = b.plain('Wall', [0.85, 0.78, 0.62]), tile = b.plain('Tile', [0.65, 0.16, 0.1]);
  const N = 30, SPAN = 44;
  const height = (x: number, z: number) => 1.1 * Math.sin(x * 0.19) * Math.cos(z * 0.16) + 0.5 * Math.sin(x * 0.4 + z * 0.3);
  const pos: number[] = [];
  const at = (i: number, j: number): Vec3 => {
    const x = (i / N - 0.5) * SPAN, z = (j / N - 0.5) * SPAN;
    return [x, height(x, z), z];
  };
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      for (const [a, c] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]] as const) pos.push(...at(i + a, j + c));
    }
  }
  const ground = b.doc.createMesh('Ground').addPrimitive(b.doc.createPrimitive().setMaterial(grass).setAttribute(
    'POSITION', b.doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(b.doc.getRoot().listBuffers()[0]!),
  ));
  b.node('Ground').setMesh(ground);
  const tree = b.mesh('Tree', [
    [bark, [tube(0.35, 1.8, [0, 0.8, 0], 7)]],
    [leaf, [1.8, 2.8, 3.7].map((y, i) => ({ shape: 'cone', size: [2.6 - i * 0.6, 1.6, 2.6 - i * 0.6], pos: [0, y + 0.4, 0], seg: 7 }) as Shape)],
  ]);
  const house = b.mesh('House', [
    [wall, [box([5, 3.4, 4], [0, 1.2, 0])]],
    [tile, [box([3.6, 0.2, 4.6], [-1.4, 3.7, 0], [0, 0, 0.6]), box([3.6, 0.2, 4.6], [1.4, 3.7, 0], [0, 0, -0.6])]],
  ]);
  const rng = createRng(9);
  for (let i = 0; i < 34; i++) {
    const x = (rng() - 0.5) * 40, z = (rng() - 0.5) * 40;
    b.node(`Tree ${i}`, [x, height(x, z), z], rng() * 6).setMesh(tree);
  }
  for (const [x, z, yaw] of [[-9, -7, 0.4], [8, -10, 2], [3, 10, 1.2]] as const) b.node('House', [x, height(x, z), z], yaw).setMesh(house);
  return b;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = process.argv[2] ?? 'test-output';
  await mkdir(folder, { recursive: true });
  for (const [name, map] of [['sample-workshop', workshop()], ['sample-hills', hills()]] as const) {
    const bytes = await map.write();
    await writeFile(join(folder, `${name}.glb`), bytes);
    console.log(`${join(folder, `${name}.glb`)}  ${(bytes.length / 1024).toFixed(0)} KB`);
  }
}
