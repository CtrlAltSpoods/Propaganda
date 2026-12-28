/**
 * Writes an example Source engine map to import, made here from scratch:
 *
 *   npx tsx tools/sample-bsp.ts [folder]     (default: test-output)
 *
 * sample-hall.bsp  two rooms joined by a doorway, with everything the BSP
 *                  import understands: baked lighting, a displacement, brush
 *                  entities, a door, an invisible wall, water, glass, team
 *                  spawns, model props and a miniature skybox.
 *
 * It is not compiled by the real tools, only laid out the way they do it, and
 * it holds no game content: texture and model names are just names.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

type V = [number, number, number];

const SURF_SKY = 0x4, SURF_WARP = 0x8, SURF_TRANS = 0x10, SURF_NODRAW = 0x80;

/** Lays out the tables of a version 20 BSP. */
export class BspWriter {
  private planes: number[][] = [];
  private points: V[] = [];
  private edges: [number, number][] = [[0, 0]];
  private surfedges: number[] = [];
  private faces: Buffer[] = [];
  private texinfo: Buffer[] = [];
  private textures: { name: string; colour: V }[] = [];
  private lighting: number[] = [];
  private models: { first: number; origin: V }[] = [{ first: 0, origin: [0, 0, 0] }];
  private brushes: { min: V; max: V; contents: number }[] = [];
  private disps: { start: V; power: number; first: number; face: number }[] = [];
  private dispVerts: number[] = [];
  private entities: Record<string, string>[] = [];
  private statics: { model: string; origin: V; yaw: number }[] = [];
  /** [split x, box of the room on the far side]: gives that room its own area. */
  skyRoom: { x: number; min: V; max: V } | null = null;
  lit = true;
  version = 20;

  texture(name: string, colour: V): string {
    this.textures.push({ name, colour });
    return name;
  }

  entity(e: Record<string, string>): void { this.entities.push(e); }
  staticProp(model: string, origin: V, yaw = 0): void { this.statics.push({ model, origin, yaw }); }
  brush(min: V, max: V, contents: number): void { this.brushes.push({ min, max, contents }); }

  /** Starts a brush model; faces added from now on belong to it. Returns its `*N` name. */
  model(origin: V = [0, 0, 0]): string {
    this.models.push({ first: this.faces.length, origin });
    return `*${this.models.length - 1}`;
  }

