/** The hunter's first-person stamp gun. */
import * as THREE from 'three';
import { INK } from '../../shared/palette.ts';
import type { Part } from '../../shared/types.ts';
import type { Materials } from './look.ts';
import { mergeParts } from './world.ts';

const X90: [number, number, number] = [Math.PI / 2, 0, 0];

/** Points along -Z, the way the camera looks. */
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

export class ViewModel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 1, 0.02, 5);
  private readonly gun: THREE.Mesh;
  private readonly geo = mergeParts(GUN, false)!;
  private readonly hemi = new THREE.HemisphereLight('#ffffff', '#806040', 1);
  private readonly key = new THREE.DirectionalLight('#ffffff', 2);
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
    this.scene.add(this.gun, this.hemi, this.key);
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

  /** The stamp slams forward and snaps back. */
  kick(): void {
    this.kickT = 1;
  }

  /** Where shots appear to leave from, in world space. */
  muzzle(camera: THREE.Camera): THREE.Vector3 {
    return new THREE.Vector3(0.2, -0.16, -0.8).applyMatrix4(camera.matrixWorld);
  }

  update(dt: number, aspect: number, yaw: number, pitch: number, moving: boolean): void {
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
    this.gun.position.set(
      0.19 + this.swayX + Math.sin(this.bob) * 0.012 * this.amp,
      -0.16 - this.swayY - Math.abs(Math.cos(this.bob)) * 0.014 * this.amp,
      -0.5 - punch * 0.12,
    );
    this.gun.rotation.set(0.04 + punch * 0.18 - this.swayY * 0.8, 0.1 + this.swayX * 1.5, 0);
  }

  dispose(): void {
    this.geo.dispose();
  }
}
