/**
 * A test stage for the renderer alone: open /render/preview.html on the dev
 * server. Not part of the game; nothing imports it.
 *
 *   ?map=<built-in id>   which map (default: the first)
 *   ?style=natural       force the natural look
 *   ?q=low|medium|high   quality
 *   ?fp=1                first person with the stamp gun
 *   ?idle=1              the showcase flight
 *   ?t=<seconds>         freeze the clock, for repeatable pictures
 *   ?glb=<url>           a map file instead of a built-in map
 *   ?cam=x,y,z,yaw,pitch,fov   a fixed camera
 *   ?cams=1              spectators' cameras
 *   ?eggs=1              the golden eggs of Prop Heist, one of them being stolen
 *   ?people=0            leave the test players out
 *   ?spot=<n>[,yaw]      stand on the n-th spawn
 *   ?tour=1              walk the camera from spawn to spawn, looking round
 *   ?bench=<seconds>     time frames for that long and show the result on the page
 *   ?hurry=1            work out which rooms see which before the first frame
 *   ?fx=0               no shots, stamps or confetti
 *   ?cull=0              draw the furniture of every room, seen or not
 *   ?frames=<n>          draw exactly n frames, then stop and title the page "done"
 *   ?weather=rain|snow[,amount[,windX,windZ]]   make it rain or snow on any map
 *   ?roofs=0             let it fall indoors too
 */
import { EYE_HEIGHT } from '../../shared/constants.ts';
import { activeProps, BUILTIN_MAPS, builtinMap } from '../../shared/maps/index.ts';
import type { GameEvent } from '../../shared/protocol.ts';
import { parseGlbMap, readWeather } from '../../shared/maps/glb.ts';
import type { LoadedMap, MapDef, MapStyle, Vec3 } from '../../shared/types.ts';
import type { Quality, RenderPlayer } from '../contracts.ts';
import { createRenderer, posterDataUrl } from './index.ts';
import { sightSwitch } from './sight.ts';
import { weatherSwitch } from './weather.ts';

const q = new URLSearchParams(location.search);
sightSwitch.on = q.get('cull') !== '0';
weatherSwitch.roofs = q.get('roofs') !== '0';
sightSwitch.hurry = q.has('frames') || q.get('hurry') === '1';
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const panel = document.querySelector<HTMLElement>('#panel')!;
const renderer = createRenderer(canvas);
renderer.setQuality((q.get('q') as Quality | null) ?? 'medium');

let map: LoadedMap = { def: builtinMap(q.get('map') ?? '') ?? BUILTIN_MAPS[0]! };
if (q.get('glb')) {
  // A map file served by the dev server, read the way an import is.
  const url = q.get('glb')!;
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  const parsed = await parseGlbMap(bytes, { id: 'preview', name: 'Preview', glbUrl: url });
  for (const w of parsed.warnings) console.warn(w);
  map = parsed.map;
}
let def: MapDef = map.def;
if (q.get('style')) def = map.def = { ...def, look: { ...def.look, style: q.get('style') as MapStyle } };
if (q.get('weather')) {
  const [kind, amount = '1', wx = '0', wz = '0'] = q.get('weather')!.split(',');
  const weather = readWeather({ kind, amount: Number(amount), wind: [Number(wx), Number(wz)] });
  if (weather) def = map.def = { ...def, weather };
}
const active = activeProps(def, 42);
const idle = q.get('idle') === '1';
const firstPerson = q.get('fp') === '1';
const frozen = q.has('t') ? Number(q.get('t')) : null;
/** ?cam=x,y,z,yaw,pitch,fov fixes the camera. */
const fixed = q.get('cam')?.split(',').map(Number) ?? null;

const spawns = [...def.spawns.hunters, ...def.spawns.props];
const spot = q.get('spot')?.split(',').map(Number) ?? null;
const tour = q.get('tour') === '1';
const bench = Number(q.get('bench')) || 0;

/** Where the camera stands at time t on the tour: a few seconds at each spawn, turning all the way round. */
function tourCamera(t: number): { pos: Vec3; yaw: number; pitch: number; fov: number } {
  // A timed run visits every spawn once, however long it lasts.
  const stay = bench ? Math.max(0.5, bench / spawns.length) : 3;
  const i = Math.floor(t / stay) % spawns.length;
  const s = spawns[spot ? spot[0]! % spawns.length : i]!;
  const yaw = spot ? spot[1] ?? s.yaw : s.yaw + ((t % stay) / stay) * Math.PI * 2;
  return { pos: [s.pos[0], s.pos[1] + EYE_HEIGHT, s.pos[2]], yaw, pitch: -0.08, fov: 75 };
}

const hunterSpawn = def.spawns.hunters[0]!;
const propSpawn = def.spawns.props[0]!;
const mid: Vec3 = [(hunterSpawn.pos[0] + propSpawn.pos[0]) / 2, propSpawn.pos[1], (hunterSpawn.pos[2] + propSpawn.pos[2]) / 2];
const sample = active[0];

