/**
 * A test stage for the realistic people: open /render/people-preview.html on
 * the dev server (npm run dev) after baking them (npm run packs:bake people). Not part of the game; nothing imports it.
 *
 *   ?glb=<url>           a realistic map file (default: a built-in map, lit as a realistic one)
 *   ?show=lineup         every character side by side (default)
 *   ?show=crowd          sixteen people on the move, to measure speed
 *   ?show=nobody         the empty map, to measure against
 *   ?do=stand|walk|run|jump|fall|land|hop   what the line-up is doing
 *   ?who=0,3,7           only these of the line-up (guests first, then guards)
 *   ?gap=<metres>        how far apart they stand (default 0.95)
 *   ?pitch=<radians>     where everyone looks; hunters aim their stamps there
 *   ?at=x,y,z            where the people stand (default: between the spawns)
 *   ?cam=x,y,z,yaw,pitch,fov   a fixed camera (default: facing the line-up)
 *   ?q=low|medium|high   quality; low loads the lite files
 *   ?t=<seconds>         freeze the clock, for repeatable pictures
 *   ?names=1             name tags
 */
import { JUMP_SPEED, SPRINT_SPEED, WALK_SPEED } from '../../shared/constants.ts';
import { activeProps, BUILTIN_MAPS } from '../../shared/maps/index.ts';
import { parseGlbMap } from '../../shared/maps/glb.ts';
import type { LoadedMap, Vec3 } from '../../shared/types.ts';
import type { Quality, RenderPlayer } from '../contracts.ts';
import { createRenderer } from './index.ts';
import { hash } from './people-motion.ts';
import { peopleFiles } from '../../shared/packs.ts';
import { packIndex } from '../net/packs.ts';
import { castOf } from './people.ts';

const q = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const renderer = createRenderer(canvas);
renderer.setQuality((q.get('q') as Quality | null) ?? 'medium');

let map: LoadedMap = { def: BUILTIN_MAPS[0]! };
if (q.get('glb')) {
  const url = q.get('glb')!;
  const parsed = await parseGlbMap(new Uint8Array(await (await fetch(url)).arrayBuffer()), { id: 'preview', name: 'Preview', glbUrl: url });
  map = parsed.map;
}
map.def = { ...map.def, look: { ...map.def.look, style: 'realistic' } };
const def = map.def;

const listed = peopleFiles(await packIndex(), false).map(castOf).filter((c) => c !== null);
const count = { hunter: listed.filter((p) => p.role === 'hunter').length, prop: listed.filter((p) => p.role === 'prop').length };
/** A player id that is given character number `n` of its side. */
function idFor(role: 'hunter' | 'prop', n: number): string {
  for (let i = 0; ; i++) if (hash(`${role}${n}_${i}`) % count[role] === n % count[role]) return `${role}${n}_${i}`;
}

const show = q.get('show') ?? 'lineup';
const doing = q.get('do') ?? 'stand';
const pitch = Number(q.get('pitch') ?? 0);
const frozen = q.has('t') ? Number(q.get('t')) : null;
const a = def.spawns.hunters[0]!.pos, b = def.spawns.props[0]!.pos;
const at = (q.get('at')?.split(',').map(Number) ?? [(a[0] + b[0]) / 2, b[1], (a[2] + b[2]) / 2]) as Vec3;
const fixed = q.get('cam')?.split(',').map(Number) ?? null;
const names = q.get('names') === '1';
const GRAVITY = 22;

const everyone = [
  ...Array.from({ length: count.prop }, (_, n) => ({ role: 'prop' as const, id: idFor('prop', n) })),
  ...Array.from({ length: count.hunter }, (_, n) => ({ role: 'hunter' as const, id: idFor('hunter', n) })),
];
const cast = q.get('who')?.split(',').map((n) => everyone[Number(n)]!).filter(Boolean) ?? everyone;
const gap = Number(q.get('gap') ?? 0.95);

