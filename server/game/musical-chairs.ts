/** Keeps time for a round of Musical Chairs and judges who made each change. Pure: no sockets, no timers. */
import { CHANGE_MS, changeTimes, seatProgress, type Seat } from '../../shared/musical-chairs.ts';
import type { Vec3 } from '../../shared/types.ts';

/** A prop that is still in. */
export interface Sitter extends Seat {
  id: string;
}

export type ChairsEvent =
  | { what: 'start'; endsAt: number }
  | { what: 'stop'; made: string[]; missed: string[] };

export class MusicalChairs {
  private readonly times: number[];
  private readonly seats = new Map<string, Seat>();
  /** When the music that is playing stops; 0 while there is none. */
  endsAt = 0;

  constructor(huntStart: number, huntEnd: number) {
    this.times = changeTimes(huntStart, huntEnd);
  }

  /** When the music next starts; 0 when it will not again. */
  get nextAt(): number {
    return this.times[0] ?? 0;
  }

  /** What this prop has to get away from, or null while no music plays. */
  seat(id: string): Seat | null {
    return this.seats.get(id) ?? null;
  }

  /** Has this prop done all it must? Always true while no music plays. */
  settled(id: string, pos: Vec3, prop: string | null): boolean {
    const from = this.seats.get(id);
    return !from || seatProgress(from, pos, prop).done;
  }

  /** Call every tick of the hunt with the props still in. */
  update(now: number, props: readonly Sitter[]): ChairsEvent | null {
    if (this.endsAt) {
      if (now < this.endsAt) return null;
      const made: string[] = [], missed: string[] = [];
      for (const p of props) {
        // Someone the music did not find in their place has nothing to answer for.
        if (this.seats.has(p.id)) (this.settled(p.id, p.pos, p.prop) ? made : missed).push(p.id);
      }
      this.endsAt = 0;
      this.seats.clear();
      return { what: 'stop', made, missed };
    }
    if (!this.times.length || now < this.times[0]!) return null;
    this.times.shift();
    this.endsAt = now + CHANGE_MS;
    // A copy, as the server moves its positions in place.
    for (const p of props) this.seats.set(p.id, { pos: [p.pos[0], p.pos[1], p.pos[2]], prop: p.prop });
    return { what: 'start', endsAt: this.endsAt };
  }
}