/** Works out which rooms see which on a second thread, then sends the answer back. See Sight.farmOut. */
import type { ProbeSpec } from './probes.ts';
import { Sight } from './sight.ts';

self.onmessage = (e: MessageEvent<{ rooms: ProbeSpec[]; triangles: Float32Array }>) => {
  const sight = new Sight(e.data.rooms, e.data.triangles);
  while (!sight.done) sight.step(1000);
  (self as unknown as { postMessage(m: Uint8Array): void }).postMessage(sight.answer);
};
