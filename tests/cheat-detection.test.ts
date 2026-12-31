import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { banWhy } from '../client/ui/format.ts';
import { createBanBook } from '../server/admin/bans.ts';
import { DEFAULT_SETTINGS } from '../shared/constants.ts';
import { forward } from '../shared/geometry.ts';
import { activeProps, builtinMap } from '../shared/maps/index.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import { getProp } from '../shared/props/catalog.ts';
import type { ServerMsg } from '../shared/protocol.ts';
import { createRng } from '../shared/rng.ts';
import type { InputCmd, LoadedMap, Vec3 } from '../shared/types.ts';
import type { MapStore } from '../server/contracts.ts';
import { createBot } from '../server/game/bots.ts';
import { Room, baitable, type Link } from '../server/game/room.ts';
import { BAIT_STRIKES, OFF_STRIKES, PACE_STRIKES, SNAP_STRIKES, Suspect, atLeast } from '../server/game/watch.ts';
import { createLevelBook } from '../server/levels/book.ts';
import { playMatch, type Kind } from '../tools/sim-cheats.ts';

const DEG = Math.PI / 180;
let seq = 0;
const cmd = (yaw: number, pitch = 0): InputCmd => ({ seq: ++seq, mx: 0, mz: 0, yaw, pitch, buttons: 0 });

describe('the pace of moves', () => {
  /** Sends `perSecond` moves a second for `seconds`, a frame at a time. Returns the first verdict. */
  const send = (s: Suspect, from: number, seconds: number, perSecond: number) => {
    let owed = 0;
    for (let t = from; t < from + seconds * 1000; t += 1000 / 60) {
      owed += perSecond / 60;
      const n = Math.floor(owed);
      owed -= n;
      const verdict = n ? s.input(t, Array.from({ length: n }, () => cmd(0))) : null;
      if (verdict) return verdict;
    }
    return null;
  };

  it('lets an honest page play for ten minutes', () => {
    const s = new Suspect();
    expect(send(s, 0, 600, 60)).toBeNull();
    expect(s.paceStrikes).toBe(0);
  });

  it('forgives everything a stall held back, however long', () => {
    const s = new Suspect();
    let t = 0;
    for (const stall of [1, 4, 12, 30, 55]) {
      expect(send(s, t, 5, 60)).toBeNull();
      t += 5000 + stall * 1000;
      // All the moves made meanwhile arrive in one go.
      for (let left = stall * 60; left > 0; left -= 30) expect(s.input(t, Array.from({ length: Math.min(30, left) }, () => cmd(0)))).toBeNull();
    }
    expect(s.paceStrikes).toBe(0);
  });

  it('is sure of a clock that runs 30% fast within two minutes, and of a doubled one within half a minute', () => {
    const slow = new Suspect(), fast = new Suspect();
    expect(send(slow, 0, 120, 78)).toMatch(/^Speed hack/);
    expect(send(fast, 0, 30, 120)).toMatch(/^Speed hack/);
    expect(fast.paceStrikes).toBe(PACE_STRIKES);
  });

  it('does not let a slightly slow start pay for speed later', () => {
    const s = new Suspect();
    expect(send(s, 0, 300, 58)).toBeNull();
    expect(send(s, 300_000, 60, 120)).toMatch(/^Speed hack/);
  });
});

