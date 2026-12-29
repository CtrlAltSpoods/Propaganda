/** The hunter's first-person stamp gun. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DEFAULT_HUNTER } from '../../shared/hunters.ts';
import { INK } from '../../shared/palette.ts';
import type { Part } from '../../shared/types.ts';
import { type Finish, type HunterKit, mergeShaped, type RealHand } from './hunters/kit.ts';
import type { Materials } from './look.ts';
import type { Probes } from './probes.ts';
import { mergeParts } from './world.ts';

const X90: [number, number, number] = [Math.PI / 2, 0, 0];

/** Points along -Z, the way the camera looks. The last three parts are the Inspector's hand, sleeve and cuff. */
const GUN: Part[] = [
  { shape: 'box', size: [0.09, 0.11, 0.34], pos: [0, 0, -0.05], color: INK.steel, surface: 'metal' },
  { shape: 'box', size: [0.095, 0.03, 0.22], pos: [0, 0.06, -0.05], color: INK.mustard, surface: 'metal' },
  { shape: 'cylinder', size: [0.12, 0.16, 0.12], pos: [0, 0, -0.28], rot: X90, color: INK.charcoal, seg: 8 },
  { shape: 'cylinder', size: [0.21, 0.06, 0.21], pos: [0, 0, -0.39], rot: X90, color: INK.red, seg: 10 },
  { shape: 'cylinder', size: [0.17, 0.02, 0.17], pos: [0, 0, -0.43], rot: X90, color: INK.darkRed, seg: 10 },
  { shape: 'cylinder', size: [0.06, 0.08, 0.06], pos: [0, 0.1, 0.02], color: INK.brown, seg: 8 },
  { shape: 'sphere', size: [0.11, 0.09, 0.11], pos: [0, 0.17, 0.02], color: INK.brown, seg: 8 },
  { shape: 'box', size: [0.075, 0.2, 0.1], pos: [0, -0.13, 0.08], rot: [0.3, 0, 0], color: INK.darkBrown },
  { shape: 'box', size: [0.12, 0.14, 0.15], pos: [0, -0.14, 0.1], rot: [0.3, 0, 0], color: INK.cream },
  { shape: 'box', size: [0.15, 0.15, 0.5], pos: [0.03, -0.24, 0.4], rot: [0.4, -0.08, 0], color: INK.navy },
  { shape: 'box', size: [0.16, 0.16, 0.07], pos: [0.02, -0.17, 0.2], rot: [0.4, -0.08, 0], color: INK.red },
];
const HAND_PARTS = 3;

