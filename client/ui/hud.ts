/**
 * What is drawn over the game. Maps may be dark, bright, flat or photographic,
 * so nothing here relies on the scene behind it: every reading sits on its own
 * solid plate, and the crosshair is light with a dark edge.
 */
import { WRONG_HIT_COST } from '../../shared/constants.ts';
import type { RoomPlayer } from '../../shared/types.ts';
import { needCover } from '../anticheat/covers.ts';
import type { Hud } from '../contracts.ts';
import type { ModePanel } from '../modes/api.ts';
import { CLIENT_MODES } from '../modes/index.ts';
import { leaflets } from './art.ts';
import type { chatLog } from './chat.ts';
import { isHost, self, type Ctx, type Slice } from './context.ts';
import { fullscreen } from './device.ts';
import { attr, button, css, flag, h, keyOr, keyed, show, text } from './dom.ts';
import { clock, reasonText } from './format.ts';
import { avatar, helpText } from './home.ts';
import { propIcon } from './icons.ts';
import { KEYS } from './keys.ts';
import './modes.css';

const FEED_MS = 6000;

export function gameScreen(ctx: Ctx, chat: ReturnType<typeof chatLog>) {
  // ---- clock and counts
  const phase = h('span', { class: 'phase' }), time = h('strong', { class: 'time' }), round = h('span', { class: 'round' });
  const props = h('strong'), propsWord = h('span'), hunters = h('strong'), huntersWord = h('span');
  const board = h('div', { class: 'clock' },
    h('div', { class: 'tally side-prop' }, props, propsWord),
    h('div', { class: 'time-box' }, phase, time, round),
    h('div', { class: 'tally side-hunter' }, hunters, huntersWord));
  // ---- the game mode's line under the clock, and its own panel
  const modeNote = h('p', { class: 'mode-note', role: 'status' });
  const modeLayer = h('div', { class: 'mode-layer' });
  const panels = new Map<string, ModePanel | null>();

  // ---- health and disguise
  const icon = h('img', { alt: '' }), what = h('strong'), detail = h('span');
  const hp = h('div', { class: 'hp', role: 'meter', 'aria-label': 'Health', 'aria-valuemin': 0 }, h('i')), hpText = h('span', { class: 'hp-text' });
  const status = h('div', { class: 'status-card' }, h('div', { class: 'disguise' }, icon, h('div', {}, what, detail)), h('div', { class: 'hp-row' }, hp, hpText));

  // ---- actions
  const action = (key: string, label: string) => {
    const name = h('span', {}, label), note = h('span', { class: 'note' });
    const el = h('li', {}, h('kbd', {}, key), name, note);
    return {
      el,
      draw(visible: boolean, ready: boolean, noteText = '', labelText = label) {
        show(el, visible);
        flag(el, 'spent', !ready);
        text(note, noteText);
        text(name, labelText);
      },
    };
  };
  const lock = action(KEYS.lock, 'Hold angle'), fly = action(KEYS.fly, 'Pin and fly'), taunt = action(KEYS.taunt, 'Taunt'), decoy = action(KEYS.decoy, 'Decoy'),
    leaflet = action(KEYS.leaflets, 'Leaflets'), stamp = action(KEYS.stamp, 'Stamp'), megaphone = action(KEYS.megaphone, 'Megaphone');
  const actions = h('ul', { class: 'actions-list' }, lock.el, fly.el, taunt.el, decoy.el, leaflet.el, stamp.el, megaphone.el);
  const soon = h('p', { class: 'soon' });

  // ---- middle of the screen
  const cross = h('div', { class: 'cross', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'), h('b'));
  const mark = h('div', { class: 'mark', 'aria-hidden': 'true' }, h('i'), h('i'));
  const wrong = h('p', { class: 'wrong' }, `Innocent. ${WRONG_HIT_COST} health lost`);
  const target = h('span'), prompt = h('p', { class: 'prompt' }, h('kbd', { class: 'for-keys' }, KEYS.disguise), target);
  const watched = h('span'), watching = h('p', { class: 'watching' }, watched, ...keyOr(KEYS.next, 'Tap'), 'Next player');
  const flying = h('p', { class: 'watching flying' }, h('strong'), h('span', { class: 'for-keys' },
    h('kbd', {}, KEYS.move), ' fly ', h('kbd', {}, KEYS.jump), ' up ', h('kbd', {}, KEYS.crouch), ' down '), h('span', { class: 'for-keys' }, h('kbd', {}, KEYS.next), ' next hunter'), h('span', { class: 'for-keys' }, h('kbd', {}, KEYS.fly), ' back to your prop'));
  const flyNote = flying.querySelector('strong')!;
  const [, flyHop, flyBack] = flying.querySelectorAll('span');
  const focus = button('Click to play', ctx.actions.resume, 'black huge focus-button');

  // ---- covers
  const papers = leaflets();
  const paper = h('div', { class: 'papers', 'aria-hidden': 'true' }, ...papers);
  const waitTime = h('strong', { class: 'wait-time' }), foldWhy = h('p');
  const blindfold = h('div', { class: 'blindfold' }, h('div', {}, h('h2', {}, 'No peeking'), waitTime,
    foldWhy,
    h('p', {}, `Each innocent object costs you ${WRONG_HIT_COST} health. `, ...keyOr(KEYS.megaphone, 'Megaphone'), ' makes nearby props give themselves away.')));
  const flash = h('div', { class: 'flash', 'aria-hidden': 'true' });

  // ---- feed, meters, connection
  const feed = h('div', { class: 'feed', role: 'log', 'aria-label': 'Events' });
  const meters = h('p', { class: 'meters' });
  const lost = h('p', { class: 'banner lost', role: 'status' }, 'Lost the server. Trying to reconnect.');

  // ---- scores
  const scoreTitle = h('h2'), scoreRows = h('div', { class: 'score-rows' });
  const drawScores = keyed<RoomPlayer>(scoreRows, (p) => p.id, (p) => {
    const name = h('strong'), side = h('span', { class: 'side' }), catches = h('span'), score = h('span', { class: 'points' }), ping = h('span');
    const el = h('div', { class: 'score-row' }, avatar(p.avatarUrl, p.name), name, side, catches, score, ping);
    return {
      el,
      update(n) {
        text(name, n.name);
        text(side, !n.connected ? 'Left' : n.role === 'spectator' ? 'Watching' : `${n.role === 'prop' ? 'Prop' : 'Hunter'}${n.alive ? '' : ', out'}`);
        attr(el, 'data-role', n.role);
        flag(el, 'out', !n.alive || !n.connected);
        flag(el, 'me', n.id === ctx.state.me?.id);
        text(catches, n.catches);
        text(score, n.score);
        text(ping, n.kind === 'bot' ? 'Bot' : `${Math.round(n.ping)} ms`);
      },
    };
  });
  const audience = h('p', { class: 'hint' });
  const scores = h('div', { class: 'sheet scores' }, scoreTitle,
    h('div', { class: 'score-row score-head' }, h('span'), h('span', {}, 'Player'), h('span', {}, 'Side'), h('span', {}, 'Catches'), h('span', {}, 'Score'), h('span', {}, 'Ping')), scoreRows, audience);

  // ---- result
  const verdict = h('strong'), winner = h('span'), reason = h('p'), survivors = h('p');
  const result = h('div', { class: 'result', role: 'status' }, h('div', { class: 'result-band' }, winner, verdict), h('div', { class: 'result-text' }, reason, survivors, ctx.levels.gain));

  // ---- pause menu
  const pauseHelp = h('div', { class: 'pause-help' }, helpText());
  // Not on an iPhone, which lets no page fill the screen; there the Home Screen is the way, as the help says.
  const full = button('Full screen', () => fullscreen.toggle(), 'plain');
  const drawFull = () => text(full, fullscreen.active ? 'Leave full screen' : 'Full screen');
  show(full, fullscreen.supported);
  fullscreen.onChange(drawFull);
  const hostMenu = button('Host menu', ctx.openHostMenu, 'mustard');
  const pause = h('div', { class: 'pause', 'data-no-lock': true }, h('div', { class: 'sheet pause-sheet' },
    h('nav', { 'aria-label': 'Menu' }, h('h2', {}, 'Menu'),
      button('Back to the game', ctx.actions.resume, 'primary'), hostMenu, button('Settings', ctx.openSettings, 'navy'), full, button('Leave match', ctx.actions.leaveRoom, 'plain'),
      h('p', { class: 'hint' }, 'The round carries on while this is open.')),
    pauseHelp));

  const el = h('main', { class: 'screen game' }, modeLayer, paper, blindfold, flash, cross, mark, wrong, prompt, watching, flying, board, modeNote, status, h('div', { class: 'corner' }, soon, actions),
    chat.game.el, feed, meters, lost, result, scores, focus, pause);

  const replay = (node: HTMLElement) => { node.classList.remove('go'); void node.offsetWidth; node.classList.add('go'); };
  let iconFor = '';

  /** Runs every frame. */
  function hud(v: Hud) {
    const { menuOpen, chatOpen, result: over, scoreboardOpen } = ctx.state;
    const playing = v.alive && v.role !== 'spectator' && !v.spectating;
    const active = playing && (v.phase === 'hiding' || v.phase === 'hunting');
    const waiting = v.waiting && playing;

    const inPlay = v.phase === 'hiding' || v.phase === 'hunting';
    // A game mode may show its own counts and words for as long as the round is on screen, and its own clock while it is played.
    const m = v.phase === 'matchEnd' ? null : v.modeHud ?? null;
    const seconds = (inPlay ? m?.secondsLeft : undefined) ?? v.secondsLeft;
    text(phase, (inPlay ? m?.phase : undefined) ?? (v.phase === 'hiding' ? 'Hiding' : v.phase === 'hunting' ? 'Hunting' : v.phase === 'matchEnd' ? 'Finished' : 'Round over'));
    text(time, clock(seconds));
    flag(time, 'late', seconds <= 10 && inPlay);
    text(round, `Round ${v.round} of ${v.rounds}`);
    text(props, m?.left?.n ?? v.propsLeft);
    text(propsWord, m?.left?.word ?? (v.propsLeft === 1 ? 'prop left' : 'props left'));
    text(hunters, m?.right?.n ?? v.huntersLeft);
    text(huntersWord, m?.right?.word ?? (v.huntersLeft === 1 ? 'hunter' : 'hunters'));
    show(modeNote, inPlay && !!m?.note && !over && !waiting);
    if (m?.note) text(modeNote, m.note);
    flag(modeNote, 'alert', !!m?.alert);
    const modeId = v.mode ?? 'classic';
    if (!panels.has(modeId)) {
      const panel = CLIENT_MODES[modeId]?.panel?.(ctx.actions.modeAction) ?? null;
      panels.set(modeId, panel);
      if (panel) modeLayer.append(panel.el);
    }
    for (const [id, panel] of panels) {
      if (!panel) continue;
      show(panel.el, id === modeId && v.phase !== 'matchEnd');
      if (id === modeId) panel.update(v, v.modeView ?? null);
    }

    show(status, playing && v.phase !== 'matchEnd');
    attr(status, 'data-role', v.role);
    if (playing) {
      text(what, m?.title ?? (v.role === 'hunter' ? 'Hunter' : v.prop?.name ?? 'No disguise'));
      text(detail, m?.detail ?? (v.role === 'hunter' ? 'Stamp the impostors' : !v.prop ? 'Look at an object to copy it' : v.flying ? 'Pinned, and can be found' : v.locked ? 'Holding this angle' : 'Keep still'));
      const id = v.role === 'prop' && v.prop ? v.prop.id : '';
      const src = id && propIcon(id);
      show(icon, !!src);
      if (src && src !== iconFor) icon.src = iconFor = src;
      const health = Math.max(0, Math.ceil(v.hp));
      css(hp, '--hp', (v.maxHp > 0 ? Math.min(1, health / v.maxHp) : 0).toFixed(3));
      flag(hp, 'low', health <= v.maxHp * 0.3);
      attr(hp, 'aria-valuenow', String(health));
      attr(hp, 'aria-valuemax', String(v.maxHp));
      text(hpText, `${health}/${v.maxHp}`);
    }

    const prop = active && v.role === 'prop', hunter = active && v.role === 'hunter' && !waiting;
    const wait = (s: number) => (s > 0 ? `${Math.ceil(s)} s` : '');
    show(actions, prop || hunter);
    fly.draw(prop && !!v.prop, true, '', v.flying ? 'Back to your prop' : 'Pin and fly');
    lock.draw(prop && !!v.prop && !v.flying, true, '', v.locked ? 'Let go of angle' : 'Hold angle');
    const taunts = prop || (hunter && m?.taunt !== undefined);
    taunt.draw(taunts, v.tauntIn <= 0, wait(v.tauntIn) || (prop ? '' : m?.taunt ?? ''));
    decoy.draw(prop && !!v.prop, v.decoys > 0, `${v.decoys} left`);
    leaflet.draw(prop, v.leaflets > 0, `${v.leaflets} left`);
    stamp.draw(hunter, true);
    megaphone.draw(hunter, v.megaphoneIn <= 0, wait(v.megaphoneIn));
    const blurt = taunts && v.phase === 'hunting' && v.autoTauntIn > 0 && v.autoTauntIn <= 10;
    show(soon, blurt);
    if (blurt) text(soon, `Taunt now, or ${prop ? 'you' : 'your prop'} will blurt one out in ${Math.ceil(v.autoTauntIn)} s`);

    show(cross, active && !waiting && !v.flying);
    flag(cross, 'dot', v.role === 'prop');
    show(prompt, prop && !!v.target && v.pointerLocked);
    if (v.target) text(target, `Become ${v.target}`);
    show(flying, (v.watching || v.flying) && !over && v.phase !== 'matchEnd');
    flag(flying, 'pinned', v.flying);
    show(flyHop!, v.watching);
    show(flyBack!, v.flying);
    if (v.flying) text(flyNote, 'Your prop is pinned, and can still be found.');
    if (v.watching) text(flyNote, v.phase === 'hiding' ? 'Props are hiding. You will see them when the hunt starts.' : 'You are a spectator. Hunters cannot see your camera.');
    show(watching, !playing && !over && !v.watching);
    text(watched, v.spectating ? `Watching ${v.spectating}` : 'You are out for this round');

    show(blindfold, waiting);
    needCover('blindfold', waiting, blindfold);
    if (waiting) {
      text(waitTime, clock(v.foldedFor || v.secondsLeft));
      text(foldWhy, (v.foldedFor > 0 && m?.blindfold) || 'The props are hiding. When the blindfold comes off, stamp whatever does not belong.');
    }
    show(paper, v.blinded > 0);
    needCover('leaflets', v.blinded >= 1, paper, papers);
    if (v.blinded > 0) papers.forEach((p, i) => flag(p, 'gone', ((i * 7) % papers.length) / papers.length >= v.blinded));

    text(focus, v.watching ? 'Click to fly' : 'Click to play');
    show(focus, !v.pointerLocked && !menuOpen && !chatOpen && !over && !scoreboardOpen && v.phase !== 'matchEnd');
    show(meters, ctx.state.settings.showFps);
    if (ctx.state.settings.showFps) text(meters, `${Math.round(v.fps)} fps, ${Math.round(v.ping)} ms`);
  }

  function update(changed: ReadonlySet<Slice>) {
    const s = ctx.state;
    const finished = (s.hud?.phase ?? s.room?.phase) === 'matchEnd';
    if (changed.has('room') || changed.has('me') || changed.has('scoreboardOpen') || changed.has('hud')) {
      show(scores, s.scoreboardOpen || finished);
      if (s.room && (s.scoreboardOpen || finished)) {
        const ranked = [...s.room.players].sort((a, b) => b.score - a.score || b.catches - a.catches || a.name.localeCompare(b.name));
        const top = ranked.filter((p) => p.score === ranked[0]?.score);
        text(scoreTitle, !finished ? `${s.room.mapName}, round ${s.room.round} of ${s.room.settings.rounds}`
          : top.length === 1 ? `${top[0]!.name} wins the match` : 'The match is a draw');
        drawScores(ranked);
        show(audience, s.room.watchers.length > 0);
        text(audience, `Watching: ${s.room.watchers.map((w) => w.name).join(', ')}`);
      }
    }
    if (changed.has('result') || changed.has('hud') || changed.has('room')) {
      const r = s.result;
      show(result, !!r && !finished);
      if (r) {
        const neutral = (self(s)?.role ?? 'spectator') === 'spectator' && !r.youWon;
        attr(result, 'data-winner', r.winner);
        text(winner, r.headline ?? (r.winner === 'props' ? 'Props win' : r.winner === 'hunters' ? 'Hunters win' : 'Round over'));
        // Where players win and not sides, the headline names them.
        text(verdict, r.winner === 'nobody' ? (r.youWon ? 'You won' : neutral ? '' : 'You did not win') : r.youWon ? 'Your side won' : neutral ? '' : 'Your side lost');
        text(reason, reasonText(r.reason, r.survivors.length));
        const names = r.survivors.map((id) => s.room?.players.find((p) => p.id === id)?.name ?? id);
        show(survivors, names.length > 0 && r.winner !== 'nobody');
        text(survivors, `Never found: ${names.join(', ')}.`);
        show(reason, r.reason !== '');
      }
    }
    if (changed.has('menuOpen')) show(pause, s.menuOpen);
    if (changed.has('room') || changed.has('me')) show(hostMenu, isHost(s));
    if (changed.has('chatOpen')) {
      flag(chat.game.el, 'open', s.chatOpen);
      if (s.chatOpen) chat.game.input.focus();
      else chat.game.input.blur();
    }
    if (changed.has('connection')) show(lost, s.connection !== 'online');
    if (!s.hud) {
      [board, modeNote, modeLayer, status, actions, soon, cross, prompt, watching, flying, blindfold, paper, focus, meters].forEach((e) => show(e, false));
      needCover('blindfold', false, blindfold);
      needCover('leaflets', false, paper);
    } else {
      show(board, true);
      show(modeLayer, true);
    }
    if (s.hud) hud(s.hud);
  }

  return {
    el,
    update,
    feed(line: string) {
      const row = h('p', {}, line);
      feed.append(row);
      while (feed.childElementCount > 6) feed.firstElementChild!.remove();
      setTimeout(() => row.remove(), FEED_MS);
    },
    hitMarker(kind: 'hit' | 'wrong') {
      replay(kind === 'hit' ? mark : wrong);
    },
    damageFlash: () => replay(flash),
    clear() { feed.replaceChildren(); },
  };
}
