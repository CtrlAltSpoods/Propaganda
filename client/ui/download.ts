/** The chosen map's download: a line of text and a bar. */
import type { UiState } from '../contracts.ts';
import { css, h, show, text } from './dom.ts';
import { downloadText } from './format.ts';

export function downloadBar() {
  const line = h('p', { role: 'status' });
  const bar = h('div', { class: 'bar' }, h('i'));
  const el = h('div', { class: 'download', hidden: true }, line, bar);
  return {
    el,
    /** True while something is being downloaded. */
    update(state: UiState['download']): boolean {
      show(el, !!state);
      if (state) {
        text(line, downloadText(state));
        css(bar, '--done', (state.done / Math.max(1, state.total)).toFixed(3));
      }
      return !!state;
    },
  };
}
