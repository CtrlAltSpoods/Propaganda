import { describe, expect, it } from 'vitest';
import { bleed, flipGreen, greenLean, greenPointsUp, type Picture, shrink, softShare } from '../tools/realistic/people-textures.ts';

/** A normal map of bumps, with green pointing up the picture as glTF wants. */
function bumps(size: number): Picture {
  const height = (x: number, y: number) =>
    Math.sin(x * 0.21) * 2 + Math.cos(y * 0.13 + x * 0.05) * 3 + 4 * Math.exp(-((x - size * 0.6) ** 2 + (y - size * 0.3) ** 2) / 90);
  const data = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++) {
    for (let x = 0; x < size; x++) {
      const dx = (height(x + 1, row) - height(x - 1, row)) / 2;
      // Up the picture is towards row 0.
      const dUp = (height(x, row - 1) - height(x, row + 1)) / 2;
      const n = [-dx, -dUp, 1];
      const len = Math.hypot(...n);
      const i = (row * size + x) * 4;
      data[i] = Math.round(((n[0]! / len) * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round(((n[1]! / len) * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round(((n[2]! / len) * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  return { data, width: size, height: size };
}

describe('the green channel of a normal map', () => {
  it('is told apart from its mirror image', () => {
    const up = bumps(96);
    expect(greenPointsUp(up)).toBe(true);
    expect(greenPointsUp(flipGreen(up))).toBe(false);
    const lean = greenLean(up);
    // Not a close call.
    expect(lean.down).toBeGreaterThan(lean.up * 20);
  });

  it('flips only green', () => {
    const p: Picture = { data: new Uint8Array([10, 20, 30, 40]), width: 1, height: 1 };
    expect([...flipGreen(p).data]).toEqual([10, 235, 30, 40]);
    expect(p.data[1]).toBe(20);
  });
});

describe('hair pictures', () => {
  it('shrink without greying strands next to clear pixels', () => {
    // One brown pixel beside three clear black ones.
    const p: Picture = { data: new Uint8Array([120, 80, 40, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), width: 2, height: 2 };
    const s = shrink(p, 2);
    expect([s.width, s.height]).toEqual([1, 1]);
    expect([...s.data]).toEqual([120, 80, 40, 64]);
  });

  it('are left alone at their own size', () => {
    const p = bumps(8);
    expect(shrink(p, 1)).toBe(p);
  });

  it('carry their colour outwards under clear pixels, a set distance', () => {
    const size = 9;
    const data = new Uint8Array(size * size * 4);
    const mid = (4 * size + 4) * 4;
    data.set([200, 150, 100, 255], mid);
    const out = bleed({ data, width: size, height: size }, 2);
    const at = (x: number, y: number) => [...out.data.subarray((y * size + x) * 4, (y * size + x) * 4 + 4)];
    expect(at(4, 4)).toEqual([200, 150, 100, 255]);
    expect(at(5, 5)).toEqual([200, 150, 100, 0]);
    expect(at(6, 4)).toEqual([200, 150, 100, 0]);
    // Further than asked: untouched.
    expect(at(7, 4)).toEqual([0, 0, 0, 0]);
    // Alpha is never changed.
    for (let i = 3; i < out.data.length; i += 4) expect(out.data[i]).toBe(data[i]);
  });

  it('are measured for soft edges', () => {
    const p: Picture = { data: new Uint8Array([0, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 128, 0, 0, 0, 60]), width: 2, height: 2 };
    expect(softShare(p)).toBe(0.5);
  });
});