  /** A four-sided face. `heights` makes it a displacement with 2^power squares a side. */
  quad(corners: [V, V, V, V], normal: V, texture: string, flags = 0, disp?: { power: number; height: (u: number, v: number) => number }): void {
    const first = this.surfedges.length;
    const base = this.points.length;
    this.points.push(...corners);
    corners.forEach((_, i) => {
      this.edges.push([base + i, base + ((i + 1) % 4)]);
      this.surfedges.push(this.edges.length - 1);
    });
    this.planes.push([...normal, normal[0] * corners[0][0] + normal[1] * corners[0][1] + normal[2] * corners[0][2]]);

    // One lightmap sample every 16 units.
    const [u, v]: [V, V] = Math.abs(normal[2]) > 0.5 ? [[1, 0, 0], [0, 1, 0]] : Math.abs(normal[0]) > 0.5 ? [[0, 1, 0], [0, 0, 1]] : [[1, 0, 0], [0, 0, 1]];
    const along = (axis: V) => corners.map((c) => (c[0] * axis[0] + c[1] * axis[1] + c[2] * axis[2]) / 16);
    const s = along(u), t = along(v);
    const mins = [Math.floor(Math.min(...s)), Math.floor(Math.min(...t))];
    const size = [Math.ceil(Math.max(...s)) - mins[0]!, Math.ceil(Math.max(...t)) - mins[1]!];
    const info = Buffer.alloc(72);
    [1, 0, 0, 0, 0, 1, 0, 0, u[0] / 16, u[1] / 16, u[2] / 16, 0, v[0] / 16, v[1] / 16, v[2] / 16, 0].forEach((x, i) => info.writeFloatLE(x, i * 4));
    info.writeInt32LE(flags, 64);
    info.writeInt32LE(this.textures.findIndex((x) => x.name === texture), 68);
    this.texinfo.push(info);

    const face = Buffer.alloc(56);
    face.writeUInt16LE(this.planes.length - 1, 0);
    face.writeInt32LE(first, 4);
    face.writeInt16LE(4, 8);
    face.writeInt16LE(this.texinfo.length - 1, 10);
    face.writeInt16LE(disp ? this.disps.length : -1, 12);
    face.fill(255, 16, 20);
    face.writeInt32LE(-1, 20);
    if (this.lit && !(flags & (SURF_SKY | SURF_NODRAW | SURF_WARP))) {
      face[16] = 0;
      face.writeInt32LE(this.lighting.length, 20);
      // Brighter towards one corner, so a wrong layout shows.
      for (let j = 0; j <= size[1]!; j++) {
        for (let i = 0; i <= size[0]!; i++) {
          const level = 70 + Math.round((100 * (i + j)) / (size[0]! + size[1]! + 1));
          this.lighting.push(level, level, Math.round(level * 0.9), 1);
        }
      }
    }
    face.writeInt32LE(mins[0]!, 28);
    face.writeInt32LE(mins[1]!, 32);
    face.writeInt32LE(size[0]!, 36);
    face.writeInt32LE(size[1]!, 40);
    if (disp) {
      const side = (1 << disp.power) + 1;
      this.disps.push({ start: corners[0], power: disp.power, first: this.dispVerts.length / 5, face: this.faces.length });
      for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) this.dispVerts.push(0, 0, 1, disp.height(i / (side - 1), j / (side - 1)), 0);
    }
    this.faces.push(face);
  }

  /** The six sides of a box, facing out, or in for a room. `skip` leaves sides out: 'x-', 'z+' and so on. */
  box(min: V, max: V, texture: string | ((side: string) => [string, number]), inward = false, skip: string[] = []): void {
    for (let axis = 0; axis < 3; axis++) {
      for (const sign of [-1, 1]) {
        const side = 'xyz'[axis]! + (sign < 0 ? '-' : '+');
        if (skip.includes(side)) continue;
        const a = (axis + 1) % 3, b = (axis + 2) % 3;
        const corner = (i: number, j: number): V => {
          const p: V = [0, 0, 0];
          p[axis] = sign < 0 ? min[axis]! : max[axis]!;
          p[a] = i ? max[a]! : min[a]!;
          p[b] = j ? max[b]! : min[b]!;
          return p;
        };
        const normal: V = [0, 0, 0];
        normal[axis] = inward ? -sign : sign;
        const [name, flags] = typeof texture === 'string' ? [texture, 0] : texture(side);
        // Clockwise seen from the front, as the engine stores them.
        const ring: [V, V, V, V] = [corner(0, 0), corner(0, 1), corner(1, 1), corner(1, 0)];
        if ((sign > 0) === inward) ring.reverse();
        this.quad(ring, normal, name, flags);
      }
    }
  }

  build(): Uint8Array {
    const lumps = new Map<number, Buffer>();
    const floats = (values: number[]) => {
      const b = Buffer.alloc(values.length * 4);
      values.forEach((x, i) => b.writeFloatLE(x, i * 4));
      return b;
    };
    const text = this.entities.map((e) => `{\n${Object.entries(e).map(([k, v]) => `"${k}" "${v}"`).join('\n')}\n}\n`).join('');
    lumps.set(0, Buffer.from(text + '\0', 'latin1'));

    // Brushes bring their own planes.
    const planes = this.planes.map((p) => [...p]);
    const brushes = Buffer.alloc(this.brushes.length * 12), sides = Buffer.alloc(this.brushes.length * 6 * 8);
    this.brushes.forEach((b, i) => {
      brushes.writeInt32LE(i * 6, i * 12);
      brushes.writeInt32LE(6, i * 12 + 4);
      brushes.writeInt32LE(b.contents, i * 12 + 8);
      for (let k = 0; k < 6; k++) {
        const axis = k >> 1, sign = k & 1 ? 1 : -1;
        const normal = [0, 0, 0];
        normal[axis] = sign;
        planes.push([...normal, sign * (sign > 0 ? b.max : b.min)[axis]!]);
        sides.writeUInt16LE(planes.length - 1, (i * 6 + k) * 8);
      }
    });
    lumps.set(18, brushes);
    lumps.set(19, sides);
    lumps.set(1, Buffer.concat(planes.map((p) => Buffer.concat([floats(p), Buffer.alloc(4)]))));

    const names = Buffer.from(this.textures.map((t) => t.name + '\0').join(''), 'latin1');
    const table = Buffer.alloc(this.textures.length * 4), texdata = Buffer.alloc(this.textures.length * 32);
    let offset = 0;
    this.textures.forEach((t, i) => {
      table.writeInt32LE(offset, i * 4);
      offset += t.name.length + 1;
      t.colour.forEach((c, k) => texdata.writeFloatLE(c, i * 32 + k * 4));
      texdata.writeInt32LE(i, i * 32 + 12);
    });
    lumps.set(2, texdata);
    lumps.set(43, names);
    lumps.set(44, table);
    lumps.set(3, floats(this.points.flat()));
    lumps.set(6, Buffer.concat(this.texinfo));
    lumps.set(7, Buffer.concat(this.faces));
    lumps.set(8, Buffer.from(this.lighting));
    const edges = Buffer.alloc(this.edges.length * 4);
    this.edges.forEach(([a, b], i) => { edges.writeUInt16LE(a, i * 4); edges.writeUInt16LE(b, i * 4 + 2); });
    lumps.set(12, edges);
    const surfedges = Buffer.alloc(this.surfedges.length * 4);
    this.surfedges.forEach((e, i) => surfedges.writeInt32LE(e, i * 4));
    lumps.set(13, surfedges);

    const models = Buffer.alloc(this.models.length * 48);
    this.models.forEach((m, i) => {
      m.origin.forEach((c, k) => models.writeFloatLE(c, i * 48 + 24 + k * 4));
      models.writeInt32LE(m.first, i * 48 + 40);
      models.writeInt32LE((this.models[i + 1]?.first ?? this.faces.length) - m.first, i * 48 + 44);
    });
    lumps.set(14, models);

    const disps = Buffer.alloc(this.disps.length * 176);
    this.disps.forEach((d, i) => {
      d.start.forEach((c, k) => disps.writeFloatLE(c, i * 176 + k * 4));
      disps.writeInt32LE(d.first, i * 176 + 12);
      disps.writeInt32LE(d.power, i * 176 + 20);
      disps.writeUInt16LE(d.face, i * 176 + 36);
    });
    lumps.set(26, disps);
    lumps.set(33, floats(this.dispVerts));

    if (this.skyRoom) {
      // One split: everything beyond `x` is the sky room, in an area of its own.
      const { x, min, max } = this.skyRoom;
      planes.push([1, 0, 0, x]);
      lumps.set(1, Buffer.concat(planes.map((p) => Buffer.concat([floats(p), Buffer.alloc(4)]))));
      const node = Buffer.alloc(32);
      node.writeInt32LE(planes.length - 1, 0);
      node.writeInt32LE(-2, 4);
      node.writeInt32LE(-3, 8);
      lumps.set(5, node);
      const leafs = Buffer.alloc(3 * 32);
      const leaf = (i: number, area: number, lo: V, hi: V) => {
        leafs.writeInt16LE(area, i * 32 + 6);
        [...lo, ...hi].forEach((c, k) => leafs.writeInt16LE(c, i * 32 + 8 + k * 2));
      };
      leaf(1, 2, min, max);
      leaf(2, 1, [-4096, -4096, -4096], [x, 4096, 4096]);
      lumps.set(10, leafs);
    }

    // Static props live in a "game" table, whose entries give positions in the whole file.
    const HEADER = 8 + 64 * 16 + 4;
    if (this.statics.length > 0) {
      const kinds = [...new Set(this.statics.map((s) => s.model))];
      const body = Buffer.alloc(4 + kinds.length * 128 + 4 + 4 + this.statics.length * 64);
      body.writeInt32LE(kinds.length, 0);
      kinds.forEach((k, i) => body.write(k, 4 + i * 128, 'latin1'));
      let at = 4 + kinds.length * 128 + 4;
      body.writeInt32LE(this.statics.length, at);
      at += 4;
      for (const s of this.statics) {
        s.origin.forEach((c, k) => body.writeFloatLE(c, at + k * 4));
        body.writeFloatLE(s.yaw, at + 16);
        body.writeUInt16LE(kinds.indexOf(s.model), at + 24);
        at += 64;
      }
      const head = Buffer.alloc(20);
      head.writeInt32LE(1, 0);
      head.writeInt32LE(0x73707270, 4);
      head.writeUInt16LE(6, 10);
      head.writeInt32LE(HEADER + 20, 12);
      head.writeInt32LE(body.length, 16);
      lumps.set(35, Buffer.concat([head, body]));
    }

    const header = Buffer.alloc(HEADER);
    header.write('VBSP', 0, 'latin1');
    header.writeInt32LE(this.version, 4);
    const parts: Buffer[] = [header];
    let at = HEADER;
    // The game table first, because it holds positions in the file.
    for (const i of [35, ...[...lumps.keys()].filter((k) => k !== 35).sort((a, b) => a - b)]) {
      const data = lumps.get(i);
      if (!data || data.length === 0) continue;
      header.writeInt32LE(at, 8 + i * 16);
      header.writeInt32LE(data.length, 8 + i * 16 + 4);
      header.writeInt32LE(i === 10 ? 1 : 0, 8 + i * 16 + 8);
      const padded = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
      parts.push(padded);
      at += padded.length;
    }
    return Buffer.concat(parts);
  }
}

