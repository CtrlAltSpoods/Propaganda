import type { ClientSettings } from '../contracts.ts';
import type { Ctx } from './context.ts';
import { startsWithTouch } from './device.ts';
import { button, h, show as visible, text } from './dom.ts';

const percent = (v: number) => `${Math.round(v * 100)}%`;

/** Settings window; a native dialog, so focus stays inside and Esc closes it. */
export function settingsDialog(ctx: Ctx) {
  const sync: (() => void)[] = [];
  const send = <K extends keyof ClientSettings>(key: K, value: ClientSettings[K]) => ctx.actions.changeSettings({ [key]: value });

  const slider = (label: string, key: 'sensitivity' | 'fov' | 'master' | 'sfx' | 'music' | 'voice', min: number, max: number, step: number, show: (v: number) => string) => {
    const out = h('output');
    const input = h('input', { type: 'range', min, max, step, oninput: () => { text(out, show(+input.value)); send(key, +input.value); } });
    sync.push(() => {
      const v = ctx.state.settings[key];
      if (+input.value !== v) input.value = String(v);
      text(out, show(+input.value));
    });
    return h('label', { class: 'field-row' }, h('span', {}, label), input, out);
  };
  const toggle = (label: string, key: 'invertY' | 'showFps') => {
    const input = h('input', { type: 'checkbox', onchange: () => send(key, input.checked) });
    sync.push(() => { input.checked = ctx.state.settings[key]; });
    return h('label', { class: 'field-row check' }, h('span', {}, label), input);
  };

  const quality = h('select', { onchange: () => send('quality', quality.value as ClientSettings['quality']) },
    h('option', { value: 'low' }, 'Low'), h('option', { value: 'medium' }, 'Medium'), h('option', { value: 'high' }, 'High'));
  sync.push(() => { quality.value = ctx.state.settings.quality; });

  const voiceMode = h('select', { onchange: () => send('voiceMode', voiceMode.value as ClientSettings['voiceMode']) },
    h('option', { value: 'push' }, 'While I hold V'), h('option', { value: 'open' }, 'Whenever I speak'));
  sync.push(() => { voiceMode.value = ctx.state.settings.voiceMode; });

  // Here because these settings can be opened from every screen.
  const admin = button('Admin menu', ctx.openAdmin, 'plain');
  sync.push(() => visible(admin, ctx.state.admin === true));

  const el = h('dialog', { class: 'sheet settings', 'aria-labelledby': 'settings-title' },
    h('h2', { id: 'settings-title' }, 'Settings'),
    h('section', {}, h('h3', {}, h('span', { class: 'for-keys' }, 'Mouse and view'), h('span', { class: 'for-touch' }, 'Looking around')),
      slider(startsWithTouch() ? 'Look speed' : 'Mouse speed', 'sensitivity', 0.2, 3, 0.05, (v) => v.toFixed(2)),
      slider('Field of view', 'fov', 60, 100, 1, (v) => `${v}°`),
      toggle('Invert up and down', 'invertY')),
    h('section', {}, h('h3', {}, 'Graphics'),
      h('label', { class: 'field-row' }, h('span', {}, 'Quality'), quality),
      h('p', { class: 'hint' }, 'Detailed, realistic maps are the heaviest. Lower this if they stutter.'),
      toggle('Show frame rate and ping', 'showFps')),
    h('section', {}, h('h3', {}, 'Sound'),
      slider('Overall', 'master', 0, 1, 0.01, percent),
      slider('Effects', 'sfx', 0, 1, 0.01, percent),
      slider('Music', 'music', 0, 1, 0.01, percent)),
    h('section', {}, h('h3', {}, 'Voice chat'),
      slider('Other players', 'voice', 0, 1, 0.01, percent),
      h('label', { class: 'field-row for-keys' }, h('span', {}, 'Send my voice'), voiceMode),
      h('p', { class: 'hint' }, 'You hear players who are near you in the map, louder the closer they are. A prop that talks can be found by its voice.')),
    h('div', { class: 'actions' }, admin, button('Done', () => el.close(), 'primary')));
  // The game listens for keys too; what happens in here is not for it.
  el.addEventListener('keydown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => { if (e.target === el) el.close(); });

  return {
    el,
    open() { sync.forEach((f) => f()); if (!el.open) el.showModal(); },
    close() { if (el.open) el.close(); },
    update() { if (el.open) sync.forEach((f) => f()); },
  };
}
