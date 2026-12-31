/**
 * Plays bot-only rounds on every built-in and packed map with the real physics, faster
 * than real time, and checks that spawns and props can be reached. Rooms allow at
 * most 12 bots; an idle player, there to open the room, comes on top.
 *
 *   npx tsx tools/playtest-bots.ts [map id] [rounds] [bots] [mode] [seed]
 */
import { EventEmitter } from 'node:events';
import type { WebSocket } from 'ws';
import { DISGUISE_RANGE, PERSON, SETTING_LIMITS } from '../shared/constants.ts';
import { activeProps } from '../shared/maps/index.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../shared/protocol.ts';
import type { ModeId } from '../shared/modes/index.ts';
import type { LoadedMap, Vec3 } from '../shared/types.ts';
import type { Logger } from '../server/contracts.ts';
import { buildNav } from '../server/game/bots.ts';
import { createHub } from '../server/game/hub.ts';
import { createMapStore } from '../server/maps/store.ts';

const [only, roundsArg, botsArg, modeArg, seedArg] = process.argv.slice(2);
/** A match has at most SETTING_LIMITS.rounds; more would never be played. */
const ROUNDS = Math.min(SETTING_LIMITS.rounds[1], Number(roundsArg ?? 4));
const BOTS = Math.min(SETTING_LIMITS.bots[1], Number(botsArg ?? 11));
const problems: string[] = [];
const log: Logger = {
  info() {},
  warn: (m, x) => problems.push(`warn: ${m} ${JSON.stringify(x ?? {})}`),
  error: (m, x) => problems.push(`error: ${m} ${JSON.stringify(x ?? {})}`),
};
const fmt = (p: readonly number[]) => `(${p.map((v) => v.toFixed(1)).join(', ')})`;

class Socket extends EventEmitter {
  readyState = 1;
  bufferedAmount = 0;
  onMsg: (m: ServerMsg) => void = () => {};
  send(text: string) { this.onMsg(JSON.parse(text) as ServerMsg); }
  close() { this.readyState = 3; }
  terminate() { this.close(); }
  ping() { this.emit('pong'); }
}

function audit(loaded: LoadedMap): void {
  const map = loaded.def;
  const everything = map.props.map((p, index) => ({ ...p, index }));
  let t = performance.now();
  const world = createCollisionWorld(loaded, everything);
  const worldMs = performance.now() - t;
  t = performance.now();
  const nav = buildNav(world, loaded);
  const navMs = performance.now() - t;

  const home = map.spawns.hunters[0]!.pos;
  const spawns = [...map.spawns.props.map((s) => ['prop', s] as const), ...map.spawns.hunters.map((s) => ['hunter', s] as const)];
  const blocked = spawns.filter(([, s]) => !world.fits(s.pos, PERSON)).map(([k, s]) => `${k} ${fmt(s.pos)}`);
  const cutOff = spawns.filter(([, s]) => !nav.path(home, s.pos)).map(([k, s]) => `${k} ${fmt(s.pos)}`);

  // A prop is usable when somewhere within disguise range of it can be walked to.
  const unreachable: string[] = [];
  for (const p of map.props) {
    let ok = false;
    for (let r = 0; r <= 3 && !ok; r += 0.75) {
      for (let a = 0; a < 8 && !ok; a++) {
        const spot: Vec3 = [p.pos[0] + Math.cos(a * 0.785) * r, p.pos[1], p.pos[2] + Math.sin(a * 0.785) * r];
        const path = nav.path(home, spot);
        const end = path?.at(-1);
        ok = !!end && Math.hypot(end[0] - p.pos[0], end[1] - p.pos[1], end[2] - p.pos[2]) <= DISGUISE_RANGE;
      }
    }
    if (!ok) unreachable.push(`${p.prop} ${fmt(p.pos)}`);
  }
  world.dispose();
  console.log(`  build: collision ${worldMs.toFixed(0)} ms, bot navigation ${navMs.toFixed(0)} ms`);
  console.log(`  spawns that do not fit: ${blocked.length ? blocked.join('; ') : 'none'}`);
  console.log(`  spawns cut off from the hunters: ${cutOff.length ? cutOff.join('; ') : 'none'}`);
  console.log(`  props out of reach on foot: ${unreachable.length ? unreachable.join('; ') : 'none'} (of ${map.props.length})`);
}