describe('shots and the view', () => {
  it('accepts a shot anywhere on the way from one view to the next', () => {
    const s = new Suspect();
    let yaw = 0;
    for (let i = 0; i < 400; i++) {
      // Turning fast, and firing between two moves as a page at 240 frames a second does.
      s.input(i * 16, [cmd(yaw)]);
      const shot = yaw + 0.12 * ((i % 5) / 5);
      expect(s.settle(shot, 0, cmd(yaw + 0.12))).toEqual({ yaw: shot, pitch: 0, verdict: null });
      yaw += 0.12;
    }
    // A view that jumps a long way between two moves, as after a hitch, and one that turns a corner.
    s.input(9999, [cmd(0)]);
    expect(s.settle(1.5, 0.2, cmd(1.5, 0.2)).verdict).toBeNull();
    s.input(9999, [cmd(0)]);
    expect(s.settle(0.1, 0, cmd(0.1, 0.08)).verdict).toBeNull();
    expect(s.offShots).toBe(0);
  });

  it('fires a shot from outside the view along the view, and is sure after a few', () => {
    const s = new Suspect();
    let verdict: string | null = null;
    for (let i = 0; i < OFF_STRIKES; i++) {
      s.input(i * 16, [cmd(0.3)]);
      const aim = s.settle(2, -0.4, cmd(0.31));
      expect(aim.yaw).toBeGreaterThanOrEqual(0.3);
      expect(aim.yaw).toBeLessThanOrEqual(0.31);
      expect(aim.pitch).toBe(0);
      verdict = aim.verdict;
    }
    expect(verdict).toMatch(/^Aimbot: 5 of 5 shots/);
  });

  it('knows that a page counts its turn from -180 to 180 degrees, so a fast turn past the seam is no long way round', () => {
    const s = new Suspect();
    for (const side of [1, -1]) {
      s.input(0, [cmd(side * 170 * DEG)]);
      const shot = side * 179.9 * DEG;
      expect(s.settle(shot, 0, cmd(side * -170 * DEG))).toEqual({ yaw: shot, pitch: 0, verdict: null });
    }
    expect(s.offShots).toBe(0);
  });

  it('notices a shot only a little beside the view', () => {
    const s = new Suspect();
    let verdict: string | null = null;
    for (let i = 0; i < OFF_STRIKES; i++) {
      s.input(i * 100, [cmd(0)]);
      verdict = s.settle(8 * DEG, 0, cmd(0.001)).verdict;
    }
    expect(verdict).toMatch(/^Aimbot/);
  });

  it('does not let a spinning view excuse a shot far from it', () => {
    const s = new Suspect();
    s.input(0, [cmd(0)]);
    expect(s.settle(1.5, 1, cmd(3)).pitch).toBe(0);
    expect(s.offShots).toBe(1);
  });

  it('does not mind a few odd shots among many good ones', () => {
    const s = new Suspect();
    for (let i = 0; i < 40; i++) {
      s.input(i * 16, [cmd(0)]);
      expect(s.settle(i < 4 ? 1 : 0, 0, cmd(0)).verdict).toBeNull();
    }
    expect(s.offShots).toBe(4);
  });
});

describe('aim that jumps onto a player', () => {
  const origin: Vec3 = [0, 1.6, 0];
  /** A target ten metres away in the direction of `yaw`. */
  const target = (yaw: number): Vec3 => {
    const f = forward(yaw, 0);
    return [f[0] * 10, 1.6, f[2] * 10];
  };
  /** Turns by `steps` (radians each) and then shoots what stands at the end. */
  const hit = (s: Suspect, steps: number[], still = 0) => {
    let yaw = 0;
    const cmds = [cmd(0), cmd(0), cmd(0)];
    for (const d of steps) cmds.push(cmd((yaw += d)));
    for (let i = 0; i < still; i++) cmds.push(cmd(yaw));
    for (const c of cmds) s.input(0, [c]);
    return s.struck(origin, yaw, 0, target(yaw), 0.3);
  };

  it('is sure when the aim keeps stopping dead on the middle', () => {
    const s = new Suspect();
    let verdict: string | null = null;
    for (let i = 0; i < SNAP_STRIKES; i++) verdict = hit(s, [0.9], i % 3);
    expect(verdict).toMatch(/^Aimbot: the aim jumped/);
  });

  it('is not when a hand turns as fast but slows before it stops', () => {
    const s = new Suspect();
    for (let i = 0; i < 50; i++) expect(hit(s, [2, 6, 11, 14, 12, 8, 4, 1.5].map((d) => d * DEG * (1 + i / 50)))).toBeNull();
    expect(s.snaps).toBe(0);
  });

  it('is not when the jump ends beside the middle, or the page draws too slowly to tell', () => {
    const s = new Suspect();
    for (let i = 0; i < 20; i++) {
      for (const c of [cmd(0), cmd(0), cmd(0.9)]) s.input(0, [c]);
      expect(s.struck(origin, 0.9, 0, target(0.9 + 0.02), 0.3)).toBeNull();
    }
    const slow = new Suspect();
    for (let i = 0; i < 20; i++) {
      for (let f = 0; f < 30; f++) slow.input(0, [cmd(f < 29 ? 0 : 0.9), cmd(f < 29 ? 0 : 0.9), cmd(f < 29 ? 0 : 0.9)]);
      expect(slow.struck(origin, 0.9, 0, target(0.9), 0.3)).toBeNull();
    }
    expect(slow.judgedHits).toBe(0);
  });
});

