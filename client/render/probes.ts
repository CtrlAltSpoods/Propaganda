/**
 * Reflection probes for realistic maps: the ambient light of each room or zone
 * is a picture of that room, lit.
 *
 * A map marks its zones with empty nodes named `PROBE_<anything>`, placed at
 * the middle of a room and scaled to half the room's size in metres. A map
 * with none gets probes among its spawns.
 *
 * Every probe is stored in one small texture (an atlas): one cell a probe, and
 * in each cell a few pictures of the surroundings, from sharp to fully blurred,
 * each folded flat as an octahedron. A coarse 3D grid over the map says which
 * two probes matter at any spot, so a pixel finds its light with one lookup
 * however many probes there are.
 */
import * as THREE from 'three';
import type { MapDef, Vec3 } from '../../shared/types.ts';
import { type Cover, coverAt } from './weather.ts';

type Bounds = MapDef['bounds'];

export interface ProbeSpec {
  pos: Vec3;
  /** Half the size of the room the probe speaks for; null for a probe that is only a point. */
  half: Vec3 | null;
}

/** More than this and the lookup grid's indices would still fit, but loading would drag. */
export const MAX_PROBES = 32;

// ------------------------------------------------------------ where they go

/**
 * Groups points that lie near each other, and returns the middle of each
 * group. Used to spread probes over a map that names none.
 */
export function clusterPoints(points: readonly Vec3[], radius: number, max: number): Vec3[] {
  const groups: { sum: Vec3; n: number; at: Vec3 }[] = [];
  for (const p of points) {
    let best: (typeof groups)[number] | null = null, bestD = Infinity;
    for (const g of groups) {
      // A floor apart is another zone, however close on the plan.
      if (Math.abs(g.at[1] - p[1]) > 2.2) continue;
      const d = Math.hypot(g.at[0] - p[0], g.at[2] - p[2]);
      if (d < bestD) { best = g; bestD = d; }
    }
    if (best && (bestD <= radius || groups.length >= max)) {
      best.n++;
      for (let i = 0; i < 3; i++) {
        best.sum[i] = best.sum[i]! + p[i]!;
        best.at[i] = best.sum[i]! / best.n;
      }
    } else if (groups.length < max) {
      groups.push({ sum: [...p], n: 1, at: [...p] });
    } else {
      // Every group is on another floor: join the nearest anyway.
      const g = groups.reduce((a, b) => (dist(a.at, p) <= dist(b.at, p) ? a : b));
      g.n++;
      for (let i = 0; i < 3; i++) {
        g.sum[i] = g.sum[i]! + p[i]!;
        g.at[i] = g.sum[i]! / g.n;
      }
    }
  }
  return groups.map((g) => g.at);
}

function dist(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** The probes a map asks for, or ones placed among its spawns. */
export function findProbes(scenery: THREE.Object3D | null, def: MapDef): ProbeSpec[] {
  const out: ProbeSpec[] = [];
  scenery?.updateMatrixWorld(true);
  scenery?.traverse((o) => {
    if (!/^PROBE_/i.test(o.name) || out.length >= MAX_PROBES) return;
    const p = new THREE.Vector3(), s = new THREE.Vector3();
    o.matrixWorld.decompose(p, new THREE.Quaternion(), s);
    s.set(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z));
    // An unscaled marker is a point; a metre is no room.
    const boxed = Math.max(s.x, s.y, s.z) > 1.001 || Math.min(s.x, s.y, s.z) < 0.999;
    out.push({ pos: p.toArray() as Vec3, half: boxed ? (s.toArray() as Vec3) : null });
  });
  // A baked map lists its rooms in the scene's extras: one box each.
  const rooms = (scenery?.userData as { rooms?: unknown } | undefined)?.rooms;
  if (!out.length && Array.isArray(rooms)) {
    const vec = (v: unknown): Vec3 | null => (Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n)) ? (v as Vec3) : null);
    for (const r of rooms as { min?: unknown; max?: unknown }[]) {
      const min = vec(r?.min), max = vec(r?.max);
      if (!min || !max || out.length >= MAX_PROBES) continue;
      out.push({
        pos: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
        half: [Math.abs(max[0] - min[0]) / 2, Math.abs(max[1] - min[1]) / 2, Math.abs(max[2] - min[2]) / 2],
      });
    }
  }
  if (out.length) return out;
  const spawns = [...def.spawns.props, ...def.spawns.hunters].map((s) => s.pos);
  const centres = clusterPoints(spawns, 7, 12);
  if (!centres.length) {
    const { min, max } = def.bounds;
    centres.push([(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2]);
  }
  return centres.map((c) => ({ pos: [c[0], c[1] + 1.5, c[2]], half: null }));
}

