/**
 * What stands where on Halcyon Station. Things along a wall are given by the
 * wall and a place along it; the rest by position. The tests check that
 * nothing overlaps, stands in a doorway or leaves its room.
 */
import type { NodeIO } from '@gltf-transform/core';
import type { Builder, V3 } from './kit.ts';
import { lettuce } from './spacestation_models.ts';
import { type ItemKey, isScenery, itemSize, nameOf, prepare } from './spacestation_props.ts';
import { material, painted, pictures, Shape, welded } from './spacestation_shapes.ts';
import { DECK, type Room, type Side, SOIL, type Station } from './spacestation_shell.ts';
import { random } from './spacestation_textures.ts';

export interface Placement { item: ItemKey; room: string; pos: V3; yaw: number; optional: boolean }
/** Middle, half sizes and turn on the floor plan, and the heights it fills. */
export interface Foot { x: number; z: number; hx: number; hz: number; yaw: number; y0: number; y1: number }

export function footOf(p: Placement): Foot {
  const [w, h, d] = itemSize(p.item);
  return { x: p.pos[0], z: p.pos[2], hx: w / 2, hz: d / 2, yaw: p.yaw, y0: p.pos[1], y1: p.pos[1] + h };
}

interface Extra { y?: number; turn?: number; maybe?: true; gap?: number }
const MAYBE = { maybe: true } as const, UP = { y: DECK } as const;