describe('bait', () => {
  it('needs a run of luck that honest play never has', () => {
    expect(atLeast(4, 4, 0.03)).toBeCloseTo(0.03 ** 4);
    expect(atLeast(10, 0, 0.03)).toBe(1);
    expect(atLeast(3, 4, 0.03)).toBe(0);
    const cheat = new Suspect();
    const verdicts = [0, 1, 2, 3].map((i) => cheat.stamp(`1:${i}:x`, true, 0.03));
    expect(verdicts.slice(0, BAIT_STRIKES - 1)).toEqual([null, null, null]);
    expect(verdicts[3]).toMatch(/^Wallhack: shot 4 hidden baits among the 4 objects/);
  });

  it('counts each object once, and forgives bait among many ordinary objects', () => {
    const s = new Suspect();
    for (let i = 0; i < 20; i++) expect(s.stamp('1:5:x', true, 0.03)).toBeNull();
    expect(s.baits).toBe(1);
    // An honest player who shoots everything in sight meets bait now and then.
    const rng = createRng(5);
    for (let life = 0; life < 300; life++) {
      const honest = new Suspect();
      for (let i = 0; i < 150; i++) expect(honest.stamp(`${life}:${i}`, rng() < 0.03, 0.03)).toBeNull();
    }
  });
});

// ------------------------------------------------------------ in a room

const def = builtinMap('print_works')!;

function room(seed: number) {
  const rng = createRng(seed);
  const loaded: LoadedMap = { def };
  const maps = {
    list: () => [{ id: def.id, name: def.name, tagline: '', description: '', imported: false, propCount: def.props.length }],
    has: (id: string) => id === def.id, get: async (id: string) => (id === def.id ? loaded : null), propChoices: () => null,
  } as unknown as MapStore;
  const clock = { t: 1_000_000 };
  const r = new Room('BAITS', { ...DEFAULT_SETTINGS, mapId: def.id, hideSeconds: 10, huntSeconds: 60, hunters: 2, caughtBecomeHunters: false, rounds: 1 }, {
    maps, log: { info() {}, warn() {}, error() {} }, levels: createLevelBook({ now: () => clock.t }), now: () => clock.t, rng,
    createWorld: createCollisionWorld, createBot, buildNav: () => null, onMemberGone() {}, onClosed() {},
  });
  const heard = new Map<string, ServerMsg[]>();
  const join = (name: string) => {
    const got: ServerMsg[] = [];
    heard.set(`g_${name}`, got);
    const link: Link = { ping: 0, send: (m) => got.push(m), raw: (text) => got.push(JSON.parse(text) as ServerMsg), binary() {}, congested: () => false };
    r.addHuman({ id: `g_${name}`, name, avatarUrl: null, kind: 'guest' }, link);
    return `g_${name}`;
  };
  const run = (ms: number) => {
    for (const end = clock.t + ms; clock.t < end;) {
      clock.t += 1000 / 60;
      r.tick(clock.t);
    }
  };
  return { r, join, run, heard, clock };
}

