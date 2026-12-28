/**
 * Opens a Source engine BSP (Half-Life 2, Counter-Strike: Source, Garry's Mod
 * and relatives) and checks its tables. Uploads are untrusted: every offset,
 * size and count is checked here, and every index is checked where it is used.
 */
import { MAX_GLB_BYTES } from '../../shared/constants.ts';
import { MapImportError } from '../../shared/maps/glb-file.ts';
import { LZMA_LIMITS, lzmaSize, unpackLump } from './bsp-lzma.ts';

export const isBsp = (b: Uint8Array): boolean => b.length >= 4 && b[0] === 0x56 && b[1] === 0x42 && b[2] === 0x53 && b[3] === 0x50;

export function damaged(what: string): never {
  throw new MapImportError(`This BSP file is damaged or incomplete (${what}). Try compiling the map again.`);
}

/** One table of fixed-size records. */
export class Lump {
  readonly count: number;
  private readonly view: DataView;
  constructor(bytes: Uint8Array, readonly stride: number) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.count = Math.floor(bytes.length / stride);
  }
  /** Throws unless `i` is a record of this table. */
  at(i: number, what: string): number {
    if (!(i >= 0 && i < this.count)) damaged(what);
    return i * this.stride;
  }
  f32(i: number, offset: number): number { return this.view.getFloat32(i * this.stride + offset, true); }
  i32(i: number, offset: number): number { return this.view.getInt32(i * this.stride + offset, true); }
  u16(i: number, offset: number): number { return this.view.getUint16(i * this.stride + offset, true); }
  i16(i: number, offset: number): number { return this.view.getInt16(i * this.stride + offset, true); }
  u8(i: number, offset: number): number { return this.view.getUint8(i * this.stride + offset); }
  i8(i: number, offset: number): number { return this.view.getInt8(i * this.stride + offset); }
}

export type Entity = Record<string, string>;

export interface StaticProp {
  model: string;
  origin: [number, number, number];
  angles: [number, number, number];
}

export interface Bsp {
  version: number;
  entities: Entity[];
  planes: Lump;
  texdata: Lump;
  vertexes: Lump;
  nodes: Lump;
  texinfo: Lump;
  faces: Lump;
  lighting: Lump;
  leafs: Lump;
  edges: Lump;
  surfedges: Lump;
  models: Lump;
  brushes: Lump;
  brushsides: Lump;
  dispinfo: Lump;
  dispverts: Lump;
  /** Material name for each texdata record. */
  textureNames: string[];
  staticProps: StaticProp[];
}

const HEADER = 8 + 64 * 16 + 4;
const MAX_ENTITY_BYTES = 16 * 1024 * 1024;
const MAX_ENTITIES = 65_536;

/** Generous multiples of what the engine itself allows. */
const MAX = {
  planes: 1 << 20, texdata: 1 << 16, vertexes: 1 << 21, nodes: 1 << 20, texinfo: 1 << 18, faces: 1 << 20,
  leafs: 1 << 20, edges: 1 << 22, surfedges: 1 << 23, models: 1 << 14, brushes: 1 << 17, brushsides: 1 << 21,
  dispinfo: 1 << 16, dispverts: 1 << 24, staticProps: 1 << 17,
};