// ------------------------------------------------------------ which applies

/** How far outside a probe's room a point is; a little below zero deep inside it. */
export function probeDistance(spec: ProbeSpec, p: Vec3): number {
  const h = spec.half ?? [0, 0, 0];
  const q: Vec3 = [Math.abs(p[0] - spec.pos[0]) - h[0], Math.abs(p[1] - spec.pos[1]) - h[1], Math.abs(p[2] - spec.pos[2]) - h[2]];
  const out = Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0));
  return out + Math.min(Math.max(q[0], q[1], q[2]), 0) * 0.01;
}

/** The room a thing at `p` belongs to, or -1 if it is in none or in several. */
export function roomAt(rooms: readonly ProbeSpec[], p: Vec3): number {
  let found = -1;
  for (let i = 0; i < rooms.length; i++) {
    const r = rooms[i]!;
    if (!r.half || probeDistance(r, p) > 0) continue;
    if (found >= 0) return -1;
    found = i;
  }
  return found;
}

/** The two probes nearest a point, nearest first. */
export function nearestTwo(specs: readonly ProbeSpec[], p: Vec3): [number, number] {
  let a = 0, b = 0, da = Infinity, db = Infinity;
  specs.forEach((s, i) => {
    const d = probeDistance(s, p);
    if (d < da) { b = a; db = da; a = i; da = d; } else if (d < db) { b = i; db = d; }
  });
  return [a, specs.length > 1 ? b : a];
}

/**
 * The share of the nearest probe at a point, as the shader works it out:
 * all of it inside its room, shared by distance in the gaps between rooms.
 */
export function probeShare(specs: readonly ProbeSpec[], p: Vec3): { a: number; b: number; share: number } {
  const [a, b] = nearestTwo(specs, p);
  const da = Math.max(probeDistance(specs[a]!, p), 0), db = Math.max(probeDistance(specs[b]!, p), 0);
  return { a, b, share: a === b || da + db < 1e-6 ? 1 : db / (da + db) };
}

export interface ZoneGrid {
  data: Uint8Array;
  size: [number, number, number];
  min: Vec3;
  cell: Vec3;
}

/**
 * A grid over the map: in each cell, the numbers of the two probes nearest its
 * middle. With `cover`, the map's roofs seen from above, a cell out of doors
 * and in no room takes the nearest probes that stand under open sky themselves:
 * a roof is lit by the yard beside it and not by the room beneath it.
 */
