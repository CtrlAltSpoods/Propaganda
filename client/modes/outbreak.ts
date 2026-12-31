/** Outbreak in the page: the clock that runs faster, the count of survivors, and the wording. */
import type { OutbreakView } from '../../shared/modes/outbreak.ts';
import type { ClientMode } from './api.ts';

export const mode: ClientMode = {
  id: 'outbreak',

  hud(hud, view, ctx) {
    const v = view as OutbreakView | null;
    if (!v) return null;
    const hunting = hud.phase === 'hunting';
    const left = hud.phase === 'hiding' ? v.start : v.left;
    return {
      // The clock counts its own seconds, which pass faster than real ones once somebody is caught.
      ...(hunting && { secondsLeft: Math.max(0, Math.ceil(((ctx.phaseEndsAt - ctx.now) / 1000) * v.rate)) }),
      left: { n: left, word: left === 1 ? 'survivor' : 'survivors' },
      note: !hunting ? 'One hunter. Everyone caught joins the hunt.'
        : v.left === 1 && v.start > 1 ? `Last survivor. The clock runs ${v.rate.toFixed(1)} times as fast.`
          : v.rate > 1 ? `The clock runs ${v.rate.toFixed(1)} times as fast.` : 'The clock speeds up with every catch.',
      alert: hunting && v.left === 1 && v.start > 1,
      ...(hud.role === 'hunter' && { detail: 'Catch them all before time runs out' }),
    };
  },

  event(ev, ctx) {
    const who = ev.victim ? ctx.nameOf(ev.victim) : 'Someone';
    switch (ev.kind) {
      case 'spread':
        ctx.feed(`${ev.n} still hiding. The clock speeds up.`);
        break;
      case 'last':
        if (ev.victim === ctx.selfId) ctx.toast('You are the last survivor. Hold out until the clock runs down.', 'good');
        else ctx.feed(`${who} is the last survivor`);
        break;
      case 'benched':
        ctx.feed(`${who} stamped too much furniture and starts again`);
        break;
    }
  },
};
