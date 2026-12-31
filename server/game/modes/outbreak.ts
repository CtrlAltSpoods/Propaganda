/**
 * Outbreak on the server. One hunter starts and everyone caught joins the hunt, which the room already
 * does for `caughtBecomeHunters`; the mode adds the quickening clock, the points and the result.
 */
import {
  OUTBREAK_BENCH_MS, OUTBREAK_HELD_OUT, OUTBREAK_LAST, OUTBREAK_OUTLAST, outbreakRate, type OutbreakView,
} from '../../../shared/modes/outbreak.ts';
import type { ModeDef } from './api.ts';

export const mode: ModeDef = {
  id: 'outbreak',
  create(room) {
    /** Props at the start of the round. */
    let start = 0;
    /** Clock seconds per real second, as it stands. */
    let rate = 1;
    /** Whoever began as a hunter, and everyone who caught somebody. They win when nobody survives. */
    const spreaders = new Set<string>();
    let lastCaught = '';

    return {
      roundStart() {
        start = room.live('prop').length;
        for (const h of room.live('hunter')) spreaders.add(h.id);
      },

      caught(victim, by) {
        spreaders.add(by.id);
        lastCaught = victim.id;
        const hiding = room.live('prop');
        for (const p of hiding) p.score += OUTBREAK_OUTLAST;
        if (!hiding.length) return;
        // The time left stays the same on the clock, and runs out faster from here.
        const next = outbreakRate(start, hiding.length);
        if (room.phase === 'hunting' && next !== rate) {
          const now = room.now();
          room.setClock(now + Math.max(0, room.phaseEndsAt - now) * (rate / next));
        }
        rate = next;
        room.emit('spread', { victim: victim.id, n: hiding.length });
        if (hiding.length === 1 && start > 1) room.emit('last', { victim: hiding[0]!.id });
        room.changed();
      },

      /** The outbreak cannot stamp itself out: a hunter with no health left starts again, and waits a while. */
      hunterDown(hunter) {
        room.respawn(hunter);
        hunter.hp = hunter.maxHp;
        hunter.shootReadyAt = room.now() + OUTBREAK_BENCH_MS;
        room.emit('benched', { victim: hunter.id });
        return true;
      },

      roundEnd(result) {
        if (result.reason === 'time') {
          const left = room.live('prop');
          const sole = left.length === 1 && start > 1 ? left[0]! : null;
          if (sole) sole.score += OUTBREAK_LAST;
          return {
            ...result,
            winners: left.map((p) => p.id),
            headline: sole ? `${sole.name} is the last survivor` : 'The survivors win',
            text: sole ? 'Everyone else was caught, and the clock ran out first.'
              : `Time ran out with ${left.length} of ${start} still hiding.`,
          };
        }
        if (result.reason === 'allCaught') {
          const last = room.player(lastCaught);
          if (last) last.score += OUTBREAK_HELD_OUT;
          return {
            ...result,
            winners: [...spreaders],
            headline: 'The outbreak wins',
            text: last && start > 1 ? `Nobody survived. ${last.name} held out the longest.` : 'Nobody survived.',
          };
        }
        return undefined;
      },

      view: (): OutbreakView => ({ id: 'outbreak', rate, start, left: room.live('prop').length }),
    };
  },
};