export function zoneGrid(specs: readonly ProbeSpec[], bounds: Bounds, cover?: Cover): ZoneGrid {
  const min: Vec3 = [bounds.min[0] - 1, bounds.min[1] - 1, bounds.min[2] - 1];
  const span: Vec3 = [bounds.max[0] - min[0] + 1, bounds.max[1] - min[1] + 1, bounds.max[2] - min[2] + 1];
  const count = (length: number, want: number, most: number) => Math.max(1, Math.min(most, Math.ceil(length / want)));
  const one = specs.length < 2;
  const size: [number, number, number] = one ? [1, 1, 1] : [count(span[0], 0.5, 160), count(span[1], 0.8, 32), count(span[2], 0.5, 160)];
  const cell: Vec3 = [span[0] / size[0], span[1] / size[1], span[2] / size[2]];
  const data = new Uint8Array(size[0] * size[1] * size[2] * 2);
  const open = cover ? specs.map((s, i) => (coverAt(cover, s.pos[0], s.pos[2]) < s.pos[1] ? i : -1)).filter((i) => i >= 0) : [];
  const outdoors = open.map((i) => specs[i]!);
  let at = 0;
  for (let z = 0; z < size[2]; z++) {
    for (let y = 0; y < size[1]; y++) {
      for (let x = 0; x < size[0]; x++) {
        const p: Vec3 = [min[0] + (x + 0.5) * cell[0], min[1] + (y + 0.5) * cell[1], min[2] + (z + 0.5) * cell[2]];
        let [a, b] = one ? [0, 0] : nearestTwo(specs, p);
        // Sky over any part of the cell counts: what is drawn in it is the top of a roof or the outside of a wall.
        if (outdoors.length && probeDistance(specs[a]!, p) > 0 && coverAt(cover!, p[0], p[2]) < p[1] + cell[1] / 2) {
          const [oa, ob] = nearestTwo(outdoors, p);
          a = open[oa]!;
          b = open[ob]!;
        }
        data[at++] = a;
        data[at++] = b;
      }
    }
  }
  return { data, size, min, cell };
}

// ------------------------------------------------------------------- atlas

export interface AtlasLayout {
  /** Size of one probe's cell, in texels. */
  cell: [number, number];
  /** Each picture in a cell: its corner, its side, and the roughness it is blurred for (as PMREM counts it, 0 to 1). */
  levels: { x: number; y: number; size: number; blur: number }[];
  columns: number;
  rows: number;
}

/**
 * Packs a probe's pictures: the sharp one on the left, the blurred ones in a
 * column and a row beside it. None is smaller than 16 texels, or the fully
 * blurred one, which lights every matte surface, would show its texels.
 */
export function atlasLayout(side: number, probes: number): AtlasLayout {
  const sizes = [side];
  while (sizes.length < 5 && sizes[sizes.length - 1]! > 16) sizes.push(sizes[sizes.length - 1]! / 2);
  if (sizes.length < 4) sizes.push(16);
  const levels: AtlasLayout['levels'] = [];
  let x = side, y = 0, row = 0;
  sizes.forEach((size, i) => {
    const blur = i / (sizes.length - 1);
    if (i === 0) levels.push({ x: 0, y: 0, size, blur });
    else {
      if (x + size > side * 1.5) { x = side; y += row; row = 0; }
      levels.push({ x, y, size, blur });
      x += size;
      row = Math.max(row, size);
    }
  });
  const columns = Math.ceil(Math.sqrt(probes));
  return { cell: [side * 1.5, side], levels, columns, rows: Math.ceil(probes / columns) };
}

const OCT = /* glsl */ `
  // A direction, folded flat: the upper half of the sphere is the middle diamond, the lower half the four corners.
  vec2 probeFold(vec3 d) {
    d /= abs(d.x) + abs(d.y) + abs(d.z);
    vec2 e = d.y >= 0.0 ? d.xz : (1.0 - abs(d.zx)) * vec2(d.x >= 0.0 ? 1.0 : -1.0, d.z >= 0.0 ? 1.0 : -1.0);
    return e * 0.5 + 0.5;
  }`;

