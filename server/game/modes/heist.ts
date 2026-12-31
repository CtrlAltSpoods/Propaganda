/**
 * Prop Heist on the server: the props must steal the Gander's golden eggs, so nobody can sit still all round.
 * The heist itself is in ../heist.ts; this file fits it to a room.
 */
import { CATCH_HEAL, colliderFor, HUNTER_HP, SCORE_CATCH } from '../../../shared/constants.ts';
import { ALARM_MS, eggGoal, eggsOut, SAFE_MS, SCORE_EGG, type HeistView } from '../../../shared/modes/heist.ts';
import type { Vec3 } from '../../../shared/types.ts';
import { eggSpots, Heist, type EggSpot, type Thief } from '../heist.ts';
import type { ModeDef } from './api.ts';

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** How long finding places for the eggs may hold up one tick. Hiding takes at least ten seconds, so there is time. */
const SEARCH_MS = 1.5;
/** Bots go for no egg with a hunter this near it. */
const BOT_CLEAR = 9;

export const mode: ModeDef = {
  id: 'heist',
  needsNav: true,
  create(room) {
    let search: Generator<void, EggSpot[], void> | null = null;
    let spots: EggSpot[] = [];
    let heist: Heist | null = null;
    let alarm: HeistView['alarm'];
    /** Which egg each bot is after. */
    const wants = new Map<string, number>();
    /** Those who were caught at least once. */
    const found = new Set<string>();
    /** Until when those caught lately are safe, by server time. */
    const safe = new Map<string, number>();
    const spared = (id: string) => room.now() < (safe.get(id) ?? 0);

    const goal = () => eggGoal(room.live('prop').length, room.live('hunter').length, room.rules.huntSeconds);

    function look(ms: number): void {
      const until = performance.now() + ms;
      while (search && performance.now() < until) {
        const step = search.next();
        if (!step.done) continue;
        spots = step.value;
        search = null;
      }
    }

    return {
      roundStart() {
        if (room.nav && room.map) search = eggSpots(room.nav, room.map, room.props, () => room.rng());
      },

      huntStart() {
        look(Infinity);
        const props = room.live('prop').length;
        const h = new Heist(room.world!, spots, () => room.rng(), goal(), eggsOut(props), room.now());
        if (h.playable) heist = h;
        else room.say('There is nowhere on this map to put an egg, so this round is played as Classic.');
      },

      tick(dt) {
        if (search) look(SEARCH_MS);
        if (!heist || room.phase !== 'hunting') return;
        const thieves = room.live('prop').map((p): Thief => ({ id: p.id, pos: p.move.pos, able: !p.flying && !spared(p.id), ...colliderFor(p.prop) }));
        for (const { by, pos } of heist.tick(room.now(), dt, thieves, room.live('hunter').map((h) => h.move.pos))) {
          const p = room.player(by);
          if (p) {
            p.score += SCORE_EGG;
            p.tally.eggs = (p.tally.eggs ?? 0) + 1;
          }
          // Everyone hears that an egg is gone and where from. Only the thief is told who it was.
          room.emit('stolen', { pos: [...pos] as Vec3, n: heist.stolen });
          room.emit('yours', {}, [by]);
          room.noise(pos);
          alarm = { p: [...pos] as Vec3, until: Math.round(room.now() + ALARM_MS) };
          room.changed();
        }
      },

      hit(hunter, victim) {
        if (spared(victim.id)) {
          room.emit('spared', {}, [hunter.id]);
          return true;
        }
        heist?.hit(victim.id);
        return false;
      },

      /** A caught thief starts again as far from the hunters as can be, with no disguise. Their tricks are not refilled. */
      catch(victim, by) {
        if (!heist) return false;
        found.add(victim.id);
        wants.delete(victim.id);
        safe.set(victim.id, room.now() + SAFE_MS);
        by.score += SCORE_CATCH;
        by.catches++;
        if (victim.brain) by.tally.bots++;
        else by.tally.people++;
        by.hp = Math.min(HUNTER_HP, by.hp + CATCH_HEAL);
        const { decoys, leaflets } = victim;
        room.setRole(victim, 'prop');
        victim.decoys = decoys;
        victim.leaflets = leaflets;
        const hunters = room.live('hunter');
        const clear = (s: { pos: Vec3 }) => Math.min(...hunters.map((h) => dist(h.move.pos, s.pos)));
        const spawn = [...room.map!.def.spawns.props].sort((a, b) => clear(b) - clear(a))[Math.floor(room.rng() * 3)];
        if (spawn) room.respawn(victim, spawn);
        room.changed();
        return true;
      },

      roundEnd(result) {
        return heist ? { ...result, survivors: room.live('prop').filter((p) => !found.has(p.id)).map((p) => p.id) } : undefined;
      },

      winCheck({ timeUp }) {
        if (!heist) return undefined;
        const { stolen, goal } = heist;
        if (heist.won) return { winner: 'props', reason: 'mode', headline: 'The heist is done', text: `The props got away with all ${goal} golden eggs.` };
        if (timeUp) return { winner: 'hunters', reason: 'mode', headline: 'The heist has failed', text: `Time ran out with ${stolen} of ${goal} eggs stolen.` };
        return undefined;
      },

      view(viewer): HeistView | null {
        if (!heist) return room.phase === 'hiding' ? { id: 'heist', stolen: 0, goal: goal(), eggs: [] } : null;
        const view = heist.snap(viewer?.id ?? '', viewer?.move.pos ?? null);
        // Under leaflets nothing is said of who is near, so that clearing them away in the page shows no one.
        if (viewer?.role === 'hunter' && room.now() < viewer.blindedUntil) for (const e of view.eggs) delete e.busy;
        const told = alarm && room.now() < alarm.until && viewer?.role !== 'prop';
        return { id: 'heist', ...view, ...(told && { alarm }), ...(viewer && spared(viewer.id) && { safe: Math.round(safe.get(viewer.id)!) }) };
      },

      spared: (p) => spared(p.id),

      errand(p) {
        if (!heist || room.phase !== 'hunting' || spared(p.id)) return null;
        const { eggs } = heist;
        const had = eggs.find((e) => e.id === wants.get(p.id));
        if (had) return had.spot.pos;
        wants.delete(p.id);
        const taken = new Set([...wants].filter(([id]) => room.player(id)?.role === 'prop').map(([, egg]) => egg));
        const hunters = room.live('hunter');
        const next = eggs.filter((e) => !taken.has(e.id) && hunters.every((h) => dist(h.move.pos, e.spot.pos) > BOT_CLEAR))
          .sort((a, b) => dist(a.spot.pos, p.move.pos) - dist(b.spot.pos, p.move.pos))[0];
        if (!next) return null;
        wants.set(p.id, next.id);
        return next.spot.pos;
      },
    };
  },
};