export function readBsp(bytes: Uint8Array): Bsp {
  if (bytes.length > MAX_GLB_BYTES) throw new MapImportError(`The file is too big. The limit is ${MAX_GLB_BYTES / 1024 / 1024} MB.`);
  if (!isBsp(bytes)) {
    throw new MapImportError('This is not a Source engine BSP file. Maps from Half-Life 2, Counter-Strike: Source, Garry\'s Mod and similar games work.');
  }
  if (bytes.length < HEADER) damaged('the end is missing');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getInt32(4, true);
  if (version < 19 || version > 21) {
    throw new MapImportError(`This BSP is version ${version}. Versions 19 to 21 work: Half-Life 2, Counter-Strike: Source, Garry's Mod, Team Fortress 2 and games of that age.`);
  }

  // Left 4 Dead 2 stores each table's entry in a different order; tell by which reading fits the file.
  const entry = (i: number, order: 0 | 1) => {
    const at = 8 + i * 16;
    const a = view.getInt32(at, true), b = view.getInt32(at + 4, true), c = view.getInt32(at + 8, true);
    return order === 0 ? { offset: a, length: b } : { offset: b, length: c };
  };
  const fits = (order: 0 | 1) => {
    for (let i = 0; i < 64; i++) {
      const { offset, length } = entry(i, order);
      if (length < 0 || offset < 0 || offset + length > bytes.length || (length > 0 && offset < HEADER)) return false;
    }
    return true;
  };
  const order = fits(0) ? 0 : version === 21 && fits(1) ? 1 : damaged('the end is missing');

  // Tables may be LZMA-compressed. Only those the import uses are unpacked, each once, within one allowance.
  let budget: number = LZMA_LIMITS.total;
  const unpack = (data: Uint8Array, expected: number): Uint8Array => {
    const out = unpackLump(data, expected, budget);
    budget -= out.length;
    return out;
  };
  const tables = new Map<number, Uint8Array>();
  const raw = (i: number): Uint8Array => {
    let data = tables.get(i);
    if (data) return data;
    const { offset, length } = entry(i, order);
    data = bytes.subarray(offset, offset + length);
    // A number in the entry's last field is the table's size once unpacked.
    const unpacked = view.getUint32(8 + i * 16 + 12, true);
    if (length > 0 && unpacked !== 0) data = unpack(data, unpacked);
    tables.set(i, data);
    return data;
  };
  const table = (i: number, stride: number, max: number, what: string): Lump => {
    const data = raw(i);
    if (data.length % stride !== 0) damaged(what);
    const lump = new Lump(data, stride);
    if (lump.count > max) throw new MapImportError(`The map has too many ${what} to read.`);
    return lump;
  };

  // Maps compiled only for HDR keep their faces and lighting in a second pair of tables.
  const hdr = raw(8).length === 0 && raw(53).length > 0 && raw(58).length > 0;
  const leafVersion = view.getInt32(8 + 10 * 16 + (order === 0 ? 8 : 0), true);
  const bsp: Bsp = {
    version,
    entities: readEntities(raw(0)),
    planes: table(1, 20, MAX.planes, 'planes'),
    texdata: table(2, 32, MAX.texdata, 'materials'),
    vertexes: table(3, 12, MAX.vertexes, 'points'),
    nodes: table(5, 32, MAX.nodes, 'nodes'),
    texinfo: table(6, 72, MAX.texinfo, 'materials'),
    faces: table(hdr ? 58 : 7, 56, MAX.faces, 'faces'),
    lighting: new Lump(raw(hdr ? 53 : 8), 4),
    leafs: table(10, version <= 19 || leafVersion === 0 ? 56 : 32, MAX.leafs, 'leaves'),
    edges: table(12, 4, MAX.edges, 'edges'),
    surfedges: table(13, 4, MAX.surfedges, 'edges'),
    models: table(14, 48, MAX.models, 'brush models'),
    brushes: table(18, 12, MAX.brushes, 'brushes'),
    brushsides: table(19, 8, MAX.brushsides, 'brush sides'),
    dispinfo: table(26, 176, MAX.dispinfo, 'displacements'),
    dispverts: table(33, 20, MAX.dispverts, 'displacement points'),
    textureNames: [],
    staticProps: [],
  };
  if (bsp.models.count === 0 || bsp.faces.count === 0) damaged('no geometry');

  // Material names.
  const strings = raw(43), offsets = new Lump(raw(44), 4);
  for (let i = 0; i < bsp.texdata.count; i++) {
    const id = bsp.texdata.i32(i, 12);
    let name = '';
    if (id >= 0 && id < offsets.count) {
      const start = offsets.i32(id, 0);
      if (start >= 0 && start < strings.length) name = text(strings, start, 260);
    }
    bsp.textureNames.push(name);
  }
  bsp.staticProps = readStaticProps(bytes, raw(35), entry(35, order).offset, unpack);
  return bsp;
}

/** Latin-1 text up to a zero byte. */
function text(bytes: Uint8Array, start: number, max: number): string {
  let end = start;
  const stop = Math.min(bytes.length, start + max);
  while (end < stop && bytes[end] !== 0) end++;
  let out = '';
  for (let i = start; i < end; i++) out += String.fromCharCode(bytes[i]!);
  return out;
}

