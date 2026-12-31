/** Hot Potato in the page: everyone's hunting time by the clock, and the wording. */
import { hunted, type HotPotatoView } from '../../shared/modes/hot_potato.ts';
import { clock } from '../ui/format.ts';
import type { ClientMode } from './api.ts';

const time = (ms: number) => clock(Math.floor(ms / 1000));

export const mode: ClientMode = {
  id: 'hot_potato',

  hud(hud, view, ctx) {
    const v = view as HotPotatoView | null;
    if (!v) return null;
    const times = hunted(v, ctx.now);
    const mine = times.find((t) => t.id === ctx.selfId), least = times[0];
    const holding = v.holder === ctx.selfId;
    const holder = ctx.room?.players.find((p) => p.id === v.holder)?.name ?? 'Someone';
    const leading = !!mine && !!least && Math.floor(mine.ms / 1000) <= Math.floor(least.ms / 1000);
    return {
      ...(mine && { left: { n: time(mine.ms), word: 'you hunted' } }),
      ...(least && { right: { n: time(least.ms), word: hud.phase === 'hiding' || hud.phase === 'hunting' ? 'least so far' : 'the least' } }),
      keep: true,
      note: hud.phase === 'hiding' ? 'The least time spent hunting wins.'
        : holding ? 'Catch anyone to swap places with them.'
          : v.safe?.id === ctx.selfId && ctx.now < v.safe.until ? `Nobody can catch you for ${Math.ceil((v.safe.until - ctx.now) / 1000)} s. Find a disguise.`
          : leading ? `${holder} hunts. You are in the lead.` : `${holder} hunts.`,
      ...(holding && { detail: 'Catch someone to swap places' }),
      ...(holding && v.why && hud.phase === 'hunting' && {
        blindfold: {
          caught: 'You were caught, so you hunt now. Your time is running, and everyone is moving.',
          dropped: 'The last hunter went away, so you hunt now. Your time is running, and everyone is moving.',
          desk: 'You stamped too much innocent furniture. Fill in the forms, and then you may carry on at full health.',
        }[v.why],
      }),
    };
  },

  event(ev, ctx) {
    const by = ev.by ? ctx.nameOf(ev.by) : 'The hunter', victim = ev.victim ? ctx.nameOf(ev.victim) : 'Someone';
    switch (ev.kind) {
      case 'swap':
        if (ev.by === ctx.selfId) ctx.toast(`${victim} hunts now. Run, and find a disguise.`, 'good');
        else if (ev.victim !== ctx.selfId) ctx.feed(`${victim} hunts now`);
        break;
      case 'safe':
        ctx.feed(`You cannot catch ${victim} back for ${ev.n} s`);
        break;
      case 'dropped':
        ctx.feed(ev.by ? `${by} went away, so ${victim} hunts now` : `The hunter left, so ${victim} hunts now`);
        break;
      case 'desk':
        ctx.feed(`${victim} stamped too much furniture and has forms to fill in`);
        break;
    }
  },
};
