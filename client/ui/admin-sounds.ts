/** The admin's page of sounds: hear each one, put a file in its place, or go back to the default. */
import { isMusic, isTaunt, MAX_TAUNT_NAME, maxBytes, maxSeconds, type CustomSounds, type SoundId } from '../../shared/sounds.ts';
import { TAUNT_NAMES } from '../contracts.ts';
import type { AdminPage } from './admin.ts';
import type { Ctx } from './context.ts';
import { attr, button, css, disable, flag, h, message, show, text } from './dom.ts';
import { megabytes } from './format.ts';

const taunt = (i: number): [string, string] => [TAUNT_NAMES[i]!, `Taunt ${i + 1}. Comes from where the prop stands.`];

/** Every sound by name, with when it is heard. */
const SOUNDS: Record<SoundId, [name: string, when: string]> = {
  music_menu: ['Menu music', 'In the menus and the lobby.'],
  music_hiding: ['Hiding music', 'While props hide.'],
  music_hunting: ['Hunting music', 'While hunters search.'],
  tune_change: ['Musical chairs', 'While props change places. Repeats until the music stops.'],
  taunt_1: taunt(0), taunt_2: taunt(1), taunt_3: taunt(2), taunt_4: taunt(3),
  taunt_5: taunt(4), taunt_6: taunt(5), taunt_7: taunt(6), taunt_8: taunt(7),
  round_start: ['Round starts', 'Props begin to hide.'],
  hunt_start: ['Hunt starts', 'The hunters are let loose.'],
  countdown: ['Countdown', 'Each of the last seconds.'],
  win: ['Round won', 'For the side that won.'],
  lose: ['Round lost', 'For the side that lost.'],
  music_stop: ['Music stops', 'Musical Chairs: time to be in place.'],
  cheater: ['Cheater caught', 'The siren, for the whole room.'],
  shot: ['Stamp', 'A hunter stamps.'],
  shot_wrong: ['Wrong stamp', 'A hunter stamps something innocent.'],
  hit: ['Hit', 'Your stamp hits a player.'],
  hurt: ['Hurt', 'You are hit.'],
  caught: ['Prop caught', 'A prop is out.'],
  hunter_down: ['Hunter out', 'A hunter runs out of health.'],
  disguise: ['Disguise', 'A prop changes shape.'],
  decoy: ['Decoy placed', 'You leave a decoy.'],
  decoy_break: ['Decoy broken', 'A decoy is stamped.'],
  egg: ['Egg stolen', 'A golden egg goes missing in Prop Heist. Everyone hears where.'],
  leaflets: ['Leaflets', 'A prop throws leaflets.'],
  megaphone: ['Megaphone', 'A hunter orders props to taunt.'],
  lock: ['Lock in place', 'You lock or unlock your disguise.'],
  footstep: ['Footstep', 'Every step, so keep it very short.'],
  jump: ['Jump', 'You jump.'],
  land: ['Landing', 'You land.'],
  ui_hover: ['Button pointed at', 'Very often, so keep it very short.'],
  ui_click: ['Button pressed', 'In every menu.'],
  ui_error: ['Not possible', 'Something was refused.'],
  bed_wind: ['Wind', 'Faint, outdoors. Repeats without end.'],
  bed_rain: ['Rain', 'On maps where it rains. Repeats without end.'],
  bed_hum: ['Indoor hum', 'Faint, indoors. Repeats without end.'],
};
const GROUPS: [string, (id: SoundId) => boolean][] = [
  ['Music', (id) => isMusic(id) || id === 'tune_change'],
  ['Taunts', isTaunt],
  ['Alerts', (id) => ['round_start', 'hunt_start', 'countdown', 'win', 'lose', 'cheater', 'music_stop'].includes(id)],
  ['Background', (id) => id.startsWith('bed_')],
  ['Buttons', (id) => id.startsWith('ui_')],
  // Whatever is left; shown before the last two.
  ['In the round', () => true],
];
const SHOWN = ['Music', 'Taunts', 'Alerts', 'In the round', 'Buttons', 'Background'];

const duration = (s: number) => (s < 60 ? `${s < 10 ? s.toFixed(1) : Math.round(s)} s` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);
const limit = (id: SoundId) => `up to ${maxSeconds(id) >= 60 ? `${maxSeconds(id) / 60} minutes` : `${maxSeconds(id)} s`}, ${megabytes(maxBytes(id))}`;

