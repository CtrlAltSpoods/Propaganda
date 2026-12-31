/**
 * The host's own menu, over the lobby or the game. It shows names and rules
 * only: nothing about where anyone is, or what they are disguised as.
 *
 * Whatever affects another player or the whole match is asked about first. The
 * question names the player and takes the place of the buttons, and its answer
 * wakes up a moment later, so neither a slip nor a double tap does anything.
 */
import type { Ban, RoomPlayer, RoomWatcher } from '../../shared/types.ts';
import type { Ctx, Slice } from './context.ts';
import { isHost } from './context.ts';
import { attr, button, disable, flag, h, keyed, show, text } from './dom.ts';
import { avatar } from './home.ts';
import { MAP_KINDS, MAP_TAB_NAMES, mapsIn, mapTabs } from './map-tabs.ts';
import { ruleControls } from './rules.ts';

const ARM_MS = 500;

/** Anyone in the room but the bots, playing or watching. */
type Person = Pick<RoomPlayer, keyof RoomWatcher> & { ping?: number };

export function hostDialog(ctx: Ctx) {
  const { actions } = ctx;

  // ---- asking first. One question at a time.
  let dismiss: (() => void) | null = null;
  function asker(buttons: HTMLElement) {
    const question = h('p');
    const yes = h('button', { type: 'button', class: 'btn primary small' });
    const no = button('Cancel', () => close(), 'plain small');
    const el = h('div', { class: 'host-ask', role: 'group' }, question, h('div', { class: 'actions' }, no, yes));
    let act = () => {}, timer = 0;
    yes.addEventListener('click', () => { const go = act; close(); go(); });
    show(el, false);
    function close() {
      clearTimeout(timer);
      if (dismiss === close) dismiss = null;
      show(el, false);
      show(buttons, true);
    }
    return {
      el,
      ask(words: string, answer: string, then: () => void) {
        dismiss?.();
        dismiss = close;
        act = then;
        text(question, words);
        text(yes, answer);
        disable(yes, true);
        timer = window.setTimeout(() => disable(yes, false), ARM_MS);
        show(buttons, false);
        show(el, true);
        no.focus();
      },
    };
  }

  // ---- players
  const people = h('ul', { class: 'host-people' });
  const drawPeople = keyed<Person>(people, (p) => p.id, (first) => {
    let p = first;
    const name = h('strong'), status = h('span', { class: 'status' });
    const mute = button('', () => actions.mute(p.id, !p.muted), 'plain small');
    const give = button('Make host', () => q.ask(`Make ${p.name} the host? You will lose this menu.`, 'Make host', () => actions.makeHost(p.id)), 'plain small');
    const kick = button('Kick', () => q.ask(`Kick ${p.name}? They can come back after a minute.`, 'Kick', () => actions.kick(p.id)), 'plain small');
    const ban = button('Ban', () => q.ask(`Ban ${p.name}? They cannot come back to this room unless you lift the ban.`, 'Ban', () => actions.ban(p.id)), 'plain small');
    const buttons = h('div', { class: 'actions' }, mute, give, kick, ban);
    const q = asker(buttons);
    const el = h('li', {}, avatar(p.avatarUrl, p.name), h('div', { class: 'host-who' }, name, status), buttons, q.el);
    return {
      el,
      update(n) {
        p = n;
        const me = n.id === ctx.state.me?.id;
        text(name, n.name);
        text(status, me ? 'You, the host' : [n.ping === undefined && 'Spectator', !n.connected ? 'Lost connection' : n.ping !== undefined && `${Math.round(n.ping)} ms`, n.muted && 'voice muted'].filter(Boolean).join(', '));
        flag(el, 'me', me);
        text(mute, n.muted ? 'Unmute voice' : 'Mute voice');
        attr(mute, 'aria-pressed', String(n.muted));
        for (const b of [mute, give, kick, ban]) {
          show(b, !me);
          attr(b, 'aria-label', `${b.textContent}: ${n.name}`);
        }
        disable(give, !n.connected);
        if (n.ping === undefined) show(give, false);
      },
    };
  });
  const alone = h('p', { class: 'hint' }, 'Nobody else is here yet.');

  // ---- bans
  const banned = h('ul', { class: 'host-bans' });
  const drawBans = keyed<Ban>(banned, (b) => b.id, (b) => {
    const lift = button('Lift ban', () => actions.unban(b.id), 'plain small');
    attr(lift, 'aria-label', `Lift ban: ${b.name}`);
    show(lift, b.reason === 'host');
    const why = h('span', { class: 'status' }, b.reason === 'host' ? 'Banned by the host' : 'Caught cheating: stays out');
    return { el: h('li', {}, h('div', { class: 'host-who' }, h('strong', {}, b.name), why), lift), update() {} };
  });
  const bans = h('section', {}, h('h3', {}, 'Banned from this room'), banned);

  // ---- the match
  const round = () => ctx.state.room?.round ?? 0;
  /** The round is noted when asked: a late answer must not hit the next one. */
  const control = (what: 'end' | 'restart' | 'lobby', words: (n: number) => string, answer: string) => () => {
    const n = round();
    matchAsk.ask(words(n), answer, () => actions.matchControl(what, n));
  };
  const end = button('End round', control('end', (n) => `End round ${n} for everyone? Neither side wins it.`, 'End round'), 'navy small');
  const restart = button('Restart round', control('restart', (n) => `Play round ${n} again from the start? Its points are taken back and sides are drawn again.`, 'Restart'), 'navy small');
  const stop = button('Back to the lobby', control('lobby', () => 'Stop the match and take everyone back to the lobby?', 'Stop the match'), 'navy small');
  const matchButtons = h('div', { class: 'actions' }, end, restart, stop);
  const matchAsk = asker(matchButtons);

  // ---- rules
  const rules = ruleControls(ctx, drawMap);
  const match = h('section', {}, h('h3', {}, 'This match'), matchButtons, matchAsk.el, ...rules.rows('hideProps', 'propNames'));
  const map = h('select', { id: 'host-map', onchange: () => rules.change({ mapId: map.value }) });
  const next = h('section', {}, h('h3', {}, 'From the next round'),
    h('p', { class: 'hint' }, 'The round being played keeps its own map, mode and rules.'),
    h('div', { class: 'field-row host-map' }, h('label', { for: 'host-map' }, 'Map'), map),
    ...rules.rows('mode', 'bots', 'hunters', 'rounds', 'hideSeconds', 'huntSeconds', 'caughtBecomeHunters'));
  const room = h('section', {}, h('h3', {}, 'Who can come in'), ...rules.rows('locked', 'isPublic', 'allowSpectators', 'maxPlayers'));

  const mapRow = map.parentElement!;
  const tabs = mapTabs('host-maps', mapRow, drawMap);
  mapRow.before(tabs.el);
  let listed = '';
  function drawMap() {
    const { maps } = ctx.state, { mapId } = rules.settings();
    const shown = mapsIn(tabs.current, maps);
    // The list always holds the chosen map: looking through another kind must not seem to change it.
    const chosen = shown.some((m) => m.id === mapId) ? undefined : maps.find((m) => m.id === mapId);
    const key = [tabs.current, chosen?.id, ...maps.map((m) => `${m.id} ${m.name}`)].join('\n');
    if (listed !== key) {
      listed = key;
      const group = (label: string, some: typeof maps) => (some.length ? [h('optgroup', { label }, ...some.map((m) => h('option', { value: m.id }, m.name)))] : []);
      map.replaceChildren(...group('Chosen now', chosen ? [chosen] : []), ...MAP_KINDS.flatMap((kind) => group(MAP_TAB_NAMES[kind], mapsIn(kind, shown))));
      tabs.count(maps);
    }
    if (map.value !== mapId) map.value = mapId;
  }

  // ---- the window
  const leave = button('', () => { if (inMatch()) actions.resume(); else el.close(); }, 'primary small');
  const el = h('dialog', { class: 'sheet host-menu', 'aria-labelledby': 'host-title', 'data-no-lock': true },
    h('div', { class: 'head' }, h('h2', { id: 'host-title' }, 'Host menu'), leave),
    h('div', { class: 'host-grid' },
      h('div', {}, h('section', {}, h('h3', {}, 'Players'), people, alone), bans),
      h('div', {}, match, room, next)));
  // The game listens for keys too; what happens in here is not for it.
  el.addEventListener('keydown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => { if (e.target === el) el.close(); });
  el.addEventListener('close', () => { dismiss?.(); rules.send(); });

  const inMatch = () => ctx.state.screen === 'game';

  function draw() {
    const s = ctx.state;
    if (!s.room) return;
    const others = s.room.players.filter((p) => p.kind !== 'bot' && p.id !== s.me?.id);
    const me = s.room.players.filter((p) => p.id === s.me?.id);
    const { watchers } = s.room;
    drawPeople([...others, ...watchers, ...me]);
    show(alone, others.length + watchers.length === 0);
    drawBans(s.bans);
    show(bans, s.bans.length > 0);
    const playing = s.room.phase !== 'lobby';
    show(match, playing);
    show(next, playing);
    const live = s.room.phase === 'hiding' || s.room.phase === 'hunting' || s.room.phase === 'roundEnd';
    disable(end, !live);
    disable(restart, !live);
    text(leave, inMatch() ? 'Back to the game' : 'Close');
    rules.draw(true);
  }

  return {
    el,
    open() {
      if (!isHost(ctx.state) || el.open) return;
      draw();
      el.showModal();
      el.scrollTop = 0;
      // Not the first player's button, where a stray key press could land.
      leave.focus();
    },
    close() { if (el.open) el.close(); },
    update(changed: ReadonlySet<Slice>) {
      if (!el.open) return;
      if (!isHost(ctx.state)) return el.close();
      if (changed.has('room') || changed.has('bans') || changed.has('maps') || changed.has('me')) draw();
    },
  };
}
