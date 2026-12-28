// Fills a room on a running server with 16 pretend players who walk about, and measures how evenly
// the game's updates and the voices arrive while nobody, some or all of them talk.
//
//   npx tsx tools/playtest-crowd.ts [map id] [full]     (env URL, default http://localhost:3000)
//
// With "full" it goes on, six of them talking, to the end of a match of two rounds (about 3 minutes).
// Each voice packet carries the time it was sent. Exits 1 when talking disturbs the game.
import WebSocket from 'ws';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../shared/protocol.ts';
import { packVoiceUp, parseVoiceDown } from '../shared/voice.ts';

const base = process.env.URL ?? 'http://localhost:3000';
const mapId = process.argv[2] ?? 'hotel';
const PLAYERS = 16;
const WINDOW_MS = 12_000;
/** One packet of 20 ms at 24 kbit/s. */
const PACKET = 60;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.timeOrigin + performance.now();
const problems: string[] = [];

interface Player { say(m: ClientMsg): void; ws: WebSocket; id: string; role: string; seq: number; yaw: number; lastSnap: number }
const players: Player[] = [];
const FULL = process.argv[3] === 'full';
let phase = 'lobby';
/** Asked through a function, because TypeScript cannot see that messages change it. */
const inPhase = (name: string) => phase === name;
let ends = 0;
let prefers: string[] = [];
let code = '';
let gaps: number[] = [], pings: number[] = [], delays: number[] = [];
let bytes = 0, sent = 0;

