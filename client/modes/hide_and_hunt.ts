/** Hide and Hunt in the page: the props left standing, the player's own prop, and the wording. */
import { HEAD_START_MS, type HideAndHuntView } from '../../shared/modes/hide_and_hunt.ts';
import type { ClientMode } from './api.ts';

const SECONDS = Math.round(HEAD_START_MS / 1000);

export const mode: ClientMode = {
  id: 'hide_and_hunt',

  hud(hud, view) {
    const v = view as HideAndHuntView | null;
    if (!v) return null;
    if (hud.phase === 'hiding') {
      const hiding = hud.propsLeft;
      return {
        left: { n: hiding, word: hiding === 1 ? 'player hiding' : 'players hiding' },
        right: { n: '', word: '' },
        note: 'Everyone is hiding. Your prop stays where you leave it, and then you hunt for the others.',
        ...(hud.role === 'prop' && hud.prop && { detail: 'Find a spot. It stays here when the hunt starts' }),
      };
    }
    const out = hud.role === 'hunter' && !hud.alive;
    return {
      left: { n: v.standing, word: v.standing === 1 ? 'prop standing' : 'props standing' },
      note: v.lurking ? 'Move away from your prop, or it will taunt.'
        : v.mine ? (v.standing === 2 ? 'Two props left. Find the other one to win.' : 'Your prop is still standing. Find the others.')
          : v.found ? 'Your prop was found. Keep hunting for points.'
            : out ? 'You are out of stamps.' : 'One stamp finds a prop. Furniture costs you health.',
      alert: v.lurking,
      ...(hud.role === 'hunter' && {
        title: v.mine ? 'Hunter, and still hidden' : 'Hunter',
        detail: v.mine ? 'Find the other props. Keep away from yours' : 'Stamp the props the others left',
        ...(v.mine && { taunt: 'Your prop' }),
      }),
    };
  },

  /** Statues and decoys are solid during the hunt, as on the server. Nothing tells a statue from the furniture but this. */
  solids(players, decoys, ctx) {
    if (ctx.phase !== 'hunting' && ctx.phase !== 'roundEnd') return [];
    return [
      ...players.filter((p) => p.role === 'prop' && p.prop && !ctx.inRoom(p.id)).map((p) => ({ prop: p.prop!, pos: p.p, yaw: p.yaw })),
      ...decoys.map((d) => ({ prop: d.prop, pos: d.pos, yaw: d.yaw })),
    ];
  },

  tag(id, view, ctx) {
    if (ctx.inRoom(id)) return undefined;
    const v = view as HideAndHuntView | null;
    if (v?.mine === id) return 'Your prop';
    const owner = v?.owners?.[id];
    // Nobody else's prop has a name over it, not even for a player who is out.
    return owner && ctx.watching ? `${ctx.nameOf(owner)}'s prop` : null;
  },

  hunterTaunt: (view) => !!(view as HideAndHuntView | null)?.mine,

  event(ev, ctx) {
    switch (ev.kind) {
      case 'hunt':
        ctx.toast(`Your prop stays where it is. Now find the other ${Math.max(0, (ev.n ?? 1) - 1)}. Stamps work in ${SECONDS} seconds.`, 'info');
        break;
      case 'own':
        ctx.toast('That one is yours.', 'info');
        ctx.play('ui_error');
        break;
      case 'found':
        ctx.toast(`${ev.by ? ctx.nameOf(ev.by) : 'Someone'} found your prop. Keep hunting for points.`, 'bad');
        break;
    }
  },
};
