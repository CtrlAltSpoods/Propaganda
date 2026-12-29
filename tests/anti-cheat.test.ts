import { describe, expect, it } from 'vitest';
import { alphaOf, SURE_CHECKS, SURE_MS, Suspicion } from '../client/anticheat/covers.ts';

describe('suspicion', () => {
  /** Looks every 100 ms; returns when it was sure, or null. */
  const watch = (looks: (boolean | null)[], every = 100) => {
    const s = new Suspicion();
    const i = looks.findIndex((hidden, n) => s.look(5000 + n * every, hidden));
    return i < 0 ? null : i * every;
  };
  const times = (n: number, v: boolean | null) => new Array<boolean | null>(n).fill(v);

  it('needs a full second without a break', () => {
    expect(watch(times(50, true))).toBe(SURE_MS);
    expect(watch(times(9, true))).toBeNull();
    expect(watch([...times(9, true), false, ...times(9, true), null, ...times(9, true)])).toBeNull();
    expect(watch(times(50, null))).toBeNull();
    expect(watch(times(50, false))).toBeNull();
  });

  it('does not take a stalled page for a cheat', () => {
    // Timers in the background run once a second, or slower.
    expect(watch(times(50, true), 1000)).toBeNull();
    // Slow but steady still needs enough looks.
    expect(watch(times(50, true), 400)).toBe((SURE_CHECKS - 1) * 400);
  });
});

it('reads how solid a colour is, however the browser writes it', () => {
  expect(['rgb(31, 58, 82)', 'color(srgb 0.1 0.2 0.3)', 'oklch(0.3 0.05 250)'].map(alphaOf)).toEqual([1, 1, 1]);
  expect(['rgba(0, 0, 0, 0)', 'transparent', 'rgba(31, 58, 82, 0.25)', 'color(srgb 0.1 0.2 0.3 / 0.25)', 'rgb(1 2 3 / 25%)'].map(alphaOf))
    .toEqual([0, 0, 0.25, 0.25, 0.25]);
});
