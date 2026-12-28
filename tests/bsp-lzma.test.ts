// LZMA-compressed BSP tables. The fixtures are made by tests/fixtures/compress-bsp.py.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LZMA_LIMITS, lzmaSize, unpackLump } from '../server/maps/bsp-lzma.ts';
import { convertBsp } from '../server/maps/bsp.ts';
import { MapImportError, parseGlbMap } from '../shared/maps/glb.ts';
import { createRng } from '../shared/rng.ts';
import { hall } from '../tools/sample-bsp.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
const streams = JSON.parse(fixture('lzma-streams.json').toString()) as { name: string; size: number; sha256: string; lump: string }[];
const packedHall = fixture('sample-hall-lzma.bsp');
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const HEADER = 8 + 64 * 16 + 4;

/** The error thrown, which must be one meant for players; null if none. */
function refusal(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (e) {
    expect(e, String((e as Error).stack)).toBeInstanceOf(MapImportError);
    return (e as Error).message;
  }
}

describe('LZMA', () => {
  it.each(streams.map((s) => [s.name, s] as const))('unpacks %s', (_name, s) => {
    const lump = Buffer.from(s.lump, 'base64');
    expect(lzmaSize(lump)).toBe(s.size);
    const out = unpackLump(lump, s.size, LZMA_LIMITS.total);
    expect(out.length).toBe(s.size);
    expect(sha(out)).toBe(s.sha256);
  });

  it('checks the size before it allocates anything', () => {
    const lump = Buffer.from(streams.find((s) => s.name.startsWith('zeros'))!.lump, 'base64');
    // The map's header and the table disagree.
    expect(refusal(() => unpackLump(lump, 299_999, LZMA_LIMITS.total))).toMatch(/damaged or incomplete \(compressed data\)/);
    // Over what one table, or the whole map, may unpack to. These would be 4 GB if believed.
    const huge = Buffer.from(lump);
    huge.writeUInt32LE(0xfffffff0, 4);
    const before = process.memoryUsage().arrayBuffers;
    expect(refusal(() => unpackLump(huge, 0xfffffff0, LZMA_LIMITS.total))).toMatch(/too big once unpacked/);
    expect(refusal(() => unpackLump(lump, 300_000, 299_999))).toMatch(/too big once unpacked/);
    expect(process.memoryUsage().arrayBuffers - before).toBeLessThan(1024 * 1024);
    expect(LZMA_LIMITS.table).toBeLessThanOrEqual(LZMA_LIMITS.total);
  });

  it('refuses streams that do not give exactly what they promise', () => {
    const s = streams.find((x) => x.name === 'text lc3 lp0 pb2')!;
    const lump = Buffer.from(s.lump, 'base64');
    const sized = (size: number) => {
      const b = Buffer.from(lump);
      b.writeUInt32LE(size, 4);
      return b;
    };
    const damaged = /damaged or incomplete \(compressed data\)/;
    // Holds more than it says, and less than it says.
    expect(refusal(() => unpackLump(sized(s.size - 100), s.size - 100, LZMA_LIMITS.total))).toMatch(damaged);
    expect(refusal(() => unpackLump(sized(s.size + 100), s.size + 100, LZMA_LIMITS.total))).toMatch(damaged);
    // Cut short, a packed size beyond the table, bad settings, no header.
    expect(refusal(() => unpackLump(lump.subarray(0, lump.length - 200), s.size, LZMA_LIMITS.total))).toMatch(damaged);
    const long = Buffer.from(lump);
    long.writeUInt32LE(lump.length, 8);
    expect(refusal(() => unpackLump(long, s.size, LZMA_LIMITS.total))).toMatch(damaged);
    const settings = Buffer.from(lump);
    settings[12] = 225;
    expect(refusal(() => unpackLump(settings, s.size, LZMA_LIMITS.total))).toMatch(damaged);
    expect(refusal(() => unpackLump(lump.subarray(4), s.size, LZMA_LIMITS.total))).toMatch(damaged);
    expect(lzmaSize(new Uint8Array(3))).toBe(-1);
  });

  it('never fails in any other way, whatever the bytes', () => {
    const rng = createRng(4242);
    let unpacked = 0;
    for (let round = 0; round < 1500; round++) {
      const s = streams[round % streams.length]!;
      if (s.size > 50_000) continue;
      const lump = Buffer.from(s.lump, 'base64');
      for (let i = 1 + Math.floor(rng() * 4); i > 0; i--) lump[8 + Math.floor(rng() * (lump.length - 8))] = Math.floor(rng() * 256);
      let out: Uint8Array | null = null;
      if (refusal(() => { out = unpackLump(lump, s.size, LZMA_LIMITS.total); }) === null) {
        unpacked++;
        expect(out!.length).toBe(s.size);
      }
    }
    expect(unpacked).toBeGreaterThan(0);
  });
});

describe('compressed BSP maps', () => {
  it('give the same map as the uncompressed file', async () => {
    expect(packedHall.length).toBeLessThan(hall().length / 5);
    const packed = convertBsp(packedHall), plain = convertBsp(hall());
    expect(packed.warnings).toEqual(plain.warnings);
    // If this fails after tools/sample-bsp.ts changed, make the fixtures again.
    expect(sha(packed.glb)).toBe(sha(plain.glb));
    const { map } = await parseGlbMap(packed.glb, { id: 'm_test', name: 'Hall', glbUrl: '/x.glb', checkAll: true });
    // 29 stand-ins, two of them from the static props, which are compressed on their own.
    expect(map.def.props).toHaveLength(32);
    expect(map.def.props.filter((p) => p.prop === 'sofa')).toHaveLength(1);
  });

  it('are refused when a table lies about its size', () => {
    // Table 3 holds the points. Its entry says how big it is once unpacked.
    const lies = Buffer.from(packedHall);
    lies.writeUInt32LE(lies.readUInt32LE(8 + 3 * 16 + 12) + 12, 8 + 3 * 16 + 12);
    expect(refusal(() => convertBsp(lies))).toMatch(/damaged or incomplete \(compressed data\)/);
    const bomb = Buffer.from(packedHall);
    bomb.writeUInt32LE(0x7fffffff, 8 + 3 * 16 + 12);
    bomb.writeUInt32LE(0x7fffffff, bomb.readInt32LE(8 + 3 * 16) + 4);
    expect(refusal(() => convertBsp(bomb))).toMatch(/too big once unpacked/);
    // Marked as compressed, but it is not.
    const plain = Buffer.from(hall());
    plain.writeUInt32LE(plain.readInt32LE(8 + 3 * 16 + 4), 8 + 3 * 16 + 12);
    expect(refusal(() => convertBsp(plain))).toMatch(/damaged or incomplete \(compressed data\)/);
  });

  it('never fail in any other way, whatever the bytes', async () => {
    const rng = createRng(99);
    let converted = 0;
    for (let round = 0; round < 400; round++) {
      const b = Buffer.from(packedHall);
      for (let i = 1 + Math.floor(rng() * 4); i > 0; i--) {
        b[Math.floor(rng() * (rng() < 0.3 ? HEADER : b.length))] = Math.floor(rng() * 256);
      }
      let glb: Uint8Array | null = null;
      if (refusal(() => { glb = convertBsp(b).glb; }) !== null) continue;
      converted++;
      await parseGlbMap(glb!, { id: 'm_test', name: 'Hall', glbUrl: '/x.glb', checkAll: true })
        .catch((e) => expect(e, `round ${round}: ${String((e as Error).stack)}`).toBeInstanceOf(MapImportError));
    }
    expect(converted).toBeGreaterThan(5);
  }, 120_000);
});
