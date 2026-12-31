import type { RolePreference, RoomPlayer, RoomWatcher } from '../../shared/types.ts';
import { mapPicture } from './art.ts';
import type { chatLog } from './chat.ts';
import { isHost, isWatching, self, type Ctx, type View } from './context.ts';
import { attr, button, disable, flag, h, keyed, show, text } from './dom.ts';
import { downloadBar } from './download.ts';
import { plural, shareLink } from './format.ts';
import { avatar } from './home.ts';
import { mapLibrary } from './maps.ts';
import { ruleControls } from './rules.ts';

const people = (players: readonly RoomPlayer[]) => players.filter((p) => p.kind !== 'bot').length;

const SIDES: [RolePreference, string][] = [['any', 'Either'], ['prop', 'Prop'], ['hunter', 'Hunter']];

export function lobbyScreen(ctx: Ctx, chat: ReturnType<typeof chatLog>): View {
  const { actions } = ctx;

  // ---- settings
  const rules = ruleControls(ctx, drawMap);
  const controls = rules.rows('mode', 'bots', 'maxPlayers', 'hunters', 'rounds', 'hideSeconds', 'huntSeconds', 'isPublic', 'locked', 'allowSpectators', 'caughtBecomeHunters', 'hideProps', 'propNames');
  const hostNote = h('p', { class: 'hint' }, 'The host chooses the map and rules.');

  // ---- map
  const picture = h('div', { class: 'map-picture' });
  const mapName = h('h2'), mapTag = h('p');
  const library = mapLibrary(ctx, 'Choose', (m) => { rules.change({ mapId: m.id }); picker.close(); });
  const picker = h('dialog', { class: 'sheet picker', 'aria-labelledby': 'picker-title' },
    h('div', { class: 'head' }, h('h2', { id: 'picker-title' }, 'Choose a map'), button('Close', () => picker.close(), 'plain small')), library.el);
  picker.addEventListener('click', (e) => { if (e.target === picker) picker.close(); });
  const changeMap = button('Change map', () => { library.choose(rules.settings().mapId); picker.showModal(); }, 'navy');
  const download = downloadBar();
  let pictured = '';

  function drawMap() {
    const s = rules.settings(), host = isHost(ctx.state);
    show(hostNote, !host);
    show(changeMap, host);
    const map = ctx.state.maps.find((m) => m.id === s.mapId);
    text(mapName, map?.name ?? ctx.state.room!.mapName);
    text(mapTag, map?.tagline || map?.description || '');
    if (pictured !== s.mapId + !!map) {
      pictured = s.mapId + !!map;
      picture.replaceChildren(mapPicture(map ?? { id: s.mapId, imported: true }));
    }
  }

  // ---- players
  const list = h('ul', { class: 'players' });
  const drawPlayers = keyed<RoomPlayer>(list, (p) => p.id, (p) => {
    const name = h('strong'), status = h('span', { class: 'status' });
    const el = h('li', {}, avatar(p.avatarUrl, p.name), name, status);
    return {
      el,
      update(n) {
        const s = ctx.state, host = n.id === s.room!.hostId;
        text(name, n.id === s.me?.id ? `${n.name} (you)` : n.name);
        const state = !n.connected ? 'Reconnecting' : n.kind === 'bot' ? 'Bot' : host ? 'Host' : n.ready ? 'Ready' : 'Not ready';
        text(status, n.level ? `Level ${n.level} · ${state}` : state);
        flag(el, 'ready', n.connected && (n.ready || host || n.kind === 'bot'));
      },
    };
  });
  const count = h('h2');
  const watchers = h('ul', { class: 'players' }), watchTitle = h('h3', { class: 'watch-title' });
  const drawWatchers = keyed<RoomWatcher>(watchers, (w) => w.id, (w) => {
    const name = h('strong'), status = h('span', { class: 'status' });
    return {
      el: h('li', {}, avatar(w.avatarUrl, w.name), name, status),
      update(n) {
        text(name, n.id === ctx.state.me?.id ? `${n.name} (you)` : n.name);
        text(status, n.connected ? 'Watching' : 'Reconnecting');
      },
    };
  });

  // ---- code and start
  const code = h('strong', { class: 'code' });
  const copy = button('Copy invite link', async () => {
    const link = shareLink(location.origin, ctx.state.room!.code);
    try {
      await navigator.clipboard.writeText(link);
      ctx.toast('Invite link copied.', 'good');
    } catch {
      // Copying needs https or localhost, so offer the link itself.
      linkBox.value = link;
      show(linkBox, true);
      linkBox.select();
    }
  }, 'mustard');
  const linkBox = h('input', { type: 'text', readonly: true, 'aria-label': 'Invite link', hidden: true });
  const ready = button('Ready', () => actions.setReady(!self(ctx.state)?.ready), 'primary huge');
  const start = button('Start', () => { rules.send(); actions.startMatch(); }, 'primary huge');
  const sides = SIDES.map(([role, label]) => ({ role, el: h('button', { type: 'button', class: 'chip', onclick: () => actions.prefer(role) }, label) }));
  const side = h('div', { class: 'side-choice', role: 'group', 'aria-labelledby': 'side-label', 'aria-describedby': 'side-note' },
    h('div', {}, h('strong', { id: 'side-label' }, 'I would rather be'), h('span', { id: 'side-note' }, 'More likely, not certain')),
    h('div', { class: 'chips' }, ...sides.map((s) => s.el)));
  const hostMenu = button('Host menu', ctx.openHostMenu, 'mustard small');
  const hint = h('p', { class: 'start-hint', role: 'status' });
  const swap = button('Watch instead', () => {
    const { code: c } = ctx.state.room!;
    if (isWatching(ctx.state)) actions.joinRoom(c);
    else actions.watchRoom(c);
  }, 'plain');

  const el = h('main', { class: 'screen lobby' },
    h('header', { class: 'strip' }, h('div', { class: 'room-code' }, h('span', {}, 'Room'), code), copy, linkBox, h('span', { class: 'gap' }), ctx.levels.chip(),
      hostMenu, button('Settings', ctx.openSettings, 'plain small'), button('Leave room', actions.leaveRoom, 'plain small')),
    h('div', { class: 'lobby-grid' },
      h('section', { class: 'sheet lobby-map' }, picture, h('div', { class: 'lobby-map-text' }, mapName, mapTag, download.el, changeMap)),
      h('section', { class: 'sheet lobby-rules' }, h('h2', {}, 'Rules'), hostNote, ...controls),
      h('section', { class: 'sheet lobby-players' }, h('div', { class: 'everyone' }, count, list, watchTitle, watchers)),
      h('section', { class: 'sheet lobby-chat' }, h('h2', {}, 'Chat'), chat.lobby.el),
      h('section', { class: 'lobby-start' }, side, hint, swap, ready, start)),
    picker);

  return {
    el,
    update(changed) {
      const { room } = ctx.state;
      if (!room) { if (picker.open) picker.close(); return; }
      if (changed.has('download')) download.update(ctx.state.download);
      if (changed.has('maps')) library.choose(rules.settings().mapId);
      if (changed.has('room') || changed.has('me') || changed.has('maps')) {
        const host = isHost(ctx.state);
        if (!host && picker.open) picker.close();
        text(code, room.code);
        rules.draw(host);
        drawPlayers(room.players);
        text(count, `${room.players.length} of ${plural(room.settings.maxPlayers, 'player')}${room.watchers.length ? `, ${room.watchers.length} watching` : ''}`);
        const me = self(ctx.state);
        text(ready, me?.ready ? 'Not ready' : 'Ready');
        flag(ready, 'on', !!me?.ready);
        attr(ready, 'aria-pressed', String(!!me?.ready));
        for (const s of sides) attr(s.el, 'aria-pressed', String(s.role === (me?.prefers ?? 'any')));
        drawWatchers(room.watchers);
        show(watchTitle, room.watchers.length > 0);
        text(watchTitle, plural(room.watchers.length, 'spectator'));
        const watching = isWatching(ctx.state);
        show(side, !watching);
        show(swap, watching || (!host && room.settings.allowSpectators && ctx.state.me?.kind === 'discord'));
        text(swap, watching ? 'Play instead' : 'Watch instead');
        disable(swap, watching && people(room.players) >= room.settings.maxPlayers);
        show(ready, !host && !watching);
        show(start, host);
        show(hostMenu, host);
        const humans = room.players.filter((p) => p.kind !== 'bot');
        const enough = Math.max(room.players.length, humans.length + room.settings.bots) >= 2;
        disable(start, !enough);
        const waiting = humans.filter((p) => !p.ready && p.id !== room.hostId).length;
        text(hint, host
          ? !enough ? 'Invite someone or add a bot to start.' : waiting ? `${plural(waiting, 'player')} not ready yet. You can start anyway.` : 'Everyone is ready.'
          : watching ? 'You are watching. The host starts the match.' : me?.ready ? 'Waiting for the host to start.' : 'Tell the host you are ready.');
      }
      if (changed.has('connection')) for (const b of [ready, ...sides.map((s) => s.el)]) disable(b, ctx.state.connection !== 'online');
    },
  };
}
