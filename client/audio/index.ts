import type { AudioEngine } from '../contracts.ts';

/** Placeholder: silence. */
export function createAudio(): AudioEngine {
  return { unlock: () => {}, setVolumes: () => {}, setListener: () => {}, play: () => {}, taunt: () => {}, music: () => {} };
}