describe('bait in a room', () => {
  it('is sent to hunters only, only once the hunt is on, and stands exactly where an object stands', async () => {
    const { r, join, run, heard } = room(3);
    const ids = ['ann', 'bob', 'cat', 'dan'].map(join);
    const seen: ServerMsg[] = [];
    heard.set('g_eve', seen);
    r.addWatcher({ id: 'g_eve', name: 'eve', avatarUrl: null, kind: 'guest' }, { ping: 0, send: (m) => seen.push(m), raw: (text) => seen.push(JSON.parse(text) as ServerMsg), binary() {}, congested: () => false }, null);
    r.handle(ids[0]!, { t: 'start' });
    await new Promise((done) => setTimeout(done, 0));
    for (const id of ids) r.handle(id, { t: 'loaded', round: 1 });
    run(9000);
    expect(r.phase).toBe('hiding');
    const role = (id: string) => r.state().players.find((p) => p.id === id)!.role;
    const hunters = ids.filter((id) => role(id) === 'hunter'), props = ids.filter((id) => role(id) === 'prop');
    expect(hunters.length).toBe(2);
    const strangers = (id: string) => heard.get(id)!.filter((m) => m.t === 'snap').at(-1)!.players.filter((p) => !ids.includes(p.id));
    // Blindfolded hunters are sent no props, and no bait either.
    for (const id of hunters) expect(heard.get(id)!.filter((m) => m.t === 'snap').at(-1)!.players.every((p) => p.role === 'hunter')).toBe(true);
    run(3000);
    expect(r.phase).toBe('hunting');
    // Props and spectators see names over the props, so an extra player would show.
    for (const id of [...props, 'g_eve']) expect(strangers(id)).toEqual([]);
    const layout = activeProps(def, heard.get(ids[0]!)!.find((m) => m.t === 'round')!.layoutSeed);
    for (const id of hunters) {
      const bait = strangers(id);
      expect(bait.length).toBeGreaterThanOrEqual(1);
      expect(bait.length).toBeLessThanOrEqual(3);
      for (const b of bait) {
        expect(b).toMatchObject({ role: 'prop', moving: false, grounded: true });
        expect(b.id).toMatch(/^g_[A-Za-z0-9_-]{16}$/);
        const object = layout.find((a) => a.prop === b.prop && Math.hypot(a.pos[0] - b.p[0], a.pos[1] - b.p[1], a.pos[2] - b.p[2]) < 1e-4);
        expect(object && baitable(getProp({ def }, object.prop), object)).toBe(true);
      }
    }
    // A hunter who is out sees names too.
    const out = r.members.get(hunters[1]!) as { alive: boolean };
    out.alive = false;
    run(200);
    expect(strangers(hunters[1]!)).toEqual([]);
    out.alive = true;
    // Under leaflets a hunter is sent nothing, and so no bait.
    const member = r.members.get(hunters[0]!) as { blindedUntil: number };
    member.blindedUntil = 1_000_000 + 60_000;
    run(200);
    expect(heard.get(hunters[0]!)!.filter((m) => m.t === 'snap').at(-1)!.players.every((p) => p.role === 'hunter')).toBe(true);
    r.close();
  });

  it('puts none out on a map with few objects', () => {
    expect(def.props.filter((p) => baitable(getProp({ def }, p.prop), { ...p, index: 0 })).length).toBeGreaterThan(40);
    expect(baitable(getProp({ def }, 'crate'), { prop: 'crate', pos: [1.0004, 0, 2], yaw: 0, index: 0 })).toBe(false);
    expect(baitable(getProp({ def }, 'crate'), { prop: 'crate', pos: [1, 0, 2], yaw: Math.PI / 2, index: 0 })).toBe(false);
    expect(baitable(getProp({ def }, 'crate'), { prop: 'crate', pos: [1, 0, 2.5], yaw: 0, index: 0 })).toBe(true);
    expect(baitable({ ...getProp({ def }, 'crate')!, glass: true }, { prop: 'crate', pos: [1, 0, 2.5], yaw: 0, index: 0 })).toBe(false);
  });
});

describe('the ban list', () => {
  it('keeps what a cheat was caught at, for the admin to judge', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'propergander-bans-'));
    const file = join(dir, 'bans.json');
    const log = { info() {}, warn() {}, error() {} };
    const book = await createBanBook({ file, log, admins: new Set() });
    book.add('ABCDE', { id: 'g_x', name: 'Eve', reason: 'cheating', detail: 'Aimbot: 5 of 6 shots went where the player was not looking' }, null);
    book.add('ABCDE', { id: 'g_y', name: 'Sam', reason: 'host' }, null);
    await book.flush();
    const again = await createBanBook({ file, log, admins: new Set() });
    const [sam, eve] = again.list();
    expect(eve).toMatchObject({ name: 'Eve', detail: 'Aimbot: 5 of 6 shots went where the player was not looking' });
    expect(banWhy(eve!)).toBe('Caught cheating in room ABCDE. Aimbot: 5 of 6 shots went where the player was not looking');
    expect(sam!.detail).toBeUndefined();
    expect(banWhy(sam!)).toBe('Banned by the host of room ABCDE');
    await rm(dir, { recursive: true, force: true });
  });
});

describe('whole matches', () => {
  it('bans the cheats that can be told, and no honest player on any kind of connection', async () => {
    const cast: Kind[] = ['speed2', 'silent', 'snap', 'honest', 'speed2', 'silent', 'snap'];
    const out = await playMatch(41, cast, { rounds: 4, huntSeconds: 60 });
    const banned = (kind: Kind) => out.filter((o) => o.kind === kind && o.banned).length;
    expect(banned('speed2')).toBe(2);
    // Whoever was a prop in every round never fired a shot. A page too slow to judge is only caught by bait, in time.
    for (const o of out.filter((x) => (x.kind === 'silent' && x.shots >= 8) || (x.kind === 'snap' && x.hits >= 12))) expect(o.banned, o.kind).not.toBeNull();
    expect(banned('silent') + banned('snap')).toBeGreaterThanOrEqual(2);
    const honest = out.filter((o) => o.kind === 'honest');
    expect(honest.length).toBe(10);
    for (const o of honest) expect([o.banned, o.offShots, o.snaps, o.paceStrikes], o.profile).toEqual([null, 0, 0, 0]);
    expect(honest.reduce((n, o) => n + o.shots, 0)).toBeGreaterThan(300);
  }, 120_000);
});
