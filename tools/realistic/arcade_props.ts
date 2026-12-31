/**
 * The arcade's things: its own machines and prizes from `arcade_made.ts`, and
 * furniture it shares with Moonglow Mall (`mall_props.ts`, all CC0 scans or made
 * there), and where each stands.
 *
 * `OWN` sizes are measured, not wished for: `prepare` stops the bake if a model
 * no longer matches, and the tests lay everything out from them without a model.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getBounds, type NodeIO } from '@gltf-transform/core';
import { dedup, flatten, join as joinPrimitives, prune, unpartition, weld } from '@gltf-transform/functions';
import { build, type MadeKey, madeText } from './arcade_made.ts';
import { CACHE } from './fetch.ts';
import { type Builder, createIo, type V3 } from './kit.ts';
import { type ItemKey as MallKey, liteTriangles as mallLite, MALL_ITEMS, prepare as prepareMall, SIZES as MALL_SIZES } from './mall_props.ts';
import { type Area, type Mall } from './mall_shell.ts';
import { trianglesOf } from './market_props.ts';

export interface Item { name: string; made?: MadeKey; mall?: MallKey; /** Most triangles in the file for phones. */ lite?: number }
const own = (name: string, made: MadeKey, lite?: number): Item => ({ name, made, ...(lite && { lite }) });
const shared = (mall: MallKey): Item => ({ name: MALL_ITEMS[mall].name, mall });

const items = {
  // ---- made for the arcade
  cabGoose: own('Goose_Machine', 'cabGoose'), cabLlama: own('Llama_Machine', 'cabLlama'), cabMole: own('Mole_Machine', 'cabMole'), racer: own('Racing_Seat', 'racer', 3200), pinball: own('Pinball_Table', 'pinball'),
  airHockey: own('Air_Hockey', 'airHockey'), dance: own('Dance_Machine', 'dance', 3000), hoops: own('Hoop_Shot', 'hoops', 3000), skeeball: own('Ball_Roller', 'skeeball', 3000), moles: own('Mole_Patrol', 'moles', 3000),
  wheel: own('Prize_Wheel', 'wheel'), ticketMachine: own('Ticket_Machine', 'ticketMachine'), changeMachine: own('Token_Machine', 'changeMachine'), alien: own('Alien_Plush', 'alien', 2400), trophy: own('Trophy', 'trophy'),
  tokenCup: own('Cup_Of_Tokens', 'tokenCup', 1400), tickets: own('Prize_Tickets', 'tickets'), balloons: own('Balloons', 'balloons', 2600), speaker: own('Party_Speaker', 'speaker'),
  // ---- shared with the mall
  claw: shared('claw'), gumball: shared('gumball'), photoBooth: shared('photoBooth'), drinks: shared('drinks'), jukebox: shared('jukebox'), stool: shared('stool'), bin: shared('bin'), queuePost: shared('queuePost'),
  popcorn: shared('popcorn'), foodTable: shared('foodTable'), foodChair: shared('foodChair'), tray: shared('tray'), teddy: shared('teddy'), deskSign: shared('deskSign'), filing: shared('filing'), boombox: shared('boombox'),
  register: shared('register'), laptop: shared('laptop'), armchair: shared('armchair'), sofa: shared('sofa'), ottoman: shared('ottoman'), schoolChair: shared('schoolChair'), roundTable: shared('roundTable'), potted: shared('potted'),
  floorSign: shared('floorSign'), sideTable: shared('sideTable'), desk: shared('desk'), handTruck: shared('handTruck'), cardboard: shared('cardboard'), crate: shared('crate'), toolCart: shared('toolCart'), tub: shared('tub'),
  bag: shared('bag'), microwave: shared('microwave'), extinguisher: shared('extinguisher'), toolChest: shared('toolChest'),
} satisfies Record<string, Item>;

export type ItemKey = keyof typeof items;
export const ARCADE_ITEMS: Record<ItemKey, Item> = items;

/** Width, height and depth in metres of the arcade's own, front along +Z. */
const OWN: Record<MadeKey, V3> = {
  cabGoose: [0.765, 1.94, 0.89],
  cabLlama: [0.765, 1.94, 0.89],
  cabMole: [0.765, 1.94, 0.89],
  racer: [0.882, 1.88, 1.813],
  pinball: [0.704, 1.74, 1.571],
  airHockey: [2.14, 1.5, 1.22],
  dance: [1.82, 2.3, 1.712],
  hoops: [1.026, 2.418, 2.203],
  skeeball: [0.886, 2.16, 2.61],
  moles: [1.102, 1.6, 0.908],
  wheel: [1.14, 1.9, 0.62],
  ticketMachine: [0.6, 1.6, 0.54],
  changeMachine: [0.6, 1.6, 0.54],
  alien: [0.457, 0.665, 0.292],
  trophy: [0.363, 0.53, 0.22],
  tokenCup: [0.213, 0.136, 0.122],
  tickets: [0.474, 0.06, 0.139],
  balloons: [0.737, 1.85, 0.657],
  speaker: [0.546, 1.726, 0.489],
};
export const SIZES = Object.fromEntries((Object.entries(ARCADE_ITEMS) as [ItemKey, Item][]).map(([k, i]) => [k, i.made ? OWN[i.made] : MALL_SIZES[i.mall!]])) as Record<ItemKey, V3>;