function lineup(t: number): RenderPlayer[] {
  return cast.map((c, i) => {
    const x = at[0] + (i - (cast.length - 1) / 2) * gap;
    let y = at[1], z = at[2], grounded = true, moving = false;
    const pace = doing === 'run' ? SPRINT_SPEED : WALK_SPEED;
    if (doing === 'walk' || doing === 'run') {
      // To and fro towards the camera, so the stride is seen from the front and the back.
      const span = 5, d = (t * pace) % (span * 2);
      z += (d < span ? d : span * 2 - d) - span / 2;
      moving = true;
      return { id: c.id, name: c.id, role: c.role, prop: null, pos: [x, y, z], yaw: d < span ? Math.PI : 0, pitch, moving, grounded, isSelf: false, showName: names };
    }
    if (doing === 'jump' || doing === 'fall' || doing === 'hop') {
      // One jump after another; `jump` and `fall` hold the way up and the way down.
      const air = (2 * JUMP_SPEED) / GRAVITY, every = air + 0.7;
      const s = doing === 'jump' ? air * 0.25 : doing === 'fall' ? air * 0.8 : (t + i * 0.13) % every;
      if (s < air) {
        y += JUMP_SPEED * s - (GRAVITY * s * s) / 2;
        grounded = false;
      }
    }
    return { id: c.id, name: c.id, role: c.role, prop: null, pos: [x, y, z], yaw: Math.PI, pitch, moving, grounded: doing === 'land' ? true : grounded, isSelf: false, showName: names };
  });
}

function crowd(t: number): RenderPlayer[] {
  return Array.from({ length: 16 }, (_, i) => {
    const role = i % 2 ? 'hunter' as const : 'prop' as const;
    const r = 1.6 + (i % 4) * 0.9, speed = i % 3 ? WALK_SPEED : SPRINT_SPEED, way = i % 2 ? 1 : -1;
    const angle = (t * speed * way) / r + i * 1.7;
    return {
      id: idFor(role, i >> 1), name: `Player ${i + 1}`, role, prop: null,
      pos: [at[0] + Math.sin(angle) * r, at[1], at[2] + Math.cos(angle) * r] as Vec3,
      yaw: angle + (way > 0 ? -Math.PI / 2 : Math.PI / 2), pitch: Math.sin(t + i) * 0.4, moving: true, grounded: true, isSelf: false, showName: names,
    };
  });
}

await renderer.loadMap(map, activeProps(def, 42));
let last = performance.now();
let t = frozen ?? 0;
let frames = 0, since = performance.now(), worst = 0;
const loop = (now: number) => {
  const dt = Math.min(0.1, (now - last) / 1000);
  worst = Math.max(worst, now - last);
  last = now;
  if (frozen === null) t += dt;
  // A frozen clock still lets the poses settle: the people are told the same thing every frame.
  renderer.render({
    dt: frozen === null ? dt : 1 / 60,
    camera: fixed
      ? { pos: [fixed[0]!, fixed[1]!, fixed[2]!], yaw: fixed[3] ?? 0, pitch: fixed[4] ?? 0, fov: fixed[5] ?? 60 }
      : { pos: [at[0], at[1] + 1.3, at[2] + (show === 'lineup' ? 5.2 : 7.5)], yaw: 0, pitch: show === 'lineup' ? -0.05 : -0.25, fov: 60 },
    players: show === 'crowd' ? crowd(t) : show === 'nobody' ? [] : lineup(t),
    decoys: [],
    highlightProp: -1,
    viewModel: false,
  });
  frames++;
  if (now - since >= 1000) {
    const s = renderer.stats();
    document.title = `${Math.round((frames * 1000) / (now - since))} fps, worst frame ${Math.round(worst)} ms, ${s.drawCalls} calls, ${s.triangles} tris`;
    frames = 0;
    worst = 0;
    since = now;
  }
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
