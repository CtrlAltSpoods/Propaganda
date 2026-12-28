import { describe, expect, it } from 'vitest';
import { partGeometry } from '../shared/geometry.ts';
import { INK } from '../shared/palette.ts';
import { PROPS } from '../shared/props/catalog.ts';
import { naturalPropParts, PROP_PARTS } from '../shared/props/parts.ts';
import type { Part, Vec3 } from '../shared/types.ts';

function measure(parts: Part[]) {
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  let triangles = 0;
  for (const part of parts) {
    const pos = partGeometry(part).getAttribute('position');
    triangles += pos.count / 3;
    for (let i = 0; i < pos.count; i++) {
      [pos.getX(i), pos.getY(i), pos.getZ(i)].forEach((v, a) => {
        lo[a] = Math.min(lo[a]!, v);
        hi[a] = Math.max(hi[a]!, v);
      });
    }
  }
  return { lo, hi, triangles };
}

/** Pairs of unrotated boxes whose faces share a plane, overlap, and differ in colour: these flicker. */
function flickering(parts: Part[]): string[] {
  const boxes = parts.filter((p) => p.shape === 'box' && (p.rot ?? [0, 0, 0]).every((r) => Math.abs(r) < 1e-4));
  const found: string[] = [];
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
    if (a.color === b.color) return;
    for (let axis = 0; axis < 3; axis++) {
      const overlap = [0, 1, 2].filter((o) => o !== axis).every((o) =>
        Math.min(a.pos[o]! + a.size[o]! / 2, b.pos[o]! + b.size[o]! / 2)
        - Math.max(a.pos[o]! - a.size[o]! / 2, b.pos[o]! - b.size[o]! / 2) > 0.002);
      if (!overlap) continue;
      for (const s of [-1, 1]) {
        const fa = a.pos[axis]! + (s * a.size[axis]!) / 2, fb = b.pos[axis]! + (s * b.size[axis]!) / 2;
        // Undersides on the floor are never seen.
        if (axis === 1 && s === -1 && fa < 0.01) continue;
        if (Math.abs(fa - fb) < 0.0008) found.push(`${a.color} ${a.pos} / ${b.color} ${b.pos} axis ${axis}`);
      }
    }
  }));
  return found;
}

describe.each([...PROPS.values()].map((d) => [d.id, d] as const))('prop %s', (id, def) => {
  const styles = [['poster', PROP_PARTS[id] ?? [], 1600], ['natural', naturalPropParts(id) ?? [], 6500]] as const;

  it.each(styles)('fills its hit box in the %s style, within budget', (_style, parts, budget) => {
    expect(parts.length).toBeGreaterThan(3);
    const { lo, hi, triangles } = measure([...parts]);
    expect(Math.abs(lo[1]), 'stands on the floor').toBeLessThan(0.015);
    for (const a of [0, 1, 2] as const) {
      expect(lo[a], `low ${a}`).toBeGreaterThan((a === 1 ? 0 : -def.size[a] / 2) - 0.015);
      expect(hi[a], `high ${a}`).toBeLessThan((a === 1 ? def.size[a] : def.size[a] / 2) + 0.015);
      expect((hi[a] - lo[a]) / def.size[a], `fills axis ${a}`).toBeGreaterThan(0.88);
    }
    expect(triangles).toBeLessThan(budget);
  });

  it('has no flickering faces', () => {
    expect(flickering([...PROP_PARTS[id]!])).toEqual([]);
  });

  it('uses palette ink on poster maps and full materials on natural ones', () => {
    const inks: string[] = Object.values(INK);
    for (const p of PROP_PARTS[id]!) expect(inks).toContain(p.color);
    for (const p of naturalPropParts(id)!) {
      expect(p.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(p.roughness).toBeGreaterThan(0);
      expect(p.metalness).toBeLessThanOrEqual(1);
    }
  });
});

it('has shapes for exactly the catalogue props', () => {
  expect(Object.keys(PROP_PARTS).sort()).toEqual([...PROPS.keys()].sort());
  expect(naturalPropParts('toString')).toBeNull();
});
