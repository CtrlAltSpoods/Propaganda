/**
 * Live fire for realistic maps: torches, candles and hearths. A map lists its
 * flames in the scene's extras as `flames: [{ pos, size }]`, `pos` being the
 * foot of the flame and `size` its height in metres. All of them are one draw
 * call: upright cards that turn to the camera, with the fire drawn by the shader.
 */
import * as THREE from 'three';
import type { Vec3 } from '../../shared/types.ts';

export interface FlameSpot { pos: Vec3; size: number }

const MAX_FLAMES = 512;

/** The flames a map's file asks for. Anything that is not one is left out. */
export function readFlames(list: unknown): FlameSpot[] {
  if (!Array.isArray(list)) return [];
  const out: FlameSpot[] = [];
  for (const e of list as { pos?: unknown; size?: unknown }[]) {
    const pos = e?.pos, size = Number(e?.size);
    if (!Array.isArray(pos) || pos.length !== 3 || !pos.every((n) => Number.isFinite(n)) || !(size > 0) || out.length >= MAX_FLAMES) continue;
    out.push({ pos: [...pos] as Vec3, size: Math.min(size, 3) });
  }
  return out;
}

/**
 * How bright a lamp burns at a moment, as a share of its full strength. Slow
 * swells with a little quick shiver, never a flash; `amount` is how deep it
 * dips, 0 to 1, and `phase` keeps two fires from burning in step.
 */
export function flicker(amount: number, time: number, phase: number): number {
  if (amount <= 0) return 1;
  const t = time + phase * 7.31;
  const wave = 0.5 * Math.sin(t * 2.3 + phase) + 0.3 * Math.sin(t * 5.7 + phase * 2.1) + 0.2 * Math.sin(t * 11.3 + phase * 3.7);
  return 1 - Math.min(1, amount) * (0.5 + 0.5 * wave);
}

export class Flames {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material: THREE.ShaderMaterial;

  constructor(spots: readonly FlameSpot[]) {
    const g = this.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = new Float32Array(spots.length * 4);
    spots.forEach((s, i) => at.set([...s.pos, s.size], i * 4));
    g.setAttribute('aFlame', new THREE.InstancedBufferAttribute(at, 4));
    g.instanceCount = spots.length;
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec4 aFlame;
        varying vec2 vAt;
        varying float vSeed, vSize;
        void main() {
          vSize = aFlame.w;
          vSeed = fract(sin(dot(aFlame.xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453) * 40.0;
          // The card is wider and taller than the fire, to hold its glow.
          vAt = vec2(position.x * 1.5, position.y * 2.6 - 0.8);
          vec3 right = vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]);
          right = normalize(right + vec3(1e-5, 0.0, 0.0));
          vec3 world = aFlame.xyz + right * vAt.x * aFlame.w + vec3(0.0, vAt.y * aFlame.w, 0.0);
          // A touch nearer the eye, so the torch's own head does not cut the fire off.
          vec4 seen = viewMatrix * vec4(world, 1.0);
          seen.xyz *= 1.0 - min(0.5, aFlame.w * 0.12 / max(0.2, -seen.z));
          gl_Position = projectionMatrix * seen;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vAt;
        varying float vSeed, vSize;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          // Small flames stand nearly still; big ones lick and tear.
          float wild = smoothstep(0.05, 0.4, vSize), pace = mix(1.1, 2.1, wild);
          float t = uTime * pace + vSeed;
          vec2 p = vAt;
          float up = clamp(p.y, 0.0, 1.2);
          p.x += (noise(vec2(vSeed, t * 0.9)) - 0.5) * 0.5 * up * mix(0.35, 1.0, wild);
          p.x += (noise(vec2(p.x * 2.5 + vSeed, p.y * 2.6 - t * 1.7)) - 0.5) * 0.55 * up * wild;
          float tall = mix(0.94, 0.8 + 0.3 * noise(vec2(vSeed + 9.0, t * 1.3)), wild);
          float y = p.y / tall;
          float wide = 0.62 * pow(clamp(y, 0.0, 1.0), 0.42) * pow(clamp(1.0 - y, 0.0, 1.0), 0.8) * mix(0.72, 0.8, wild);
          float body = y > 0.0 && y < 1.0 ? 1.0 - smoothstep(wide * 0.35, wide + 0.02, abs(p.x)) : 0.0;
          float tear = noise(vec2(p.x * 5.0 + vSeed, p.y * 4.5 - t * 2.4));
          body *= mix(1.0, smoothstep(-0.15, 0.55, tear + 0.75 - y), wild);
          vec3 tint = mix(vec3(1.0, 0.2, 0.025), vec3(1.0, 0.5, 0.11), smoothstep(0.1, 0.6, body));
          tint = mix(tint, vec3(1.0, 0.76, 0.36), smoothstep(0.55, 1.0, body) * (1.0 - 0.6 * y));
          float glow = exp(-dot(vAt - vec2(0.0, 0.4), vAt - vec2(0.0, 0.4)) * 3.6) * 0.055;
          // Dies away before the card's edge.
          glow *= smoothstep(1.5, 0.9, abs(vAt.x)) * smoothstep(-0.8, -0.3, vAt.y) * smoothstep(1.8, 1.2, vAt.y);
          gl_FragColor = vec4(tint * body * 3.2 + vec3(1.0, 0.42, 0.13) * glow, 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    // The cards are spread over the whole map.
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 5;
  }

  update(time: number): void {
    // Kept small, so the noise stays smooth after hours of play.
    this.material.uniforms.uTime!.value = time % 3600;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
