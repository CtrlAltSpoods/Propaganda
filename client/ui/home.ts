import { MAX_WATCHERS } from '../../shared/constants.ts';
import { modeInfo } from '../../shared/modes/index.ts';
import type { RoomSummary } from '../../shared/types.ts';
import { POSTERS } from '../../shared/posters.ts';
import { motif } from './art.ts';
import { logo } from './brand.ts';
import type { Ctx, View } from './context.ts';
import { attr, button, disable, flag, h, keyed, show, text } from './dom.ts';
import { PHASE_TEXT, plural, roomCode } from './format.ts';
import { HELP, TOUCH_HELP } from './keys.ts';
import { mapLibrary } from './maps.ts';
import { stageView } from './stage-view.ts';
import { watchTauntNames } from './taunts.ts';

export function avatar(url: string | null, name: string): HTMLElement {
  const letter = h('span', { class: 'avatar', 'aria-hidden': 'true' }, [...name][0]?.toUpperCase() ?? '?');
  if (!url) return letter;
  const img = h('img', { class: 'avatar', src: url, alt: '', referrerpolicy: 'no-referrer', onerror: () => img.replaceWith(letter) });
  return img;
}

const keyRows = (rows: readonly (readonly [string, string])[]) =>
  h('dl', { class: 'keys' }, ...rows.map(([k, what]) => h('div', {}, h('dt', {}, h('kbd', {}, k)), h('dd', {}, what))));

/** How to be rid of the browser's bars on an iPhone or iPad, where a page may not ask for the whole screen. */
export const HOME_SCREEN = 'For a full screen on iPhone or iPad, tap Share, then Add to Home Screen, and start the game from its new icon.';

export function helpText(): HTMLElement {
  const taunts = h('p', { class: 'hint' });
  watchTauntNames((names) => text(taunts, `Taunts, in order: ${names.join(', ')}.`));
  return h('div', { class: 'help' },
    h('section', { class: 'for-touch touch-help' }, h('h3', {}, 'On a touch screen'),
      h('ul', {}, ...TOUCH_HELP.map((line) => h('li', {}, line))),
      h('p', { class: 'hint' }, HOME_SCREEN)),
    h('section', { class: 'side-prop' }, h('h3', {}, 'Props'),
      h('p', {}, 'Turn into an object, find a spot where it belongs, and keep still. Outlast the clock and your side wins. Taunting earns points, but it can be heard.'), keyRows(HELP.prop)),
    h('section', { class: 'side-hunter' }, h('h3', {}, 'Hunters'),
      h('p', {}, 'Wait out the hiding time, then stamp whatever looks wrong. Every innocent object you stamp costs health, and at zero you are out for the round.'), keyRows(HELP.hunter)),
    h('section', {}, h('h3', {}, 'Spectators'),
      h('p', {}, 'If the host allows it, anyone signed in with Discord can watch. Props and other spectators see you as a little video camera; hunters do not. While a round is on, only other spectators hear you or read what you write.'), keyRows(HELP.spectator)),
    h('section', {}, h('h3', {}, 'Everyone'), keyRows(HELP.both),
      taunts));
}

