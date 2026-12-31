/**
 * Hide and Hunt on the server: everyone hides, then everyone hunts. This file joins the rules in
 * ../hide-and-hunt.ts to the room. See api.ts for the hooks, and docs/ARCHITECTURE.md, "Game modes".
 *
 * Everyone is dealt in as a prop, so the hiding is the usual one, with nobody blindfolded. When the hunt
 * begins each disguise becomes a statue, which the room treats as something a stamp can strike (`targets`),
 * and its player becomes a hunter at the hunters' entrance.
 */
import {
  AUTO_TAUNT_MS, CATCH_HEAL, MEGAPHONE_RADIUS, SCORE_TAUNT, TAUNT_COUNT, moveParams,
} from '../../../shared/constants.ts';
import { HEAD_START_MS, type HideAndHuntView } from '../../../shared/modes/hide_and_hunt.ts';
import { getProp } from '../../../shared/props/catalog.ts';
import type { MoveState, PropDef, Vec3 } from '../../../shared/types.ts';
import { HideAndHunt, findScore, nearestProp, winScore, type Hider } from '../hide-and-hunt.ts';
import type { ModeDef, ModePlayer, ModeTarget, Verdict } from './api.ts';

/** How often a hunter is told that the prop they aim at is their own. */
const OWN_NOTICE_MS = 2500;
const COOLDOWN_SLACK_MS = 20;

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export const mode: ModeDef = {
  id: 'hide_and_hunt',
  create(room) {
    const rules = new HideAndHunt(() => room.rng());
    /** The hunt is on: the statues stand. */
    let began = false;
    let targets: ModeTarget[] = [];
    let owners: Record<string, string> = {};
    /** What is solid now, to tell when that changes. */
    let solid = '';
    const toldOwn = new Map<string, number>();
    const hadStatue = new Set<string>();

    const refresh = () => {
      targets = rules.standing.map((s) => ({ snap: s.snap, prop: s.prop, owner: s.owner }));
      owners = Object.fromEntries(rules.standing.map((s) => [s.id, s.owner]));
    };

    /**
     * Statues and decoys are solid during the hunt, as the furniture is, or walking into things would show
     * which are not furniture. The page does the same from the numbers it is sent, so these are those numbers.
     */
    const solidify = () => {
      const world = room.world;
      if (!world?.setSolids) return;
      const key = `${rules.standing.map((s) => s.id).join()}|${room.decoys.map((d) => d.id).join()}`;
      if (key === solid) return;
      solid = key;
      const boxes = rules.standing.map((s) => ({ size: s.prop.size, pos: s.snap.p, yaw: s.snap.yaw }));
      for (const d of room.decoys) {
        const def = getProp(room.map, d.prop);
        if (def) boxes.push({ size: def.size, pos: d.pos, yaw: d.yaw });
      }
      world.setSolids(boxes);
    };

    /** Where a disguise comes to rest: one that was in the air when the hiding ended falls first. */
    const rest = (p: ModePlayer, prop: PropDef): Vec3 => {
      const move: MoveState = { pos: [...p.move.pos], vel: [0, 0, 0], grounded: p.move.grounded };
      const world = room.world;
      if (world && !move.grounded) {
        const params = moveParams('prop', prop, true);
        for (let i = 0; i < 240 && !move.grounded; i++) world.step(move, { seq: 0, mx: 0, mz: 0, yaw: p.yaw, pitch: 0, buttons: 0 }, params);
      }
      return move.pos;
    };

    const gone = (statue: { owner: string; pos: Vec3; prop: PropDef }, by: string | null) => {
      room.event({ e: 'caught', victim: statue.owner, by, pos: statue.pos, prop: statue.prop.id });
      refresh();
      solidify();
      room.changed();
    };

    return {
      /** Everyone hides. Nobody's turn to hunt is used up. */
      roles(order) {
        for (const p of order) p.role = 'prop';
      },

      huntStart() {
        const now = room.now();
        const hiders: Hider[] = [];
        const players = room.live('prop');
        for (const p of players) {
          // Whoever never chose stays behind as the kind of object that stands nearest.
          const prop = p.prop ?? nearestProp(p.move.pos, room.props, (id) => getProp(room.map, id));
          if (!prop) continue;
          hiders.push({ owner: p.id, bot: p.brain !== null, prop, pos: rest(p, prop), yaw: p.locked ? p.lockedYaw : p.yaw, pitch: p.pitch });
          hadStatue.add(p.id);
        }
        rules.begin(hiders, now, room.phaseEndsAt - now);
        refresh();
        // Before anyone is put at the entrance, so nobody is put inside a statue that stands there.
        solidify();
        for (const p of players) {
          room.setRole(p, 'hunter');
          p.shootReadyAt = now + HEAD_START_MS;
          p.autoTauntAt = rules.statueOf(p.id) ? now + AUTO_TAUNT_MS : 0;
        }
        began = true;
        room.emit('hunt', { n: hiders.length });
      },

      tick(dt) {
        if (!began || room.phase !== 'hunting') return;
        const now = room.now();
        // Whoever left takes their statue along.
        for (const s of [...rules.standing]) {
          if (!room.player(s.owner) && rules.withdraw(s.owner, now)) gone(s, null);
        }
        solidify();
        for (const p of room.players()) {
          if (!p.inRound) continue;
          if (!rules.statueOf(p.id)) {
            p.autoTauntAt = 0;
            continue;
          }
          // A statue blurts one out now and then, as a prop does, and at once when its owner hangs about it.
          const lurks = p.alive && p.role === 'hunter' && rules.guard(p.id, p.move.pos, dt * 1000);
          if (lurks || (p.autoTauntAt && now >= p.autoTauntAt)) room.taunt(p, true);
        }
      },

      tauntFrom: (p) => (began ? rules.statueOf(p.id)?.pos : undefined),

      megaphone(hunter) {
        const at = hunter.move.pos;
        for (const s of rules.standing) {
          const owner = room.player(s.owner);
          if (owner && Math.hypot(s.pos[0] - at[0], s.pos[1] - at[1], s.pos[2] - at[2]) <= MEGAPHONE_RADIUS) room.taunt(owner, true);
        }
      },

      /** `taunt`: a hunter has their statue taunt, for the points a prop gets. `n` is the taunt. */
      act(p, msg) {
        if (msg.kind !== 'taunt' || !began || room.phase !== 'hunting' || !rules.statueOf(p.id)) return;
        const now = room.now();
        if (now < p.tauntReadyAt - COOLDOWN_SLACK_MS) return;
        p.score += SCORE_TAUNT;
        p.tally.taunts++;
        p.tally.acted = true;
        const id = msg.n !== undefined && Number.isInteger(msg.n) && msg.n >= 0 && msg.n < TAUNT_COUNT ? msg.n : undefined;
        room.taunt(p, false, id);
        room.changed();
      },

      targets: () => targets,

      struck(hunter, id) {
        const now = room.now();
        const hit = rules.strike(id, hunter.id, now);
        if (!hit) return true;
        if (hit.hit === 'own') {
          if (now - (toldOwn.get(hunter.id) ?? -Infinity) >= OWN_NOTICE_MS) {
            toldOwn.set(hunter.id, now);
            room.emit('own', {}, [hunter.id]);
          }
          return false;
        }
        const { statue } = hit;
        const owner = room.player(statue.owner);
        hunter.score += findScore;
        hunter.catches++;
        if (statue.bot) hunter.tally.bots++;
        else hunter.tally.people++;
        hunter.hp = Math.min(hunter.maxHp, hunter.hp + CATCH_HEAL);
        if (owner) owner.autoTauntAt = 0;
        room.emit('found', { by: hunter.id, n: rules.standing.length }, [statue.owner]);
        gone(statue, hunter.id);
        return true;
      },

      winCheck(count) {
        // While everyone hides there are no hunters, which must not end the round.
        if (!began) return null;
        const v = rules.verdict(count.timeUp, count.hunters);
        if (!v) return null;
        const hid = rules.hidCount;
        const won = v.winners.map((id) => room.player(id)).filter((p): p is ModePlayer => !!p);
        for (const p of room.players()) if (p.inRound) p.tally.hid = rules.stood(p.id);
        for (const p of won) {
          p.score += winScore(v);
          p.tally.survived = true;
        }
        const names = list(won.map((p) => p.name));
        const kind = (p: ModePlayer) => rules.statueOf(p.id)?.prop.name.toLowerCase() ?? 'prop';
        const result: Verdict = { winner: 'nobody', reason: 'mode', winners: won.map((p) => p.id), scored: true };
        switch (v.reason) {
          case 'last':
            return { ...result, headline: `${names} wins`, text: `Their ${kind(won[0]!)} was the last of ${hid} props standing.` };
          case 'time':
            return { ...result, headline: `${won.length} props were never found`, text: `Time ran out. ${names} share the win.` };
          case 'huntersOut':
            return { ...result, headline: `${won.length} props were never found`, text: `Every hunter stamped too much furniture. ${names} share the win.` };
          default:
            return { ...result, headline: 'Nobody wins', text: hid < 2 ? 'There were not two props to tell apart.' : 'The last props left with their players.' };
        }
      },

      view(viewer): HideAndHuntView {
        const view: HideAndHuntView = { id: 'hide_and_hunt', hid: rules.hidCount, standing: rules.standing.length, mine: null, found: false, lurking: false };
        if (!began) return view;
        if (!viewer) return { ...view, owners };
        const mine = rules.statueOf(viewer.id);
        return { ...view, mine: mine?.id ?? null, found: !mine && hadStatue.has(viewer.id), lurking: !!mine && viewer.alive && rules.lurking(viewer.id) };
      },
    };
  },
};