/** Two rooms and a doorway. `lit: false` leaves out the baked lighting. */
export function hall(opts: { lit?: boolean; sky?: boolean } = {}): Uint8Array {
  const w = new BspWriter();
  w.lit = opts.lit ?? true;
  const floor = w.texture('concrete/concretefloor001a', [0.32, 0.31, 0.29]);
  const brick = w.texture('brick/brickwall001a', [0.36, 0.19, 0.14]);
  const plaster = w.texture('plaster/plasterceiling003a', [0.55, 0.53, 0.48]);
  const wood = w.texture('wood/woodshelf001a', [0.3, 0.2, 0.11]);
  const crate = w.texture('wood/woodcrate01a', [0.42, 0.3, 0.17]);
  const grass = w.texture('nature/grassfloor002a', [0.18, 0.28, 0.1]);
  const metal = w.texture('metal/metaldoor001a', [0.25, 0.27, 0.3]);
  const cloth = w.texture('models/props/curtain_red', [0.45, 0.08, 0.08]);
  const glass = w.texture('glass/glasswindow001a', [0.4, 0.5, 0.52]);
  const pool = w.texture('nature/water_canals_water2', [0.1, 0.2, 0.25]);
  const skybox = w.texture('tools/toolsskybox', [0, 0, 0]);
  const hidden = w.texture('tools/toolsnodraw', [0, 0, 0]);

  // ---- the world: one hall, open to the sky over its east half
  w.box([-512, -384, 0], [512, 384, 192], (side) => (side === 'z-' ? [floor, 0] : side === 'z+' ? [plaster, 0] : [brick, 0]), true, ['z+']);
  w.quad([[-512, -384, 192], [0, -384, 192], [0, 384, 192], [-512, 384, 192]], [0, 0, -1], plaster);
  w.quad([[0, -384, 192], [512, -384, 192], [512, 384, 192], [0, 384, 192]], [0, 0, -1], skybox, SURF_SKY);
  // A wall across it with one doorway, 80 wide and 120 high.
  w.box([128, -384, 0], [144, -40, 192], brick, false, ['z-', 'z+', 'y-']);
  w.box([128, 40, 0], [144, 384, 192], brick, false, ['z-', 'z+', 'y+']);
  w.box([128, -40, 120], [144, 40, 192], brick, false, ['z+', 'y-', 'y+']);
  // A counter, a pane of glass, a pond, and a grassy mound made as a displacement.
  w.box([-100, 150, 0], [100, 200, 40], (side) => (side === 'z-' ? [hidden, SURF_NODRAW] : [wood, 0]));
  w.box([0, -300, 0], [4, -200, 100], (side) => [glass, side === 'z-' ? SURF_NODRAW : SURF_TRANS]);
  w.quad([[-500, 200, 4], [-420, 200, 4], [-420, 380, 4], [-500, 380, 4]], [0, 0, 1], pool, SURF_WARP);
  w.quad([[-400, -300, 0], [-400, -100, 0], [-200, -100, 0], [-200, -300, 0]], [0, 0, 1], grass, 0, {
    power: 3, height: (u, v) => 24 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v),
  });
  // An invisible wall along the west side.
  w.brush([-512, -384, 0], [-480, 384, 192], 0x10000);

  // ---- the miniature skybox, far off in its own sealed room
  if (opts.sky ?? true) {
    w.box([2936, 2936, 0], [3064, 3064, 64], grass, true);
    w.skyRoom = { x: 2000, min: [2936, 2936, 0], max: [3064, 3064, 64] };
    w.entity({ classname: 'sky_camera', origin: '3000 3000 16', scale: '16' });
    w.staticProp('models/props_foliage/tree_deciduous_01a.mdl', [3000, 3010, 0]);
  }

  // ---- brush entities
  w.entity({ classname: 'worldspawn', skyname: 'sky_day01_01' });
  w.entity({ classname: 'light_environment', origin: '0 0 180', angles: '0 45 0', pitch: '-60', _light: '255 240 220 200', _ambient: '150 170 200 60' });
  const cube = (half: number, texture: string) => w.box([-half, -half, 0], [half, half, half * 2], texture);
  w.entity({ classname: 'func_brush', targetname: 'plinth', origin: '330 230 0', model: w.model([330, 230, 0]) });
  w.box([-30, -30, 0], [30, 30, 64], wood);
  w.entity({ classname: 'func_illusionary', origin: '202 -150 0', model: w.model([202, -150, 0]) });
  w.box([-2, -50, 0], [2, 50, 150], cloth);
  w.entity({ classname: 'func_door', origin: '136 0 0', model: w.model([136, 0, 0]) });
  w.box([-4, -40, 0], [4, 40, 120], metal);
  for (const origin of ['-60 -330 0', '260 -200 0', '420 300 0']) {
    w.entity({ classname: 'func_physbox', origin, model: w.model(origin.split(' ').map(Number) as V) });
    cube(20, crate);
  }
  w.entity({ classname: 'trigger_multiple', origin: '0 0 0', model: w.model() });
  w.box([-64, -64, 0], [64, 64, 64], hidden);

  // ---- where players start
  for (let i = 0; i < 8; i++) w.entity({ classname: 'info_player_terrorist', origin: `${-400 + (i >> 1) * 110} ${i % 2 ? 60 : -60} 8`, angles: '0 0 0' });
  for (let i = 0; i < 4; i++) w.entity({ classname: 'info_player_counterterrorist', origin: `${300 + (i >> 1) * 120} ${i % 2 ? 60 : -60} 8`, angles: '0 180 0' });

  // ---- model props: only their names and places are in a BSP
  const kinds = [
    'models/props_c17/oildrum001.mdl', 'models/props_c17/furniturechair001a.mdl', 'models/props_junk/wood_crate001a.mdl',
    'models/props_junk/cardboard_box001a.mdl', 'models/props_junk/metalbucket01a.mdl', 'models/props_vehicles/tire001a_tractor.mdl',
    'models/props_trainstation/trashcan_indoor001a.mdl', 'models/props_lab/monitor01a.mdl', 'models/props_misc/thing_xyz.mdl',
    'models/props_c17/furnituretable002a.mdl',
  ];
  let n = 0;
  for (const y of [-330, -190, 190, 330]) {
    for (let x = -440; x <= 80; x += 104) {
      if (x === -24 && y === -330) continue;
      w.entity({ classname: n % 5 ? 'prop_physics' : 'prop_physics_multiplayer', model: kinds[n % kinds.length]!, origin: `${x} ${y} 20`, angles: `0 ${(n * 40) % 360} 0` });
      n++;
    }
  }
  for (const [x, y] of [[250, -330], [460, -330], [460, 100], [250, 330]] as const) {
    w.entity({ classname: 'prop_physics', model: kinds[n++ % kinds.length]!, origin: `${x} ${y} 20`, angles: '0 90 0' });
  }
  w.entity({ classname: 'prop_physics', model: 'models/props_junk/wood_crate001a_chunk01.mdl', origin: '0 0 10' });
  w.entity({ classname: 'prop_dynamic', model: 'models/props_c17/door01_left.mdl', origin: '136 0 0' });
  w.staticProp('models/props_interiors/sofa01.mdl', [400, -200, 0], 90);
  w.staticProp('models/props/de_inferno/potted_plant1.mdl', [470, 350, 0]);
  w.staticProp('models/props_c17/lamp_standard_off01.mdl', [300, 0, 170]);
  return w.build();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = process.argv[2] ?? 'test-output';
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'sample-hall.bsp'), hall());
  console.log(`Wrote ${join(folder, 'sample-hall.bsp')}`);
}