export function homeScreen(ctx: Ctx): View {
  const { actions } = ctx;
  const online: HTMLButtonElement[] = [];
  const net = <T extends HTMLButtonElement>(b: T) => { online.push(b); return b; };

  // ---- the account
  const who = h('div', { class: 'who' });
  const admin = button('Admin', ctx.openAdmin, 'mustard small');
  const top = h('header', { class: 'account' }, who, ctx.levels.chip(), admin,
    button('Settings', ctx.openSettings, 'plain small'),
    button('Sign out', () => void actions.logout().catch(() => ctx.toast('Could not sign out. Try again.', 'bad')), 'plain small'));

  // ---- play
  const code = h('input', { type: 'text', id: 'room-code', autocomplete: 'off', spellcheck: 'false', placeholder: 'Code or link' });
  const codeError = h('p', { class: 'error', role: 'alert' });
  const joinForm = h('form', {
    class: 'join',
    onsubmit: (e: Event) => {
      e.preventDefault();
      const c = roomCode(code.value);
      text(codeError, c ? '' : 'Enter the code your friend sent you.');
      if (c) actions.joinRoom(c);
    },
  }, h('label', { for: 'room-code' }, 'Join a friend'), h('div', { class: 'inline' }, code, net(h('button', { type: 'submit', class: 'btn navy' }, 'Join'))), codeError);

  const watchCode = net(button('Watch', () => {
    const c = roomCode(code.value);
    text(codeError, c ? '' : 'Enter the code your friend sent you.');
    if (c) actions.watchRoom(c);
  }, 'plain small'));
  joinForm.append(watchCode);
  /** Watching needs a Discord sign-in, so a guest is offered that, where there is one. */
  const mayWatch = () => ctx.state.me?.kind === 'discord' || ctx.state.discordEnabled;
  const signedIn = () => ctx.state.me?.kind === 'discord';

  const rooms = h('ul', { class: 'rooms' });
  const drawRooms = keyed<RoomSummary>(rooms, (r) => r.code, (r) => {
    const map = h('strong'), detail = h('span', { class: 'facts' }), count = h('span', { class: 'count' });
    const join = button('Join', () => actions.joinRoom(r.code), 'navy small');
    const watch = button('Watch', () => actions.watchRoom(r.code), 'plain small');
    const el = h('li', {}, h('div', {}, map, detail), count, watch, join);
    return {
      el,
      update(n) {
        const open = n.allowSpectators && mayWatch();
        flag(el, 'watchable', open);
        show(watch, open);
        text(watch, signedIn() ? 'Watch' : 'Sign in to watch');
        disable(watch, n.watchers >= MAX_WATCHERS || ctx.state.connection !== 'online');
        text(map, n.mapName);
        text(detail, `Hosted by ${n.hostName}. ${n.mode === 'classic' ? '' : `. `}${PHASE_TEXT[n.phase]}.`);
        text(count, `${n.players}/${n.maxPlayers}`);
        attr(count, 'aria-label', `${n.players} of ${plural(n.maxPlayers, 'player')}`);
        disable(join, n.players >= n.maxPlayers || ctx.state.connection !== 'online');
        text(join, n.players >= n.maxPlayers ? 'Full' : 'Join');
      },
    };
  });
  const noRooms = h('p', { class: 'empty' }, 'No public rooms are open. Quick play starts one, and you can add bots while you wait.');
  const refresh = button('Refresh', async () => {
    refresh.disabled = true;
    await actions.refreshRooms().catch(() => ctx.toast('Could not refresh the rooms.', 'bad'));
    refresh.disabled = false;
  }, 'plain small');

  const quick = net(button('Quick play', actions.quickPlay, 'primary huge rays quick'));
  // Somebody is hiding in the button.
  quick.append(motif({ ...POSTERS[0]!, main: 'mustard', accent: 'navy', paper: 'cream' }));

  const play = h('div', { class: 'play' },
    h('section', { class: 'play-now' },
      quick,
      h('p', {}, 'Joins an open room, or starts one.'),
      net(button('Create a room', () => actions.createRoom({}), 'navy')),
      net(button('Create a private room', () => actions.createRoom({ isPublic: false }), 'plain')),
      joinForm),
    h('section', { class: 'open-rooms' }, h('div', { class: 'head' }, h('h2', {}, 'Open rooms'), refresh), rooms, noRooms));

  // ---- tabs
  const library = mapLibrary(ctx, 'Host this map', (m) => actions.createRoom({ mapId: m.id }));
  const pages = { play, maps: h('div', {}, library.el), help: helpText() };
  const labels = { play: 'Play', maps: 'Maps', help: 'How to play' };
  type Page = keyof typeof pages;
  const ids = Object.keys(pages) as Page[];
  const tabs = ids.map((id) => h('button', { type: 'button', role: 'tab', id: `tab-${id}`, 'aria-controls': `page-${id}`, onclick: () => open(id) }, labels[id]));
  ids.forEach((id) => { pages[id].id = `page-${id}`; pages[id].setAttribute('role', 'tabpanel'); pages[id].setAttribute('aria-labelledby', `tab-${id}`); });
  const sheet = h('div', { class: 'sheet home-sheet' });
  const tabBar = h('div', {
    class: 'tabs', role: 'tablist',
    onkeydown: (e: KeyboardEvent) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      const next = (tabs.indexOf(document.activeElement as HTMLButtonElement) + step + tabs.length) % tabs.length;
      open(ids[next]!);
      tabs[next]!.focus();
    },
  }, ...tabs);
  function open(id: Page) {
    flag(sheet, 'wide', id !== 'play');
    ids.forEach((p, i) => {
      show(pages[p], p === id);
      attr(tabs[i]!, 'aria-selected', String(p === id));
      attr(tabs[i]!, 'tabindex', p === id ? '0' : '-1');
    });
  }
  open('play');

  const down = h('p', { class: 'banner', role: 'status' });
  // The scanned maps and people come with a list of their makers and licences, in the packs beside them.
  const credits = h('p', { class: 'credits' }, h('a', { href: '/packs/ASSETS.md', target: '_blank', rel: 'noopener' }, 'Credits and licences'));
  show(credits, false);
  const el = h('main', { class: 'screen home' }, down, h('div', { class: 'home-body' }, top, h('h1', {}, logo()), stageView(), sheet));
  sheet.append(tabBar, h('div', { class: 'pages' }, play, pages.maps, pages.help, credits));

  return {
    el,
    update(changed) {
      const s = ctx.state;
      if (changed.has('me')) who.replaceChildren(...(s.me ? [avatar(s.me.avatarUrl, s.me.name), h('span', {}, s.me.name)] : []));
      if (changed.has('admin')) show(admin, s.admin === true);
      if (changed.has('maps') || changed.has('me')) library.update();
      // Only maps from the packs have something to download, and without packs there is nobody to credit.
      if (changed.has('maps')) show(credits, s.maps.some((m) => m.download));
      if (changed.has('me') || changed.has('discordEnabled')) {
        show(watchCode, mayWatch());
        text(watchCode, signedIn() ? 'Watch instead of playing' : 'Sign in with Discord to watch');
      }
      if (changed.has('rooms') || changed.has('connection') || changed.has('me') || changed.has('discordEnabled')) { drawRooms(s.rooms); show(noRooms, s.rooms.length === 0); }
      if (changed.has('connection')) {
        online.forEach((b) => disable(b, s.connection !== 'online'));
        show(down, s.connection !== 'online');
        text(down, s.connection === 'connecting' ? 'Connecting to the server.' : 'Lost the server. Trying to reconnect.');
      }
    },
  };
}
