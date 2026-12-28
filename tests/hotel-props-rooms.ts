import type { HotelRoom, WallSide } from '../tools/realistic/hotel_sets.ts';

const door = (wall: WallSide, at: number, width = 1.6) => ({ wall, from: at - width / 2, to: at + width / 2, kind: 'door' as const });
const window = (wall: WallSide, at: number) => ({ wall, from: at - 0.8, to: at + 0.8, kind: 'window' as const, sill: 0.85 });

/** A made-up hotel of two floors, to try the furnishing on without the building. */
export const STUB_ROOMS: HotelRoom[] = [
  { id: 'lobby', kind: 'lobby', min: [-8, 0, -6], max: [8, 4.2, 8], openings: [door('s', 0, 2.4), door('w', 0), door('e', 2), door('n', 5), window('s', -5), window('s', 5)],
    counters: [{ min: [-4, 0, -4.4], max: [1, 1.1, -3.7] }] },
  { id: 'lounge', kind: 'lounge', min: [-20, 0, -6], max: [-8.3, 4.2, 5], openings: [door('e', 0), door('n', -14), window('w', -2), window('w', 2)] },
  { id: 'dining', kind: 'dining', min: [8.3, 0, -4], max: [21, 4.2, 8], openings: [door('w', 2), door('n', 17), door('n', 11), window('e', 0), window('e', 4)] },
  { id: 'bar', kind: 'bar', min: [-20, 0, -16], max: [-10, 3.4, -6.3], openings: [door('s', -14), door('e', -12), window('w', -10)],
    counters: [{ min: [-18.5, 0, -14], max: [-13, 1.1, -13.4] }] },
  { id: 'kitchen', kind: 'kitchen', min: [9, 0, -14], max: [21, 3.4, -4.3], openings: [door('s', 17), door('s', 11), door('w', -10)],
    counters: [{ min: [13, 0, -14], max: [18, 0.9, -13.35] }] },
  { id: 'back-corridor', kind: 'corridor', min: [-9.7, 0, -13.5], max: [8.7, 3.4, -11], openings: [door('w', -12), door('e', -12.2), door('s', 5)] },
  { id: 'store', kind: 'store', min: [-9.7, 0, -10.7], max: [-5, 3.4, -6.3], openings: [door('n', -7)] },
  { id: 'landing', kind: 'landing', min: [-4, 4.5, -4], max: [8, 7.7, 0], openings: [door('w', -2), door('e', -2)], blocked: [{ min: [-1, 4.5, -4], max: [3, 6, -2] }] },
  { id: 'corridor-west', kind: 'corridor', min: [-20, 4.5, -3.2], max: [-4.3, 7.7, -0.8], openings: [door('e', -2), door('n', -17), door('n', -10), door('s', -17), door('s', -10)] },
  { id: 'corridor-east', kind: 'corridor', min: [8.3, 4.5, -3.2], max: [21, 7.7, -0.8], openings: [door('w', -2), door('n', 12), door('s', 12), door('s', 18)] },
  ...([[-20, -8.5, -13.8, 's', -17, 'n'], [-13.5, -8.5, -7, 's', -10, 'n'], [-20, -0.5, -13.8, 'n', -17, 's'], [-13.5, -0.5, -7, 'n', -10, 's'],
    [8.3, -8.5, 15, 's', 12, 'n'], [8.3, -0.5, 15, 'n', 12, 's'], [15.3, -0.5, 21, 'n', 18, 's']] as const).map(([x0, z0, x1, wall, at, out], i): HotelRoom => (
    { id: `room-${201 + i}`, kind: 'bedroom', min: [x0, 4.5, z0], max: [x1, 7.7, z0 + 5], openings: [door(wall, at, 1.4), window(out, (x0 + x1) / 2)] })),
];
