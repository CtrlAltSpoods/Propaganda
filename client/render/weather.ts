/**
 * Rain or snow for maps that ask for it: `weather` in the scene's extras of a
 * map file. One draw call of small flat streaks in a box that follows the
 * camera. Nothing falls where the map's solid shapes form a roof overhead, and
 * raindrops splash on whatever they land on.
 */
import * as THREE from 'three';
import type { MapLook, Vec3, Weather } from '../../shared/types.ts';
import type { Quality } from '../contracts.ts';

/** How high the highest roof stands over each spot of the map, seen from above. */
export interface Cover {
  /** Rows along z of columns along x; -Infinity where the sky is open all the way down. */
  heights: Float32Array;
  nx: number;
  nz: number;
  min: [number, number];
  cell: number;
}

/** Faces steeper than this are walls, which shelter nothing. */
const WALL = 0.3;

/**
 * Looks down on the map's solid triangles (9 numbers each) and notes the
 * highest one over every cell. `side` is the most cells along the longer way.
 */
export function coverOf(triangles: Float32Array, bounds: { min: Vec3; max: Vec3 }, side = 256): Cover {
  const w = Math.max(1, bounds.max[0] - bounds.min[0]), d = Math.max(1, bounds.max[2] - bounds.min[2]);
  const cell = Math.max(w, d) / side;
  const nx = Math.max(1, Math.ceil(w / cell)), nz = Math.max(1, Math.ceil(d / cell));
  const heights = new Float32Array(nx * nz).fill(-Infinity);
  const x0 = bounds.min[0], z0 = bounds.min[2];
  // A cell counts as under a triangle whose edge passes within this of its middle.
  const reach = cell * 0.71;
  for (let t = 0; t + 8 < triangles.length; t += 9) {
    const ax = triangles[t]!, ay = triangles[t + 1]!, az = triangles[t + 2]!;
    const bx = triangles[t + 3]!, by = triangles[t + 4]!, bz = triangles[t + 5]!;
    const cx = triangles[t + 6]!, cy = triangles[t + 7]!, cz = triangles[t + 8]!;
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const ny = uz * vx - ux * vz;
    const len = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx);
    if (!(len > 0) || Math.abs(ny) < WALL * len) continue;
    const top = Math.max(ay, by, cy), bottom = Math.min(ay, by, cy);
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / cell));
    const k0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / cell)), k1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / cell));
    // Seen from above, each edge as a line: how far inside it a point lies.
    const edge = (px: number, pz: number, qx: number, qz: number) => {
      const l = Math.hypot(qx - px, qz - pz) || 1, s = ny > 0 ? -1 : 1;
      return { a: (s * (qz - pz)) / l, b: (-s * (qx - px)) / l, c: (s * (-(qz - pz) * px + (qx - px) * pz)) / l };
    };
    const e = [edge(ax, az, bx, bz), edge(bx, bz, cx, cz), edge(cx, cz, ax, az)];
    for (let k = k0; k <= k1; k++) {
      const z = z0 + (k + 0.5) * cell;
      for (let i = i0; i <= i1; i++) {
        const x = x0 + (i + 0.5) * cell;
        if (e.some((l) => l.a * x + l.b * z + l.c > reach)) continue;
        // The triangle's own height over the middle of the cell.
        const y = Math.min(top, Math.max(bottom, ay - ((uy * vz - uz * vy) * (x - ax) + (ux * vy - uy * vx) * (z - az)) / ny));
        const at = k * nx + i;
        if (y > heights[at]!) heights[at] = y;
      }
    }
  }
  return { heights, nx, nz, min: [x0, z0], cell };
}

/** The roof over a spot, or -Infinity under open sky and off the map. */
export function coverAt(c: Cover, x: number, z: number): number {
  const i = Math.floor((x - c.min[0]) / c.cell), k = Math.floor((z - c.min[1]) / c.cell);
  return i < 0 || k < 0 || i >= c.nx || k >= c.nz ? -Infinity : c.heights[k * c.nx + i]!;
}