/** The budget for one model in the file for phones, by the name it has in the map. */
export function liteTriangles(name: string): number {
  const found = (Object.entries(ARCADE_ITEMS) as [ItemKey, Item][]).find(([, i]) => i.name === name);
  if (!found) return Infinity;
  if (found[1].mall) return mallLite(name);
  const longest = Math.max(...SIZES[found[0]]);
  return found[1].lite ?? (longest > 1.4 ? 2800 : longest > 0.7 ? 2000 : longest > 0.35 ? 1500 : 1000);
}

// ------------------------------------------------------------------ making them

/** Bump when `prepare` itself changes, so cached models are made again. */
const RECIPE = 1;
const DIR = join(CACHE, 'arcade');
export interface Prepared { path: string; size: V3; triangles: number }

/** Makes one thing, or finds it in the asset cache. */
export async function prepare(io: NodeIO, key: ItemKey, check = true): Promise<Prepared> {
  const item: Item = ARCADE_ITEMS[key];
  if (item.mall) return prepareMall(io, item.mall, check);
  const path = join(DIR, `${key}-${createHash('sha256').update(RECIPE + madeText(item.made!)).digest('hex').slice(0, 10)}.glb`);
  if (!existsSync(path)) {
    const doc = await build(io, item.made!);
    await doc.transform(prune(), flatten(), dedup(), joinPrimitives(), weld(), prune(), unpartition());
    mkdirSync(DIR, { recursive: true });
    writeFileSync(path, await io.writeBinary(doc));
  }
  const made = await io.read(path), { min, max } = getBounds(made.getRoot().listScenes()[0]!);
  const size = max.map((v, i) => Math.round((v - min[i]!) * 1000) / 1000) as V3;
  if (check && size.some((v, i) => Math.abs(v - SIZES[key][i]!) > 0.02)) throw new Error(`${key} is ${size.join(' x ')} m, but arcade_props.ts says ${SIZES[key].join(' x ')}`);
  return { path, size, triangles: trianglesOf(made) };
}

// ------------------------------------------------------------------ where they stand

export interface Placement { item: ItemKey; room: string; pos: V3; yaw: number; optional: boolean; /** What it stands on, if that is another prop. */ on?: Placement }

/** What, where, turned how many degrees (0 faces south). `up` stands it on the highest board there, `up1.05` on the one at that height; `opt` may be missing. */
type Spot = [item: ItemKey, x: number, z: number, yaw?: number, how?: string];

