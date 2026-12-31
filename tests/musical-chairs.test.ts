import { describe, expect, it } from 'vitest';
import { MusicalChairs, type Sitter } from '../server/game/musical-chairs.ts';
import { DEFAULT_SETTINGS } from '../shared/constants.ts';
import { CHANGE_DISTANCE, CHANGE_EVERY_MS, CHANGE_MS, CHANGE_TAIL_MS, changeTimes, seatProgress } from '../shared/musical-chairs.ts';

const at = (id: string, x: number, prop: string | null): Sitter => ({ id, pos: [x, 0, 0], prop });

describe('musical chairs: the clock and the judging', () => {
  it('plays four times in a hunt of the usual length, and never too near its end', () => {
    expect(changeTimes(0, DEFAULT_SETTINGS.huntSeconds * 1000)).toEqual([45_000, 90_000, 135_000, 180_000]);
    expect(changeTimes(0, 60_000)).toEqual([]);
    for (let s = 60; s <= 600; s++) {
      for (const t of changeTimes(500, 500 + s * 1000)) expect(t + CHANGE_MS + CHANGE_TAIL_MS).toBeLessThanOrEqual(500 + s * 1000);
    }
  });

  it('asks for another kind of object and for the distance, both at once', () => {
    const from = { pos: [0, 0, 0] as [number, number, number], prop: 'crate' };
    expect(seatProgress(from, [0, 0, 0], 'crate')).toEqual({ changed: false, left: CHANGE_DISTANCE, done: false });
    expect(seatProgress(from, [CHANGE_DISTANCE, 0, 0], 'crate').done).toBe(false);
    expect(seatProgress(from, [3, 0, 0], 'barrel')).toEqual({ changed: true, left: CHANGE_DISTANCE - 3, done: false });
    expect(seatProgress(from, [CHANGE_DISTANCE, 0, 0], 'barrel').done).toBe(true);
    expect(seatProgress({ ...from, prop: null }, [9, 0, 0], null).done).toBe(false);
  });

  it('starts, waits and judges, then does it again', () => {
    const m = new MusicalChairs(0, 210_000);
    expect(m.nextAt).toBe(CHANGE_EVERY_MS);
    expect(m.update(CHANGE_EVERY_MS - 1, [at('a', 0, 'crate')])).toBeNull();
    expect(m.settled('a', [0, 0, 0], 'crate')).toBe(true);

    const a = at('a', 0, 'crate');
    expect(m.update(CHANGE_EVERY_MS, [a, at('b', 0, 'crate'), at('c', 0, 'crate')])).toEqual({ what: 'start', endsAt: CHANGE_EVERY_MS + CHANGE_MS });
    a.pos[0] = 9;
    expect(m.seat('a')).toEqual({ pos: [0, 0, 0], prop: 'crate' });
    expect(m.update(CHANGE_EVERY_MS + CHANGE_MS - 1, [])).toBeNull();
    // c was caught meanwhile, and z was never there when it began.
    expect(m.update(CHANGE_EVERY_MS + CHANGE_MS, [at('a', 9, 'barrel'), at('b', 9, 'crate'), at('z', 0, 'crate')]))
      .toEqual({ what: 'stop', made: ['a'], missed: ['b'] });
    expect(m.seat('a')).toBeNull();
    expect(m.nextAt).toBe(CHANGE_EVERY_MS * 2);
  });
});