export function planProps(station: Station): Placement[] {
  const out: Placement[] = [];
  let room: Room;
  const at = (item: ItemKey, x: number, z: number, degrees = 0, o: Extra = {}) => {
    out.push({ item, room: room.id, pos: [x, o.y ?? 0, z], yaw: (degrees * Math.PI) / 180, optional: o.maybe === true });
  };
  /** Backs against a wall of the room, `along` its length, looking in. `turn` turns it on the spot by quarters. */
  const by = (item: ItemKey, side: Side, along: number, o: Extra = {}) => {
    const [w, h, d] = itemSize(item), quarter = (o.turn ?? 0) % 2 !== 0, deep = (quarter ? w : d) / 2;
    // Tall things stand clear of the screens and handrails on the walls.
    const off = deep + (o.gap ?? (h > 1.2 ? 0.09 : 0.05));
    const base = { n: 0, s: 180, w: 90, e: -90 }[side] + (o.turn ?? 0) * 90;
    if (side === 'n' || side === 's') at(item, along, side === 'n' ? room.min[2] + off : room.max[2] - off, base, o);
    else at(item, side === 'w' ? room.min[0] + off : room.max[0] - off, along, base, o);
  };
  const go = (id: string) => {
    room = station.rooms.find((r) => r.id === id)!;
  };

  go('greenhouse');
  for (const z of [-5.4, -2.3, 2.3, 5.4]) by('growTower', 'e', z, z === 5.4 ? MAYBE : {});
  by('growTray', 'e', -3.8);
  by('growTray', 'e', 3.8);
  by('waterTank', 'n', -25.3);
  by('toolCart', 'n', -23.4);
  by('barrel', 's', -25.4, MAYBE);
  by('crate', 's', -23.3);
  by('plant', 'n', -17.9);
  at('broadPlant', -21.8, 0, 40);
  at('broadPlant', -17.9, 0.1, 200);
  at('wateringCan', -19.5, -1.6, 30);
  at('seedTray', -21.8, -1.8, 5, { y: SOIL });
  at('seedTray', -17.9, 5.5, -8, { y: SOIL });
  at('smallPlant', -25.2, 2.4, 0, { y: SOIL });

  go('node_nw');
  by('crate', 'n', -21.5);
  by('barrel', 'n', -18.5);
  by('cargoBag', 's', -21.5, MAYBE);
  go('lab');
  by('rack', 'n', -17.05);
  by('rack', 'n', -13.5);
  by('scrubber', 'n', -8.2);
  by('growTray', 's', -9.6);
  by('greyCase', 's', -8.2, MAYBE);
  at('microscope', -13.6, -8.68, 180, { y: 0.92 });
  at('canister', -13.1, -8.6, 180, { y: 0.92 });
  at('moonRock', -12.5, -8.7, 160, { y: 0.92 });
  at('laptop', -11.7, -8.68, 180, { y: 0.92 });
  at('instrument', -10.85, -8.6, 190, { y: 0.92 });
  at('stool', -12.8, -9.35, 20);

  go('airlock');
  for (const x of [-6.85, -5.8]) by('suit', 's', x);
  by('suit', 'n', -6.8);
  by('oxygen', 's', -5.1);
  by('orangeCase', 's', -3.9);
  by('helmet', 's', -3.9, { y: 0.46 });
  by('nitrogen', 's', -2.6, MAYBE);

  go('node_n');
  by('broadPlant', 'n', 0);
  by('extinguisher', 'n', -1.6);
  by('duffel', 'n', 1.35, MAYBE);

  go('medbay');
  by('whiteLocker', 'n', 2.75);
  by('whiteLocker', 'n', 3.35, MAYBE);
  by('scanner', 'n', 8, { turn: 1 });
  at('medKit', 3.1, -8.65, 180, { y: 0.92 });
  at('cleaner', 3.75, -8.6, 180, { y: 0.92 });
  at('laptop', 4.6, -8.66, 180, { y: 0.92 });
  at('smallPlant', 5.2, -8.6, 0, { y: 0.92 });
  by('workLight', 's', 6.3);
  by('chair', 's', 7.4);
  by('oxygen', 's', 8.6, MAYBE);

  go('comms');
  for (const x of [9.95, 10.65, 11.35]) by('server', 'n', x, x === 11.35 ? MAYBE : {});
  by('greyCase', 'n', 13.6);
  by('console', 'n', 16.7);
  at('laptop', 10.7, -8.68, 180, { y: 0.78 });
  at('multimeter', 11.4, -8.6, 170, { y: 0.78 });
  at('boombox', 12.7, -8.56, 184, { y: 0.78 });
  at('chair', 10.9, -9.6, 10);
  at('chair', 12.5, -9.6, -15);
  by('battery', 's', 14.2);

  go('node_ne');
  by('drone', 'n', 18.5);
  by('orangeCase', 'n', 20);
  by('handTruck', 'n', 21.4);
  by('nitrogen', 's', 21.7);

  go('node_sw');
  by('tub', 's', -21.4);
  by('waterTank', 'n', -21.5);

  go('quarters');
  for (const x of [-16.5, -13.9, -11.3, -8.85]) by('sleepingPod', 's', x);
  for (const x of [-14.55, -9.3, -8.7]) by('blueLocker', 'n', x, x === -8.7 ? MAYBE : {});
  by('duffel', 'n', -13.7);
  by('kitBag', 'n', -12.85, MAYBE);
  by('table', 'n', -11.5);
  at('duck', -12, 8.75, 20, { y: 0.75 });
  at('laptop', -11.2, 8.7, 0, { y: 0.75 });
  by('stool', 'n', -10.3);

  go('hygiene');
  by('toilet', 's', -6.9);
  by('toilet', 's', -5.9);
  by('whiteLocker', 's', -4.9);
  at('cleaner', -5.75, 8.6, 0, { y: 0.88 });
  by('crate', 'n', -3.6);
  by('canister', 'n', -2.9, MAYBE);

  go('node_s');
  by('plant', 's', 1.45);
  by('cargoBag', 's', -1.4);
  by('extinguisher', 'n', 1.5);

  go('galley');
  at('microwave', 3.15, 8.66, 0, { y: 0.92 });
  at('ration', 4.2, 8.6, 5, { y: 0.92 });
  at('flask', 4.9, 8.6, 0, { y: 0.92 });
  by('table', 's', 3.9);
  by('table', 's', 8.1);
  at('flask', 4.2, 11.8, 200, { y: 0.75 });
  at('ration', 8.3, 11.85, 170, { y: 0.75 });
  for (const x of [2.7, 5.1, 6.9, 9.3]) by('stool', 's', x, x === 6.9 ? MAYBE : {});
  by('tub', 'n', 7.4);
  by('whiteLocker', 'n', 8.3);

  go('gym');
  by('weights', 's', 12.3);
  by('treadmill', 's', 14.5);
  by('treadmill', 's', 15.6);
  by('blueLocker', 'n', 12);
  by('blueLocker', 'n', 12.6, MAYBE);
  by('orangeCase', 'n', 13.6);
  by('boombox', 'n', 13.6, { y: 0.46, gap: 0.15 });

  go('node_se');
  by('whitePod', 's', 20.2);
  by('toolChest', 's', 21.4);

  go('tunnel_n');
  by('canister', 'w', -6.8);
  go('tunnel_s');
  by('kitBag', 'e', 6.6);
  go('tunnel_w');
  by('cargoBag', 'n', -11.4);
  by('crate', 's', -8.6);
  go('tunnel_e');
  by('crate', 'n', 7.4);
  by('toolbox', 's', 9.2);

  go('hub');
  for (const x of [-3.1, 3.1]) {
    by('console', 'n', x);
    by('console', 's', x);
    at('chair', x + 0.1, -2.6, 170);
    at('chair', x, 2.6, x > 0 ? 15 : -10, x > 0 ? {} : MAYBE);
  }
  by('server', 'w', -3.3);
  by('plant', 'e', -3.4);
  by('drone', 'e', 1.6);
  at('instrument', 0.42, 0.38, 40, { y: 0.965 });

  go('cargo');
  // Under the north deck, then the south.
  by('barrel', 'n', 13.4);
  by('whitePod', 'n', 18.1);
  by('orangePod', 'n', 22);
  by('binBox', 'n', 24.8);
  by('toolChest', 'n', 26.3);
  by('waterTank', 's', 17.6);
  by('battery', 's', 22);
  by('generator', 's', 23);
  by('weldingCart', 's', 24.2);
  by('toolCart', 's', 25.7);
  // The floor.
  at('satellite', 17.2, -3.8, 25);
  at('workLight', 16.2, -4.9, 130);
  at('thruster', 17.1, 3.7, 0);
  at('toolbox', 16.3, 3.3, 70, MAYBE);
  at('orangePod', 22.1, -4.6, 8);
  at('whitePod', 22, 4.5, -90);
  at('orangeCase', 23.6, 4.6, 80, MAYBE);
  at('handTruck', 20, 4.9, 160);
  at('binBox', 25.9, -4.8, 95);
  at('cargoBag', 25.9, -4.8, 95, { y: 0.43 });
  // The decks above.
  by('cargoBag', 'n', 17.6, { ...UP, gap: 0.1 });
  by('duffel', 'n', 21.9, { ...UP, gap: 0.1 });
  by('tub', 'n', 24.7, { ...UP, gap: 0.1 });
  by('nitrogen', 'n', 26.4, { ...UP, gap: 0.12 });
  by('greyCase', 's', 21.8, { ...UP, gap: 0.1, maybe: true });
  by('suit', 's', 25, { ...UP, gap: 0.12 });
  return out;
}