/** The shader text that reads the atlas, for a layout and a number of probes. */
export function probeChunk(layout: AtlasLayout, probes: number, specs?: readonly ProbeSpec[]): string {
  // Written into the shader where known: as uniforms they would be sent again for every material in every frame.
  const list = (pick: (s: ProbeSpec) => readonly number[]) => `vec3[PROBE_COUNT](${specs!.map((s) => `vec3(${pick(s).map((v) => v.toFixed(4)).join(', ')})`).join(', ')})`;
  const boxes = specs
    ? `const vec3 uProbeCentre[PROBE_COUNT] = ${list((s) => s.pos)};
  const vec3 uProbeHalf[PROBE_COUNT] = ${list((s) => s.half ?? [0, 0, 0])};`
    : `uniform vec3 uProbeCentre[PROBE_COUNT];
  uniform vec3 uProbeHalf[PROBE_COUNT];`;
  const n = layout.levels.length;
  const rects = layout.levels.map((l) => `vec3(${l.x.toFixed(1)}, ${l.y.toFixed(1)}, ${l.size.toFixed(1)})`).join(', ');
  return /* glsl */ `
  #define PROBE_COUNT ${probes}
  #define PROBE_LEVELS ${n}
  uniform sampler2D uProbeAtlas;
  uniform lowp sampler3D uProbeZones;
  ${boxes}
  uniform vec3 uZoneMin, uZoneInv;
  uniform vec2 uAtlasTexel;
  uniform float uProbeIntensity;
  varying vec3 vProbePos;
  const vec3 PROBE_RECT[PROBE_LEVELS] = vec3[PROBE_LEVELS](${rects});
  ${OCT}
  int probeA = 0, probeB = 0;
  float probeShareA = 1.0;

  float probeDistance(int i, vec3 p) {
    vec3 q = abs(p - uProbeCentre[i]) - uProbeHalf[i];
    return length(max(q, 0.0));
  }
  // Which probes light this pixel. Inside a room it is that room's alone; in
  // the thickness of a doorway two rooms hand over to each other.
  void probePick() {
    #if PROBE_COUNT > 1
      vec2 z = texture(uProbeZones, (vProbePos - uZoneMin) * uZoneInv).rg * 255.0 + 0.5;
      probeA = int(z.x);
      probeB = int(z.y);
      float da = probeDistance(probeA, vProbePos), db = probeDistance(probeB, vProbePos);
      probeShareA = probeA == probeB || da + db < 1e-5 ? 1.0 : db / (da + db);
    #endif
  }
  vec3 probeTexel(vec2 corner, vec2 fold, int level) {
    vec3 r = PROBE_RECT[level];
    return texture2D(uProbeAtlas, (corner + r.xy + 1.0 + fold * (r.z - 2.0)) * uAtlasTexel).rgb;
  }
  vec3 probeOne(int index, vec2 fold, float blur) {
    vec2 corner = vec2(float(index % ${layout.columns}), float(index / ${layout.columns})) * vec2(${layout.cell[0].toFixed(1)}, ${layout.cell[1].toFixed(1)});
    float lod = clamp(blur, 0.0, 1.0) * float(PROBE_LEVELS - 1);
    int lo = int(lod);
    vec3 c;
    if (lo >= PROBE_LEVELS - 1) {
      c = probeTexel(corner, fold, PROBE_LEVELS - 1);
    } else {
      c = mix(probeTexel(corner, fold, lo), probeTexel(corner, fold, lo + 1), lod - float(lo));
    }
    return c;
  }
  // The room's light arriving from a direction, as sharp as a surface this rough reflects it.
  vec4 probeLight(vec3 dir, float roughness) {
    vec2 fold = probeFold(dir);
    float r = clamp(roughness, 0.0, 1.0);
    float blur = r * (2.0 - r);
    vec3 c = probeOne(probeA, fold, blur);
    if (probeShareA < 0.995) c = mix(probeOne(probeB, fold, blur), c, probeShareA);
    return vec4(c, 1.0);
  }`;
}

/**
 * Rewrites three's own environment lighting to read the atlas. Throws if
 * three's shader no longer has the lines this replaces, so an upgrade cannot
 * quietly unlight every realistic map.
 */
export function probeFragment(source: string, chunk: string): string {
  const pars = THREE.ShaderChunk.envmap_physical_pars_fragment
    .replace(/textureLod\(\s*envMap,\s*envMapRotation\s*\*\s*(\w+),\s*ENVMAP_MAX_LOD\s*\)/g, 'probeLight( $1, 1.0 )')
    .replace(/textureLod\(\s*envMap,\s*envMapRotation\s*\*\s*(\w+),\s*roughnessToMip\(\s*(\w+)\s*\)\s*\)/g, 'probeLight( $1, $2 )')
    .replace(/envMapIntensity/g, 'uProbeIntensity');
  if (/envMap\b|ENVMAP_MAX_LOD|roughnessToMip/.test(pars) || !pars.includes('probeLight( worldNormal, 1.0 )')) {
    throw new Error("three.js's environment lighting has changed; client/render/probes.ts must follow it.");
  }
  const marks = ['#include <envmap_common_pars_fragment>', '#include <envmap_physical_pars_fragment>', '#include <lights_physical_fragment>'];
  for (const m of marks) if (!source.includes(m)) throw new Error(`The material's shader has no ${m}.`);
  return '#define USE_ENVMAP\n#define ENVMAP_TYPE_PMREM\n' + source
    .replace(marks[0]!, chunk)
    .replace(marks[1]!, pars)
    .replace(marks[2]!, `probePick();\n${marks[2]}`);
}

