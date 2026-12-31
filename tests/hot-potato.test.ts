import { describe, expect, it } from 'vitest';
import { StampClock, firstHunter, safePoints } from '../shared/hot-potato.ts';

const none = () => 0;

describe('the stamp clock', () => {
  it('counts only the holder, and only during the hunt', () => {
    const c = new StampClock('a');
    expect(c.of('a', 5000)).toBe(0);
    c.start(10_000);
    expect(c.of('a', 14_000)).toBe(4000);
    c.pass('b', 15_000);
    c.pass('a', 18_000);
    c.stop(20_000);
    expect([c.of('a', 99_000), c.of('b', 99_000), c.of('c', 99_000)]).toEqual([7000, 3000, 0]);
    expect([c.turnsOf('a'), c.turnsOf('b'), c.turnsOf('c')]).toEqual([2, 1, 0]);
  });

  it('charges nothing for a stamp passed on before the hunt', () => {
    const c = new StampClock('a');
    c.pass('b', 1000);
    c.start(5000);
    expect([c.holder, c.of('a', 6000), c.of('b', 6000), c.turnsOf('a')]).toEqual(['b', 0, 1000, 0]);
  });

  it('gives a dropped stamp to whoever has hunted least, and never back to the holder', () => {
    const c = new StampClock('a');
    c.start(0);
    c.pass('b', 5000);
    c.pass('c', 6000);
    expect(c.next(['a', 'b', 'c'], 7000, () => 0.99)).toBe('b');
    expect(c.next(['a', 'b', 'c', 'd'], 7000, () => 0)).toBe('d');
    expect(c.next(['c'], 7000, () => 0)).toBeNull();
  });

  it('lets the least time win, then the most taunts, then shares it', () => {
    const c = new StampClock('a');
    c.start(0);
    c.pass('b', 30_000);
    c.stop(60_400);
    expect(c.winners(['a', 'b'], 60_400, none)).toEqual(['a', 'b']);
    expect(c.winners(['a', 'b'], 60_400, (id) => (id === 'b' ? 1 : 0))).toEqual(['b']);
    expect(c.winners(['a', 'b', 'c', 'd'], 60_400, none)).toEqual(['c', 'd']);
    // No number of taunts makes up for a second of hunting.
    c.charge('c', 1000);
    expect(c.winners(['c', 'd'], 60_400, (id) => (id === 'c' ? 500 : 0))).toEqual(['d']);
  });
});

describe('points and turns', () => {
  it('is a point for each second not spent hunting', () => {
    expect([safePoints(0, 210_000), safePoints(60_000, 210_000), safePoints(240_000, 210_000)]).toEqual([210, 150, 0]);
  });

  it('starts with whoever leads and is here', () => {
    const p = (id: string, score: number, due: number, here = true) => ({ id, score, due, here });
    expect(firstHunter([p('a', 0, 0.5), p('b', 0, 0.2), p('c', 0, 0.9)])).toBe('b');
    expect(firstHunter([p('a', 100, 0.5), p('b', 90, 0.2), p('c', 210, 0.1, false)])).toBe('a');
  });
});
