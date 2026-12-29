import { describe, expect, it } from 'vitest';
import { MENU_LOOP, MENU_STILL, menuCast, menuProps, menuWatched } from '../client/render/menu-stage.ts';

const STEP = 1 / 60;

describe('the scene behind the main menu', () => {
  it('uses props that exist', () => {
    expect(menuProps().every(Boolean)).toBe(true);
  });

  it('keeps the furniture perfectly still while the inspector is looking', () => {
    let watched = 0;
    for (let t = 0; t < MENU_LOOP; t += STEP) {
      if (!menuWatched(t) || !menuWatched(t + STEP)) continue;
      watched++;
      expect(menuCast(t + STEP).slice(1)).toEqual(menuCast(t).slice(1));
    }
    expect(watched).toBeGreaterThan(100);
    expect(menuWatched(MENU_STILL)).toBe(true);
  });

  it('never makes anyone jump, not even where the loop begins again', () => {
    for (let t = 0; t < MENU_LOOP * 1.1; t += STEP) {
      const a = menuCast(t), b = menuCast(t + STEP);
      a.forEach((p, i) => expect(Math.hypot(...p.pos.map((v, k) => v - b[i]!.pos[k]!))).toBeLessThan(0.12));
    }
  });

  it('lets nobody walk into anybody', () => {
    for (let t = 0; t < MENU_LOOP; t += 0.1) {
      const all = menuCast(t);
      for (const a of all) for (const b of all) if (a !== b) expect(Math.hypot(a.pos[0] - b.pos[0], a.pos[2] - b.pos[2]), `${a.id} ${b.id} at ${t}`).toBeGreaterThan(0.6);
    }
  });
});
