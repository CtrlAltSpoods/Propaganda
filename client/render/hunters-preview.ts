/**
 * A test stage for the hunter models: open /render/hunters-preview.html on the
 * dev server. Not part of the game; nothing imports it.
 *
 *   ?map=<built-in id>   a built-in map (default: a bare stand, which shows the models best)
 *   ?style=realistic     light the stand as a realistic map, to see the realistic models without a map file
 *   ?glb=<url>           a map file instead, such as /packs/hotel/map.glb, to see the realistic models
 *   ?who=gander,robot    only these models (default: all of them, in the order they unlock)
 *   ?do=stand|walk|run|hop   what the line-up is doing
 *   ?with=0              leave out the two players of the other side, who stand at the right for comparison
 *   ?gap=<metres>        how far apart they stand (default 1.15)
 *   ?turn=<radians>    turns everyone standing this far from facing the camera
 *   ?pitch=<radians>     where everyone looks; hunters aim their stamps there
 *   ?fp=<id>             first person, wearing this model
 *   ?at=x,y,z            where they stand (default: between the spawns)
 *   ?cam=x,y,z,yaw,pitch,fov   a fixed camera
 *   ?far=<metres>        stand the camera this far off instead, to judge them at a distance
 *   ?q=low|medium|high   quality
 *   ?t=<seconds>         freeze the clock, for repeatable pictures
 *   ?names=1             name tags
 */
import { EYE_HEIGHT, JUMP_SPEED, SPRINT_SPEED, WALK_SPEED } from '../../shared/constants.ts';
import { HUNTERS } from '../../shared/hunters.ts';
import { activeProps, BUILTIN_MAPS, builtinMap } from '../../shared/maps/index.ts';
import { parseGlbMap } from '../../shared/maps/glb.ts';
import { INK } from '../../shared/palette.ts';
import type { LoadedMap, MapDef, Vec3 } from '../../shared/types.ts';
import type { Quality, RenderPlayer } from '../contracts.ts';
import { createRenderer } from './index.ts';

const q = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const renderer = createRenderer(canvas);
renderer.setQuality((q.get('q') as Quality | null) ?? 'medium');

/** A bare stand with a backdrop, so nothing distracts from the models. */
function stand(): MapDef {
  const real = q.get('style') === 'realistic';
  return {
    id: '_stand', name: 'Stand', tagline: '', description: '',
    look: {
      skyTop: INK.teal, skyHorizon: INK.cream, fog: INK.cream, fogNear: 30, fogFar: 90,
      sunColor: '#fff0cf', sunIntensity: real ? 3 : 2.2, sunDir: [-0.45, 0.8, 0.6],
      ambientSky: INK.sky, ambientGround: INK.brown, ambientIntensity: real ? 1 : 0.9,
      ...(real && { style: 'realistic' as const }),
    },
    bounds: { min: [-9, -1, -9], max: [9, 5, 9] },
    killY: -5,
    pieces: [
      { shape: 'cylinder', size: [60, 1, 60], pos: [0, -0.5, 0], color: real ? '#8d8474' : INK.tan, seg: 24 },
      { shape: 'cylinder', size: [13, 0.1, 13], pos: [0, 0.0, 0], color: real ? '#b9b2a3' : INK.cream, seg: 32 },
      { shape: 'box', size: [14, 4.4, 0.3], pos: [0, 2.2, -3.2], color: real ? '#6f7f86' : INK.teal },
      { shape: 'box', size: [14, 0.5, 0.34], pos: [0, 0.25, -3.19], color: real ? '#3c4144' : INK.navy },
    ],
    props: [],
    posters: [],
    lamps: [],
    spawns: { props: [{ pos: [0, 0.05, 0], yaw: 0 }], hunters: [{ pos: [0, 0.05, 0], yaw: 0 }] },
  };
}

let map: LoadedMap = { def: q.get('map') ? builtinMap(q.get('map')!) ?? BUILTIN_MAPS[0]! : stand() };
if (q.get('glb')) {
  const url = q.get('glb')!;
  const parsed = await parseGlbMap(new Uint8Array(await (await fetch(url)).arrayBuffer()), { id: 'preview', name: 'Preview', glbUrl: url });
  map = parsed.map;
}
const def = map.def;
const active = activeProps(def, 42);

