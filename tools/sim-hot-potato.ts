// Plays Hot Potato with bots only, faster than real time, and prints how the stamp goes round: how long
// a turn lasts, how often a new hunter catches the old one straight back, and how the times come out.
//
//   npx tsx tools/sim-hot-potato.ts [map id] [bots] [rounds] [seed]     (env HUNT, seconds, default 210)
import { DEFAULT_SETTINGS } from '../shared/constants.ts';
import { builtinMap } from '../shared/maps/index.ts';
import { hunted, type HotPotatoView } from '../shared/modes/hot_potato.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import type { ServerMsg } from '../shared/protocol.ts';
import { createRng } from '../shared/rng.ts';
import type { MapStore } from '../server/contracts.ts';
import { buildNav, createBot } from '../server/game/bots.ts';
import { Room, type Link } from '../server/game/room.ts';
import { createLevelBook } from '../server/levels/book.ts';

const [mapId = 'print_works', bots = '7', rounds = '4', seed = '1'] = process.argv.slice(2);
const def = builtinMap(mapId)!;
const maps = {
  list: () => [{ id: def.id, name: def.name, tagline: '', description: '', imported: false, propCount: def.props.length }],
  has: (id: string) => id === def.id, get: async () => ({ def }), propChoices: () => null,
} as unknown as MapStore;
let t = 1_000_000;
const settings = {
  ...DEFAULT_SETTINGS, mapId: def.id, mode: 'hot_potato' as const, bots: Number(bots), maxPlayers: 16, rounds: Number(rounds),
  huntSeconds: Number(process.env.HUNT ?? 210),
};
const errors: string[] = [];
const room = new Room('SPUDS', settings, {
  maps, log: { info() {}, warn(m) { errors.push(m); }, error(m, x) { errors.push(`${m} ${JSON.stringify(x)}`); } }, levels: createLevelBook({ now: () => t }),
  now: () => t, rng: createRng(Number(seed)), createWorld: createCollisionWorld, createBot,
  buildNav: (world, map) => buildNav(world, map), onMemberGone() {}, onClosed() {},
}, settings);

const turns: number[] = [];
let swaps = 0, back = 0, soonest = Infinity, desk = 0;
let view: HotPotatoView | null = null, before = { holder: '', at: 0, from: '' };
const hear = (m: ServerMsg) => {
  if (m.t === 'round') before = { holder: '', at: 0, from: '' };
  if (m.t === 'roundEnd') {
    const all = hunted(view!, t).map((h) => Math.round(h.ms / 1000));
    turns.push((t - before.at) / 1000);
    console.log(`round ${room.round}: ${m.headline}. ${m.text} Seconds hunted: ${all.join(' ')}`);
  }
  if (m.t !== 'snap') return;
  if (m.mode) view = m.mode as HotPotatoView;
  for (const ev of m.events) {
    if (ev.e !== 'mode') continue;
    if (ev.kind === 'desk') desk++;
    if (ev.kind !== 'swap') continue;
    const turn = (t - (before.at || room.phaseEndsAt - settings.huntSeconds * 1000)) / 1000;
    turns.push(turn);
    swaps++;
    if (ev.victim === before.from) {
      back++;
      soonest = Math.min(soonest, turn);
    }
    before = { holder: ev.victim!, at: t, from: ev.by! };
  }
  if (room.phase === 'hunting' && !before.at) before.at = t;
};
// Somebody has to open the room. They are taken out of each round, or the bots would find them standing about.
const link: Link = { ping: 0, send: hear, raw: (text) => hear(JSON.parse(text) as ServerMsg), binary() {}, congested: () => false };
room.addHuman({ id: 'g_probe', name: 'Probe', avatarUrl: null, kind: 'guest' }, link);
room.handle('g_probe', { t: 'start' });
while (!room.closed && room.phase !== 'matchEnd' && room.phase !== 'lobby') {
  t += 1000 / 60;
  if (room.phase === 'loading') {
    await new Promise((r) => setImmediate(r));
    room.handle('g_probe', { t: 'loaded', round: room.round });
  }
  (room.members.get('g_probe') as { inRound: boolean } | undefined)!.inRound = false;
  room.tick(t);
}
room.close();
turns.sort((a, b) => a - b);
const at = (k: number) => Math.round(turns[Math.floor((turns.length - 1) * k)] ?? 0);
console.log(`${mapId}, ${bots} bots: ${swaps} swaps in ${rounds} rounds; a turn lasts ${at(0.5)} s (middle), ${at(0.1)} to ${at(0.9)} s, longest ${at(1)} s`);
console.log(`caught straight back: ${back} of ${swaps}${back ? `, soonest after ${Math.round(soonest)} s` : ''}; sent to the desk: ${desk}`);
if (errors.length) console.log('PROBLEMS:', [...new Set(errors)].slice(0, 10));