/** ?cast=hunter,x,z,yaw,walk;prop,x,z,yaw;chair:PROP_Chair,x,z,yaw places chosen players instead of the usual troupe. */
const chosen = q.get('cast')?.split(';').map((entry, i) => {
  const [who = 'prop', x = '0', z = '0', yaw = '0', gait = ''] = entry.split(',');
  const [role, prop] = who.split(':');
  return { i, role: role === 'hunter' ? 'hunter' as const : 'prop' as const, prop: prop ? def.customProps?.find((d) => d.name.toLowerCase() === prop.toLowerCase())?.id ?? prop : null, x: Number(x), z: Number(z), yaw: Number(yaw), walk: gait === 'walk' || gait === 'run', pace: gait === 'run' ? 5 : 1.5 };
}) ?? null;

function players(t: number): RenderPlayer[] {
  if (chosen) {
    return chosen.map((c) => {
      // Walkers pace a small circle, so their stride can be judged.
      const r = 0.7, a = c.yaw + (t * c.pace) / r;
      return {
        id: `cast${c.i}`, name: c.role === 'hunter' ? 'Inspector' : 'Guest', role: c.role, prop: c.prop, pitch: 0, grounded: true, isSelf: false, showName: false,
        moving: c.walk,
        pos: (c.walk ? [c.x + Math.sin(a) * r, mid[1], c.z + Math.cos(a) * r] : [c.x, mid[1], c.z]) as Vec3,
        yaw: c.walk ? a - Math.PI / 2 : c.yaw,
      };
    });
  }
  const walk = (i: number, r: number): Vec3 => [mid[0] + Math.sin(t * 0.8 + i * 2) * r, mid[1], mid[2] + Math.cos(t * 0.8 + i * 2) * r];
  const yawOf = (i: number) => t * 0.8 + i * 2 + Math.PI / 2 + Math.PI;
  const base = { pitch: Math.sin(t) * 0.3, moving: true, grounded: true, isSelf: false, showName: false };
  return [
    { ...base, id: 'h1', name: 'Inspector Plum', pos: walk(0, 2.5), yaw: yawOf(0), role: 'hunter', prop: null, showName: true },
    { ...base, id: 'h2', name: 'Inspector Sprout', pos: [mid[0] + 3, mid[1], mid[2]], yaw: t * 0.5, role: 'hunter', prop: null, moving: false },
    { ...base, id: 'p1', name: 'Citizen Mop', pos: walk(1, 3.5), yaw: yawOf(1), role: 'prop', prop: null, showName: true },
    { ...base, id: 'p2', name: 'Citizen Bun', pos: [mid[0] - 3, mid[1] + Math.abs(Math.sin(t * 3)) * 0.8, mid[2] + 1], yaw: 1, role: 'prop', prop: null, grounded: Math.abs(Math.sin(t * 3)) < 0.15, moving: false },
    { ...base, id: 'p3', name: 'A chair', pos: walk(2, 4.5), yaw: yawOf(2), role: 'prop', prop: sample?.prop ?? 'chair' },
    ...(firstPerson ? [{ ...base, id: 'me', name: 'Me', pos: [mid[0], mid[1], mid[2] + 6] as Vec3, yaw: 0, role: 'hunter' as const, prop: null, isSelf: true }] : []),
  ];
}

function fire(n: number): void {
  if (q.get('fx') === '0') return;
  const at: Vec3 = [mid[0] + 1.5, mid[1], mid[2] - 1];
  const eye: Vec3 = [mid[0], mid[1] + EYE_HEIGHT, mid[2] + 6];
  const target: Vec3 = sample ? [sample.pos[0], sample.pos[1] + 0.4, sample.pos[2]] : [mid[0], mid[1], mid[2] - 8];
  const events: GameEvent[] = [
    { e: 'shot', by: 'me', from: eye, to: target, hit: 'prop' },
    { e: 'shot', by: 'me', from: eye, to: [mid[0] - 2, mid[1], mid[2]], hit: 'world' },
    { e: 'caught', victim: 'p3', by: 'h1', pos: at, prop: sample?.prop ?? null },
    { e: 'taunt', by: 'p1', id: 0, pos: at, forced: false },
    { e: 'leaflets', by: 'p1', pos: at },
    { e: 'megaphone', by: 'h1', pos: at },
    { e: 'decoyBroken', id: 1, pos: at },
    { e: 'hunterDown', victim: 'h2', pos: at },
    { e: 'disguise', by: 'p1', pos: at },
    { e: 'damage', victim: 'h1', amount: 20 },
  ];
  renderer.event(events[n % events.length]!, 'me');
}

