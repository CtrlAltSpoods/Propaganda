/** Musical Chairs on the server: keeps time, judges who made each change, and deals with whoever did not. */
import {
  CHANGE_COVER_MS, CHANGE_MISS_SHARE, CHANGE_MS, SCORE_CHANGE, changeTimes, seatProgress, type ChairsView, type Seat,
} from '../../../shared/modes/musical_chairs.ts';
import type { Vec3 } from '../../../shared/types.ts';
import type { ModeDef, ModePlayer } from './api.ts';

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
/** A prop whose taunt fell due while music played blurts it out this long after, and up to as long again. */
const TAUNT_AFTER_MS = 5000;

export const mode: ModeDef = {
  id: 'musical_chairs',
  create(room) {
    let chairs: MusicalChairs | null = null;
    const sitter = (p: ModePlayer): Sitter => ({ id: p.id, pos: p.move.pos, prop: p.prop?.id ?? null });

    function start(endsAt: number): void {
      const now = room.now();
      for (const p of room.live('prop')) {
        room.land(p);
        // It is a new object from here on, also to a bot that had its eye on the old one.
        room.loseTrack(p);
        if (p.autoTauntAt && p.autoTauntAt <= endsAt) p.autoTauntAt = endsAt + TAUNT_AFTER_MS * (1 + room.rng());
      }
      for (const h of room.live('hunter')) h.blindedUntil = Math.max(h.blindedUntil, now + CHANGE_COVER_MS);
      room.emit('music');
    }

    function stop(made: string[], missed: string[]): void {
      for (const id of made) room.player(id)!.score += SCORE_CHANGE;
      room.emit('stop', { n: missed.length });
      if (made.length) room.emit('made', { n: SCORE_CHANGE }, made);
      for (const id of missed) {
        const p = room.player(id)!;
        // Health is rounded when a prop changes, so what is left of the second half may be a point over.
        const left = p.hp - p.maxHp * CHANGE_MISS_SHARE;
        if (left <= 1) {
          room.putOut(p);
          continue;
        }
        p.hp = Math.round(left);
        room.taunt(p);
        room.emit('missed', undefined, [id]);
      }
      room.changed();
    }

    return {
      huntStart() {
        chairs = new MusicalChairs(room.now(), room.phaseEndsAt);
      },

      tick() {
        if (room.phase !== 'hunting') return;
        const ev = chairs?.update(room.now(), room.live('prop').map(sitter));
        if (ev?.what === 'start') start(ev.endsAt);
        else if (ev) stop(ev.made, ev.missed);
      },

      /** Nobody leaves their body while they still have to move it. */
      mayFly: (p) => !chairs || chairs.settled(p.id, p.move.pos, p.prop?.id ?? null),

      view: (viewer): ChairsView => ({
        id: 'musical_chairs', endsAt: chairs?.endsAt ?? 0, nextAt: chairs?.nextAt ?? 0,
        seat: viewer?.alive && viewer.role === 'prop' ? chairs?.seat(viewer.id) ?? null : null,
      }),
    };
  },
};
