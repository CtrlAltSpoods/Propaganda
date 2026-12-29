import type { AudioEngine, Ui, UiActions, UiState } from '../contracts.ts';
import { adminDialog } from './admin.ts';
import { cheaterAlarm } from './alarm.ts';
import { chatLog } from './chat.ts';
import { isHost, type Ctx, type Slice, type View } from './context.ts';
import { flag, h, show } from './dom.ts';
import { hostDialog } from './host.ts';
import { homeScreen } from './home.ts';
import { gameScreen } from './hud.ts';
import { levelsUi } from './levels.ts';
import { loadingScreen } from './loading.ts';
import { lobbyScreen } from './lobby.ts';
import { settingsDialog } from './settings.ts';
import { bootScreen, titleScreen } from './title.ts';
import { voiceChip } from './voice.ts';
import './styles.css';

export { usePropIcons } from './icons.ts';
export { useHunterIcons } from './levels.ts';

const initial = (): UiState => ({
  screen: 'boot', connection: 'offline', me: null, discordEnabled: false, guestsOff: false, admin: false, rooms: [], maps: [], room: null, bans: [], download: null, hud: null,
  scoreboardOpen: false, menuOpen: false, chatOpen: false, result: null, progress: null,
  settings: { sensitivity: 1, invertY: false, fov: 75, quality: 'medium', master: 0.8, sfx: 0.8, music: 0.5, showFps: false, voice: 1, voiceMode: 'push', voiceMic: false },
});
const EVERYTHING: ReadonlySet<Slice> = new Set(Object.keys(initial()) as Slice[]);

/**
 * Plays only the sounds of its own controls. Everything that happens in the
 * game, countdowns and server errors included, belongs to the client part.
 */
export function createUi(root: HTMLElement, actions: UiActions, audio: AudioEngine): Ui {
  const toasts = h('div', { class: 'toasts', role: 'status' });
  const toast: Ui['toast'] = (message, kind = 'info') => {
    const el = h('p', { class: `toast ${kind}` }, message);
    // A modal dialog covers everything outside it, so notices go inside.
    const modal = [...root.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1);
    (modal ?? root).append(toasts);
    toasts.append(el);
    while (toasts.childElementCount > 4) toasts.firstElementChild!.remove();
    setTimeout(() => el.remove(), Math.max(4000, message.length * 70));
  };

  const ctx = { state: initial(), actions, audio, toast, openSettings: () => settings.open(), openHostMenu: () => host.open(),
    openAdmin: () => { settings.close(); admin.open(); } } as Ctx;
  ctx.levels = levelsUi(ctx);
  const settings = settingsDialog(ctx);
  const host = hostDialog(ctx);
  const admin = adminDialog(ctx);
  const chat = chatLog(ctx);
  const game = gameScreen(ctx, chat);
  const voice = voiceChip(ctx, root);
  const screens: Record<UiState['screen'], View> = {
    boot: bootScreen(), title: titleScreen(ctx), home: homeScreen(ctx), lobby: lobbyScreen(ctx, chat), loading: loadingScreen(ctx), game,
  };

  root.classList.add('ui');
  root.replaceChildren(...Object.values(screens).map((s) => s.el), settings.el, ctx.levels.dialog, host.el, admin.el, voice.el, toasts);
  voice.update();
  for (const [name, s] of Object.entries(screens)) show(s.el, name === 'boot');
  // Closing the dialog a notice sits in must not take the notice with it.
  root.addEventListener('close', () => root.append(toasts), true);

  let hovered: Element | null = null;
  root.addEventListener('pointerover', (e) => {
    const b = (e.target as Element).closest('button');
    if (b && b !== hovered && !b.disabled) audio.play('ui_hover');
    hovered = b;
  });
  root.addEventListener('click', (e) => {
    if ((e.target as Element).closest('button, select, input[type=checkbox]')) audio.play('ui_click');
  });

  let roomCode: string | null = null;
  let hosting: boolean | null = null;
  /** Tells a player who becomes or stops being the host. Whoever opens a room or walks in knows already. */
  const tellHost = () => {
    const now = ctx.state.room && ctx.state.me ? isHost(ctx.state) : null;
    if (hosting !== null && now !== null && now !== hosting) {
      toast(now ? 'You are the host now. The host menu is yours.' : 'You are no longer the host.');
    }
    hosting = now;
  };
  return {
    set(patch) {
      const s = ctx.state;
      let changed: Set<Slice> | null = null;
      for (const key of Object.keys(patch) as Slice[]) {
        const next = patch[key];
        // hud always goes through: the caller may reuse one object, and it is compared field by field as it is drawn.
        if (next === undefined || (key !== 'hud' && next === s[key])) continue;
        // A copy with the same content is not a change.
        if (key !== 'hud' && next && s[key] && typeof next === 'object' && JSON.stringify(next) === JSON.stringify(s[key])) continue;
        (s as unknown as Record<string, unknown>)[key] = next;
        (changed ??= new Set()).add(key);
      }
      if (!changed) return;
      ctx.levels.update(changed);
      if (changed.has('voice') || changed.has('screen') || changed.has('room')) voice.update();

      if (changed.has('room') && (s.room?.code ?? null) !== roomCode) {
        roomCode = s.room?.code ?? null;
        chat.clear();
        game.clear();
        hosting = null;
      }
      if (changed.has('room')) tellHost();
      if (changed.has('screen')) {
        root.querySelectorAll('dialog').forEach((d) => d.close());
        for (const [name, view] of Object.entries(screens)) show(view.el, name === s.screen);
        flag(root, 'in-game', s.screen === 'game');
        screens[s.screen].update(EVERYTHING);
        return;
      }
      if (changed.has('menuOpen') && !s.menuOpen) { settings.close(); host.close(); admin.close(); }
      host.update(changed);
      if (changed.has('settings') || changed.has('admin')) settings.update();
      if (changed.has('admin') && !s.admin) admin.close();
      screens[s.screen].update(changed);
    },
    chat: chat.add,
    toast,
    openHostMenu: () => host.open(),
    feed: game.feed,
    cheater: cheaterAlarm(root),
    hitMarker: game.hitMarker,
    damageFlash: game.damageFlash,
  };
}