/** The most streaks or flakes in the air at once, at `amount` 1. */
export const MOST: Record<Quality, number> = { low: 1400, medium: 4000, high: 8000 };
/** The box round the camera that they fall in, metres. */
const BOX: Record<Weather['kind'], Record<Quality, Vec3>> = {
  rain: { low: [12, 10, 12], medium: [16, 12, 16], high: [20, 14, 20] },
  // Flakes are too small to see far off, so they are kept close, where they fill the view.
  snow: { low: [9, 7, 9], medium: [11, 8, 11], high: [13, 9, 13] },
};
/** Of the rain, this share is splashes where drops land. */
const SPLASHES = 0.16;
/** Lamps that light what falls near them. */
const LAMPS = 4;

/** How fast it falls, metres per second. */
export const FALL: Record<Weather['kind'], number> = { rain: 10, snow: 1.1 };

/** How many are drawn. Flakes are small and slow, so it takes more of them to fill the air. */
export function fallingCount(weather: Weather, quality: Quality): number {
  return Math.round(MOST[quality] * (weather.kind === 'snow' ? 2.5 : 1) * Math.min(1, Math.max(0, weather.amount)));
}

/** Wind from this speed on tears the snow into drifting veils, metres per second. */
const VEIL_WIND = 6;
/** Of the snow in such a wind, this share is veils: wide and faint, they come and go across the view. */
const VEILS = 0.016;

/**
 * The sky as it looks through the weather: the thicker the fall, the more it
 * takes the colour of the mist, until a blizzard leaves no sky at all.
 */
export function veiledSky(look: MapLook, weather: Weather | undefined): MapLook {
  if (!weather) return look;
  const t = (weather.kind === 'snow' ? 0.9 : 0.5) * Math.min(1, Math.max(0, weather.amount));
  const mix = (c: string) => `#${new THREE.Color(c).lerp(new THREE.Color(look.fog), t).getHexString()}`;
  return { ...look, skyTop: mix(look.skyTop), skyHorizon: mix(look.skyHorizon) };
}

/** The wind at a moment: it gusts, so nothing falls in ruled lines. */
export function gust(wind: readonly [number, number] | undefined, time: number): [number, number] {
  if (!wind) return [0, 0];
  const g = 1 + 0.22 * Math.sin(time * 0.61) + 0.13 * Math.sin(time * 1.73 + 1);
  return [wind[0] * g, wind[1] * g];
}