async function start(): Promise<void> {
  if (idle) await renderer.showcase(map);
  else await renderer.loadMap(map, active);

  const kinds = [...new Set(active.map((p) => p.prop))].slice(0, 14);
  if (q.get('panel') !== '0') panel.innerHTML = kinds.map((id) => `<img src="${renderer.propIcon(map, id)}" title="${id}">`).join('')
    + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => `<img class="poster" src="${posterDataUrl(i, 160, 240)}">`).join('');

  let last = performance.now();
  let t = frozen ?? 0;
  let shot = 0, nextShot = 1;
  const frames = Number(q.get('frames')) || 0;
  let drawn = 0;
  const began = performance.now();
  let prev = began, reported = false;
  const times: number[] = [];
  // A comparison run restarts its random numbers here, so that effects fall the
  // same way whatever was built while loading.
  (window as unknown as { reseed?: () => void }).reseed?.();
  if (frozen !== null) {
    // Run the clock up to the chosen moment, so effects are mid-flight.
    for (let i = 0; i < 6; i++) fire(i);
  }
  const most = { calls: 0, triangles: 0 };
  const loop = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (frozen === null) t += dt;
    if (frozen === null && t > nextShot) {
      fire(shot++);
      nextShot = t + 1.2;
    }
    if (idle) {
      renderer.renderIdle(dt);
    } else {
      const orbit = frozen ?? t * 0.15;
      renderer.render({
        dt: frozen === null ? dt : 1 / 60,
        camera: tour || spot
          ? tourCamera(bench ? Math.max(0, (now - began) / 1000 - 2) : t)
          : fixed
          ? { pos: [fixed[0]!, fixed[1]!, fixed[2]!], yaw: fixed[3] ?? 0, pitch: fixed[4] ?? 0, fov: fixed[5] ?? 70 }
          : firstPerson
          ? { pos: [mid[0], mid[1] + EYE_HEIGHT, mid[2] + 6], yaw: Math.sin(t * 0.4) * 0.3, pitch: -0.1, fov: 80 }
          : { pos: [mid[0] + Math.sin(orbit) * 9, mid[1] + 3.2, mid[2] + Math.cos(orbit) * 9], yaw: orbit, pitch: -0.25, fov: 70 },
        players: q.get('people') === '0' ? [] : players(t),
        decoys: q.get('people') === '0' || chosen ? [] : [{ id: 1, prop: sample?.prop ?? 'crate', pos: [mid[0] + 1, mid[1], mid[2] + 2], yaw: 0.5 }],
        cameras: q.get('cams') !== '1' ? [] : [0, 1, 2].map((i) => ({
          id: `w${i}`, name: `Viewer ${i + 1}`, pos: [mid[0] - 1.2 + i * 1.2, mid[1] + 1.7 + i * 0.2, mid[2] + 6 - i * 0.6] as Vec3, yaw: Math.PI - 0.9 + i * 1.1, pitch: -0.2 + i * 0.2,
        })),
        eggs: q.get('eggs') !== '1' ? [] : [0, 1, 2].map((i) => ({ id: i + 1, pos: [mid[0] - 1.4 + i * 1.4, mid[1], mid[2]] as Vec3, busy: i === 1 })),
        highlightProp: q.get('people') === '0' || q.get('mark') === '0' ? -1 : sample?.index ?? -1,
        viewModel: firstPerson,
      });
    }
    const s = renderer.stats();
    if (bench) {
      // The first two seconds are left out: shaders are still being built then.
      if (now - began > 2000 && now - began <= 2000 + bench * 1000) {
        times.push(now - prev);
        most.calls = Math.max(most.calls, s.drawCalls);
        most.triangles = Math.max(most.triangles, s.triangles);
      }
      else if (now - began > 2000 + bench * 1000 && !reported) {
        reported = true;
        times.sort((a, b) => a - b);
        const mean = times.reduce((a, b) => a + b, 0) / times.length;
        const at = (f: number) => times[Math.min(times.length - 1, Math.floor(times.length * f))]!;
        const result = { frames: times.length, fps: 1000 / mean, mean, median: at(0.5), slow5: at(0.95), slow1: at(0.99), worst: at(1), calls: most.calls, triangles: most.triangles };
        (window as unknown as { bench: typeof result }).bench = result;
        const note = document.createElement('div');
        note.style.cssText = 'position:fixed;left:0;right:0;top:0;padding:10px;background:#000c;color:#fff;font:16px monospace;z-index:9;white-space:pre-wrap';
        note.textContent = `${result.fps.toFixed(1)} frames a second over ${bench} s (${times.length} frames)\nmiddle frame ${result.median.toFixed(1)} ms, slowest 5% ${result.slow5.toFixed(1)} ms, slowest 1% ${result.slow1.toFixed(1)} ms, worst ${result.worst.toFixed(1)} ms\nat most ${most.calls} draw calls and ${most.triangles} triangles in a frame, ${canvas.width} x ${canvas.height} pixels, quality ${q.get('q') ?? 'medium'}`;
        document.body.append(note);
      }
      prev = now;
    }
    if (frames && ++drawn >= frames) {
      // Read here, while the frame just drawn is still in the canvas: exact pixels for comparing.
      (window as unknown as { shot: string }).shot = canvas.toDataURL('image/png');
      document.title = `done, ${s.drawCalls} calls, ${s.triangles} tris`;
      return;
    }
    document.title = `${s.fps} fps, ${s.drawCalls} calls, ${s.triangles} tris`;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

void start();
