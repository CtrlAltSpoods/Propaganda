/** Keyboard, mouse and pointer lock, joined with the on-screen controls where a finger is in charge. */
import { Button } from '../../shared/types.ts';
import type { TouchControls } from './touch.ts';

export type Action =
  | { a: 'fire' } // left mouse button
  | { a: 'use' } // E
  | { a: 'lock' } // F
  | { a: 'fly' } // X: pin the disguise and fly a camera, or come back
  | { a: 'ability' } // Q: decoy for props, megaphone for hunters
  | { a: 'leaflets' } // G
  | { a: 'taunt'; id: number | null } // 1-8, or T for a random one
  | { a: 'chat' } // Enter
  | { a: 'menu' } // Esc, when the pointer is not held
  | { a: 'host' } // H
  | { a: 'scoreboard'; open: boolean } // Tab, held
  | { a: 'talk'; held: boolean }; // V, held: voice chat

export interface InputOptions {
  /** Element that takes the pointer. */
  canvas: HTMLCanvasElement;
  /** On-screen controls. While they are in charge the pointer is never asked for. */
  touch?: TouchControls;
  /** True while game keys should act: in a round, with no menu or chat open. */
  active(): boolean;
  onAction(action: Action): void;
  onLockChange(locked: boolean): void;
}

export interface Input {
  /** The view has the player's hands: the pointer is held, or the on-screen controls are in charge. */
  readonly locked: boolean;
  /** Left mouse button, or the on-screen stamp button, is held. */
  readonly firing: boolean;
  /** Movement keys as an InputCmd would carry them. */
  move(): { mx: number; mz: number; buttons: number };
  /** Mouse movement in pixels since the last call. */
  takeLook(): { dx: number; dy: number };
  /** Wheel notches since the last call; positive = away from the player. */
  takeWheel(): number;
  requestLock(): void;
  releaseLock(): void;
}

const TYPING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
const CLICKABLE = `${TYPING}, button, a, label, summary, [role="button"], [data-no-lock]`;

function isTyping(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(TYPING) !== null;
}