const SPOTS: Record<string, Spot[]> = {
  // ---- ground floor
  hall: [
    ['cabGoose', -11.46, -1.5, -90], ['cabLlama', -11.46, -0.55, -90], ['cabMole', -10.54, -1.5, 90], ['cabGoose', -10.54, -0.55, 90, 'opt'],
    ['dance', 13.5, 0, -90], ['hoops', -12.6, 4, 90], ['skeeball', 12.8, -4.4, -90], ['skeeball', 12.8, -5.35, -90], ['airHockey', -7, -4.2], ['racer', 6.6, -3.6, 180], ['racer', 7.7, -3.6, 180],
    ['wheel', 4.6, -6.6], ['moles', -6.6, 4.5], ['speaker', -3.9, -3.3, 30], ['speaker', 3.9, -3.3, -30, 'opt'], ['balloons', -3.3, 5.1, 0, 'opt'],
  ],
  under_n: [
    ['changeMachine', -19.9, -13.55], ['cabGoose', -14.6, -13.38], ['cabLlama', -13.7, -13.38], ['pinball', -11.3, -13.05], ['cabLlama', -3.6, -13.38], ['claw', 0, -13.33],
    ['cabMole', 2.7, -13.38], ['pinball', 10.4, -13.05, 0, 'opt'], ['cabMole', 12.5, -13.38], ['drinks', 14.4, -13.45],
  ],
  under_s: [
    ['skeeball', -18.6, 12.4, 180], ['cabMole', -15.6, 13.38, 180], ['cabGoose', -14.7, 13.38, 180], ['pinball', -12.2, 13.05, 180],
    ['claw', 7, 13.33, 180], ['photoBooth', 9, 13.42, 180], ['cabLlama', 11.6, 13.38, 180], ['racer', 15.3, 12.6, 180, 'opt'], ['moles', 18.6, 13.37, 180],
  ],
  under_w: [
    ['cabGoose', -20.38, -6.4, 90], ['cabMole', -20.38, -5.5, 90], ['pinball', -20.05, -2.6, 90], ['jukebox', -20.5, 0.6, 90], ['cabMole', -20.38, 4.4, 90],
    ['cabLlama', -20.38, 5.3, 90, 'opt'], ['airHockey', -17.3, 3.6, 90],
  ],
  under_e: [
    ['cabLlama', 20.38, -7.4, -90], ['claw', 20.33, -4.3, -90], ['ticketMachine', 20.55, -2.9, -90],
    ['hoops', 16.7, -5], ['wheel', 19.9, 4, -90], ['foodTable', 17.6, 6.4], ['stool', 16.8, 6.4, 0, 'opt'], ['tray', 17.6, 6.4, 20, 'up'],
  ],
  lobby: [['register', 4.7, 16, -90, 'up'], ['tokenCup', 4.7, 17.2, 0, 'up'], ['trophy', 4.7, 18.2, -90, 'up'], ['tickets', 4.7, 15.3, 90, 'up'], ['bin', -6.4, 16.35], ['potted', -6.3, 20.3, 0, 'opt']],
  tunnel: [['floorSign', -25.2, 13, 40, 'opt']],
  vault: [['tub', -25.5, -10.6, 0, 'up0.9'], ['tokenCup', -25.5, -11.4, 0, 'up0.9'], ['tickets', -25.5, -10.2, 90, 'up0.2'], ['crate', -22.9, -7.55, 0, 'opt'], ['changeMachine', -21.45, -9, -90]],
  workshop: [
    ['toolCart', 23.6, -13.4], ['cabLlama', 21.95, -13.38], ['toolChest', 26.4, -12.4, -90, 'up'], ['laptop', 26.4, -10.9, -90, 'up'], ['schoolChair', 25.3, -10.9, 90, 'opt'], ['pinball', 23.5, -7.6, 25],
  ],
  prizes: [
    ['register', 22.7, 1, -90, 'up'], ['trophy', 22.7, 2.2, -90, 'up'], ['alien', 22.7, 3.2, -90, 'up'], ['tickets', 22.7, 4.1, 90, 'up opt'], ['teddy', 24.6, -3.1, -30], ['balloons', 21.7, -3.3], ['alien', 24.7, 9.2, -70],
    ['gumball', 22, 12.9, 180],
  ],
  party: [
    ['foodTable', -9, -18], ['foodChair', -9.9, -18, 90], ['tray', -9, -18, 0, 'up'], ['foodTable', -4.5, -18], ['foodChair', -5.4, -18, 90, 'opt'], ['trophy', -4.5, -18, 0, 'up'],
    ['foodTable', 6, -18], ['foodChair', 6.9, -18, -90], ['tickets', 6, -18, 30, 'up'], ['balloons', 11.2, -19.3], ['alien', -1.6, -19.4, 0, 'opt'],
  ],
  backstairs: [['filing', -20.5, -15, 90], ['bag', -12.7, -14.65, 20]],
  store: [['cardboard', 20.5, -16.6, 90, 'up0.15'], ['tub', 20.5, -17.4, 0, 'up1.05'], ['crate', 13.3, -19.52, 0, 'up1.05'], ['teddy', 15.1, -19.5, 0, 'up0.15 opt'], ['handTruck', 19.2, -14.9, 180], ['cabMole', 12.74, -15.1, 90]],
  // ---- upstairs
  bal_n: [
    ['cabGoose', -13.2, -13.38], ['cabLlama', -12.3, -13.38], ['sofa', 0, -13.4], ['roundTable', 0, -11.7], ['armchair', -2.5, -12.2, 60, 'opt'], ['foodTable', 13, -12.8], ['foodChair', 12.1, -12.8, 90],
    ['drinks', 19.95, -13.45], ['tokenCup', 0, -11.7, 0, 'up'], ['tickets', 13, -12.8, 70, 'up'],
  ],
  bal_s: [
    ['pinball', -18.2, 13.05, 180], ['cabGoose', -15.2, 13.38, 180], ['sofa', 0, 13.4, 180], ['sideTable', 2.8, 13.55], ['deskSign', 2.8, 13.55, 180, 'up'],
    ['cabMole', 12.9, 13.38, 180], ['claw', 15, 13.33, 180], ['jukebox', 17, 13.5, 180, 'opt'], ['photoBooth', 19.4, 13.42, 180],
  ],
  bal_w: [['cabMole', -20.38, -6, 90], ['cabGoose', -20.38, -5.1, 90], ['hoops', -19.7, -2.5, 90], ['airHockey', -18, 2, 90], ['moles', -20.37, 5.6, 90], ['bin', -20.5, 7.3, 0, 'opt']],
  bal_e: [['foodTable', 19.9, -4.2], ['foodChair', 19, -4.2, 90], ['tray', 19.9, -4.2, 90, 'up'], ['racer', 16.75, 4.6, -90], ['racer', 16.75, 5.7, -90], ['dance', 19.9, 6.4, 180], ['potted', 20.4, -7.4, 0, 'opt']],
  snack: [
    ['stool', -1, -17.6], ['stool', 0.6, -17.6], ['stool', 5.4, -17.6, 0, 'opt'], ['register', 9.2, -18.4, 0, 'up'], ['tray', 1, -18.4, 0, 'up'], ['tokenCup', 3, -18.4, 0, 'up'], ['tray', 5.4, -18.4, 10, 'up opt'],
    ['popcorn', -3.4, -19.3], ['drinks', 11.6, -19.45], ['foodTable', 14.5, -16.8], ['foodChair', 14.5, -17.7], ['jukebox', 20, -14.5, 180],
  ],
  stairhead: [['bag', -12.75, -17.4], ['filing', -12.47, -14.6, -90], ['cardboard', -20.55, -15, 0, 'up0.6']],
  lounge: [
    ['sofa', 24, -11, 90], ['roundTable', 25.6, -11], ['armchair', 24.2, -6.9, 90], ['sofa', 24, 0, 90], ['sideTable', 26.5, -3], ['boombox', 26.5, -3, -90, 'up'],
    ['potted', 26.4, 3.6, 0, 'opt'], ['alien', 24, 0.3, 90, 'up'], ['armchair', 22, 12.9, 100], ['deskSign', 25.6, -11, -90, 'up'],
  ],
  office: [['desk', 1, 19.4], ['schoolChair', 1, 20.4, 180], ['laptop', 0.5, 19.4, 180, 'up'], ['tokenCup', 1.7, 19.3, 0, 'up'], ['trophy', -6.55, 17.6, 90, 'up1.1'], ['armchair', 6.2, 19.6, -120, 'opt']],
  tunnel_top: [['bin', -25.4, -13.4]],
};

