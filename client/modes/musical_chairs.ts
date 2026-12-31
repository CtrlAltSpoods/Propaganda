/** Musical Chairs in the page: its tune, its wording, and the card under the clock that says when the music plays and what a prop still has to do. */
import { CHANGE_DISTANCE, CHANGE_MS, isChairsView, seatProgress, type SeatProgress } from '../../shared/modes/musical_chairs.ts';
import type { ModeView } from '../../shared/modes/index.ts';
import type { Hud } from '../contracts.ts';
import { css, flag, h, show, text } from '../ui/dom.ts';
import type { ClientMode } from './api.ts';
import './musical_chairs.css';

/** What the card shows. */
export interface Chairs {
  /** The music is playing, and props must change. */
  playing: boolean;
  /** Until it stops, or until it starts. */
  seconds: number;
  /** How this player, a prop, is doing; null for everyone else. */
  seat: SeatProgress | null;
}

/** Null when there is nothing to show: outside the hunt, and after the last change of a round. */
export function chairsOf(hud: Readonly<Hud>, view: ModeView | null): Chairs | null {
  if (!isChairsView(view) || hud.phase !== 'hunting' || hud.now === undefined) return null;
  const { endsAt, nextAt, seat } = view;
  if (!endsAt && !nextAt) return null;
  return {
    playing: endsAt > 0,
    seconds: Math.max(0, ((endsAt || nextAt) - hud.now) / 1000),
    seat: seat && hud.pos ? seatProgress(seat, hud.pos, hud.prop?.id ?? null) : null,
  };
}

function chairsCard() {
  const title = h('strong'), time = h('strong', { class: 'chairs-time' });
  const task = () => h('li', {});
  const change = task(), move = task();
  const tasks = h('ul', {}, change, move), note = h('p');
  const el = h('div', { class: 'chairs' }, h('div', { class: 'chairs-head' }, title, time), tasks, note, h('i', { class: 'chairs-bar', 'aria-hidden': 'true' }));

  /** `active`: this player is in the round and in charge of a body. */
  return {
    el,
    draw(c: Chairs | null, role: Hud['role'], active: boolean) {
      show(el, !!c);
      if (!c) return;
      const mine = c.playing && active && role === 'prop' ? c.seat : null;
      flag(el, 'playing', c.playing);
      flag(el, 'done', !!mine?.done);
      flag(el, 'late', !!mine && !mine.done && c.seconds <= 5);
      const seconds = Math.ceil(c.seconds);
      text(title, !c.playing ? `Music in ${seconds} s` : mine?.done ? 'You have your place' : mine ? 'Change places!' : 'The props are changing places');
      show(time, c.playing);
      text(time, seconds);
      css(el, '--left', c.playing ? Math.min(1, (c.seconds * 1000) / CHANGE_MS).toFixed(3) : '0');
      show(tasks, !!mine);
      if (mine) {
        flag(change, 'ok', mine.changed);
        text(change, mine.changed ? 'New object' : 'Different object');
        flag(move, 'ok', mine.left === 0);
        text(move, mine.left === 0 ? `${CHANGE_DISTANCE} m away` : `Go ${Math.ceil(mine.left)} m further`);
      }
      const word = c.playing && active && role === 'hunter' ? 'Whoever is late loses half their health.' : mine?.done ? 'Keep still until the music stops.' : mine ? 'Be late and you lose half your health.' : '';
      show(note, word !== '');
      text(note, word);
    },
  };
}
export const mode: ClientMode = {
  id: 'musical_chairs',

  hud(hud, view) {
    const c = chairsOf(hud, view);
    return {
      tune: c?.playing ? 'on' : hud.phase === 'hiding' ? 'ready' : 'off',
      ...(hud.phase === 'hiding' && { note: 'Every 45 seconds music plays, and every prop must change object and move.' }),
      // The card is under the sheet music; this line is over it.
      ...(c?.playing && hud.role === 'hunter' && hud.blinded > 0 && { note: 'Music! The props are changing places.' }),
    };
  },

  event(ev, ctx) {
    switch (ev.kind) {
      case 'music':
        ctx.feed('The music plays. All props change places!');
        break;
      case 'stop':
        ctx.play('music_stop');
        ctx.feed(!ev.n ? 'The music stopped. Everyone found a place.' : `The music stopped. ${ev.n} ${ev.n === 1 ? 'prop was' : 'props were'} left without a place.`);
        break;
      case 'made':
        ctx.toast(`You found a new place: ${ev.n} points`, 'good');
        break;
      case 'missed':
        ctx.toast('Too late: you lost half your health. Miss another and you are out.', 'bad');
        break;
    }
  },

  panel() {
    const card = chairsCard();
    return {
      el: h('div', { class: 'chairs-layer' }, card.el),
      update: (hud, view) => card.draw(chairsOf(hud, view), hud.role, hud.alive && !hud.watching),
    };
  },
};