export function probeVertex(source: string): string {
  const mark = '#include <project_vertex>';
  if (!source.includes(mark)) throw new Error(`The material's shader has no ${mark}.`);
  return source
    .replace('#include <common>', '#include <common>\nvarying vec3 vProbePos;')
    .replace(mark, `${mark}
      vec4 probeWorld = vec4( transformed, 1.0 );
      #ifdef USE_BATCHING
        probeWorld = batchingMatrix * probeWorld;
      #endif
      #ifdef USE_INSTANCING
        probeWorld = instanceMatrix * probeWorld;
      #endif
      vProbePos = ( modelMatrix * probeWorld ).xyz;`);
}

// ------------------------------------------------------------------ on the card

function makeAtlas(layout: AtlasLayout): THREE.WebGLRenderTarget {
  const t = new THREE.WebGLRenderTarget(layout.cell[0] * layout.columns, layout.cell[1] * layout.rows, {
    type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
  });
  t.scissorTest = true;
  return t;
}

let serial = 0;

/** The probes of one loaded map. */
export class Probes {
  readonly specs: readonly ProbeSpec[];
  private readonly layout: AtlasLayout;
  private readonly chunk: string;
  private readonly key: string;
  private front: THREE.WebGLRenderTarget;
  private back: THREE.WebGLRenderTarget;
  private readonly zones: THREE.Data3DTexture;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private readonly unfold: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCam = new THREE.Camera();