/** The height of the roof over a spot, for both halves of the shader. */
const COVER = /* glsl */ `
uniform sampler2D uCover;
uniform vec4 uCoverRect;
float cover(vec2 xz) {
  vec2 uv = (xz - uCoverRect.xy) * uCoverRect.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return -1.0e5;
  return texture2D(uCover, uv).r;
}
`;
const VERTEX = /* glsl */ `
uniform vec3 uEye;
uniform vec3 uBox;
uniform vec3 uDrift;
uniform vec3 uVel;
uniform float uTime;
uniform float uSize;
uniform float uShutter;
uniform float uSway;
uniform float uSplash;
uniform float uVeil;
uniform float uPixel;
uniform vec2 uFog;
uniform vec3 uBase;
uniform vec4 uLampPos[${LAMPS}];
uniform vec3 uLampColor[${LAMPS}];
attribute vec4 seed;
varying vec2 vUv;
varying vec4 vColor;
varying float vSplash;
varying float vVeil;
varying vec3 vVeilAt;
${COVER}
void main() {
  vUv = position.xy;
  vVeilAt = vec3(0.0);
  bool splash = seed.w < uSplash;
  vSplash = splash ? 1.0 : 0.0;
  vVeil = 0.0;
  vec3 world;
  float alpha = 1.0;
  vec3 middle = uEye + vec3(0.0, uBox.y * 0.2, 0.0);
  if (splash) {
    // Each lands in a new place every time round, and stays there while it spreads.
    float clock = uTime * 2.6 + seed.w * 971.0;
    float life = fract(clock);
    vec2 r = fract(seed.xz + floor(clock) * vec2(0.618, 0.414));
    vec2 size = uBox.xz * 0.75;
    vec2 xz = uEye.xz + mod(r * size - uEye.xz + size * 0.5, size) - size * 0.5;
    float y = cover(xz);
    float radius = 0.03 + 0.11 * life;
    world = vec3(xz.x + position.x * radius, y + 0.025, xz.y + position.y * radius);
    alpha = 1.6 * (1.0 - life) * step(-1.0e4, y) * (1.0 - smoothstep(0.7, 1.0, length(xz - uEye.xz) / (size.x * 0.5)));
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  } else {
    world = middle + mod(seed.xyz * uBox + uDrift - middle + uBox * 0.5, uBox) - uBox * 0.5;
    bool veil = seed.w > 1.0 - uVeil;
    if (!veil) world.xz += uSway * vec2(sin(uTime * 1.3 + seed.w * 40.0), cos(uTime * 1.1 + seed.w * 23.0));
    if (world.y < cover(world.xz)) alpha = 0.0;
    vec4 at = viewMatrix * vec4(world, 1.0);
    float far = length(at.xyz);
    vec2 blown = (viewMatrix * vec4(uVel, 0.0)).xy;
    float width;
    vec2 along;
    if (veil) {
      // A veil: a faint cloud of blown snow some metres long, lying along the wind.
      width = 2.2 + 1.6 * seed.x;
      along = normalize(blown + vec2(0.0, 1.0e-4)) * width * 2.4;
      alpha *= 0.2 * smoothstep(1.2, 4.0, far);
      vVeil = 1.0;
    } else {
      // No two flakes or drops the same size.
      float size = uSize * (0.6 + seed.w);
      // Never thinner than a pixel and a bit: fainter instead, so far ones do not twinkle.
      width = max(size, uPixel * -at.z);
      alpha *= size / width;
      along = blown * uShutter;
      // Flakes tumble in the gusts, each its own way; drops fall true.
      float turn = uSway * (3.0 * (seed.y - 0.5) + 1.5 * sin(uTime * 2.3 + seed.w * 50.0));
      along = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * along;
      if (length(along) < width) along = vec2(0.0, width);
      alpha *= smoothstep(0.3, 1.3, far);
      vVeil = 0.0;
    }
    vec2 across = normalize(vec2(along.y, -along.x)) * width;
    vec2 corner = along * position.y * 0.5 + across * position.x * 0.5;
    at.xy += corner;
    vVeilAt = world + vec3(corner, 0.0) * mat3(viewMatrix);
    alpha *= 1.0 - smoothstep(0.8, 1.0, far / (uBox.x * 0.5));
    gl_Position = projectionMatrix * at;
  }
  vec3 light = uBase;
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 to = uLampPos[i].xyz - world;
    float d2 = dot(to, to);
    // Nothing beyond the lamp's reach, as on the walls round it.
    float reach = clamp(1.0 - d2 * uLampPos[i].w, 0.0, 1.0);
    light += uLampColor[i] * reach * reach / max(d2, 0.5);
  }
  alpha *= 1.0 - smoothstep(uFog.x, uFog.y, -(viewMatrix * vec4(world, 1.0)).z);
  vColor = vec4(light, alpha);
  if (alpha <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform float uOpacity;
uniform float uRound;
varying vec2 vUv;
varying vec4 vColor;
varying float vSplash;
varying float vVeil;
varying vec3 vVeilAt;
${COVER}
void main() {
  // A veil is metres wide, and would reach through a wall or a roof into the room behind it.
  if (vVeil > 0.5 && vVeilAt.y < cover(vVeilAt.xz)) discard;
  float d = length(vUv);
  // A streak is brightest down its middle; a flake is a soft dot; a splash is a ring.
  float streak = (1.0 - abs(vUv.x)) * (1.0 - vUv.y * vUv.y);
  float dot_ = 1.0 - smoothstep(0.15, 1.0, d);
  float ring = smoothstep(0.55, 0.8, d) * (1.0 - smoothstep(0.85, 1.0, d));
  float cloud = 1.0 - smoothstep(0.0, 1.0, d);
  float shape = mix(mix(mix(streak, dot_, uRound), ring, vSplash), cloud, vVeil);
  gl_FragColor = vec4(vColor.rgb, vColor.a * shape * uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** For the test stage: with `roofs` off it falls indoors too, where the lamps are. */
export const weatherSwitch = { roofs: true };

/** What is falling on a map. Add `mesh` to the scene; show it only for the player's own view. */
export class Falling {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly cover: THREE.DataTexture;
  private readonly drift = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private quality: Quality | null = null;

  constructor(readonly weather: Weather, cover: Cover, look: MapLook) {
    const c = weatherSwitch.roofs ? cover : coverOf(new Float32Array(0), { min: [0, 0, 0], max: [1, 1, 1] });
    // Where nothing is overhead, a number lower than any floor: not every phone keeps an infinity in a texture.
    const data = c.heights.map((h) => (Number.isFinite(h) ? h : -1e5));
    this.cover = new THREE.DataTexture(data, c.nx, c.nz, THREE.RedFormat, THREE.FloatType);
    this.cover.needsUpdate = true;

    const rain = weather.kind === 'rain';
    // What falls is seen by the light of the sky, which the mist has the colour of.
    const base = new THREE.Color(look.fog).multiplyScalar(rain ? 0.9 : 1.15);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        uEye: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(1, 1, 1) }, uDrift: { value: this.drift },
        uVel: { value: new THREE.Vector3(0, -1, 0) }, uTime: { value: 0 },
        uSize: { value: rain ? 0.014 : 0.026 }, uShutter: { value: rain ? 0.05 : 0.0065 }, uSway: { value: rain ? 0 : 0.18 },
        uSplash: { value: rain ? SPLASHES : 0 },
        uVeil: { value: !rain && Math.hypot(...(weather.wind ?? [0, 0])) >= VEIL_WIND ? VEILS : 0 }, uPixel: { value: 0.002 }, uFog: { value: new THREE.Vector2(look.fogNear, look.fogFar) },
        uCover: { value: this.cover },
        uCoverRect: { value: new THREE.Vector4(c.min[0], c.min[1], 1 / (c.nx * c.cell), 1 / (c.nz * c.cell)) },
        uBase: { value: base },
        uLampPos: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) },
        uLampColor: { value: Array.from({ length: LAMPS }, () => new THREE.Color(0)) },
        uOpacity: { value: rain ? 0.5 : 0.9 }, uRound: { value: rain ? 0 : 1 },
      },
    });
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    // After window glass, which it may be seen through.
    this.mesh.renderOrder = 5;
    this.mesh.matrixAutoUpdate = false;
  }

  setQuality(quality: Quality): void {
    if (quality === this.quality) return;
    this.quality = quality;
    const n = fallingCount(this.weather, quality);
    // The same few numbers every time, so a picture can be taken twice.
    let s = 12345;
    const next = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const seeds = new Float32Array(n * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = next();
    this.geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
    this.geometry.instanceCount = n;
    (this.material.uniforms.uBox!.value as THREE.Vector3).set(...BOX[this.weather.kind][quality]);
    this.drift.set(0, 0, 0);
  }

  /** `height` is the picture's height in pixels; `lamps` are the lights that shine now. */
  update(dt: number, time: number, camera: THREE.PerspectiveCamera, height: number, lamps: readonly THREE.PointLight[]): void {
    const u = this.material.uniforms;
    const box = u.uBox!.value as THREE.Vector3;
    const [wx, wz] = gust(this.weather.wind, time);
    const vel = (u.uVel!.value as THREE.Vector3).set(wx, -FALL[this.weather.kind], wz);
    // Kept inside the box, so the numbers stay small however long the round lasts.
    this.drift.addScaledVector(vel, dt);
    this.drift.set(((this.drift.x % box.x) + box.x) % box.x, ((this.drift.y % box.y) + box.y) % box.y, ((this.drift.z % box.z) + box.z) % box.z);
    u.uTime!.value = time % 3600;
    (u.uEye!.value as THREE.Vector3).copy(camera.position);
    u.uPixel!.value = (2.6 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, height);
    const pos = u.uLampPos!.value as THREE.Vector4[], color = u.uLampColor!.value as THREE.Color[];
    const at = this.at;
    const scatter = this.weather.kind === 'rain' ? 0.05 : 0.09;
    for (let i = 0; i < LAMPS; i++) {
      const l = lamps[i];
      if (l && l.visible && l.intensity > 0) {
        l.getWorldPosition(at);
        pos[i]!.set(at.x, at.y, at.z, l.distance > 0 ? 1 / (l.distance * l.distance) : 0);
        color[i]!.copy(l.color).multiplyScalar(l.intensity * scatter);
      } else color[i]!.setScalar(0);
    }
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.cover.dispose();
  }
}