/** Varnished walnut, drawn rather than photographed: long streaks of grain with a few darker bands. */
function woodTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5a3a22';
  g.fillRect(0, 0, 256, 256);
  // A fixed sequence, so the handle looks the same every time.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 520; i++) {
    const x = rnd() * 256, w = 0.6 + rnd() * 2.4, dark = rnd() < 0.6;
    g.strokeStyle = dark ? `rgba(28,15,8,${0.08 + rnd() * 0.22})` : `rgba(150,104,62,${0.06 + rnd() * 0.16})`;
    g.lineWidth = w;
    g.beginPath();
    let px = x;
    g.moveTo(px, 0);
    for (let y = 16; y <= 256; y += 16) {
      px += (rnd() - 0.5) * 3;
      g.lineTo(px, y);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

interface Built {
  group: THREE.Group;
  owned: { dispose(): void }[];
  materials: THREE.MeshStandardMaterial[];
  /** The wearer's own: glove, cuff and sleeve. */
  hand: Record<keyof RealHand, THREE.MeshStandardMaterial>;
}

/** The Inspector's hand on a realistic map: a leather glove, a linen cuff and a wool sleeve. */
const INSPECTOR_HAND: RealHand = {
  glove: { color: '#1d1714', roughness: 0.52 },
  cuff: { color: '#e6dfcf', roughness: 0.85 },
  sleeve: { color: '#1a2540', roughness: 0.96 },
};

function finish(m: THREE.MeshStandardMaterial, f: Finish): void {
  m.color.set(f.color);
  m.roughness = f.roughness;
  m.metalness = f.metalness ?? 0;
}

/**
 * The same stamp gun as a real object, for realistic maps: blued steel, brass,
 * a turned walnut knob and grip, a rubber die, and the inspector's gloved hand
 * and sleeve. Same size and pose as the poster one, so shots leave from the
 * same place.
 */
function buildRealStamp(): Built {
  const group = new THREE.Group();
  const owned: { dispose(): void }[] = [];
  const materials: THREE.MeshStandardMaterial[] = [];
  const mat = (o: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial(o);
    materials.push(m);
    owned.push(m);
    return m;
  };
  const wood = woodTexture();
  owned.push(wood);
  // The colours are those of the stamp other players see a hunter carry (stampModel in people.ts).
  const steel = mat({ color: '#8d9399', metalness: 0.85, roughness: 0.36 });
  const dark = mat({ color: '#2e3033', metalness: 0.85, roughness: 0.4 });
  const brass = mat({ color: '#b08a3c', metalness: 1, roughness: 0.3 });
  const walnut = mat({ map: wood, roughness: 0.42 });
  const grip = mat({ map: wood, color: '#a08a78', roughness: 0.5 });
  const rubber = mat({ color: '#a3261d', roughness: 0.82 });
  const ink = mat({ color: '#5e1410', roughness: 0.32 });
  const leather = mat({ color: '#1d1714', roughness: 0.52 });
  const wool = mat({ color: '#1a2540', roughness: 0.96 });
  const linen = mat({ color: '#e6dfcf', roughness: 0.85 });

  const add = (geo: THREE.BufferGeometry, m: THREE.Material, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0]): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    owned.push(geo);
    group.add(mesh);
    return mesh;
  };
  const lathe = (profile: [number, number][], seg = 28): THREE.BufferGeometry =>
    new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);

  // Frame and barrel.
  add(new RoundedBoxGeometry(0.09, 0.11, 0.34, 3, 0.014), steel, [0, 0, -0.05]);
  add(new RoundedBoxGeometry(0.096, 0.03, 0.22, 2, 0.008), brass, [0, 0.06, -0.05]);
  add(new THREE.CylinderGeometry(0.056, 0.056, 0.16, 28), dark, [0, 0, -0.28], X90);
  add(new THREE.TorusGeometry(0.058, 0.011, 10, 28), brass, [0, 0, -0.215]);
  add(new THREE.TorusGeometry(0.058, 0.011, 10, 28), brass, [0, 0, -0.352]);
  // The die: a flared rubber foot with the inked face on the end.
  add(lathe([[0, 0], [0.058, 0], [0.064, 0.012], [0.098, 0.03], [0.106, 0.045], [0.106, 0.068], [0.1, 0.074], [0, 0.074]]), rubber, [0, 0, -0.355], [-Math.PI / 2, 0, 0]);
  add(new THREE.CircleGeometry(0.092, 28), ink, [0, 0, -0.4296], [0, Math.PI, 0]);
  // The plunger knob of a hand stamp, turned from one piece.
  add(lathe([[0, 0], [0.034, 0], [0.03, 0.02], [0.022, 0.05], [0.026, 0.075], [0.048, 0.1], [0.056, 0.125], [0.05, 0.15], [0.03, 0.166], [0, 0.17]]), walnut, [0, 0.07, 0.02]);
  add(new THREE.TorusGeometry(0.031, 0.006, 8, 24), brass, [0, 0.078, 0.02], X90);
  // Grip, trigger and guard.
  add(new RoundedBoxGeometry(0.078, 0.2, 0.1, 3, 0.02), grip, [0, -0.13, 0.08], [0.3, 0, 0]);
  add(new THREE.TorusGeometry(0.046, 0.007, 8, 20, Math.PI), brass, [0, -0.062, -0.03], [Math.PI, Math.PI / 2, 0]);
  add(new RoundedBoxGeometry(0.014, 0.05, 0.016, 1, 0.005), steel, [0, -0.075, -0.02], [-0.25, 0, 0]);

  // The glove: back of the hand, four fingers closed round the grip, the thumb along the frame.
  add(new RoundedBoxGeometry(0.11, 0.15, 0.13, 4, 0.045), leather, [0.012, -0.15, 0.115], [0.3, 0, 0]);
  for (let i = 0; i < 4; i++) {
    const y = -0.075 - i * 0.037, z = 0.045 - i * 0.012;
    add(new THREE.CapsuleGeometry(0.02, 0.07, 4, 12), leather, [0.0, y, z], [0, 0, Math.PI / 2]);
    add(new THREE.CapsuleGeometry(0.019, 0.03, 4, 12), leather, [-0.046, y - 0.004, z + 0.022], [Math.PI / 2 - 0.3, 0, 0]);
  }
  add(new THREE.CapsuleGeometry(0.022, 0.085, 4, 12), leather, [-0.05, -0.045, 0.075], [Math.PI / 2 - 0.25, 0, 0.1]);
  // Cuff and sleeve, running back out of view.
  add(new THREE.CylinderGeometry(0.082, 0.078, 0.07, 24), linen, [0.02, -0.185, 0.215], [Math.PI / 2 + 0.4, 0, 0.08]);
  add(new THREE.CylinderGeometry(0.115, 0.09, 0.56, 24), wool, [0.035, -0.3, 0.48], [Math.PI / 2 + 0.4, 0, 0.08]);
  group.traverse((o) => { o.frustumCulled = false; });
  return { group, owned, materials, hand: { glove: leather, cuff: linen, sleeve: wool } };
}

