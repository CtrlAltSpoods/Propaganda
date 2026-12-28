import type { GameRenderer } from '../contracts.ts';

/** Placeholder renderer that draws nothing. */
export function createRenderer(_canvas: HTMLCanvasElement): GameRenderer {
  return {
    loadMap: async () => {}, showcase: async () => {}, render: () => {}, renderIdle: () => {},
    event: () => {}, setQuality: () => {}, resize: () => {}, propIcon: () => '',
    stats: () => ({ fps: 0, drawCalls: 0, triangles: 0 }),
  };
}
