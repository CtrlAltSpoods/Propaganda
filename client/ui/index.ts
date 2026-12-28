import type { AudioEngine, Ui, UiActions } from '../contracts.ts';

/** Placeholder interface. */
export function createUi(root: HTMLElement, _actions: UiActions, _audio: AudioEngine): Ui {
  root.textContent = 'PROPERGANDER';
  return { set: () => {}, chat: () => {}, toast: () => {}, feed: () => {}, hitMarker: () => {}, damageFlash: () => {} };
}