  /** `side` is the width of a probe's sharpest picture, in texels. */
  constructor(specs: readonly ProbeSpec[], bounds: Bounds, readonly side: number, readonly cover?: Cover) {
    this.specs = specs.slice(0, MAX_PROBES);
    this.layout = atlasLayout(side, this.specs.length);
    this.chunk = probeChunk(this.layout, this.specs.length, this.specs);
    this.key = `probes${serial++}:${this.specs.length}:${side}`;
    this.front = makeAtlas(this.layout);
    this.back = makeAtlas(this.layout);
    const grid = zoneGrid(this.specs, bounds, cover);
    this.zones = new THREE.Data3DTexture(grid.data, grid.size[0], grid.size[1], grid.size[2]);
    this.zones.format = THREE.RGFormat;
    this.zones.type = THREE.UnsignedByteType;
    this.zones.minFilter = this.zones.magFilter = THREE.NearestFilter;
    this.zones.unpackAlignment = 1;
    this.zones.needsUpdate = true;
    this.uniforms = {
      uProbeAtlas: { value: this.front.texture },
      uProbeZones: { value: this.zones },
      uZoneMin: { value: new THREE.Vector3(...grid.min) },
      uZoneInv: { value: new THREE.Vector3(1 / (grid.cell[0] * grid.size[0]), 1 / (grid.cell[1] * grid.size[1]), 1 / (grid.cell[2] * grid.size[2])) },
      uAtlasTexel: { value: new THREE.Vector2(1 / this.front.width, 1 / this.front.height) },
      uProbeIntensity: { value: 1 },
    };
    this.unfold = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tCube: { value: null }, uRect: { value: new THREE.Vector3() }, uLod: { value: 0 } },
      vertexShader: /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform samplerCube tCube;
        uniform vec3 uRect;
        uniform float uLod;
        void main() {
          // One texel of margin all round holds the picture's far side, so smooth sampling never runs off an edge.
          vec2 f = ((gl_FragCoord.xy - uRect.xy - 1.0) / (uRect.z - 2.0)) * 2.0 - 1.0;
          if (abs(f.x) > 1.0) f = vec2(sign(f.x) * (2.0 - abs(f.x)), -f.y);
          if (abs(f.y) > 1.0) f = vec2(-f.x, sign(f.y) * (2.0 - abs(f.y)));
          vec3 d = vec3(f.x, 1.0 - abs(f.x) - abs(f.y), f.y);
          float t = max(-d.y, 0.0);
          d.x += d.x >= 0.0 ? -t : t;
          d.z += d.z >= 0.0 ? -t : t;
          // Light too bright to store would turn a whole room white.
          gl_FragColor = vec4(min(textureLod(tCube, normalize(d), uLod).rgb, vec3(64.0)), 1.0);
        }`,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.unfold);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  get count(): number {
    return this.specs.length;
  }

  set intensity(v: number) {
    this.uniforms.uProbeIntensity!.value = v;
  }

  /** Makes a physically based material take its ambient light from the probes. Others are left alone. */
  patch(material: THREE.Material): void {
    const m = material as THREE.MeshStandardMaterial;
    if (!m.isMeshStandardMaterial || m.userData.probes === this.key) return;
    const before = m.userData.probes ? (m.userData.unprobed as typeof m.onBeforeCompile) : m.onBeforeCompile;
    const beforeKey = m.userData.probes ? (m.userData.unprobedKey as string) : Object.hasOwn(m, 'customProgramCacheKey') ? m.customProgramCacheKey() : '';
    m.userData.probes = this.key;
    m.userData.unprobed = before;
    m.userData.unprobedKey = beforeKey;
    m.onBeforeCompile = (shader, renderer) => {
      before.call(m, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = probeVertex(shader.vertexShader);
      shader.fragmentShader = probeFragment(shader.fragmentShader, this.chunk);
    };
    m.customProgramCacheKey = () => `${beforeKey}|${this.key}`;
    m.needsUpdate = true;
  }

  /** Patches every material under an object. */
  patchAll(root: THREE.Object3D): void {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of [mesh.material].flat()) if (m) this.patch(m);
    });
  }

  /**
   * Copies one probe's finished surroundings (a PMREM cube) into its cell of
   * the atlas being built.
   */
  store(gl: THREE.WebGLRenderer, index: number, cube: THREE.WebGLCubeRenderTarget): void {
    const maxLod = Math.max(1, (cube.texture.mipmaps?.length || Math.log2(cube.width) + 1) - 1);
    const cx = (index % this.layout.columns) * this.layout.cell[0], cy = Math.floor(index / this.layout.columns) * this.layout.cell[1];
    const u = this.unfold.uniforms;
    u.tCube!.value = cube.texture;
    for (const level of this.layout.levels) {
      (u.uRect!.value as THREE.Vector3).set(cx + level.x, cy + level.y, level.size);
      u.uLod!.value = level.blur * maxLod;
      this.back.viewport.set(cx + level.x, cy + level.y, level.size, level.size);
      this.back.scissor.copy(this.back.viewport);
      gl.setRenderTarget(this.back);
      gl.render(this.quadScene, this.quadCam);
    }
    gl.setRenderTarget(null);
  }

  /** Blacks out both atlases, so nothing is lit by whatever the card had in that memory. */
  begin(gl: THREE.WebGLRenderer): void {
    for (const t of [this.front, this.back]) {
      t.viewport.set(0, 0, t.width, t.height);
      t.scissor.copy(t.viewport);
      gl.setRenderTarget(t);
      gl.setClearColor(0x000000, 1);
      gl.clear(true, false, false);
    }
    gl.setRenderTarget(null);
  }

  /** Puts the atlas just built to use. */
  swap(): void {
    [this.front, this.back] = [this.back, this.front];
    this.uniforms.uProbeAtlas!.value = this.front.texture;
  }

  dispose(): void {
    this.front.dispose();
    this.back.dispose();
    this.zones.dispose();
    this.unfold.dispose();
    this.quad.geometry.dispose();
  }
}