/** `{ "key" "value" ... }` blocks. Broken entities are left out. */
export function readEntities(bytes: Uint8Array): Entity[] {
  if (bytes.length > MAX_ENTITY_BYTES) throw new MapImportError('The map has too many entities to read.');
  const s = new TextDecoder('latin1').decode(bytes);
  const out: Entity[] = [];
  let at = 0;
  const quoted = (): string | null => {
    const end = s.indexOf('"', at + 1);
    if (end < 0) return null;
    const value = s.slice(at + 1, end);
    at = end + 1;
    return value;
  };
  let current: Entity | null = null;
  while (at < s.length) {
    const c = s[at]!;
    if (c === '{') {
      current = Object.create(null) as Entity;
      at++;
    } else if (c === '}') {
      if (current) out.push(current);
      if (out.length > MAX_ENTITIES) throw new MapImportError('The map has too many entities to read.');
      current = null;
      at++;
    } else if (c === '"' && current) {
      const key = quoted();
      while (at < s.length && s[at] !== '"' && s[at] !== '}' && s[at] !== '{') at++;
      if (key === null) break;
      // A key without a value: the entity is broken, the rest may not be.
      if (s[at] !== '"') { current = null; continue; }
      const value = quoted();
      if (value === null) break;
      // The first of a repeated key wins, as in the engine.
      if (key.length <= 64 && value.length <= 1024 && !(key.toLowerCase() in current)) current[key.toLowerCase()] = value;
    } else {
      at++;
    }
  }
  return out;
}

/** The 'sprp' game table: which models stand where. The models themselves are not in the file. */
function readStaticProps(file: Uint8Array, lump: Uint8Array, lumpOffset: number, unpack: (data: Uint8Array, expected: number) => Uint8Array): StaticProp[] {
  if (lump.length < 4) return [];
  const head = new DataView(lump.buffer, lump.byteOffset, lump.byteLength);
  const count = head.getInt32(0, true);
  if (count < 0 || count > 1024 || 4 + count * 16 > lump.length) return [];
  for (let i = 0; i < count; i++) {
    const at = 4 + i * 16;
    if (head.getInt32(at, true) !== 0x73707270) continue;
    let offset = head.getInt32(at + 8, true);
    const length = head.getInt32(at + 12, true);
    // Absolute in most games; relative to the table in a few.
    const packed = (head.getUint16(at + 4, true) & 1) !== 0;
    // For a compressed entry the length is the unpacked one, and says nothing about where it lies.
    if (offset < lumpOffset || (!packed && offset + length > lumpOffset + lump.length)) offset += lumpOffset;
    if (packed) {
      // Compressed on its own. It runs up to where the next entry starts.
      let end = i + 1 < count ? head.getInt32(at + 16 + 8, true) : lumpOffset + lump.length;
      if (end < lumpOffset) end += lumpOffset;
      if (offset < 0 || end <= offset || end > file.length) return [];
      const data = file.subarray(offset, end);
      return parseStaticProps(unpack(data, lzmaSize(data)));
    }
    if (length < 12 || offset < 0 || offset + length > file.length) return [];
    return parseStaticProps(file.subarray(offset, offset + length));
  }
  return [];
}

function parseStaticProps(b: Uint8Array): StaticProp[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let at = 0;
  const int = (): number => {
    if (at + 4 > b.length) return -1;
    at += 4;
    return v.getInt32(at - 4, true);
  };
  const names = int();
  if (names < 0 || names > MAX.staticProps || at + names * 128 > b.length) return [];
  const models: string[] = [];
  for (let i = 0; i < names; i++, at += 128) models.push(text(b, at, 128));
  const leaves = int();
  if (leaves < 0 || at + leaves * 2 > b.length) return [];
  at += leaves * 2;
  const count = int();
  if (count <= 0 || count > MAX.staticProps) return [];
  // The record grew with each game; its start never changed.
  const size = Math.floor((b.length - at) / count);
  if (size < 26) return [];
  const out: StaticProp[] = [];
  for (let i = 0; i < count; i++, at += size) {
    const f = (o: number) => v.getFloat32(at + o, true);
    const model = models[v.getUint16(at + 24, true)];
    if (model === undefined) continue;
    out.push({ model, origin: [f(0), f(4), f(8)], angles: [f(12), f(16), f(20)] });
  }
  return out;
}

/** "1 2 3" -> [1, 2, 3]; missing or broken numbers are 0. */
export function numbers(value: string | undefined, n: number): number[] {
  const parts = (value ?? '').trim().split(/\s+/);
  return Array.from({ length: n }, (_, i) => {
    const x = Number(parts[i]);
    return Number.isFinite(x) ? x : 0;
  });
}