export function soundsPage(ctx: Ctx): AdminPage {
  let sounds: CustomSounds = {};
  let known = false;
  const rows = new Map<SoundId, { draw(): void }>();
  /** Puts the button of whatever is playing back to rest. */
  let quiet: (() => void) | null = null;
  const problem = h('p', { class: 'error', role: 'alert' });

  function use(next: CustomSounds) {
    sounds = next;
    known = true;
    text(problem, '');
    for (const r of rows.values()) r.draw();
  }

  function player(id: SoundId, own: boolean, label: string) {
    const el = button(label, async () => {
      const wasOn = quiet === rest;
      quiet?.();
      ctx.audio.stopAudition();
      if (wasOn) return;
      quiet = rest;
      text(el, 'Stop');
      flag(el, 'on', true);
      try {
        await ctx.audio.audition(id, own);
      } catch (e) {
        ctx.toast(message(e), 'bad');
      }
      if (quiet === rest) rest();
    }, 'plain small');
    attr(el, 'aria-label', `${label}: ${SOUNDS[id][0]}`);
    const rest = () => {
      if (quiet === rest) quiet = null;
      text(el, label);
      flag(el, 'on', false);
    };
    return el;
  }

  function row(id: SoundId) {
    const [usual, when] = SOUNDS[id];
    let name = usual;
    let working = false;
    let sure = 0;
    const state = h('p', { class: 'facts' });
    const wrong = h('p', { class: 'error', role: 'alert' });
    const bar = h('div', { class: 'bar' }, h('i'));
    const input = h('input', { type: 'file', accept: '.mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/wav', class: 'unseen', tabindex: '-1', 'aria-hidden': 'true', onchange: () => { void take(input.files?.[0]); input.value = ''; } });
    const playDefault = player(id, false, 'Play default');
    const playOwn = player(id, true, 'Play yours');
    const choose = button('', () => input.click(), 'small');
    const reset = button('', () => void back(), 'plain small');
    const heading = h('strong');
    const label = h('input', { type: 'text', maxlength: MAX_TAUNT_NAME, autocomplete: 'off', placeholder: usual, 'aria-label': `Name players see for taunt: ${usual}` });
    const rename = h('button', { type: 'submit', class: 'btn plain small' }, 'Save name');
    attr(rename, 'aria-label', `Save name: ${usual}`);
    const naming = h('form', { class: 'sound-name', onsubmit: (e: Event) => { e.preventDefault(); void named(); } }, label, rename);
    label.addEventListener('input', () => draw());
    const el = h('li', { class: 'sound' },
      h('div', { class: 'sound-text' }, heading, h('span', { class: 'facts' }, when), state, isTaunt(id) && naming, bar, wrong),
      h('div', { class: 'actions' }, playDefault, playOwn, choose, reset, input));
    el.addEventListener('dragover', (e) => { e.preventDefault(); flag(el, 'over', true); });
    el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget as Node)) flag(el, 'over', false); });
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      flag(el, 'over', false);
      void take(e.dataTransfer?.files[0]);
    });

    function draw() {
      const own = sounds[id];
      const before = name;
      name = own?.label ?? usual;
      text(heading, name === usual ? usual : `${name} (was ${usual})`);
      // Only a new name from the server replaces what is being typed.
      if (name !== before || !own) label.value = own?.label ?? '';
      show(naming, !!own);
      disable(rename, working || label.value.trim() === (own?.label ?? ''));
      flag(el, 'own', !!own);
      if (!working) text(state, own ? `Yours: ${own.name}, ${duration(own.seconds)}` : `Default. Takes a file ${limit(id)}.`);
      show(bar, working);
      show(playOwn, !!own);
      attr(playOwn, 'aria-label', `Play yours: ${name}`);
      show(reset, !!own);
      text(choose, own ? 'Replace' : 'Upload');
      attr(choose, 'aria-label', `${own ? 'Replace' : 'Upload'}: ${name}`);
      text(reset, sure ? 'Remove yours?' : 'Use default');
      attr(reset, 'aria-label', `${sure ? 'Remove yours and use the default' : 'Use default'}: ${name}`);
      disable(choose, working || !known);
      disable(reset, working);
    }
    async function change(work: () => Promise<CustomSounds>, done: string) {
      working = true;
      text(wrong, '');
      draw();
      let next: CustomSounds | null = null;
      try {
        next = await work();
      } catch (e) {
        ctx.audio.play('ui_error');
        text(wrong, message(e));
      }
      working = false;
      if (next) {
        use(next);
        ctx.toast(done, 'good');
      } else draw();
    }
    async function take(file: File | undefined) {
      if (!file || working || !known) return;
      css(bar, '--done', '0');
      text(state, `Checking ${file.name}`);
      await change(() => ctx.actions.admin.saveSound(id, file, (f) => {
        css(bar, '--done', String(Math.min(1, f)));
        text(state, `Uploading, ${Math.floor(f * 100)}%`);
      }), `${name} is now your sound.`);
    }
    async function named() {
      if (working || !sounds[id]) return;
      const next = label.value.trim();
      await change(() => ctx.actions.admin.nameTaunt(id, next), next ? `${usual} is now called ${next}.` : `${usual} has its usual name again.`);
    }
    async function back() {
      if (!sure) {
        sure = window.setTimeout(() => { sure = 0; draw(); }, 4000);
        return draw();
      }
      clearTimeout(sure);
      sure = 0;
      await change(() => ctx.actions.admin.resetSound(id), `${usual} is back to the default.`);
    }
    rows.set(id, { draw });
    draw();
    return el;
  }

  const lists = new Map(GROUPS.map(([title]) => [title, h('ul', { class: 'sounds' })]));
  for (const id of Object.keys(SOUNDS) as SoundId[]) lists.get(GROUPS.find(([, has]) => has(id))![0])!.append(row(id));
  const el = h('div', { class: 'sound-page' },
    h('p', {}, 'Your files replace the defaults for everyone on this server, in every room. Taunts you replace can have a name of your own too. Players already here get a change from their next round.'),
    h('p', { class: 'hint' }, 'MP3, M4A and WAV files work on every device. The game evens out how loud they are, and a file that cannot be played gives way to the default.'),
    problem,
    ...SHOWN.map((title) => h('section', {}, h('h3', {}, title), lists.get(title))));
  // A file dropped beside a row must not replace the game in the tab.
  for (const type of ['dragover', 'drop']) el.addEventListener(type, (e) => e.preventDefault());
  // Closing the menu or turning to another page ends what is playing.
  new IntersectionObserver((entries) => {
    if (entries.at(-1)!.isIntersecting || !quiet) return;
    quiet();
    ctx.audio.stopAudition();
  }).observe(el);

  return {
    id: 'sounds', label: 'Sounds', el,
    show() {
      ctx.actions.admin.sounds().then(use, (e) => text(problem, message(e)));
    },
  };
}
