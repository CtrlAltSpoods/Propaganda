/**
 * Hot Potato on the server. The one hunter's time runs until they catch someone, who then takes the stamp
 * while the catcher runs and hides. Nobody is ever out. The clock itself is in shared/modes/hot_potato.ts.
 */
import {
  HOT_POTATO, StampClock, firstHunter, nameList, quietFor, safePoints, seconds, type HotPotatoView,
} from '../../../shared/modes/hot_potato.ts';
import type { ModeDef, ModePlayer, Verdict } from './api.ts';

export const mode: ModeDef = {
  id: 'hot_potato',
  create(room) {
    let clock = new StampClock('');
    /** When the holder's turn began, for the clocks on everyone's screen; 0 before the hunt. */
    let since = 0;
    /** Why the holder is blindfolded, for the words on it. */
    let why: HotPotatoView['why'] = null;
    let safe: HotPotatoView['safe'] = null;
    /** Decoys and leaflets are for the whole round, so catching someone does not hand out new ones. */
    const kit = new Map<string, { decoys: number; leaflets: number }>();
    /** What the holder was last seen doing, to notice one who has gone away. */
    let stirred = 0;
    let pose = '';
    let awaySince = 0;

    const here = (p: ModePlayer) => p.brain !== null || p.link !== null;
    const poseOf = (p: ModePlayer) => `${p.move.pos.map((v) => v.toFixed(2)).join()},${p.yaw.toFixed(3)},${p.shootReadyAt},${p.megaphoneReadyAt}`;

    /** Hands the stamp to `to`, who starts far away under a blindfold. `from` hides where they stand. */
    function pass(to: ModePlayer, from: ModePlayer | undefined, because: 'caught' | 'dropped'): void {
      const now = room.now();
      kit.set(to.id, { decoys: to.decoys, leaflets: to.leaflets });
      clock.pass(to.id, now);
      if (from) {
        room.setRole(from, 'prop', true);
        Object.assign(from, kit.get(from.id));
      }
      room.setRole(to, 'hunter');
      if (room.phase === 'hunting') {
        since = now;
        room.fold(to, HOT_POTATO.foldMs);
        why = because;
        stirred = now + HOT_POTATO.foldMs;
      }
      safe = from && because === 'caught' ? { id: from.id, until: now + HOT_POTATO.safeMs } : null;
      awaySince = 0;
      room.changed();
    }

    /** The holder left, lost their connection, or fell asleep. */
    function drop(from: ModePlayer | undefined): void {
      const all = room.live().filter((p) => p.id !== clock.holder);
      const able = all.filter(here);
      const next = clock.next((able.length ? able : all).map((p) => p.id), room.now(), () => room.rng());
      const to = next === null ? undefined : room.player(next);
      if (!to) return;
      if (from) clock.charge(from.id, HOT_POTATO.quitCostMs);
      pass(to, from, 'dropped');
      room.emit('dropped', { victim: to.id, ...(from && { by: from.id }) });
    }

    function finish(reason: 'time' | 'left'): Verdict {
      const now = room.now();
      clock.stop(now);
      since = 0;
      const all = room.live();
      const ids = clock.winners(all.map((p) => p.id), now, (id) => room.player(id)?.tally.taunts ?? 0);
      const best = ids.length ? seconds(clock.of(ids[0]!, now)) : 0;
      const names = ids.map((id) => room.player(id)!.name);
      const level = all.filter((p) => seconds(clock.of(p.id, now)) === best).length > ids.length ? ', and nobody level with them taunted more' : '';
      return {
        winner: 'nobody', reason, scored: true, winners: ids,
        headline: names.length > 2 ? `${names.length} players share the win` : `${nameList(names)} ${names.length === 1 ? 'wins' : 'win'}`,
        text: reason === 'left' ? 'There is nobody left to pass the stamp to.'
          : best === 0 ? names.length === 1 ? `They never had to hunt${level}.` : `None of them had to hunt${level}.`
          : `${names.length === 1 ? 'They' : 'Each'} hunted for only ${best} s${level}.`,
      };
    }

    return {
      roles(order) {
        const first = firstHunter(order.map((p, due) => ({ id: p.id, score: p.score, here: here(p), due })));
        for (const p of order) p.role = p.id === first ? 'hunter' : 'prop';
        clock = new StampClock(first);
      },

      huntStart() {
        since = room.now();
        clock.start(since);
        stirred = since;
      },

      tick() {
        const now = room.now();
        const holder = room.player(clock.holder);
        if (!holder?.inRound || !holder.alive) return drop(undefined);
        if (room.phase !== 'hunting') return;
        awaySince = here(holder) ? 0 : awaySince || now;
        const is = poseOf(holder);
        if (is !== pose || holder.brain) stirred = Math.max(stirred, now);
        pose = is;
        if ((awaySince && now - awaySince >= HOT_POTATO.awayMs) || now - stirred >= HOT_POTATO.idleMs) return drop(holder);
        if (safe && now >= safe.until) safe = null;
        const quiet = quietFor(now - since);
        if (quiet === null) return;
        for (const p of room.live('prop')) {
          // At different times, or they would all speak at once.
          if (p.autoTauntAt - now > quiet) p.autoTauntAt = now + quiet * (0.4 + 0.6 * room.rng());
        }
      },

      /** The stamp does not go straight back. */
      hit(hunter, victim) {
        if (safe?.id !== victim.id || room.now() >= safe.until) return false;
        room.emit('safe', { victim: victim.id, n: Math.ceil((safe.until - room.now()) / 1000) }, [hunter.id]);
        return true;
      },

      catch(victim, by) {
        by.catches++;
        if (victim.brain) by.tally.bots++;
        else by.tally.people++;
        pass(victim, by, 'caught');
        room.emit('swap', { by: by.id, victim: victim.id });
        return true;
      },

      /** The paperwork for all that innocent furniture takes a while, and the time runs on. */
      hunterDown(hunter) {
        hunter.hp = hunter.maxHp;
        room.fold(hunter, HOT_POTATO.deskMs);
        why = 'desk';
        stirred = room.now() + HOT_POTATO.deskMs;
        room.emit('desk', { victim: hunter.id });
        room.changed();
        return true;
      },

      /** Taunts break ties here, and give no points: those are seconds. */
      taunted(p) {
        p.tally.taunts++;
        return true;
      },

      winCheck(count) {
        if (room.live().length < 2) return finish('left');
        return count.timeUp ? finish('time') : null;
      },

      roundEnd() {
        const now = room.now();
        const length = room.huntingSince ? now - room.huntingSince : 0;
        for (const p of room.live()) {
          const spent = clock.of(p.id, now);
          p.score += safePoints(spent, length);
          p.tally.hid = Math.max(0, 1 - spent / Math.max(1, length));
        }
      },

      view(): HotPotatoView {
        const now = since || room.now();
        const spent: Record<string, number> = {};
        for (const p of room.live()) spent[p.id] = Math.round(clock.of(p.id, now));
        return { id: 'hot_potato', holder: clock.holder, since, spent, safe, why };
      },
    };
  },
};