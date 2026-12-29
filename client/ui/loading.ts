import type { Role } from '../../shared/types.ts';
import { mapPicture, poster } from './art.ts';
import { isWatching, self, type Ctx, type View } from './context.ts';
import { attr, h, show, text } from './dom.ts';
import { downloadBar } from './download.ts';
import { hash } from './format.ts';

const ORDERS: Record<Role, [string, string]> = {
  prop: ['You are a prop', 'Find something to be, and somewhere it belongs.'],
  hunter: ['You are a hunter', 'Learn the room. One of those objects will be lying to you.'],
  spectator: ['You are watching', 'You will join in next round.'],
};

export function loadingScreen(ctx: Ctx): View {
  const picture = h('div', { class: 'map-picture' });
  const name = h('h1'), about = h('p');
  const role = h('strong'), order = h('span'), round = h('p', { class: 'facts' });
  const orders = h('div', { class: 'orders' }, role, order);
  const art = h('div', { class: 'loading-poster' });
  const working = h('p', { class: 'working', role: 'status' }, 'Moving the furniture in', h('i'));
  const download = downloadBar();
  let drawn = '', posterFor = -1;
  return {
    el: h('main', { class: 'screen loading' },
      picture,
      h('section', { class: 'sheet loading-card' }, round, name, about, orders, download.el, working),
      art),
    update() {
      const { room, maps } = ctx.state;
      show(working, !download.update(ctx.state.download));
      if (!room) return;
      const map = maps.find((m) => m.id === room.settings.mapId);
      const key = `${room.settings.mapId} ${!!map}`;
      if (drawn !== key) {
        drawn = key;
        picture.replaceChildren(mapPicture(map ?? { id: room.settings.mapId, imported: true }));
      }
      const pick = hash(room.code) + room.round;
      if (posterFor !== pick) { posterFor = pick; art.replaceChildren(poster(pick)); }
      text(name, map?.name ?? room.mapName);
      text(about, map?.description ?? '');
      text(round, `Round ${Math.max(1, room.round)} of ${room.settings.rounds}`);
      const mine = self(ctx.state)?.role ?? 'spectator';
      attr(orders, 'data-role', mine);
      text(role, ORDERS[mine][0]);
      text(order, isWatching(ctx.state) ? 'Fly wherever you like. Props see you as a little video camera; hunters do not.' : ORDERS[mine][1]);
    },
  };
}