async function join(i: number): Promise<Player> {
  const res = await fetch(`${base}/api/guest`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: `Crowd ${i + 1}` }) });
  if (!res.ok) throw new Error(`no guest sign-in: ${res.status} ${await res.text()}`);
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws`, { headers: { cookie: res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '), origin: base } });
  const p: Player = { ws, id: '', role: '', seq: 0, yaw: Math.random() * 6, lastSnap: 0, say: (m) => ws.send(JSON.stringify(m)) };
  ws.on('message', (data: Buffer, binary) => {
    const t = now();
    if (binary) {
      bytes += data.length;
      const voice = parseVoiceDown(data);
      if (!voice) return void problems.push('a voice frame could not be read');
      for (const packet of voice.packets) delays.push(t - new DataView(packet.buffer, packet.byteOffset).getFloat64(0));
      return;
    }
    const m = JSON.parse(data.toString()) as ServerMsg;
    if (m.t === 'welcome') p.id = m.id;
    if (m.t === 'room') { code = m.room.code; phase = m.room.phase; if (i === 0) prefers = m.room.players.map((q) => q.prefers); }
    if (m.t === 'phase') phase = m.phase;
    if (m.t === 'roundEnd' && i === 0) { ends++; console.log(`Round ${ends} over: ${m.winner} (${m.reason}), ${m.survivors.length} left`); }
    if (m.t === 'error') problems.push(`${m.code}: ${m.message}`);
    if (m.t === 'pong') pings.push(t - m.at);
    if (m.t === 'round') { p.role = m.role; p.say({ t: 'loaded', round: m.round }); }
    if (m.t === 'snap') {
      if (p.lastSnap) gaps.push(t - p.lastSnap);
      p.lastSnap = t;
    }
  });
  ws.on('close', () => { if (!done) problems.push(`Crowd ${i + 1} was disconnected`); });
  await new Promise<void>((ok, bad) => { ws.once('open', () => ok()); ws.once('error', bad); });
  p.say({ t: 'hello', v: PROTOCOL_VERSION });
  return p;
}
let done = false;

const at = (list: number[], q: number) => list.length ? [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(q * list.length))]! : 0;
const show = (list: number[]) => `half ${at(list, 0.5).toFixed(1)}, 99% ${at(list, 0.99).toFixed(1)}, worst ${at(list, 1).toFixed(1)} ms`;

/** Lets the first `talkers` players talk for one window and reports what everybody received. */
async function measure(label: string, talkers: number, ms = WINDOW_MS) {
  gaps = []; pings = []; delays = []; bytes = 0; sent = 0;
  for (const p of players) p.lastSnap = 0;
  const talk = setInterval(() => {
    for (const p of players.slice(0, talkers)) {
      const packets = [0, 1].map(() => { const b = new Uint8Array(PACKET); new DataView(b.buffer).setFloat64(0, now()); return b; });
      p.ws.send(packVoiceUp(packets)!);
      sent += 2;
    }
  }, 40);
  const ping = setInterval(() => { for (const p of players) p.say({ t: 'ping', at: now() }); }, 500);
  await wait(ms);
  clearInterval(talk);
  clearInterval(ping);
  await wait(300);
  console.log(`${label}, ${talkers} talking`);
  if (gaps.length) console.log(`  between game updates: ${show(gaps)}`);
  console.log(`  there and back:       ${show(pings)}`);
  if (talkers) console.log(`  voice delay:          ${show(delays)}; ${sent} packets sent, ${delays.length} received, ${((bytes * 8) / ms / 1000).toFixed(1)} Mbit/s out`);
  return { gap: at(gaps, 0.99), ping: at(pings, 0.99), received: delays.length, sent };
}

try {
  players.push(await join(0));
  players[0]!.say({ t: 'create', settings: { mapId, maxPlayers: PLAYERS, bots: 0, hideSeconds: 10, huntSeconds: 60, rounds: FULL ? 2 : 1 } });
  while (!code) await wait(50);
  for (let i = 1; i < PLAYERS; i++) { players.push(await join(i)); players[i]!.say({ t: 'join', code }); }
  await wait(500);
  for (const p of players.slice(0, 4)) p.say({ t: 'prefer', role: 'hunter' });
  const lobby = await measure('Lobby', PLAYERS);
  // In the lobby everyone hears everyone, so every packet must reach all the others.
  if (lobby.received < lobby.sent * (PLAYERS - 1) * 0.99) problems.push(`only ${lobby.received} of ${lobby.sent * (PLAYERS - 1)} packets arrived in the lobby`);

  players[0]!.say({ t: 'start' });
  const until = Date.now() + 60_000;
  setInterval(() => {
    if (phase !== 'hiding' && phase !== 'hunting') return;
    for (const p of players) {
      if (Math.random() < 0.03) p.yaw = Math.random() * 6.283;
      const cmds = [0, 1, 2].map(() => ({ seq: ++p.seq, mx: 0, mz: 1, yaw: p.yaw, pitch: 0, buttons: 0 }));
      p.say({ t: 'input', cmds });
    }
  }, 50).unref();
  while (phase !== 'hunting') { if (Date.now() > until) throw new Error(`the hunt did not begin: ${phase}`); await wait(50); }
  console.log(`Roles: ${players.map((p) => p.role).join(', ')}`);
  const quiet = await measure('Hunt', 0);
  await measure('Hunt', 6);
  const loud = await measure('Hunt', PLAYERS);
  if (phase !== 'hunting') problems.push(`the hunt ended early: ${phase}`);
  if (loud.gap > quiet.gap + 15) problems.push(`game updates arrive less evenly while everyone talks: ${quiet.gap.toFixed(1)} -> ${loud.gap.toFixed(1)} ms`);
  if (loud.ping > quiet.ping + 15) problems.push(`the server answers more slowly while everyone talks: ${quiet.ping.toFixed(1)} -> ${loud.ping.toFixed(1)} ms`);
  if (FULL) {
    const limit = Date.now() + 200_000;
    while (!inPhase('lobby') && Date.now() < limit) await measure(phase, 6, 20_000);
    console.log(`Roles in the last round: ${players.map((p) => p.role).join(', ')}`);
    if (!inPhase('lobby') || ends !== 2) problems.push(`the match did not finish: ${phase}, ${ends} rounds over`);
    if (prefers.slice(0, 4).join() !== 'hunter,hunter,hunter,hunter' || prefers.slice(4).some((x) => x !== 'any')) problems.push(`the preferences changed: ${prefers.join()}`);
  }
} catch (err) {
  problems.push(err instanceof Error ? err.message : String(err));
}
done = true;
console.log(problems.length ? `Problems:\n  ${[...new Set(problems)].join('\n  ')}` : 'No problems.');
process.exit(problems.length ? 1 : 0);
