import { MAX_NAME } from '../../shared/constants.ts';
import { logo } from './brand.ts';
import type { Ctx, View } from './context.ts';
import { isIos, isStandalone } from './device.ts';
import { busy, button, h, show, text } from './dom.ts';
import { roomCode } from './format.ts';
import { HOME_SCREEN } from './home.ts';
import { stageView } from './stage-view.ts';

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
  const go = h('button', { type: 'submit', class: 'btn primary big rays' }, 'Play as guest');
  const discord = button('Sign in with Discord', () => ctx.actions.loginDiscord(), 'navy');
  const enter = () => void busy(go, error, () => ctx.actions.playAsGuest(name.value.trim())).then((ok) => { if (!ok) ctx.audio.play('ui_error'); });
  const ask = guestDialog(ctx, enter);
  const needed = h('div', { class: 'discord-only' },
    h('p', {}, h('strong', {}, invite ? 'Sign in with Discord to join it.' : 'Sign in with Discord to play.'), ' This server does not take guests.'),
    button('Sign in with Discord', () => ctx.actions.loginDiscord(), 'primary big rays'),
    h('p', { class: 'hint' }, DISCORD_USE));
  const form = h('form', {
    onsubmit: (e: Event) => {
      e.preventDefault();
      if (!name.value.trim()) { text(error, 'Enter a name first.'); name.focus(); return; }
      text(error, '');
      // Without Discord on this server there is nothing to choose between.
      if (ctx.state.discordEnabled) ask.showModal(); else enter();
    },
  },
  h('label', { for: 'player-name' }, 'Your name'), name, error, go);

  const el = h('main', { class: 'screen title' },
    h('h1', {}, logo()),
    stageView(),
    h('section', { class: 'sheet title-card' },
      h('p', { class: 'pitch' }, 'Half of you hide as furniture. The other half stamp anything suspicious.'),
      invite && h('p', { class: 'invite' }, `You have been invited to room ${invite}.`),
      form, discord, needed,
      isIos() && !isStandalone() && h('p', { class: 'hint' }, HOME_SCREEN)),
    ask);

  return {
    el,
    // The connection opens only after signing in, so its state means nothing here.
    update() {
      const { discordEnabled, guestsOff = false } = ctx.state;
      show(form, !guestsOff);
      show(discord, discordEnabled && !guestsOff);
      show(needed, guestsOff);
      if (guestsOff && ask.open) ask.close();
    },
  };
}

/** Must stay true of server/auth/discord.ts. */
const DISCORD_USE = 'Propergander only uses your name, avatar and user ID from Discord. It cannot see your email, messages or servers.';

/** Asks before playing as a guest. */
function guestDialog(ctx: Ctx, enter: () => void): HTMLDialogElement {
  const el = h('dialog', { class: 'sheet guest', 'aria-labelledby': 'guest-title', 'aria-describedby': 'guest-loss' },
    h('h2', { id: 'guest-title' }, 'Play as a guest?'),
    h('p', { id: 'guest-loss' }, 'Your progress will not be saved unless you sign in.'),
    h('p', {}, DISCORD_USE),
    button('Sign in with Discord', () => ctx.actions.loginDiscord(), 'primary'),
    button('Continue as guest', () => { el.close(); enter(); }, 'navy'));
  el.addEventListener('click', (e) => { if (e.target === el) el.close(); });
  return el;
}
