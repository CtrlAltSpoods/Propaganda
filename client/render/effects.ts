/** Short-lived visuals for game events: stamps, ink, paper and sound rings. */
import * as THREE from 'three';
import { LEAFLET_BLIND_MS, LEAFLET_RADIUS, MEGAPHONE_RADIUS } from '../../shared/constants.ts';
import { INK } from '../../shared/palette.ts';
import { getProp } from '../../shared/props/catalog.ts';
import type { GameEvent } from '../../shared/protocol.ts';
import type { Vec3 } from '../../shared/types.ts';
import type { Cast } from './characters.ts';
import { toonGradient, type Materials } from './look.ts';
import { POSTER_FONT } from './posters.ts';
import type { World } from './world.ts';

const MAX_CHUNKS = 420;
const MAX_PAPERS = 520;
const MAX_DECALS = 40;

interface Bit {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  size: number;
  life: number;
  span: number;
  gravity: number;
  floor: number;
  seed: number;
}

/** A fixed pool of instanced bits; the oldest is reused when it is full. */
class Bits {
  readonly mesh: THREE.InstancedMesh;
  private readonly items: (Bit | null)[];
  private next = 0;
  private readonly dummy = new THREE.Object3D();

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, max: number, private readonly paper: boolean) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = !paper;
    this.items = new Array<Bit | null>(max).fill(null);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) {
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, new THREE.Color('#ffffff'));
    }
  }

  add(pos: THREE.Vector3, vel: THREE.Vector3, color: THREE.ColorRepresentation, size: number, span: number, gravity: number, floor: number): void {
    const i = this.next;
    this.next = (this.next + 1) % this.items.length;
    this.items[i] = {
      pos: pos.clone(), vel: vel.clone(), size, life: span, span, gravity, floor, seed: Math.random() * 100,
      rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(this.paper ? 9 : 14),
    };
    this.mesh.setColorAt(i, tmpColor.set(color));
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number): void {
    const d = this.dummy;
    let any = false;
    this.items.forEach((b, i) => {
      if (!b) return;
      any = true;
      b.life -= dt;
      if (b.life <= 0) {
        this.items[i] = null;
        d.scale.setScalar(0);
        d.updateMatrix();
        this.mesh.setMatrixAt(i, d.matrix);
        return;
      }
      b.vel.y -= b.gravity * dt;
      if (this.paper) {
        // Paper soon stops rising, then drifts down while it sways.
        const drag = Math.exp(-dt * 2.2);
        b.vel.x *= drag;
        b.vel.z *= drag;
        b.vel.y = Math.max(b.vel.y * Math.exp(-dt * 1.2), -1.3);
        const t = b.span - b.life + b.seed;
        b.pos.x += Math.sin(t * 2.3) * 0.6 * dt;
        b.pos.z += Math.cos(t * 1.9) * 0.6 * dt;
      }
      b.pos.addScaledVector(b.vel, dt);
      let still = false;
      if (b.pos.y < b.floor) {
        b.pos.y = b.floor;
        if (this.paper) {
          still = true;
          b.vel.set(0, 0, 0);
          b.rot.set(-Math.PI / 2, 0, b.rot.z);
        } else {
          b.vel.y *= -0.35;
          b.vel.x *= 0.6;
          b.vel.z *= 0.6;
          b.spin.multiplyScalar(0.6);
        }
      }
      if (!still) {
        b.rot.x += b.spin.x * dt;
        b.rot.y += b.spin.y * dt;
        b.rot.z += b.spin.z * dt;
      }
      d.position.copy(b.pos);
      d.rotation.copy(b.rot);
      d.scale.setScalar(b.size * Math.min(1, (b.life / b.span) * 3.5));
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    });
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const tmpColor = new THREE.Color();

/** What flies off things in a realistic map: plaster dust, splinters and ink, not toy blocks. */
const DUST = ['#d9d1c2', '#b3a894', '#8d8373'];
const SPLINTERS = ['#6b4a2e', '#3d2716', '#a88660', '#cfc6b4'];
const INKS = ['#7a1512', '#4d0c0e', '#a3261d'];

let puffTexture: THREE.Texture | null = null;
/** A soft round cloud, for a puff of dust. */
function puff(): THREE.Texture {
  if (!puffTexture) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,0.75)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.3)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    puffTexture = new THREE.CanvasTexture(c);
  }
  return puffTexture;
}
const stampTextures = new Map<string, THREE.Texture>();

