/**
 * Unpacks the LZMA-compressed tables of a Source engine BSP. Written here from
 * the published description of the format (7-Zip's lzma-specification.txt), so
 * no package is needed.
 *
 * The data is untrusted. The caller decides how big the result may be before
 * anything is allocated; the output buffer doubles as the dictionary, so a
 * stream can never make the decoder allocate more, and one that points
 * outside what has been written, or runs out early, is refused.
 */
import { MapImportError } from '../../shared/maps/glb-file.ts';

function broken(): never {
  throw new MapImportError('This BSP file is damaged or incomplete (compressed data). Try compiling the map again.');
}

const STATES = 12;
const LEN_CHOICE = 0, LEN_CHOICE2 = 1, LEN_LOW = 2, LEN_MID = LEN_LOW + (16 << 3), LEN_HIGH = LEN_MID + (16 << 3), LEN_SIZE = LEN_HIGH + 256;
// Where each group of probabilities starts in one array.
const IS_MATCH = 0, IS_REP = IS_MATCH + (STATES << 4), IS_REP_G0 = IS_REP + STATES, IS_REP_G1 = IS_REP_G0 + STATES;
const IS_REP_G2 = IS_REP_G1 + STATES, IS_REP0_LONG = IS_REP_G2 + STATES, POS_SLOT = IS_REP0_LONG + (STATES << 4);
const POS = POS_SLOT + (4 << 6), ALIGN = POS + 115, LEN = ALIGN + 16, REP_LEN = LEN + LEN_SIZE, LITERAL = REP_LEN + LEN_SIZE;

/**
 * Decodes one raw LZMA stream into exactly `size` bytes.
 * `props` is the usual five bytes: lc/lp/pb packed in one, then the dictionary size.
 */
