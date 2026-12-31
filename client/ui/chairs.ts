/** Musical Chairs, under the clock: when the music plays next, and while it does, what a prop still has to do. */
import { CHANGE_DISTANCE, CHANGE_MS } from '../../shared/musical-chairs.ts';
import type { ChairsHud, Hud } from '../contracts.ts';
import { css, flag, h, show, text } from './dom.ts';

export function chairsCard() {
  const title = h('strong'), time = h('strong', { class: 'chairs-time' });
  const task = () => h('li', {});
  const change = task(), move = task();
  const tasks = h('ul', {}, change, move), note = h('p');
  const el = h('div', { class: 'chairs' }, h('div', { class: 'chairs-head' }, title, time), tasks, note, h('i', { class: 'chairs-bar', 'aria-hidden': 'true' }));

  /** `active`: this player is in the round and in charge of a body. */
  return {
    el,
    draw(c: ChairsHud | null | undefined, role: Hud['role'], active: boolean) {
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