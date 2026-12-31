/**
 * On-screen controls for touch screens: a stick on the left, drag to look on
 * the right, and a button for everything the keys do. Mouse and keyboard play
 * never passes through here; the pad is only shown once a finger is in charge.
 */
import { Button } from '../../shared/types.ts';
import { TAUNT_NAMES, type Hud } from '../contracts.ts';
import { fullscreen, startsWithTouch } from '../ui/device.ts';
import { flag, h, show, text } from '../ui/dom.ts';
import { watchTauntNames } from '../ui/taunts.ts';
import type { Action } from './input.ts';

/** How far the stick travels from its middle, in CSS pixels. */
export const STICK_RADIUS = 56;
/** Nearer the middle than this does nothing, so a resting thumb does not creep. */
const DEAD_ZONE = 0.18;
/** Full walking speed is reached here; the rest of the travel is for sprinting. */
const WALK_AT = 0.7;
const SPRINT_AT = 0.94;
/** A finger covers less ground than a mouse, so each pixel turns the view further. */
export const TOUCH_LOOK = 2.2;
const TAP_MS = 300;
const TAP_PIXELS = 12;
/** Pixels two fingers must move apart or together for one notch of camera distance. */
const PINCH_NOTCH = 28;
/** The left part of the screen belongs to the stick. */
const STICK_SIDE = 0.42;

export interface StickMove {
  mx: number;
  mz: number;
  sprint: boolean;
  /** Where to draw the knob, in pixels from the middle. */
  knob: [number, number];
}

/** Turns a thumb's offset from the middle of the stick into movement. Up the screen is forwards. */
export function stickMove(dx: number, dy: number, radius = STICK_RADIUS): StickMove {
  const len = Math.hypot(dx, dy);
  if (!(len > 0) || !(radius > 0)) return { mx: 0, mz: 0, sprint: false, knob: [0, 0] };
  const reach = Math.min(1, len / radius);
  const knob: [number, number] = [(dx / len) * reach * radius, (dy / len) * reach * radius];
  if (reach < DEAD_ZONE) return { mx: 0, mz: 0, sprint: false, knob };
  const push = Math.min(1, (reach - DEAD_ZONE) / (WALK_AT - DEAD_ZONE));
  const round = (v: number) => Math.round(v * 100) / 100 || 0;
  return { mx: round((dx / len) * push), mz: round((-dy / len) * push), sprint: reach >= SPRINT_AT, knob };
}

/** A short touch that hardly moved. */
export function isTap(ms: number, dx: number, dy: number): boolean {
  return ms <= TAP_MS && Math.hypot(dx, dy) <= TAP_PIXELS;
}

export interface TouchUiState {
  menuOpen: boolean;
  chatOpen: boolean;
  scoreboardOpen: boolean;
  /** The round's result is on screen. */
  over: boolean;
}

export interface TouchOptions {
  /** The interface's root: the pad goes in under everything else, and it is marked while touch is in charge. */
  root: HTMLElement;
  onAction(action: Action): void;
  /** Touching the view while typing puts the keyboard away. */
  closeChat(): void;
}

export interface TouchControls {
  /** A finger is in charge, not the mouse. */
  readonly on: boolean;
  /** The stamp button is held. */
  readonly firing: boolean;
  move(): { mx: number; mz: number; buttons: number };
  /** Finger movement since the last call, in the same units as mouse movement. */
  takeLook(): { dx: number; dy: number };
  /** Pinches since the last call, as wheel notches. */
  takeWheel(): number;
  /** Call every frame with what the interface shows; null outside a round. */
  draw(hud: Hud | null, ui: TouchUiState): void;
}

type ButtonId = 'up' | 'down' | 'jump' | 'crouch' | 'stamp' | 'become' | 'hold' | 'fly' | 'taunt' | 'decoy' | 'leaflets' | 'megaphone';

const VIEW_BLOCKERS = 'input, textarea, select, button, a, label, summary, dialog, [role="button"], [data-no-lock]';