export function lzmaDecode(input: Uint8Array, props: Uint8Array, size: number): Uint8Array {
  if (props.length < 5 || props[0]! >= 225 || input.length < 5 || input[0] !== 0) broken();
  const lc = props[0]! % 9, lp = Math.floor(props[0]! / 9) % 5, pb = Math.floor(props[0]! / 45);
  const out = new Uint8Array(size);
  const probs = new Uint16Array(LITERAL + (0x300 << (lc + lp))).fill(1024);

  // ---- range decoder
  let at = 5, range = 0xffffffff;
  let code = ((input[1]! << 24) | (input[2]! << 16) | (input[3]! << 8) | input[4]!) >>> 0;
  const normalize = () => {
    if (range < 0x1000000) {
      if (at >= input.length) broken();
      range = (range << 8) >>> 0;
      code = ((code << 8) | input[at++]!) >>> 0;
    }
  };
  const bit = (i: number): number => {
    const p = probs[i]!, bound = (range >>> 11) * p;
    if (code < bound) {
      range = bound;
      probs[i] = p + ((2048 - p) >> 5);
      normalize();
      return 0;
    }
    range -= bound;
    code -= bound;
    probs[i] = p - (p >> 5);
    normalize();
    return 1;
  };
  const direct = (count: number): number => {
    let result = 0;
    for (; count > 0; count--) {
      range >>>= 1;
      let b = 1;
      if (code >= range) code -= range;
      else b = 0;
      normalize();
      result = result * 2 + b;
    }
    return result;
  };
  const tree = (base: number, bits: number): number => {
    let m = 1;
    for (let i = 0; i < bits; i++) m = (m << 1) + bit(base + m);
    return m - (1 << bits);
  };
  const reverseTree = (base: number, bits: number): number => {
    let m = 1, symbol = 0;
    for (let i = 0; i < bits; i++) {
      const b = bit(base + m);
      m = (m << 1) + b;
      symbol |= b << i;
    }
    return symbol;
  };
  const length = (base: number, posState: number): number => {
    if (bit(base + LEN_CHOICE) === 0) return tree(base + LEN_LOW + (posState << 3), 3);
    if (bit(base + LEN_CHOICE2) === 0) return 8 + tree(base + LEN_MID + (posState << 3), 3);
    return 16 + tree(base + LEN_HIGH, 8);
  };

  let pos = 0, state = 0, rep0 = 0, rep1 = 0, rep2 = 0, rep3 = 0;
  while (pos < size) {
    const posState = pos & ((1 << pb) - 1);
    if (bit(IS_MATCH + (state << 4) + posState) === 0) {
      // One byte, guessed from the byte before it and, after a match, the byte the match would have given.
      const before = pos > 0 ? out[pos - 1]! : 0;
      const base = LITERAL + 0x300 * (((pos & ((1 << lp) - 1)) << lc) + (before >> (8 - lc)));
      let symbol = 1;
      if (state >= 7) {
        if (rep0 >= pos) broken();
        let match = out[pos - rep0 - 1]!;
        while (symbol < 0x100) {
          const matchBit = (match >> 7) & 1;
          match <<= 1;
          const b = bit(base + ((1 + matchBit) << 8) + symbol);
          symbol = (symbol << 1) | b;
          if (matchBit !== b) break;
        }
      }
      while (symbol < 0x100) symbol = (symbol << 1) | bit(base + symbol);
      out[pos++] = symbol & 0xff;
      state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
      continue;
    }

    let len: number;
    if (bit(IS_REP + state) !== 0) {
      // A distance used recently.
      if (pos === 0) broken();
      if (bit(IS_REP_G0 + state) === 0) {
        if (bit(IS_REP0_LONG + (state << 4) + posState) === 0) {
          if (rep0 >= pos) broken();
          out[pos] = out[pos - rep0 - 1]!;
          pos++;
          state = state < 7 ? 9 : 11;
          continue;
        }
      } else {
        let distance: number;
        if (bit(IS_REP_G1 + state) === 0) {
          distance = rep1;
        } else {
          if (bit(IS_REP_G2 + state) === 0) {
            distance = rep2;
          } else {
            distance = rep3;
            rep3 = rep2;
          }
          rep2 = rep1;
        }
        rep1 = rep0;
        rep0 = distance;
      }
      len = length(REP_LEN, posState);
      state = state < 7 ? 8 : 11;
    } else {
      rep3 = rep2;
      rep2 = rep1;
      rep1 = rep0;
      len = length(LEN, posState);
      state = state < 7 ? 7 : 10;
      const slot = tree(POS_SLOT + (Math.min(len, 3) << 6), 6);
      if (slot < 4) {
        rep0 = slot;
      } else {
        const bits = (slot >> 1) - 1;
        rep0 = ((2 | (slot & 1)) * 2 ** bits);
        if (slot < 14) rep0 += reverseTree(POS + rep0 - slot, bits);
        else rep0 += direct(bits - 4) * 16 + reverseTree(ALIGN, 4);
      }
      // The largest distance marks the end of a stream that does not say its size.
      if (rep0 === 0xffffffff) break;
    }
    len += 2;
    // Copies only from what has been written, and never past the end.
    if (rep0 >= pos || pos + len > size) broken();
    for (const end = pos + len, back = rep0 + 1; pos < end; pos++) out[pos] = out[pos - back]!;
  }
  if (pos !== size) broken();
  return out;
}

/**
 * Biggest single table, and all tables of one map together, once unpacked. A map that arrives
 * unpacked can be 200 MB, so this keeps the memory an import needs about the same either way.
 */
export const LZMA_LIMITS = { table: 256 * 1024 * 1024, total: 256 * 1024 * 1024 } as const;

/** How many bytes a compressed table says it holds, or -1 if it is not one. Reads only the header. */
export function lzmaSize(lump: Uint8Array): number {
  if (lump.length < 17 || lump[0] !== 0x4c || lump[1] !== 0x5a || lump[2] !== 0x4d || lump[3] !== 0x41) return -1;
  return new DataView(lump.buffer, lump.byteOffset, lump.byteLength).getUint32(4, true);
}

/**
 * Unpacks one table as the engine stores it: 'LZMA', the unpacked size, the
 * packed size, five property bytes, then the stream. `expected` is the size
 * the map's own header gave; `budget` is what the map may still unpack.
 */
export function unpackLump(lump: Uint8Array, expected: number, budget: number): Uint8Array {
  const size = lzmaSize(lump);
  if (size < 0 || size !== expected) broken();
  if (size > LZMA_LIMITS.table || size > budget) throw new MapImportError('The map is too big once unpacked.');
  const packed = new DataView(lump.buffer, lump.byteOffset, lump.byteLength).getUint32(8, true);
  if (packed > lump.length - 17) broken();
  if (size === 0) return new Uint8Array(0);
  return lzmaDecode(lump.subarray(17, 17 + packed), lump.subarray(12, 17), size);
}