export function planProps(m: Mall): Placement[] {
  const out: Placement[] = [], lost: string[] = [];
  for (const [id, spots] of Object.entries(SPOTS)) {
    const room = m.rooms.find((r) => r.id === id);
    if (!room) throw new Error(`No room called ${id}`);
    for (const [item, x, z, yaw = 0, how = ''] of spots) {
      const p: Placement = { item, room: id, pos: [x, room.min[1], z], yaw: (yaw * Math.PI) / 180, optional: how.includes('opt') };
      const up = /up([\d.]*)/.exec(how);
      if (up) {
        const over = (a: Area) => x > a.min[0] && x < a.max[0] && z > a.min[2] && z < a.max[2] && a.max[1] >= room.min[1] && a.max[1] < room.min[1] + 2.2;
        const boards = m.tops.filter(over).map((t) => t.max[1]).sort((a, b) => b - a);
        const under = up[1] ? undefined : out.filter((q) => !q.optional && Math.abs(q.pos[0] - x) < SIZES[q.item][0] / 2 && Math.abs(q.pos[2] - z) < SIZES[q.item][2] / 2 && q.room === id).at(-1);
        const y = up[1] ? boards.find((b) => Math.abs(b - room.min[1] - Number(up[1])) < 0.01) : boards[0];
        if (under && (y === undefined || under.pos[1] + SIZES[under.item][1] > y)) {
          p.on = under;
          p.pos[1] = under.pos[1] + SIZES[under.item][1];
        } else if (y !== undefined) p.pos[1] = y;
        else lost.push(`${item} at ${x}, ${z} in ${id}: boards ${boards.map((b) => (b - room.min[1]).toFixed(2))}`);
      }
      out.push(p);
    }
  }
  if (lost.length) throw new Error(`Nothing to stand on: ${lost.join('\n')}`);
  return out;
}

/** Puts every prop in the map. */
export async function furnish(b: Builder, m: Mall): Promise<Placement[]> {
  const io = await createIo(), placements = planProps(m), paths = new Map<ItemKey, string>();
  // One after another: every fetch updates the same record of sources.
  for (const item of new Set(placements.map((p) => p.item))) paths.set(item, (await prepare(io, item)).path);
  for (const p of placements) await b.place(paths.get(p.item)!, `PROP_${ARCADE_ITEMS[p.item].name}${p.optional ? '_OPT' : ''}`, p.pos, p.yaw);
  return placements;
}
