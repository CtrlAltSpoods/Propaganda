import type { AudioEngine, UiActions, UiState } from '../contracts.ts';
import type { levelsUi } from './levels.ts';

export type Slice = keyof UiState;

/** What every screen gets. `state` is replaced in place, so read it when needed. */
export interface Ctx {
  state: UiState;
  actions: UiActions;
  audio: AudioEngine;
  toast(text: string, kind?: 'info' | 'good' | 'bad'): void;
  openSettings(): void;
  levels: ReturnType<typeof levelsUi>;
  openHostMenu(): void;
  /** Only offered to the admin; see `UiState.admin`. */
  openAdmin(): void;
}

export interface View {
  el: HTMLElement;
  /** Called while the screen is showing. `changed` lists the state that differs. */
  update(changed: ReadonlySet<Slice>): void;
}

export const isHost = (s: UiState) => !!s.room && s.room.hostId === s.me?.id;
/** Came only to watch. */
export const isWatching = (s: UiState) => !!s.room?.watchers.some((w) => w.id === s.me?.id);
export const self = (s: UiState) => s.room?.players.find((p) => p.id === s.me?.id) ?? null;
