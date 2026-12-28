import { describe, expect, it } from 'vitest';
import { fitLines, posterArt } from '../client/render/posters.ts';
import { inkStep, inkThin, styleFor, SURF } from '../client/render/look.ts';
import { mergeParts } from '../client/render/world.ts';
import { personParts } from '../client/render/characters.ts';
import { POSTERS } from '../shared/posters.ts';
import { starterMap } from '../shared/maps/starter.ts';
import type { Part } from '../shared/types.ts';

const parts: Part[] = [
  { shape: 'box', size: [1, 1, 1], pos: [0, 0.5, 0], color: '#ff0000' },
  { shape: 'box', size: [1, 1, 1], pos: [2, 0.5, 0], color: '#00ff00', surface: 'metal' },
  { shape: 'cylinder', size: [1, 1, 1], pos: [4, 0.5, 0], color: '#0000ff', surface: 'glass', seg: 8 },
];

describe('renderer geometry', () => {
  it('merges parts with a colour and surface kind per vertex', () => {
    const g = mergeParts(parts, false)!;
    const n = g.getAttribute('position').count;
    expect(n).toBe(72); // two boxes, 12 triangles each
    expect(g.getAttribute('normal').count).toBe(n);
    expect(g.getAttribute('color').getX(0)).toBeCloseTo(1);
    expect(g.getAttribute('color').getY(36)).toBeCloseTo(1);
    expect(g.getAttribute('aSurf').getX(0)).toBe(SURF.matte);
    expect(g.getAttribute('aSurf').getX(36)).toBe(SURF.metal);
    expect(g.getAttribute('aPbr').getY(36)).toBeGreaterThan(0.5);
  });

  it('keeps glass apart, so it can be drawn see-through', () => {
    const g = mergeParts(parts, true)!;
    g.computeBoundingBox();
    expect(g.boundingBox!.min.x).toBeCloseTo(3.5, 1);
    expect(mergeParts(parts.slice(0, 2), true)).toBeNull();
  });

  it('smooths round shapes without changing their outline', () => {
    const flat = mergeParts(parts, true)!, round = mergeParts(parts, true, true)!;
    expect(round.getAttribute('position').count).toBe(flat.getAttribute('position').count);
  });

  it('builds people for both teams', () => {
    for (const role of ['hunter', 'prop'] as const) {
      for (let v = 0; v < 8; v++) {
        const limbs = personParts(role, v);
        for (const list of Object.values(limbs)) expect(mergeParts(list, false)).not.toBeNull();
      }
    }
  });
});

describe('posters', () => {
  const measure = (s: string) => s.length * 0.5;

  it('wraps a headline to set it as large as the space allows', () => {
    const one = fitLines('TRUST NO CHAIR', 100, 20, measure);
    expect(one.lines).toEqual(['TRUST NO CHAIR']);
    const tall = fitLines('TRUST NO CHAIR', 100, 300, measure);
    expect(tall.lines.length).toBeGreaterThan(1);
    expect(tall.lines.join(' ')).toBe('TRUST NO CHAIR');
    expect(tall.size).toBeGreaterThan(one.size);
    for (const l of tall.lines) expect(measure(l) * tall.size).toBeLessThanOrEqual(100 + 1e-6);
  });

  it('fits every poster and wraps art numbers around', () => {
    for (const p of POSTERS) expect(fitLines(p.headline, 200, 120, measure).size).toBeGreaterThan(0);
    expect(posterArt(POSTERS.length)).toBe(POSTERS[0]);
    expect(posterArt(-1)).toBe(POSTERS[POSTERS.length - 1]);
  });
});

describe('map styles', () => {
  it('uses the poster look unless a map asks for the natural one', () => {
    const map = starterMap({ id: 't', name: 'T', tagline: '', description: '' });
    expect(styleFor(map)).toBe('poster');
    expect(styleFor({ ...map, look: { ...map.look, style: 'natural' } })).toBe('natural');
  });
});

describe('key lines', () => {
  it('samples whole texels apart at every window height', () => {
    for (let h = 1; h <= 4400; h++) {
      const step = inkStep(h);
      expect(Number.isInteger(step)).toBe(true);
      expect(step).toBeGreaterThanOrEqual(1);
    }
    expect(inkStep(720)).toBe(1);
    expect(inkStep(1271)).toBe(1);
    expect(inkStep(1906)).toBe(2);
    expect(inkStep(2880)).toBe(3);
  });
});

describe('key lines on small screens', () => {
  it('leaves desktop sizes alone and thins lines below them', () => {
    for (const h of [900, 1080, 1271, 1440, 2160]) expect(inkThin(h)).toBe(0);
    expect(inkThin(450)).toBeCloseTo(1);
    expect(inkThin(312)).toBeGreaterThan(inkThin(540));
    expect(inkThin(0)).toBeGreaterThan(0);
  });
});