/** A rubber-stamp impression: boxed word, worn where the ink missed. */
function stampTexture(word: string, color: string): THREE.Texture {
  const key = `${word}:${color}`;
  let tex = stampTextures.get(key);
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.strokeStyle = g.fillStyle = color;
  if (word === 'X') {
    c.width = c.height = 128;
    g.strokeStyle = color;
    g.lineWidth = 12;
    g.beginPath();
    g.arc(64, 64, 50, 0, Math.PI * 2);
    g.stroke();
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(42, 42); g.lineTo(86, 86);
    g.moveTo(86, 42); g.lineTo(42, 86);
    g.stroke();
  } else {
    g.lineWidth = 10;
    g.beginPath();
    g.roundRect(8, 8, 368, 144, 14);
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(22, 22, 340, 116, 8);
    g.stroke();
    g.font = `900 100px ${POSTER_FONT}`;
    const size = Math.min(96, (100 * 310) / g.measureText(word).width);
    g.font = `900 ${size}px ${POSTER_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(word, 192, 84);
  }
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 220; i++) {
    g.globalAlpha = 0.3 + Math.random() * 0.7;
    g.fillRect(Math.random() * c.width, Math.random() * c.height, 1 + Math.random() * 5, 1 + Math.random() * 3);
  }
  tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.aspect = c.width / c.height;
  stampTextures.set(key, tex);
  return tex;
}

function textTexture(text: string, color: string): THREE.Texture {
  const key = `#${text}:${color}`;
  let tex = stampTextures.get(key);
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 80;
  const g = c.getContext('2d')!;
  g.font = `900 64px ${POSTER_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 10;
  g.lineJoin = 'round';
  g.strokeStyle = INK.black;
  g.strokeText(text, 80, 42);
  g.fillStyle = color;
  g.fillText(text, 80, 42);
  tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.aspect = 2;
  stampTextures.set(key, tex);
  return tex;
}

interface Timed {
  object: THREE.Object3D;
  material: THREE.Material & { opacity: number };
  age: number;
  span: number;
  tick(t: number, self: Timed): void;
}

export class Effects {
  readonly group = new THREE.Group();
  private readonly chunks: Bits;
  private readonly papers: Bits;
  private readonly timed: Timed[] = [];
  private readonly decals: Timed[] = [];
  private readonly ringGeo = new THREE.RingGeometry(0.93, 1, 40).rotateX(-Math.PI / 2);
  /** For wide rings, which would otherwise be a metre thick. */
  private readonly thinGeo = new THREE.RingGeometry(0.985, 1, 64).rotateX(-Math.PI / 2);
  private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly planeGeo = new THREE.PlaneGeometry(1, 1);
  private readonly bitMats: THREE.Material[];
  private readonly shardGeo: THREE.BufferGeometry | null;

  /** `real` is a realistic map: its bits are splinters and dust, and hits raise a puff. */
  constructor(private readonly world: World, private readonly cast: Cast, mats: Materials, private readonly real = false) {
    const solid = (side: THREE.Side): THREE.Material => mats.style === 'poster'
      ? new THREE.MeshToonMaterial({ gradientMap: toonGradient(), side })
      : new THREE.MeshStandardMaterial({ roughness: 0.85, side });
    this.bitMats = [solid(THREE.FrontSide), solid(THREE.DoubleSide)];
    // A thin, uneven sliver in place of the cube.
    this.shardGeo = real ? new THREE.TetrahedronGeometry(0.8).scale(1, 0.3, 0.55) : null;
    this.chunks = new Bits(this.shardGeo ?? this.boxGeo, this.bitMats[0]!, MAX_CHUNKS, false);
    this.papers = new Bits(new THREE.PlaneGeometry(0.7, 1), this.bitMats[1]!, MAX_PAPERS, true);
    this.group.add(this.chunks.mesh, this.papers.mesh);
  }

  private burst(at: THREE.Vector3, colors: readonly string[], n: number, speed: number, size: number, floor: number, up = 1): void {
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.set(Math.random() - 0.5, Math.random() * 0.9 * up + 0.15, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.45 + Math.random() * 0.75));
      this.chunks.add(at, v, colors[i % colors.length]!, size * (0.5 + Math.random()), 0.7 + Math.random() * 0.8, 16, floor);
    }
  }

  /** Dust knocked loose: swells, drifts up a little and thins out. */
  private dust(at: THREE.Vector3, color: string, size: number, span = 0.55): void {
    const mat = new THREE.SpriteMaterial({ map: puff(), color, transparent: true, depthWrite: false, rotation: Math.random() * 6 });
    const s = new THREE.Sprite(mat);
    s.position.copy(at);
    this.add(s, mat, span, (t) => {
      const e = 1 - (1 - t) ** 2;
      s.scale.setScalar(size * (0.35 + e));
      s.position.y = at.y + e * size * 0.25;
      mat.opacity = 0.55 * (1 - t);
    });
  }

  private flutter(at: THREE.Vector3, colors: readonly string[], n: number, spread: number, speed: number, span: number, floor: number): void {
    const p = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.set(Math.random() - 0.5, Math.random() * 0.8 + 0.3, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random()));
      p.copy(at).addScaledVector(v, (spread / Math.max(speed, 0.01)) * Math.random());
      this.papers.add(p, v, colors[i % colors.length]!, 0.2 + Math.random() * 0.12, span * (0.7 + Math.random() * 0.5), 3, floor);
    }
  }

  private add(object: THREE.Object3D, material: Timed['material'], span: number, tick: Timed['tick'], delay = 0): Timed {
    const t: Timed = { object, material, age: -delay, span, tick };
    object.visible = delay <= 0;
    this.group.add(object);
    this.timed.push(t);
    return t;
  }

  private ring(at: THREE.Vector3, from: number, to: number, color: string, span: number, delay = 0, rise = 0): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(to > 4 ? this.thinGeo : this.ringGeo, mat);
    mesh.position.copy(at);
    this.add(mesh, mat, span, (t) => {
      const e = 1 - (1 - t) ** 3;
      mesh.scale.setScalar(from + (to - from) * e);
      mesh.position.y = at.y + rise * e;
      mat.opacity = 1 - t * t;
    }, delay);
  }

  /** A word that thumps into view above something, then fades. */
  private word(at: THREE.Vector3, text: string, color: string, width: number): void {
    const tex = stampTexture(text, color);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, rotation: (Math.random() - 0.5) * 0.5 });
    const s = new THREE.Sprite(mat);
    s.position.copy(at);
    const aspect = tex.userData.aspect as number;
    this.add(s, mat, 1.8, (t) => {
      const pop = t < 0.12 ? 2.2 - (t / 0.12) * 1.2 : 1;
      s.scale.set(width * pop, (width / aspect) * pop, 1);
      mat.opacity = t < 0.12 ? t / 0.12 : 1 - Math.max(0, (t - 0.6) / 0.4);
    });
  }

  private floatText(at: THREE.Vector3, text: string, color: string): void {
    const mat = new THREE.SpriteMaterial({ map: textTexture(text, color), transparent: true, depthWrite: false, depthTest: false });
    const s = new THREE.Sprite(mat);
    s.scale.set(0.9, 0.45, 1);
    this.add(s, mat, 0.9, (t) => {
      s.position.set(at.x, at.y + t * 0.8, at.z);
      mat.opacity = 1 - t * t;
    });
  }

  private tracer(a: THREE.Vector3, b: THREE.Vector3): void {
    const mat = new THREE.MeshBasicMaterial({ color: INK.red, transparent: true, depthWrite: false });
    const mesh = new THREE.Mesh(this.boxGeo, mat);
    const len = a.distanceTo(b);
    const head = new THREE.Vector3();
    this.add(mesh, mat, 0.11, (t) => {
      // The streak's tail chases its head to the target.
      head.lerpVectors(a, b, Math.min(1, t * 1.6 + 0.25));
      const tail = Math.max(0, t * 1.6 - 0.15);
      const from = a.clone().lerp(b, Math.min(1, tail));
      mesh.position.lerpVectors(from, head, 0.5);
      mesh.lookAt(head);
      mesh.scale.set(0.035, 0.035, Math.max(0.01, from.distanceTo(head)));
      mat.opacity = len > 0.5 ? 0.9 : 0;
    });
  }

  /** Presses a stamp mark onto the surface a shot ended on. */
  private decal(from: Vec3, to: Vec3, word: string, color: string, width: number): void {
    const hit = this.world.raycast(from, to);
    if (!hit) return;
    const tex = stampTexture(word, color);
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    const mesh = new THREE.Mesh(this.planeGeo, mat);
    mesh.position.copy(hit.point).addScaledVector(hit.normal, 0.012);
    mesh.lookAt(mesh.position.clone().add(hit.normal));
    mesh.rotateZ((Math.random() - 0.5) * 0.9);
    mesh.scale.set(width, width / (tex.userData.aspect as number), 1);
    const t = this.add(mesh, mat, 12, (k) => { mat.opacity = Math.min(1, (1 - k) * 8) * 0.92; });
    this.decals.push(t);
    if (this.decals.length > MAX_DECALS) this.decals.shift()!.age = Infinity;
  }

  event(e: GameEvent, selfId: string, muzzle: THREE.Vector3 | null): void {
    const at = new THREE.Vector3();
    switch (e.e) {
      case 'shot': {
        const to = at.set(...e.to);
        const from = e.by === selfId && muzzle ? muzzle.clone() : new THREE.Vector3(...e.from);
        this.tracer(from, to.clone());
        if (e.hit === 'world') {
          this.decal(e.from, e.to, 'X', INK.darkRed, 0.26);
          if (this.real) {
            this.burst(to, DUST, 5, 1.8, 0.03, to.y - 2);
            this.dust(to, DUST[0]!, 0.45);
          } else this.burst(to, [INK.cream, INK.grey], 4, 2.2, 0.05, to.y - 2);
        } else if (e.hit === 'prop') {
          this.decal(e.from, e.to, 'INNOCENT', INK.navy, 0.5);
          if (this.real) {
            this.burst(to, SPLINTERS, 6, 2.2, 0.035, to.y - 2);
            this.dust(to, DUST[1]!, 0.4);
          } else this.burst(to, [INK.cream, INK.navy], 6, 2.6, 0.06, to.y - 2);
        } else if (e.hit === 'player') {
          if (this.real) {
            this.burst(to, INKS, 10, 3, 0.03, to.y - 1.5);
            this.dust(to, INKS[2]!, 0.5, 0.4);
          } else this.burst(to, [INK.red, INK.darkRed, INK.cream], 12, 4, 0.08, to.y - 1.5);
        } else if (e.hit === 'decoy') {
          if (this.real) {
            this.burst(to, SPLINTERS, 6, 2.6, 0.04, to.y - 1.5);
            this.dust(to, DUST[1]!, 0.45);
          } else this.burst(to, [INK.tan, INK.brown], 6, 3, 0.07, to.y - 1.5);
        }
        break;
      }
      case 'damage': {
        const p = this.cast.position(e.victim);
        if (p && e.victim !== selfId) {
          this.floatText(at.copy(p).setY(p.y + this.cast.height(e.victim) + 0.25), `-${Math.round(e.amount)}`, INK.mustard);
        }
        break;
      }
      case 'caught': {
        at.set(...e.pos);
        const def = getProp(this.world.map, e.prop);
        const h = def?.size[1] ?? 1.75;
        const colors = def?.parts.length ? [...new Set(def.parts.map((p) => p.color))] : [INK.cream, INK.olive, INK.red];
        const mid = at.clone().setY(at.y + h * 0.5);
        if (this.real) {
          this.burst(mid, SPLINTERS, 24, 4.5, 0.07, at.y);
          this.dust(mid, DUST[0]!, Math.max(1.2, h * 1.4), 0.8);
        } else this.burst(mid, colors, 28, 5.5, 0.16, at.y);
        this.flutter(mid, [INK.cream, INK.paper, INK.red], 16, 0.4, 3.5, 2.6, at.y + 0.01);
        this.ring(at.clone().setY(at.y + 0.05), 0.3, 2.6, INK.red, 0.6);
        this.word(at.clone().setY(at.y + h + 0.6), 'CAUGHT!', INK.red, 1.7);
        break;
      }
      case 'hunterDown': {
        at.set(...e.pos);
        const mid = at.clone().setY(at.y + 1);
        if (this.real) {
          this.flutter(mid, ['#e6dfcf', '#d9d1c2'], 14, 0.4, 3, 2.4, at.y + 0.01);
          this.dust(mid, DUST[0]!, 1.8, 0.8);
        } else this.burst(mid, [INK.navy, INK.navy, INK.red, INK.mustard, INK.charcoal], 24, 5, 0.15, at.y);
        this.ring(at.clone().setY(at.y + 0.05), 0.3, 2.2, INK.navy, 0.6);
        this.word(at.clone().setY(at.y + 2.3), 'DISMISSED', INK.navy, 1.9);
        break;
      }
      case 'taunt': {
        at.set(...e.pos);
        const col = e.forced ? INK.red : INK.mustard;
        for (let i = 0; i < 3; i++) this.ring(at.clone().setY(at.y + 0.3), 0.2, 1.5 + i * 0.5, col, 0.8, i * 0.14, 1.1);
        const v = new THREE.Vector3();
        for (let i = 0; i < 6; i++) {
          v.set((Math.random() - 0.5) * 1.6, 1.4 + Math.random() * 1.2, (Math.random() - 0.5) * 1.6);
          this.chunks.add(at.clone().setY(at.y + 0.6), v, i % 2 ? col : INK.cream, 0.07, 1 + Math.random() * 0.4, -1.5, at.y);
        }
        break;
      }
      case 'disguise': {
        at.set(...e.pos);
        this.flutter(at.clone().setY(at.y + 0.5), [INK.cream, INK.paper], 8, 0.3, 2.2, 1.2, at.y + 0.01);
        this.ring(at.clone().setY(at.y + 0.05), 0.2, 1.2, INK.cream, 0.4);
        break;
      }
      case 'decoyBroken': {
        at.set(...e.pos);
        if (this.real) {
          this.burst(at.clone().setY(at.y + 0.5), SPLINTERS, 20, 4, 0.07, at.y);
          this.dust(at.clone().setY(at.y + 0.5), DUST[1]!, 1.3, 0.7);
        } else this.burst(at.clone().setY(at.y + 0.5), [INK.tan, INK.brown, INK.paper], 20, 4.5, 0.14, at.y);
        this.word(at.clone().setY(at.y + 1.6), 'DECOY!', INK.orange, 1.5);
        break;
      }
      case 'leaflets': {
        at.set(...e.pos);
        const span = LEAFLET_BLIND_MS / 1000 + 1.5;
        this.flutter(at.clone().setY(at.y + 1.6), [INK.cream, INK.paper, INK.cream, INK.red, INK.mustard], 150, LEAFLET_RADIUS * 0.75, 7, span, at.y + 0.01);
        this.ring(at.clone().setY(at.y + 0.05), 0.5, LEAFLET_RADIUS, INK.cream, 0.7);
        break;
      }
      case 'megaphone': {
        at.set(...e.pos);
        for (let i = 0; i < 3; i++) this.ring(at.clone().setY(at.y + 0.1 + i * 0.5), 0.5, MEGAPHONE_RADIUS, INK.red, 0.9, i * 0.12);
        break;
      }
    }
  }

  update(dt: number): void {
    this.chunks.update(dt);
    this.papers.update(dt);
    for (let i = this.timed.length - 1; i >= 0; i--) {
      const t = this.timed[i]!;
      t.age += dt;
      if (t.age < 0) continue;
      if (t.age >= t.span) {
        t.object.removeFromParent();
        t.material.dispose();
        this.timed.splice(i, 1);
        const d = this.decals.indexOf(t);
        if (d >= 0) this.decals.splice(d, 1);
        continue;
      }
      t.object.visible = true;
      t.tick(t.age / t.span, t);
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const t of this.timed) t.material.dispose();
    this.bitMats.forEach((m) => m.dispose());
    this.chunks.mesh.dispose();
    this.papers.mesh.dispose();
    this.ringGeo.dispose();
    this.thinGeo.dispose();
    this.boxGeo.dispose();
    this.planeGeo.dispose();
    this.shardGeo?.dispose();
  }
}
