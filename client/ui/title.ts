import { MAX_NAME } from '../../shared/constants.ts';
import { poster } from './art.ts';
import { logo } from './brand.ts';
import type { Ctx, View } from './context.ts';
import { isIos, isStandalone } from './device.ts';
import { busy, button, h, show, text } from './dom.ts';
import { roomCode } from './format.ts';
import { HOME_SCREEN } from './home.ts';

const SLOW_MS = 5000;

export function bootScreen(): View {
  const status = h('p', { role: 'status' }, 'Warming up the presses');
  setTimeout(() => text(status, 'The server is not answering yet. Still trying.'), SLOW_MS);
  return { el: h('main', { class: 'screen boot' }, logo(), status), update() {} };
}

export function titleScreen(ctx: Ctx): View {
  const invite = roomCode(new URLSearchParams(location.search).get('room') ?? '');
  const error = h('p', { class: 'error', role: 'alert' });
  const name = h('input', { type: 'text', id: 'player-name', maxlength: MAX_NAME, autocomplete: 'nickname', spellcheck: 'false', required: true });
  const go = h('button', { type: 'submit', class: 'btn primary big' }, 'Play as guest');
  const discord = button('Sign in with Discord', () => ctx.actions.loginDiscord(), 'navy');
  const form = h('form', {
    onsubmit: (e: Event) => {
      e.preventDefault();
      const value = name.value.trim();
      if (!value) { text(error, 'Enter a name first.'); name.focus(); return; }
      void busy(go, error, () => ctx.actions.playAsGuest(value)).then((ok) => { if (!ok) ctx.audio.play('ui_error'); });
    },
  },
  h('label', { for: 'player-name' }, 'Your name'), name, error, go);

  const el = h('main', { class: 'screen title' },
    h('h1', {}, logo()),
    h('div', { class: 'title-body' },
      h('section', { class: 'sheet title-card' },
        h('p', { class: 'pitch' }, 'Half of you hide as furniture. The other half stamp anything suspicious.'),
        invite && h('p', { class: 'invite' }, `You have been invited to room ${invite}.`),
        form, discord,
        isIos() && !isStandalone() && h('p', { class: 'hint' }, HOME_SCREEN)),
      poster(0)));

  return {
    el,
    // The connection opens only after signing in, so its state means nothing here.
    update() { show(discord, ctx.state.discordEnabled); },
  };
}
