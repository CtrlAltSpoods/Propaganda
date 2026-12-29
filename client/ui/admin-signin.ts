import type { AdminPage } from './admin.ts';
import type { Ctx } from './context.ts';
import { disable, h, message, text } from './dom.ts';

/** Who may play: everyone, or only those who sign in with Discord. */
export function signInPage(ctx: Ctx): AdminPage {
  const { admin } = ctx.actions;
  const error = h('p', { class: 'error', role: 'alert' });
  const state = h('p', { role: 'status' });
  let guests = true;

  const box = h('input', {
    type: 'checkbox', disabled: true,
    onchange: async () => {
      text(error, '');
      disable(box, true);
      try {
        ({ guests } = await admin.changeSettings({ guests: box.checked }));
        ctx.toast(guests ? 'Guests may play again.' : 'Only players signed in with Discord can come in now.', 'good');
      } catch (e) {
        text(error, message(e));
      }
      draw();
    },
  });
  function draw() {
    const { discordEnabled } = ctx.state;
    box.checked = guests || !discordEnabled;
    disable(box, !discordEnabled);
    text(state, !discordEnabled ? 'Set up Discord sign-in on this server first. Without it, guests are the only players there are.'
      : guests ? 'Anyone can play by typing a name, or sign in with Discord.'
        : 'Everyone must sign in with Discord.');
  }

  return {
    id: 'signin',
    label: 'Sign-in',
    el: h('div', { class: 'signin-page' },
      h('h2', {}, 'Sign-in'),
      h('label', { class: 'field-row check' }, h('span', {}, 'Let people play as guests'), box),
      state, error,
      h('p', { class: 'hint' }, 'When you turn this off, guests who are in a room can stay until they leave it. After that they need to sign in with Discord.')),
    show() {
      text(error, '');
      admin.settings().then((s) => { guests = s.guests; draw(); }, (e: unknown) => text(error, message(e)));
    },
  };
}