export function createInput(opts: InputOptions): Input {
  const { touch } = opts;
  const keys = new Set<string>();
  let locked = false;
  let firing = false;
  let dx = 0, dy = 0, wheel = 0;
  let lockLostAt = -1e9;

  const requestLock = () => {
    if (locked || touch?.on) return;
    try {
      // Browsers refuse for a moment after Esc; the next click tries again.
      const p = opts.canvas.requestPointerLock() as unknown;
      if (p instanceof Promise) p.catch(() => {});
    } catch {
      // Not allowed right now.
    }
  };

  const down = (code: string) => keys.has(code);
  const keyButtons = () =>
    (down('Space') ? Button.Jump : 0) |
    (down('ShiftLeft') || down('ShiftRight') ? Button.Sprint : 0) |
    (down('KeyC') ? Button.Crouch : 0);

  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === opts.canvas;
    if (!locked) {
      firing = false;
      lockLostAt = performance.now();
    }
    dx = dy = 0;
    // A finger on the view lets the pointer go; that is not a request for the menu.
    if (!locked && touch?.on) return;
    opts.onLockChange(locked);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    firing = false;
    opts.onAction({ a: 'talk', held: false });
  });

  window.addEventListener('keydown', (ev) => {
    if (ev.code === 'Escape') {
      // Esc with the pointer held is taken by the browser and arrives as a lock change.
      if ((!locked || touch?.on) && performance.now() - lockLostAt > 200) opts.onAction({ a: 'menu' });
      return;
    }
    if (isTyping(ev.target) || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.code === 'Tab') {
      // In menus Tab moves from button to button, as in any page.
      if (!opts.active()) return;
      ev.preventDefault();
      if (!ev.repeat) opts.onAction({ a: 'scoreboard', open: true });
      return;
    }
    // Voice works in the lobby too, so this key does not wait for a round.
    if (ev.code === 'KeyV') {
      if (!ev.repeat) opts.onAction({ a: 'talk', held: true });
      return;
    }
    if (!opts.active()) return;
    if (ev.code === 'Space' || ev.code.startsWith('Arrow')) ev.preventDefault();
    keys.add(ev.code);
    if (ev.repeat) return;
    switch (ev.code) {
      case 'KeyE': return opts.onAction({ a: 'use' });
      case 'KeyF': return opts.onAction({ a: 'lock' });
      case 'KeyX': return opts.onAction({ a: 'fly' });
      case 'KeyQ': return opts.onAction({ a: 'ability' });
      case 'KeyG': return opts.onAction({ a: 'leaflets' });
      case 'KeyH': return opts.onAction({ a: 'host' });
      case 'KeyT': return opts.onAction({ a: 'taunt', id: null });
      case 'Enter':
      case 'NumpadEnter':
        ev.preventDefault();
        return opts.onAction({ a: 'chat' });
    }
    const digit = /^(?:Digit|Numpad)([1-8])$/.exec(ev.code);
    if (digit) opts.onAction({ a: 'taunt', id: Number(digit[1]) - 1 });
  });

  window.addEventListener('keyup', (ev) => {
    keys.delete(ev.code);
    if (ev.code === 'Tab') opts.onAction({ a: 'scoreboard', open: false });
    if (ev.code === 'KeyV') opts.onAction({ a: 'talk', held: false });
  });

  document.addEventListener('mousemove', (ev) => {
    if (!locked) return;
    dx += ev.movementX;
    dy += ev.movementY;
  });

  document.addEventListener('mousedown', (ev) => {
    // Phones follow every tap with a made-up mouse press; the pad has dealt with the tap already.
    if (ev.button !== 0 || touch?.on) return;
    if (!locked) {
      // A click on the view (not on a button or field) takes the pointer.
      const onControl = ev.target instanceof Element && ev.target.closest(CLICKABLE) !== null;
      if (opts.active() && !onControl) requestLock();
      return;
    }
    if (!opts.active()) return;
    firing = true;
    opts.onAction({ a: 'fire' });
  });

  document.addEventListener('mouseup', (ev) => {
    if (ev.button === 0) firing = false;
  });

  document.addEventListener('contextmenu', (ev) => {
    if (locked || ev.target === opts.canvas) ev.preventDefault();
  });

  document.addEventListener('wheel', (ev) => {
    if (locked) wheel += Math.sign(ev.deltaY);
  }, { passive: true });

  return {
    get locked() {
      return locked || touch?.on === true;
    },
    get firing() {
      return (firing && locked) || touch?.firing === true;
    },
    move() {
      if (!opts.active()) return { mx: 0, mz: 0, buttons: 0 };
      const pad = touch?.on ? touch.move() : null;
      // A keyboard still works beside the pad, as on a tablet with one attached.
      const buttons = keyButtons() | (pad?.buttons ?? 0);
      if (pad && (pad.mx !== 0 || pad.mz !== 0)) return { mx: pad.mx, mz: pad.mz, buttons };
      const mx = (down('KeyD') || down('ArrowRight') ? 1 : 0) - (down('KeyA') || down('ArrowLeft') ? 1 : 0);
      const mz = (down('KeyW') || down('ArrowUp') ? 1 : 0) - (down('KeyS') || down('ArrowDown') ? 1 : 0);
      return { mx, mz, buttons };
    },
    takeLook() {
      const out = { dx, dy };
      dx = dy = 0;
      if (touch?.on) {
        const pad = touch.takeLook();
        out.dx += pad.dx;
        out.dy += pad.dy;
      }
      return out;
    },
    takeWheel() {
      const out = wheel + (touch?.on ? touch.takeWheel() : 0);
      wheel = 0;
      return out;
    },
    requestLock,
    releaseLock() {
      if (locked) document.exitPointerLock();
    },
  };
}
