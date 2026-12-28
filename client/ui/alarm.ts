/** The notice everyone sees when a player is caught cheating. */
import './alarm.css';
import { h } from './dom.ts';

const SHOW_MS = 9000;

/** Returns the function that raises it. The name was typed by a player, so it only ever goes in as text. */
export function cheaterAlarm(root: HTMLElement): (name: string) => void {
  const box = h('div', { class: 'alarms', role: 'alert' });
  // Closing the dialog the notice sits in must not take the notice with it.
  root.addEventListener('close', () => { if (box.childElementCount) root.append(box); }, true);
  return (name) => {
    const el = h('div', { class: 'alarm' },
      h('i', { 'aria-hidden': 'true' }),
      h('p', {}, h('bdi', {}, name), ' has been caught cheating!!!'),
      h('i', { 'aria-hidden': 'true' }));
    // A modal dialog covers everything outside it.
    ([...root.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1) ?? root).append(box);
    box.append(el);
    while (box.childElementCount > 3) box.firstElementChild!.remove();
    setTimeout(() => el.remove(), SHOW_MS);
  };
}
