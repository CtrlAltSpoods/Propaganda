/**
 * The notice everyone sees when a player is caught cheating: the accusation, a
 * hammer through their name, then a giant boot that sees them out. It fills the
 * middle of the screen but takes no clicks, touches or keys, because others are
 * still playing. The moments in alarm.css match the knocks in the 'cheater' sound.
 */
import './alarm.css';
import { h, svg } from './dom.ts';

const SHOW_MS = 10_500;
/** Longer for the one it is about: they are back on the home screen, and it is their only explanation. */
const SHOW_YOU_MS = 20_000;

const HAMMER = `<svg class="alarm-hammer" viewBox="0 0 240 100" aria-hidden="true">
  <path d="M62 41 236 37V63L62 59Z" fill="#a8652f"/><path d="M62 41 236 37V46L62 48Z" fill="#c98645"/>
  <path d="M14 8H72L80 18V82L72 92H14L20 82V18Z" fill="#3b3f45"/><path d="M14 8H72L80 18H20Z" fill="#6d747d"/>
  <path d="M10 76H78V94H10Z" fill="#23262a"/></svg>`;

const SCENE = `<svg class="alarm-scene" viewBox="0 0 400 130" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
  <path d="M-200 112H600V400H-200Z" fill="#6e1713"/>
  <path d="M286 8H372V112H286Z" fill="#191617"/><path d="M294 16H364V112H294Z" fill="#8fc0b5"/>
  <path d="M294 82 318 74 340 80 364 70V112H294Z" fill="#2f7f7c"/>
  <g class="alarm-person"><g class="alarm-tumble">
    <path d="M218 112V84H226V112ZM232 112V84H240V112Z" fill="#1f3a52"/><path d="M214 56H244V88H214Z" fill="#e9b23c"/>
    <path d="M204 58 214 56V64L206 82H200ZM254 58 244 56V64L252 82H258Z" fill="#e9b23c"/>
    <path d="M219 34H239V54H219Z" fill="#f3d2ac"/><path d="M216 28H242V37H216Z" fill="#191617"/>
    <path d="M223 42H227V46H223ZM232 42H236V46H232ZM226 49H233V51H226Z" fill="#191617"/>
  </g></g>
  <g class="alarm-leaf"><path d="M294 16H364V112H294Z" fill="#a8652f"/>
    <path d="M302 24H356V56H302ZM302 64H356V104H302Z" fill="#8a4f22"/><path d="M300 60H308V68H300Z" fill="#e9b23c"/></g>
  <g class="alarm-boot"><path d="M66-120H132L136 34H62Z" fill="#1f3a52"/>
    <path d="M56 20H142V34H56Z" fill="#e6d2a6"/>
    <path d="M60 32H138V62L172 74Q196 82 196 102H60Z" fill="#191617"/><path d="M56 100H200V114H88V108H84V114H56Z" fill="#55493f"/>
    <path d="M112 42H138V47H112ZM112 52H138V57H112Z" fill="#e9b23c"/></g>
  <path class="alarm-pow" d="M206 40 214 58 232 48 226 68 246 74 228 82 236 100 216 92 206 110 202 90 182 94 194 78 178 66 198 64Z" fill="#fff6e2"/>
</svg>`;

/** Crooked cracks across the name: each piece is the whole name with all but its own part cut away. */
function pieces(name: string): HTMLElement[] {
  // Where each crack crosses the top, the middle and the bottom, in percent.
  const cracks = [[-5, -5, -5], [17, 23, 14], [36, 31, 39], [52, 58, 49], [71, 65, 74], [86, 89, 82], [105, 105, 105]] as const;
  const out: HTMLElement[] = [];
  for (let i = 0; i + 1 < cracks.length; i++) {
    const [a, b, c] = cracks[i]!, [d, e, f] = cracks[i + 1]!;
    for (const half of [`${a}% -15%, ${d}% -15%, ${e}% 50%, ${b}% 46%`, `${b}% 46%, ${e}% 50%, ${f}% 115%, ${c}% 115%`]) {
      const top = half.includes('-15%');
      const el = h('span', { class: 'alarm-piece', 'data-name': name, 'aria-hidden': 'true' });
      const side = (b + e) / 2 - 50;
      el.style.clipPath = `polygon(${half})`;
      el.style.setProperty('--x', `${Math.round(side * 3.4 + (top ? 14 : -10))}`);
      el.style.setProperty('--up', `${top ? -46 - (i % 3) * 12 : -14 - (i % 2) * 10}`);
      el.style.setProperty('--turn', `${Math.round(side * 5 + (top ? 130 : -90))}deg`);
      out.push(el);
    }
  }
  return out;
}

/** Returns the function that raises it. The name was typed by a player, so it only ever goes in as text. */
export function cheaterAlarm(root: HTMLElement): (name: string, you: boolean) => void {
  const box = h('div', { class: 'alarms', role: 'alert' });
  // Closing the dialog the notice sits in must not take the notice with it.
  root.addEventListener('close', () => { if (box.childElementCount) root.append(box); }, true);
  return (name, you) => {
    const el = h('div', { class: `alarm${name.length > 13 ? ' long' : ''}` },
      h('i', { 'aria-hidden': 'true' }),
      h('div', { class: 'alarm-stage' },
        h('div', { class: 'alarm-caught' },
          h('p', {}, h('span', { class: 'alarm-name' }, h('bdi', {}, name), ...pieces(name)), ' has been caught cheating!!!'),
          svg(HAMMER) as unknown as HTMLElement),
        h('div', { class: 'alarm-out' },
          svg(SCENE) as unknown as HTMLElement,
          you
            ? h('p', {}, 'No cheating is allowed, you have been booted from the game by the anti-cheat.')
            : h('p', {}, h('bdi', {}, name), ' has been booted out of the game for cheating. ', h('strong', {}, 'Shame.')))),
      h('i', { 'aria-hidden': 'true' }));
    // A modal dialog covers everything outside it.
    ([...root.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1) ?? root).append(box);
    // One at a time: two would fill the screen. The chat names everyone who was caught.
    box.replaceChildren(el);
    setTimeout(() => el.remove(), you ? SHOW_YOU_MS : SHOW_MS);
  };
}
