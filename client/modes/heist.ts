/** Prop Heist in the page: the eggs, the way to them, the theft under way, and the wording. */
import { STEAL_MS, type HeistView } from '../../shared/modes/heist.ts';
import { css, flag, h, keyed, show, svg, text } from '../ui/dom.ts';
import type { ClientMode, PlacedMark } from './api.ts';
import './heist.css';

/** An egg marker stands this far above the floor, over the egg. */
const ABOVE = 0.95;
const EGG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c4 0 7.2 6 7.2 11A7.2 7.2 0 0 1 12 21.2a7.2 7.2 0 0 1-7.2-7.7c0-5 3.2-11 7.2-11Z"/></svg>';
const ALARM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 23 21H1Z"/><path class="ink" d="M10.9 8.5h2.200l-.4 6.300h-1.400Zm0 7.700h2.200v2.100h-2.200Z"/></svg>';

function markRow() {
  const arrow = h('i', { class: 'way' }), note = h('span');
  let kind = '';
  const el = h('div', { class: 'heist-mark' }, arrow, note);
  return {
    el,
    update(m: PlacedMark) {
      if (m.kind !== kind) {
        kind = m.kind;
        el.classList.add(kind);
        el.prepend(svg(kind === 'alarm' ? ALARM : EGG));
      }
      css(el, 'left', `${(m.x * 100).toFixed(2)}%`);
      css(el, 'top', `${(m.y * 100).toFixed(2)}%`);
      flag(el, 'edge', m.turn !== null);
      if (m.turn !== null) css(arrow, 'rotate', `${Math.round(m.turn)}deg`);
      text(note, m.kind === 'alarm' ? `Egg stolen, ${Math.round(m.away)} m` : `${Math.round(m.away)} m`);
    },
  };
}

export const mode: ClientMode = {
  id: 'heist',

  hud(hud, view, { now }) {
    const v = view as HeistView | null;
    if (!v) return null;
    const mine = v.eggs.some((e) => e.mine);
    if (hud.phase === 'hiding') return { note: `When the hunt starts, the props must steal ${v.goal} golden eggs.` };
    const left = v.goal - v.stolen;
    const safe = v.safe ? Math.ceil((v.safe - now) / 1000) : 0;
    return {
      left: { n: `${v.stolen}/${v.goal}`, word: 'eggs' },
      ...(left <= 1 && { note: 'One more egg and the props win.', alert: true }),
      ...(safe > 0 && { note: `You were caught. Hunters cannot stamp you for ${safe} s. Find a new disguise.`, alert: false }),
      ...(hud.role === 'hunter' && { detail: 'Stop the egg thieves' }),
      ...(hud.role === 'prop' && !!hud.prop && !hud.flying && { detail: mine ? 'Stealing. Stay here' : 'Sneak to a golden egg' }),
    };
  },

  scene(view) {
    const v = view as HeistView | null;
    return { eggs: v?.eggs.map((e) => ({ id: e.id, pos: e.p, busy: !!e.busy })) ?? [] };
  },

  marks(hud, view, { now }) {
    const v = view as HeistView | null;
    if (!v || hud.phase !== 'hunting' || !hud.alive) return [];
    if (hud.role === 'hunter') return v.alarm && now < v.alarm.until ? [{ id: 'alarm', kind: 'alarm', at: [v.alarm.p[0], v.alarm.p[1] + ABOVE, v.alarm.p[2]] }] : [];
    if (hud.role !== 'prop') return [];
    return v.eggs.map((e) => ({
      id: String(e.id), kind: 'egg', at: [e.p[0], e.p[1] + ABOVE, e.p[2]],
      ...(e.mine && { share: Math.min(1, Math.max(0, 1 - (e.mine - now) / STEAL_MS)) }),
    }));
  },

  event(ev, ctx) {
    if (ev.kind === 'stolen') {
      ctx.play('egg', ev.pos);
      ctx.feed('A golden egg was stolen');
    } else if (ev.kind === 'yours') ctx.toast('You stole a golden egg.', 'good');
    else if (ev.kind === 'spared') ctx.toast('They were only just caught. Give them a moment.');
  },

  panel() {
    const marks = h('div', { class: 'heist-marks', 'aria-hidden': 'true' });
    const fill = h('i');
    const bar = h('div', { class: 'heist-bar', role: 'status' }, h('span', {}, 'Stealing the egg. Stay here.'), h('div', { class: 'track' }, fill));
    const draw = keyed<PlacedMark>(marks, (m) => m.id, markRow);
    return {
      el: h('div', { class: 'heist' }, marks, bar),
      update(hud) {
        const list = hud.modeMarks ?? [];
        draw(list);
        const share = list.find((m) => m.share !== undefined)?.share;
        show(bar, share !== undefined);
        if (share !== undefined) css(fill, 'width', `${(share * 100).toFixed(1)}%`);
      },
    };
  },
};
