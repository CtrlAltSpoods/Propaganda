import type { Hub, Logger, MapStore } from '../contracts.ts';

/** Owns every room. */
export function createHub(_opts: { maps: MapStore; log: Logger }): Hub {
  return {
    attach: (ws) => ws.close(1013, 'Rooms are not built yet'),
    publicRooms: () => [],
    stats: () => ({ rooms: 0, players: 0 }),
    close: () => {},
  };
}