interface Bed { min: V3; max: V3 }

/** Crops in rows and ferns between them. Nobody collides with a leaf, so props can stand among them. */
async function plantBeds(io: NodeIO, b: Builder, beds: readonly Bed[], props: readonly Placement[]): Promise<void> {
  const crops = new Shape(), r = random(7);
  const spots = new Map<ItemKey, { pos: V3; yaw: number; scale: number }[]>();
  const kinds: ItemKey[] = ['fernA', 'calatheaA', 'fernB', 'calatheaB'];
  const free = (x: number, z: number, d: number) => !props.some((p) => p.room === 'greenhouse' && p.pos[1] > 0 && Math.hypot(p.pos[0] - x, p.pos[2] - z) < d + 0.2);
  beds.forEach((bed, n) => {
    const x0 = bed.min[0] + 0.25, x1 = bed.max[0] - 0.25, z0 = bed.min[2] + 0.35, z1 = bed.max[2] - 0.3;
    // Half of each bed is salad, the rest leafy things of all sizes.
    const split = n % 2 ? z0 + (z1 - z0) * 0.45 : z1 - (z1 - z0) * 0.45;
    let row = 0;
    for (let z = z0; z < z1; z += 0.34, row++) {
      const salad = n % 2 ? z < split : z > split;
      if (salad) for (let i = 0; i < 4; i++) {
        const x = x0 + ((x1 - x0) * i) / 3 + (r() - 0.5) * 0.04;
        if (free(x, z, 0.15)) lettuce(crops, [x, SOIL - 0.005, z], 0.17 + r() * 0.05, row * 9 + i + n * 40, (Math.floor(row / 2) + n) % 3 ? 'leaf' : 'leafRed', 8, false);
      } else if (row % 2) for (let i = 0; i < 2; i++) {
        const x = x0 + (x1 - x0) * (0.22 + 0.56 * i) + (r() - 0.5) * 0.2, at = z + (r() - 0.5) * 0.2, kind = kinds[Math.floor(r() * kinds.length)]!;
        if (!free(x, at, 0.35)) continue;
        if (!spots.has(kind)) spots.set(kind, []);
        spots.get(kind)!.push({ pos: [x, SOIL - 0.02, at], yaw: r() * 6.28, scale: 0.8 + r() * 0.45 });
      }
    }
  });
  const from = await pictures(['leaf']), leaf = material(b.doc, 'leaf', from).setName('station_crops');
  for (const [stuff, g] of crops.parts) b.shape('NOCOL_Garden', welded(g), leaf, painted(stuff).tint);
  for (const [item, list] of spots) await b.scatter(await prepare(io, item), `NOCOL_Garden_${item}`, list);
}

/** Puts everything into the map. */
export async function furnish(io: NodeIO, b: Builder, station: Station): Promise<{ props: number; kinds: number }> {
  const list = planProps(station);
  // One after another: every fetch updates the same record of sources.
  const paths = new Map<ItemKey, string>();
  for (const item of new Set(list.map((p) => p.item))) paths.set(item, await prepare(io, item));
  for (const p of list) await b.place(paths.get(p.item)!, isScenery(p.item) ? `NOCOL_${nameOf(p.item)}` : `PROP_${nameOf(p.item)}${p.optional ? '_OPT' : ''}`, p.pos, p.yaw);
  await plantBeds(io, b, station.rooms.find((r) => r.id === 'greenhouse')!.counters, list);
  return { props: list.length, kinds: paths.size };
}