const doing = q.get('do') ?? 'stand';
const pitch = Number(q.get('pitch') ?? 0);
const frozen = q.has('t') ? Number(q.get('t')) : null;
const a = def.spawns.hunters[0]!.pos, b = def.spawns.props[0]!.pos;
const at = (q.get('at')?.split(',').map(Number) ?? [(a[0] + b[0]) / 2, b[1], (a[2] + b[2]) / 2]) as Vec3;
const fixed = q.get('cam')?.split(',').map(Number) ?? null;
const far = Number(q.get('far')) || 0;
const names = q.get('names') === '1';
const gap = Number(q.get('gap') ?? 1.15);
const wearing = q.get('fp');
const GRAVITY = 22;

type Stand = { id: string; name: string; role: 'hunter' | 'prop'; hunter?: string; prop: string | null };
const who = q.get('who')?.split(',') ?? HUNTERS.map((h) => h.id);
const cast: Stand[] = [
  ...who.map((id) => ({ id: `hunter_${id}`, name: HUNTERS.find((h) => h.id === id)?.name ?? id, role: 'hunter' as const, hunter: id, prop: null })),
  ...(q.get('with') === '0' ? [] : [
    { id: 'citizen', name: 'A player hiding', role: 'prop' as const, prop: null },
    { id: 'disguised', name: 'A prop', role: 'prop' as const, prop: active[0]?.prop ?? 'chair' },
  ]),
];

function lineup(t: number): (RenderPlayer & { hunter?: string })[] {
  return cast.map((c, i) => {
    const x = at[0] + (i - (cast.length - 1) / 2) * gap;
    let y = at[1], z = at[2], grounded = true, yaw = Math.PI + Number(q.get('turn') ?? 0);
    const moving = !c.prop && (doing === 'walk' || doing === 'run');
    if (moving) {
      // To and fro towards the camera, so the stride is seen from the front and the back.
      const span = 5, d = (t * (doing === 'run' ? SPRINT_SPEED : WALK_SPEED)) % (span * 2);
      z += (d < span ? d : span * 2 - d) - span / 2;
      yaw = d < span ? Math.PI : 0;
    }
    if (doing === 'hop' && !c.prop) {
      const air = (2 * JUMP_SPEED) / GRAVITY, s = (t + i * 0.13) % (air + 0.7);
      if (s < air) {
        y += JUMP_SPEED * s - (GRAVITY * s * s) / 2;
        grounded = false;
      }
    }
    return { id: c.id, name: c.name, role: c.role, hunter: c.hunter, prop: c.prop, pos: [x, y, z], yaw, pitch, moving, grounded, isSelf: false, showName: names };
  });
}

await renderer.loadMap(map, active);
let last = performance.now();
let t = frozen ?? 0;
let frames = 0, since = performance.now();
const loop = (now: number) => {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (frozen === null) t += dt;
  const players = lineup(t);
  const eye: Vec3 = [at[0], at[1] + EYE_HEIGHT, at[2] + 4.2];
  if (wearing) players.push({ id: 'me', name: 'Me', role: 'hunter', hunter: wearing, prop: null, pos: [eye[0], at[1], eye[2]], yaw: 0, pitch: 0, moving: doing !== 'stand', grounded: true, isSelf: true, showName: false });
  renderer.render({
    dt: frozen === null ? dt : 1 / 60,
    camera: fixed
      ? { pos: [fixed[0]!, fixed[1]!, fixed[2]!], yaw: fixed[3] ?? 0, pitch: fixed[4] ?? 0, fov: fixed[5] ?? 60 }
      : wearing
      ? { pos: eye, yaw: Math.sin(t * 0.5) * 0.15, pitch: -0.08, fov: 80 }
      : far
      ? { pos: [at[0], at[1] + EYE_HEIGHT, at[2] + far], yaw: 0, pitch: 0, fov: 75 }
      : { pos: [at[0], at[1] + 1.2, at[2] + 1.6 + cast.length * 0.5], yaw: 0, pitch: -0.06, fov: 50 },
    players,
    decoys: [],
    highlightProp: -1,
    viewModel: !!wearing,
  });
  frames++;
  if (now - since >= 1000) {
    const s = renderer.stats();
    document.title = `${Math.round((frames * 1000) / (now - since))} fps, ${s.drawCalls} calls, ${s.triangles} tris`;
    frames = 0;
    since = now;
  }
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