export function createTouchControls(opts: TouchOptions): TouchControls {
  let on = startsWithTouch();
  let hud: Hud | null = null;
  let ui: TouchUiState = { menuOpen: false, chatOpen: false, scoreboardOpen: false, over: false };
  let playing = false;

  let dx = 0, dy = 0, wheel = 0;
  let stick: { id: number; x: number; y: number; out: StickMove } | null = null;
  let crouched = false;
  let flew = false;
  /** Pointers on the view, by id: where each was last, and where and when it began. */
  const looks = new Map<number, { x: number; y: number; x0: number; y0: number; t0: number; moved: boolean }>();
  /** Pointers resting on a button. */
  const held = new Map<number, ButtonId>();
  let pinch = 0;

  // ---- the pad
  const knob = h('i');
  const base = h('div', { class: 'tp-stick', 'aria-hidden': 'true' }, knob);

  const make = (id: ButtonId, label: string, cls = '') => {
    const name = h('span', {}, label), note = h('small');
    const el = h('div', { class: `tp-btn ${cls}`, role: 'button', 'data-touch': id, 'aria-label': label }, name, note);
    return {
      el,
      draw(visible: boolean, ready = true, noteText = '', labelText = label) {
        show(el, visible);
        flag(el, 'spent', !ready);
        text(note, noteText);
        text(name, labelText);
      },
    };
  };
  const up = make('up', 'Up'), down = make('down', 'Down');
  const jump = make('jump', 'Jump', 'tp-big'), crouch = make('crouch', 'Crouch'), stamp = make('stamp', 'Stamp', 'tp-big tp-red'),
    become = make('become', 'Become', 'tp-big tp-mustard'), hold = make('hold', 'Hold angle'), fly = make('fly', 'Fly'), taunt = make('taunt', 'Taunt'),
    decoy = make('decoy', 'Decoy'), leaflet = make('leaflets', 'Leaflets'), megaphone = make('megaphone', 'Megaphone');
  const buttons = h('div', { class: 'tp-actions' },
    h('div', { class: 'tp-row' }, hold.el, taunt.el, decoy.el, leaflet.el, megaphone.el),
    h('div', { class: 'tp-row' }, fly.el, crouch.el, down.el, up.el, jump.el, become.el, stamp.el));

  const tauntNames = TAUNT_NAMES.map(() => h('span'));
  watchTauntNames((names) => tauntNames.forEach((el, i) => text(el, names[i]!)));
  const tauntTray = h('div', { class: 'tp-taunts', role: 'group', 'aria-label': 'Taunts' },
    h('div', { class: 'tp-btn', role: 'button', 'data-taunt': 'any' }, h('span', {}, 'Any')),
    ...tauntNames.map((el, i) => h('div', { class: 'tp-btn', role: 'button', 'data-taunt': i }, el)));
  show(tauntTray, false);

  // These are real buttons, acting on the click: only that may ask for full screen or bring up the keyboard.
  const bar = (label: string, onclick: () => void) => h('button', { type: 'button', class: 'btn black small', onclick }, label);
  const scores = bar('Scores', () => opts.onAction({ a: 'scoreboard', open: !ui.scoreboardOpen }));
  const full = bar('Full screen', () => fullscreen.toggle());
  const left = h('div', { class: 'tp-bar tp-left' }, bar('Menu', () => opts.onAction({ a: 'menu' })), bar('Chat', () => opts.onAction({ a: 'chat' })));
  const right = h('div', { class: 'tp-bar tp-right' }, scores, full);
  show(full, fullscreen.supported);
  const drawFull = () => text(full, fullscreen.active ? 'Leave full screen' : 'Full screen');
  if (typeof document !== 'undefined') fullscreen.onChange(drawFull);

  const pad = h('div', { class: 'touch-pad', 'data-no-lock': true }, base, left, right, tauntTray, buttons);
  show(pad, false);
  opts.root.prepend(pad);
  opts.root.classList.toggle('touch', on);

  // ---- who is in charge
  function setOn(next: boolean): void {
    if (on === next) return;
    on = next;
    opts.root.classList.toggle('touch', on);
    release();
    if (on && document.pointerLockElement) document.exitPointerLock();
    if (!on) show(pad, false);
  }
  window.addEventListener('pointerdown', (ev) => {
    const onView = !(ev.target instanceof Element) || ev.target.closest(VIEW_BLOCKERS) === null || ev.target.closest('.touch-pad') === pad;
    if (!onView) return;
    // A finger on the view brings the pad; a mouse that the page can hold takes it away again.
    if (ev.pointerType === 'mouse') {
      if (on && typeof pad.requestPointerLock === 'function') setOn(false);
    } else if (!on && hud) setOn(true);
  }, true);

  function release(): void {
    stick = null;
    looks.clear();
    held.clear();
    pinch = 0;
    dx = dy = wheel = 0;
    drawStick();
    pad.querySelectorAll('.tp-btn.down').forEach((b) => b.classList.remove('down'));
  }

  function drawStick(): void {
    flag(base, 'live', stick !== null);
    if (stick) {
      base.style.left = `${stick.x}px`;
      base.style.top = `${stick.y}px`;
      knob.style.translate = `${stick.out.knob[0]}px ${stick.out.knob[1]}px`;
      flag(base, 'sprint', stick.out.sprint);
    } else {
      base.style.left = base.style.top = '';
      knob.style.translate = '';
      flag(base, 'sprint', false);
    }
  }

  // ---- buttons
  function press(id: ButtonId): void {
    switch (id) {
      case 'up': case 'down': case 'jump': return;
      case 'crouch': crouched = !crouched; return;
      case 'stamp': return opts.onAction({ a: 'fire' });
      case 'become': return opts.onAction({ a: 'use' });
      case 'hold': return opts.onAction({ a: 'lock' });
      case 'fly': return opts.onAction({ a: 'fly' });
      case 'taunt': return show(tauntTray, tauntTray.hidden !== false);
      case 'decoy':
      case 'megaphone': return opts.onAction({ a: 'ability' });
      case 'leaflets': return opts.onAction({ a: 'leaflets' });
    }
  }

  const fingers = () => [...looks.values()];
  const spread = () => {
    const [a, b] = fingers();
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  pad.addEventListener('pointerdown', (ev) => {
    if (!on || !(ev.target instanceof Element) || ev.target.closest('.tp-bar')) return;
    try {
      pad.setPointerCapture(ev.pointerId);
    } catch {
      // The finger has already gone.
    }
    const tauntBtn = ev.target.closest<HTMLElement>('[data-taunt]');
    if (tauntBtn) {
      const id = tauntBtn.dataset.taunt!;
      opts.onAction({ a: 'taunt', id: id === 'any' ? null : Number(id) });
      show(tauntTray, false);
      return;
    }
    const btn = ev.target.closest<HTMLElement>('[data-touch]');
    if (btn) {
      const id = btn.dataset.touch as ButtonId;
      held.set(ev.pointerId, id);
      btn.classList.add('down');
      if (id !== 'taunt') show(tauntTray, false);
      press(id);
      // The stamping thumb also aims, or a hunter could not follow a prop that runs.
      if (id !== 'stamp') return;
    } else {
      show(tauntTray, false);
      if (ui.chatOpen) return opts.closeChat();
      if (playing && !stick && ev.clientX < window.innerWidth * STICK_SIDE) {
        // The stick comes to the thumb, kept far enough in for the whole ring to show.
        const edge = STICK_RADIUS + 8;
        const x = Math.min(Math.max(ev.clientX, edge), window.innerWidth - edge);
        const y = Math.min(Math.max(ev.clientY, edge), window.innerHeight - edge);
        stick = { id: ev.pointerId, x, y, out: stickMove(ev.clientX - x, ev.clientY - y) };
        return drawStick();
      }
    }
    looks.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, t0: ev.timeStamp, moved: false });
    pinch = looks.size === 2 && held.size === 0 ? spread() : 0;
  });

  pad.addEventListener('pointermove', (ev) => {
    if (stick?.id === ev.pointerId) {
      stick.out = stickMove(ev.clientX - stick.x, ev.clientY - stick.y);
      return drawStick();
    }
    const f = looks.get(ev.pointerId);
    if (!f) return;
    const mx = ev.clientX - f.x, my = ev.clientY - f.y;
    f.x = ev.clientX;
    f.y = ev.clientY;
    if (!isTap(0, f.x - f.x0, f.y - f.y0)) f.moved = true;
    if (pinch > 0 && looks.size === 2) {
      // Fingers moving apart bring the camera closer, like a wheel turned towards the player.
      const now = spread();
      const notches = Math.trunc((now - pinch) / PINCH_NOTCH);
      if (notches) {
        wheel -= notches;
        pinch += notches * PINCH_NOTCH;
      }
      return;
    }
    dx += mx * TOUCH_LOOK;
    dy += my * TOUCH_LOOK;
  });

  const end = (ev: PointerEvent) => {
    if (stick?.id === ev.pointerId) {
      stick = null;
      drawStick();
    }
    const id = held.get(ev.pointerId);
    if (id) {
      held.delete(ev.pointerId);
      if (![...held.values()].includes(id)) pad.querySelector(`[data-touch="${id}"]`)?.classList.remove('down');
    }
    const f = looks.get(ev.pointerId);
    if (f) {
      looks.delete(ev.pointerId);
      pinch = 0;
      // With no body of their own, or as a spectator, a tap on the view moves on to the next player.
      const tapped = ev.type === 'pointerup' && !id && !f.moved && isTap(ev.timeStamp - f.t0, f.x - f.x0, f.y - f.y0);
      if (tapped && hud && (!playing || hud.watching) && !ui.over) opts.onAction({ a: 'fire' });
    }
  };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
  pad.addEventListener('lostpointercapture', end);

  // Without these the browser scrolls, zooms, goes back a page or offers to copy the picture.
  const stop = (ev: Event) => {
    if (ev.target instanceof Element && ev.target.closest('.tp-bar')) return;
    if (ev.cancelable) ev.preventDefault();
  };
  for (const type of ['touchstart', 'touchmove', 'touchend', 'contextmenu', 'dblclick']) pad.addEventListener(type, stop, { passive: false });
  for (const type of ['gesturestart', 'gesturechange']) {
    document.addEventListener(type, (ev) => { if (on && hud && ev.cancelable) ev.preventDefault(); }, { passive: false });
  }
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });

  return {
    get on() {
      return on;
    },
    get firing() {
      return on && playing && [...held.values()].includes('stamp');
    },
    move() {
      if (!on || !playing) return { mx: 0, mz: 0, buttons: 0 };
      const pressed = [...held.values()];
      const jumping = pressed.includes('jump') || pressed.includes('up');
      const out = stick?.out;
      return {
        mx: out?.mx ?? 0,
        mz: out?.mz ?? 0,
        buttons: (jumping ? Button.Jump : 0) | (crouched || pressed.includes('down') ? Button.Crouch : 0) | (out?.sprint && !crouched ? Button.Sprint : 0),
      };
    },
    takeLook() {
      const out = { dx, dy };
      dx = dy = 0;
      return out;
    },
    takeWheel() {
      const out = wheel;
      wheel = 0;
      return out;
    },
    draw(next, state) {
      hud = next;
      ui = state;
      const shown = on && next !== null;
      show(pad, shown);
      if (!next || !shown) {
        if (playing || stick || looks.size || held.size) release();
        playing = false;
        crouched = false;
        return;
      }
      const v = next;
      // The bars sit above everything, so they step aside for the menu.
      show(left, !ui.menuOpen);
      show(right, !ui.menuOpen);
      const body = v.watching || (v.alive && v.role !== 'spectator' && !v.spectating && !ui.over);
      const active = body && (v.phase === 'hiding' || v.phase === 'hunting');
      const waiting = v.waiting && body;
      const was = playing;
      // Between rounds a player may still walk about, as with the keys.
      playing = body && !waiting && !ui.menuOpen && !ui.chatOpen && v.phase !== 'matchEnd';
      if (was && !playing) {
        release();
        crouched = false;
        show(tauntTray, false);
      }

      // Crouch stays on by itself, and would send the camera down.
      if (v.flying !== flew) crouched = false;
      flew = v.flying;
      const free = v.watching || v.flying;
      const prop = active && v.role === 'prop', hunter = active && v.role === 'hunter' && !waiting;
      const wait = (s: number) => (s > 0 ? `${Math.ceil(s)} s` : '');
      show(base, playing);
      show(buttons, playing);
      up.draw(playing && free);
      down.draw(playing && free);
      jump.draw(playing && !free);
      crouch.draw(playing && !free);
      flag(crouch.el, 'on', crouched);
      become.draw(prop && !v.flying, !!v.target);
      fly.draw(prop && !!v.prop, true, '', v.flying ? 'Back' : 'Fly');
      flag(fly.el, 'on', v.flying);
      hold.draw(prop && !!v.prop && !v.flying, true, '', v.locked ? 'Let go' : 'Hold angle');
      flag(hold.el, 'on', v.locked);
      const taunts = prop || (hunter && v.modeHud?.taunt !== undefined);
      taunt.draw(taunts, v.tauntIn <= 0, wait(v.tauntIn));
      decoy.draw(prop && !!v.prop, v.decoys > 0, `${v.decoys} left`);
      leaflet.draw(prop, v.leaflets > 0, `${v.leaflets} left`);
      stamp.draw(hunter);
      megaphone.draw(hunter, v.megaphoneIn <= 0, wait(v.megaphoneIn));
      if (!taunts) show(tauntTray, false);
      flag(scores, 'on', ui.scoreboardOpen);
    },
  };
}