export class ViewModel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 1, 0.02, 5);
  /** Sits where the player's camera is. Only a realistic map moves it, to light the stamp as its surroundings are lit. */
  private readonly holder = new THREE.Group();
  private readonly gun: THREE.Mesh;
  private geo = mergeParts(GUN, false)!;
  private hunter: string = DEFAULT_HUNTER;
  private hand: RealHand = INSPECTOR_HAND;
  private readonly hemi = new THREE.HemisphereLight('#ffffff', '#806040', 1);
  private readonly key = new THREE.DirectionalLight('#ffffff', 2);
  private real: Built | null = null;
  private readonly lamps = [new THREE.PointLight('#ffffff', 0, 10, 2), new THREE.PointLight('#ffffff', 0, 10, 2)];
  private probes: Probes | null = null;
  private kickT = 0;
  private bob = 0;
  private amp = 0;
  private lastYaw = 0;
  private lastPitch = 0;
  private swayX = 0;
  private swayY = 0;

  constructor() {
    this.gun = new THREE.Mesh(this.geo);
    this.gun.scale.setScalar(0.42);
    this.key.position.set(-0.6, 1, 0.8);
    this.holder.add(this.gun);
    this.scene.add(this.holder, this.hemi, this.key);
  }

  setLook(mats: Materials, sky: string, ground: string, ambient: number, sun: string, sunIntensity: number, env: THREE.Texture | null): void {
    this.gun.material = mats.opaque;
    this.hemi.color.set(sky);
    this.hemi.groundColor.set(ground);
    this.hemi.intensity = ambient;
    this.key.color.set(sun);
    this.key.intensity = sunIntensity * 0.8;
    this.scene.environment = env;
  }

  /**
   * With a realistic map's probes, shows the real stamp, lit by the room the
   * player stands in and its nearest lamps. With null, the poster one returns.
   * Call after setLook.
   */
  setRealistic(probes: Probes | null): void {
    if (probes === this.probes) {
      if (probes) this.hemi.intensity = this.key.intensity = 0;
      return;
    }
    this.probes = probes;
    if (!probes) {
      if (this.real) this.holder.remove(this.real.group);
      this.scene.remove(...this.lamps);
      this.holder.add(this.gun);
      this.holder.position.set(0, 0, 0);
      this.holder.quaternion.identity();
      this.camera.position.set(0, 0, 0);
      this.camera.quaternion.identity();
      return;
    }
    if (!this.real) {
      this.real = buildRealStamp();
      this.real.group.scale.setScalar(0.42);
      for (const part of ['glove', 'cuff', 'sleeve'] as const) finish(this.real.hand[part], this.hand[part]);
    }
    for (const m of this.real.materials) probes.patch(m);
    this.holder.remove(this.gun);
    this.holder.add(this.real.group);
    this.scene.add(...this.lamps);
    this.hemi.intensity = this.key.intensity = 0;
  }

  /**
   * Whose hand holds the stamp: a hunter model's, or with null the Inspector's.
   * Cheap to call every frame; it only works when the wearer changes.
   */
  setHunter(id: string, kit: HunterKit | null): void {
    const worn = kit ? id : DEFAULT_HUNTER;
    if (worn === this.hunter) return;
    this.hunter = worn;
    this.geo.dispose();
    this.geo = kit ? mergeShaped([...GUN.slice(0, GUN.length - HAND_PARTS), ...kit.poster.hand]) : mergeParts(GUN, false)!;
    this.gun.geometry = this.geo;
    this.hand = kit?.real.hand ?? INSPECTOR_HAND;
    if (this.real) for (const part of ['glove', 'cuff', 'sleeve'] as const) finish(this.real.hand[part], this.hand[part]);
  }

  /** The stamp slams forward and snaps back. */
  kick(): void {
    this.kickT = 1;
  }

  /** Where shots appear to leave from, in world space. */
  muzzle(camera: THREE.Camera): THREE.Vector3 {
    return new THREE.Vector3(0.2, -0.16, -0.8).applyMatrix4(camera.matrixWorld);
  }

  /** `eye` and `lamps` are the player's camera and the map's lit lamps; only a realistic map uses them. */
  update(dt: number, aspect: number, yaw: number, pitch: number, moving: boolean, eye?: THREE.Camera, lamps: readonly THREE.PointLight[] = []): void {
    if (this.camera.aspect !== aspect) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
    this.kickT = Math.max(0, this.kickT - dt * 5.5);
    this.amp += ((moving ? 1 : 0) - this.amp) * Math.min(1, dt * 8);
    this.bob += dt * 9.5;
    let dy = yaw - this.lastYaw;
    if (dy > Math.PI) dy -= Math.PI * 2;
    if (dy < -Math.PI) dy += Math.PI * 2;
    const k = Math.min(1, dt * 10);
    this.swayX += (THREE.MathUtils.clamp(dy * 1.5, -0.06, 0.06) - this.swayX) * k;
    this.swayY += (THREE.MathUtils.clamp((pitch - this.lastPitch) * 1.5, -0.05, 0.05) - this.swayY) * k;
    this.lastYaw = yaw;
    this.lastPitch = pitch;
    // Out fast, back slowly.
    const punch = Math.sin(Math.min(1, (1 - this.kickT) * 3) * Math.PI) * (this.kickT > 0 ? 1 : 0);
    const item = this.probes && this.real ? this.real.group : this.gun;
    item.position.set(
      0.19 + this.swayX + Math.sin(this.bob) * 0.012 * this.amp,
      -0.16 - this.swayY - Math.abs(Math.cos(this.bob)) * 0.014 * this.amp,
      -0.5 - punch * 0.12,
    );
    item.rotation.set(0.04 + punch * 0.18 - this.swayY * 0.8, 0.1 + this.swayX * 1.5, 0);

    if (this.probes && eye) {
      // Stand where the player stands, so the room's probe and lamps light the stamp.
      this.holder.position.copy(eye.position);
      this.holder.quaternion.copy(eye.quaternion);
      this.camera.position.copy(eye.position);
      this.camera.quaternion.copy(eye.quaternion);
      const felt = (l: THREE.PointLight) => l.intensity / Math.max(0.25, l.position.distanceToSquared(eye.position));
      const near = [...lamps].sort((a, b) => felt(b) - felt(a));
      this.lamps.forEach((mine, i) => {
        const l = near[i];
        mine.intensity = l?.intensity ?? 0;
        if (!l) return;
        mine.position.copy(l.position);
        mine.color.copy(l.color);
        mine.distance = l.distance;
      });
    }
  }

  dispose(): void {
    this.geo.dispose();
    this.real?.owned.forEach((o) => o.dispose());
  }
}