async function play({ def: map }: LoadedMap): Promise<void> {
  let now = 1_000_000;
  let seed = Number(seedArg ?? 12345);
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const hub = createHub({ maps, log, now: () => now, rng, manualTick: true });
  const ws = new Socket();
  const say = (msg: ClientMsg) => ws.emit('message', Buffer.from(JSON.stringify(msg)), false);

  let ends = 0;
  let started = 0;
  let code = '';
  let spectatorLeft = false;
  const tally: Record<string, number> = {};
  const disguised = new Set<string>();
  const last = new Map<string, { p: Vec3; still: number; role: string }>();
  let stuck = 0, hunterSamples = 0, fell = 0;
  const winners: string[] = [];

  ws.onMsg = (m) => {
    if (m.t === 'room') code = m.room.code;
    if (m.t === 'error') problems.push(`${map.id}: ${m.code} ${m.message}`);
    if (m.t === 'round') {
      started = now;
      last.clear();
      say({ t: 'loaded', round: m.round });
    }
    if (m.t === 'roundEnd') {
      ends++;
      winners.push(`${m.winner} (${m.text ?? m.reason}, ${m.survivors.length} left, ${Math.round((now - started) / 1000)} s)`);
    }
    if (m.t === 'snap') {
      for (const e of m.events) if (e.e === 'caught') tally[`caught: ${e.victim === 'g_probe' ? 'idle' : e.prop ? 'disguised' : 'bare'}`] = (tally[`caught: ${e.victim === 'g_probe' ? 'idle' : e.prop ? 'disguised' : 'bare'}`] ?? 0) + 1;
      for (const e of m.events) if (e.e === 'mode') tally[`mode:${e.kind}`] = (tally[`mode:${e.kind}`] ?? 0) + 1;
      else tally[e.e === 'shot' ? `shot:${e.hit}` : e.e] = (tally[e.e === 'shot' ? `shot:${e.hit}` : e.e] ?? 0) + 1;
      for (const p of m.players) {
        if (p.id === 'g_probe') continue;
        if (p.prop) disguised.add(p.prop);
        if (p.p[1] < map.bounds.min[1] - 1) fell++;
        const before = last.get(p.id);
        const same = before && before.role === p.role && Math.hypot(before.p[0] - p.p[0], before.p[2] - p.p[2]) < 0.02;
        const still = same ? before.still + 1 : 0;
        last.set(p.id, { p: p.p, still, role: p.role });
        if (p.role === 'hunter' && phase === 'hunting') {
          hunterSamples++;
          if (still > 20 * 8) stuck++;
        }
      }
    }
    if (m.t === 'phase') phase = m.phase;
  };
  let phase = 'lobby';

  hub.attach(ws as unknown as WebSocket, { id: 'g_probe', name: 'Probe', avatarUrl: null, kind: 'guest' });
  say({ t: 'hello', v: PROTOCOL_VERSION });
  say({ t: 'create', settings: { mapId: map.id, rounds: ROUNDS, bots: BOTS, maxPlayers: BOTS + 1, hideSeconds: 30, ...(modeArg && { mode: modeArg as ModeId }) } });
  hub.tick();
  say({ t: 'start' });

  const t0 = performance.now();
  let worst = 0, ticks = 0, over = 0;
  while (ends < ROUNDS && ticks < ROUNDS * 660 * 60) {
    // Lets the asynchronous map load finish.
    if (phase === 'lobby' || phase === 'loading' || ticks % 600 === 0) await new Promise((r) => setImmediate(r));
    now += 1000 / 60;
    ticks++;
    const a = performance.now();
    hub.tick();
    const ms = performance.now() - a;
    if (phase === 'hunting' || phase === 'hiding') {
      worst = Math.max(worst, ms);
      if (ms > 16) over++;
    }
  }
  const real = performance.now() - t0;
  void code; void spectatorLeft;
  hub.close();
  console.log(`  played ${ends}/${ROUNDS} rounds with ${BOTS} bots: ${winners.join('; ')}`);
  console.log(`  server time per tick: average ${(real / ticks).toFixed(2)} ms, worst ${worst.toFixed(1)} ms, ${over} of ${ticks} over 16 ms`);
  console.log(`  ${disguised.size} kinds of disguise used; hunters standing still over 8 s: ${((100 * stuck) / Math.max(1, hunterSamples)).toFixed(1)}%; below the map: ${fell}`);
  console.log(`  ${Object.entries(tally).map(([k, v]) => `${k} ${v}`).join(', ')}`);
}

const maps = await createMapStore({ dir: 'data/maps', packsDir: 'packs', log });
for (const { id, name, imported } of maps.list()) {
  if (imported || (only && only !== 'all' && id !== only)) continue;
  console.log(`${name} (${id})`);
  const map = (await maps.get(id))!;
  audit(map);
  await play(map);
}
console.log(problems.length ? `\nProblems:\n${[...new Set(problems)].slice(0, 40).join('\n')}` : '\nNo errors or warnings.');
