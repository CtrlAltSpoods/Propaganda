/** The room's rules as controls. Shared by the lobby and the host menu, so both say and do the same. */
import { MODES, modeInfo, type FixedRules, type ModeId } from '../../shared/modes/index.ts';
import type { RoomSettings } from '../../shared/types.ts';
import type { Ctx } from './context.ts';
import { disable, flag, h, show, text } from './dom.ts';
import { settingText, stepSetting, type NumberSetting } from './format.ts';

const NUMBERS: Record<NumberSetting, string> = {
  bots: 'Bots', maxPlayers: 'Most players', hunters: 'Hunters', rounds: 'Rounds', hideSeconds: 'Time to hide', huntSeconds: 'Time to hunt',
};
const CHECKS = {
  isPublic: 'Anyone can join', locked: 'Lock the room to new players',
  allowSpectators: 'Allow spectators (Discord sign-in only)', caughtBecomeHunters: 'Caught props become hunters',
  hideProps: 'Hide props from each other', propNames: 'Props see each other\'s names',
};
type CheckSetting = keyof typeof CHECKS;
let pickers = 0;
/** The mode sets this rule itself, so there is nothing to choose. */
const fixedBy = (s: RoomSettings, key: string) => key in (modeInfo(s.mode).fixed ?? {} as FixedRules);
/** `mode` is the choice of game mode, with a line that says what it is. */
export type RuleKey = NumberSetting | CheckSetting | 'mode';

/** A choice shows at once, is sent shortly after, and is then corrected by the server. */
export function ruleControls(ctx: Ctx, onDraw: () => void = () => {}) {
  let draft: Partial<RoomSettings> = {};
  let timer = 0, unsent = false;
  const settings = (): RoomSettings => ({ ...ctx.state.room!.settings, ...draft });

  function change(patch: Partial<RoomSettings>) {
    draft = { ...draft, ...patch };
    draw();
    clearTimeout(timer);
    unsent = true;
    timer = window.setTimeout(send, 180);
  }
  /** Sends what is still waiting, now. */
  function send() {
    if (!unsent) return;
    unsent = false;
    clearTimeout(timer);
    if (!ctx.state.room) { draft = {}; return; }
    ctx.actions.updateRoom(draft);
    // Keep showing the choice until the server has had time to answer.
    timer = window.setTimeout(() => { draft = {}; draw(); }, 600);
  }

  const drawn: ((s: RoomSettings, host: boolean) => void)[] = [];
  let host = true;
  function draw(isHost = host) {
    host = isHost;
    if (!ctx.state.room) return;
    const s = settings();
    drawn.forEach((f) => f(s, host));
    onDraw();
  }

  function stepper(key: NumberSetting): HTMLElement {
    const label = NUMBERS[key];
    const value = h('output');
    const move = (dir: 1 | -1) => change({ [key]: stepSetting(key, settings()[key], dir, settings()) });
    const less = h('button', { type: 'button', class: 'step', 'aria-label': `${label}: less`, onclick: () => move(-1) }, '-');
    const more = h('button', { type: 'button', class: 'step', 'aria-label': `${label}: more`, onclick: () => move(1) }, '+');
    const row = h('div', { class: 'field-row' }, h('span', {}, label), h('div', { class: 'stepper' }, less, value, more));
    drawn.push((s, mine) => {
      show(row, !fixedBy(s, key));
      text(value, settingText(key, s[key]));
      show(less, mine);
      show(more, mine);
      disable(less, stepSetting(key, s[key], -1, s) === s[key]);
      disable(more, stepSetting(key, s[key], 1, s) === s[key]);
    });
    return row;
  }
  function check(key: CheckSetting): HTMLElement {
    const input = h('input', { type: 'checkbox', onchange: () => change({ [key]: input.checked }) });
    const row = h('label', { class: 'field-row check' }, h('span', {}, CHECKS[key]), input);
    drawn.push((s, mine) => {
      // Hidden props have no names either, so then there is nothing to choose.
      const moot = key === 'propNames' && s.hideProps;
      show(row, !fixedBy(s, key));
      input.checked = s[key] && !moot;
      disable(input, !mine || moot);
      flag(row, 'moot', moot);
    });
    return row;
  }
  /** Only modes that are built are offered. Whoever is not the host reads the name instead. */
  function modePicker(): HTMLElement {
    const id = `mode-${++pickers}`;
    const select = h('select', { id, onchange: () => change({ mode: select.value as ModeId }) },
      ...MODES.map((m) => h('option', { value: m.id }, m.name)));
    const name = h('output'), blurb = h('p', { class: 'mode-blurb' });
    drawn.push((s, mine) => {
      const info = modeInfo(s.mode);
      if (select.value !== info.id) select.value = info.id;
      show(select, mine);
      show(name, !mine);
      text(name, info.name);
      text(blurb, info.blurb);
    });
    return h('div', { class: 'mode-row' }, h('div', { class: 'field-row' }, h('label', { for: id }, 'Game mode'), select, name), blurb);
  }

  return {
    settings, change, send, draw,
    rows: (...keys: RuleKey[]) => keys.map((k) => (k === 'mode' ? modePicker() : k in NUMBERS ? stepper(k as NumberSetting) : check(k as CheckSetting))),
  };
}
