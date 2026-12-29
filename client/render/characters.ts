/** Players and decoys: low-poly people, or the prop they are disguised as. */
import * as THREE from 'three';
import { PERSON } from '../../shared/constants.ts';
import { DEFAULT_HUNTER } from '../../shared/hunters.ts';
import { INK } from '../../shared/palette.ts';
import { getProp } from '../../shared/props/catalog.ts';
import type { Decoy, Part, Role, SurfaceKind, Vec3 } from '../../shared/types.ts';
import type { RenderCamera, RenderPlayer } from '../contracts.ts';
import { CameraFleet } from './cameras.ts';
import { hunterKit, hunterOf } from './hunters/index.ts';
import { mergeShaped, type PosterHunter, RIG, type Rig } from './hunters/kit.ts';
import type { Materials } from './look.ts';
import type { Figure, People } from './people.ts';
import { POSTER_FONT } from './posters.ts';
import { mergeParts, type World } from './world.ts';

const SKIN = [INK.paper, INK.tan, '#b9825a', INK.brown] as const;
const OVERALLS = [INK.olive, INK.teal, INK.orange, INK.mustard, INK.green, INK.steel] as const;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const b = (size: Vec3, pos: Vec3, color: string, surface?: SurfaceKind): Part =>
  ({ shape: 'box', size, pos, color, ...(surface && { surface }) });

interface Limbs { torso: Part[]; head: Part[]; armL: Part[]; armR: Part[]; leg: Part[] }

/** Shapes for one person; each limb is given around its own joint. Front is +Z. */
export function personParts(role: Role, variant: number): Limbs {
  const skin = SKIN[variant % SKIN.length]!;
  const hunter = role === 'hunter';
  const suit = hunter ? INK.navy : OVERALLS[(variant >> 2) % OVERALLS.length]!;
  const sleeve = hunter ? INK.navy : INK.cream;
  const face: Part[] = [
    b([0.26, 0.24, 0.25], [0, 0.14, 0], skin),
    b([0.05, 0.06, 0.05], [0, 0.12, 0.14], skin),
    b([0.04, 0.04, 0.02], [-0.06, 0.17, 0.127], INK.black),
    b([0.04, 0.04, 0.02], [0.06, 0.17, 0.127], INK.black),
    b([0.1, 0.06, 0.1], [0, 0.0, 0], skin),
  ];
  const arm = (): Part[] => [b([0.13, 0.56, 0.15], [0, -0.24, 0], sleeve), b([0.11, 0.1, 0.12], [0, -0.57, 0], hunter ? INK.cream : skin)];
  if (hunter) {
    return {
      torso: [
        b([0.46, 0.58, 0.27], [0, 0.31, 0], suit),
        b([0.5, 0.32, 0.3], [0, -0.1, 0], suit),
        b([0.48, 0.06, 0.29], [0, 0.08, 0], INK.charcoal),
        b([0.08, 0.07, 0.02], [0, 0.08, 0.15], INK.mustard, 'metal'),
        b([0.3, 0.06, 0.28], [0, 0.59, 0], INK.cream),
        b([0.04, 0.04, 0.02], [0, 0.42, 0.14], INK.mustard, 'metal'),
        b([0.04, 0.04, 0.02], [0, 0.28, 0.14], INK.mustard, 'metal'),
      ],
      head: [
        ...face,
        b([0.14, 0.03, 0.03], [0, 0.075, 0.135], INK.charcoal),
        b([0.29, 0.08, 0.28], [0, 0.295, 0], INK.red),
        b([0.3, 0.03, 0.29], [0, 0.262, 0], INK.mustard),
        b([0.24, 0.025, 0.12], [0, 0.255, 0.18], INK.black),
      ],
      armL: [...arm(), b([0.145, 0.08, 0.165], [0, -0.14, 0], INK.red)],
      armR: [
        ...arm(),
        b([0.07, 0.07, 0.2], [0, -0.6, 0.08], INK.brown),
        b([0.09, 0.14, 0.1], [0, -0.7, 0.14], INK.steel, 'metal'),
        { shape: 'cylinder', size: [0.17, 0.05, 0.17], pos: [0, -0.79, 0.14], color: INK.red, seg: 8 },
      ],
      leg: [b([0.17, 0.72, 0.2], [0, -0.38, 0], INK.charcoal), b([0.19, 0.1, 0.28], [0, -0.79, 0.03], INK.black)],
    };
  }
  return {
    torso: [
      b([0.44, 0.58, 0.26], [0, 0.31, 0], INK.cream),
      b([0.46, 0.36, 0.28], [0, 0.18, 0], suit),
      b([0.07, 0.3, 0.29], [-0.13, 0.46, 0], suit),
      b([0.07, 0.3, 0.29], [0.13, 0.46, 0], suit),
      b([0.32, 0.07, 0.3], [0, 0.59, 0], INK.red),
      b([0.1, 0.2, 0.04], [0.08, 0.5, 0.15], INK.red),
    ],
    head: [
      ...face,
      b([0.29, 0.06, 0.31], [0, 0.285, 0.02], INK.darkBrown),
      b([0.22, 0.025, 0.1], [0, 0.262, 0.2], INK.darkBrown),
    ],
    armL: arm(),
    armR: arm(),
    leg: [b([0.17, 0.72, 0.2], [0, -0.38, 0], suit), b([0.19, 0.1, 0.28], [0, -0.79, 0.03], INK.darkBrown)],
  };
}

type LimbGeo = Record<keyof Limbs, THREE.BufferGeometry>;
const limbCache = new Map<string, LimbGeo>();

function limbs(role: Role, variant: number): LimbGeo {
  const key = `${role}:${variant % (SKIN.length * OVERALLS.length)}`;
  let g = limbCache.get(key);
  if (!g) {
    const p = personParts(role, variant);
    g = {
      torso: mergeParts(p.torso, false)!, head: mergeParts(p.head, false)!,
      armL: mergeParts(p.armL, false)!, armR: mergeParts(p.armR, false)!, leg: mergeParts(p.leg, false)!,
    };
    limbCache.set(key, g);
  }
  return g;
}

/** The limbs of a hunter model other than the Inspector, built the first time one is drawn. */
const modelCache = new Map<string, LimbGeo>();

function modelLimbs(id: string, hunter: PosterHunter): LimbGeo {
  let g = modelCache.get(id);
  if (!g) {
    const p = hunter.limbs;
    g = { torso: mergeShaped(p.torso), head: mergeShaped(p.head), armL: mergeShaped(p.armL), armR: mergeShaped(p.armR), leg: mergeShaped(p.leg) };
    modelCache.set(id, g);
  }
  return g;
}

class Person implements Figure {
  readonly root = new THREE.Group();
  private readonly hips = new THREE.Group();
  private readonly head: THREE.Mesh;
  private readonly armL: THREE.Mesh;
  private readonly armR: THREE.Mesh;
  private readonly legL: THREE.Mesh;
  private readonly legR: THREE.Mesh;
  private phase = 0;
  private amp = 0;
  private air = 0;
  private squash = 0;
  private wasGrounded = true;
  private readonly hunter: boolean;
  private readonly rig: Rig;

  /** `model` draws a hunter as something other than the Inspector. */
  constructor(role: Role, id: string, mat: THREE.Material, model: { id: string; hunter: PosterHunter } | null = null) {
    this.hunter = role === 'hunter';
    const g = model ? modelLimbs(model.id, model.hunter) : limbs(role, hash(id));
    const r = this.rig = model?.hunter.rig ?? RIG;
    const mesh = (geo: THREE.BufferGeometry, parent: THREE.Object3D, x: number, y: number): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      m.position.set(x, y, 0);
      parent.add(m);
      return m;
    };
    this.hips.position.y = r.hip;
    this.root.add(this.hips);
    mesh(g.torso, this.hips, 0, 0);
    this.head = mesh(g.head, this.hips, 0, r.neck);
    this.armL = mesh(g.armL, this.hips, -r.shoulderX, r.shoulderY);
    this.armR = mesh(g.armR, this.hips, r.shoulderX, r.shoulderY);
    this.legL = mesh(g.leg, this.root, -r.legX, r.hip);
    this.legR = mesh(g.leg, this.root, r.legX, r.hip);
  }

  update(p: RenderPlayer, speed: number, dt: number): void {
    const k = 1 - Math.exp(-dt * 12);
    this.amp += ((p.moving && p.grounded ? Math.min(1.15, speed / 4.6) : 0) - this.amp) * k;
    this.air += ((p.grounded ? 0 : 1) - this.air) * k;
    if (p.grounded && !this.wasGrounded) this.squash = 1;
    this.wasGrounded = p.grounded;
    this.squash = Math.max(0, this.squash - dt * 5);
    this.phase += dt * (4 + speed * 1.55);

    const swing = Math.sin(this.phase) * 0.75 * this.amp;
    this.legL.rotation.x = swing - this.air * 0.5;
    this.legR.rotation.x = -swing + this.air * 0.25;
    this.armL.rotation.x = -swing * 0.8 - this.air * 1.2;
    this.armL.rotation.z = -0.06 - this.air * 0.35;
    // Hunters hold the stamp out and aim it; everyone else swings both arms.
    this.armR.rotation.x = this.hunter ? -Math.PI / 2 - p.pitch + Math.sin(this.phase * 2) * 0.03 * this.amp : swing * 0.8 - this.air * 1.2;
    this.armR.rotation.z = 0.06 + (this.hunter ? 0 : this.air * 0.35);
    this.head.rotation.x = -p.pitch * 0.6;
    const bob = Math.abs(Math.cos(this.phase)) * 0.045 * this.amp;
    const sq = Math.sin(this.squash * Math.PI) * 0.12;
    this.hips.position.y = this.rig.hip + bob - sq * 0.3;
    this.hips.rotation.x = 0.1 * this.amp;
    this.root.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
    this.root.rotation.y = p.yaw + Math.PI;
  }
}

/**
 * A hunter standing still with the stamp out, facing +Z, for the picker's
 * pictures. Null while the model's file is still being fetched; an id without
 * a model is drawn as the default hunter.
 */
export function hunterFigure(id: string, mat: THREE.Material): THREE.Object3D | null {
  const model = hunterOf({ role: 'hunter', hunter: id });
  const kit = hunterKit(model);
  if (model !== DEFAULT_HUNTER && !kit) return null;
  const person = new Person('hunter', 'picker', mat, kit && { id: model, hunter: kit.poster });
  person.update({
    id: 'picker', name: '', pos: [0, 0, 0], yaw: -Math.PI, pitch: -0.5, role: 'hunter', prop: null, hunter: id,
    moving: false, grounded: true, isSelf: false, showName: false,
  }, 0, 1);
  return person.root;
}

interface Actor {
  key: string;
  object: THREE.Object3D;
  person: Figure | null;
  last: THREE.Vector3;
  speed: number;
  height: number;
  tag: THREE.Sprite | null;
  tagName: string;
}

function makeTag(name: string): THREE.Sprite {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const font = `700 40px ${POSTER_FONT}`;
  g.font = font;
  const w = Math.ceil(g.measureText(name).width) + 44;
  c.width = w;
  c.height = 64;
  g.font = font;
  g.fillStyle = INK.charcoal;
  g.beginPath();
  g.roundRect(2, 4, w - 4, 56, 8);
  g.fill();
  g.fillStyle = INK.red;
  g.fillRect(2, 52, w - 4, 6);
  g.fillStyle = INK.cream;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, w / 2, 31);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true, fog: false }));
  s.userData.aspect = w / 64;
  s.renderOrder = 10;
  return s;
}

function dropTag(a: { tag: THREE.Sprite | null }): void {
  if (!a.tag) return;
  a.tag.removeFromParent();
  a.tag.material.map?.dispose();
  a.tag.material.dispose();
  a.tag = null;
}

/** Everyone on stage this frame. */
export class Cast {
  readonly group = new THREE.Group();
  /** Name tags, drawn after the look is applied so they stay crisp. */
  readonly tags = new THREE.Group();
  private readonly actors = new Map<string, Actor>();
  private readonly decoys = new Map<number, { prop: string; object: THREE.Object3D }>();
  private readonly cameras: CameraFleet;

  /** people holds realistic characters; without it everyone is drawn from blocks. */
  constructor(
    private readonly world: World, private readonly mats: Materials, private readonly people: People | null = null,
    /** Called with each new figure, disguise and decoy; a realistic map uses it to light them from its probes. */
    public dress: ((o: THREE.Object3D) => void) | null = null,
  ) {
    this.cameras = new CameraFleet(mats.opaque, this.tags, makeTag, dropTag);
    this.group.add(this.cameras.mesh);
  }

  position(id: string): THREE.Vector3 | null {
    return this.actors.get(id)?.last ?? null;
  }

  height(id: string): number {
    return this.actors.get(id)?.height ?? PERSON.height;
  }

  update(players: readonly RenderPlayer[], decoys: readonly Decoy[], dt: number, camera: THREE.Camera, cameras: readonly RenderCamera[] = []): void {
    this.cameras.update(cameras, dt, camera.position);
    const seen = new Set<string>();
    for (const p of players) {
      if (p.role === 'spectator') continue;
      seen.add(p.id);
      // A hunter's model is fetched when first worn. Until it is here they are drawn as the Inspector, then built again.
      const model = p.prop ? DEFAULT_HUNTER : hunterOf(p);
      const kit = hunterKit(model);
      const here = kit !== null && (!this.people || this.people.hunterReady(model, kit));
      const key = p.prop ? `prop:${p.prop}` : `person:${p.role}:${here ? model : DEFAULT_HUNTER}`;
      let a = this.actors.get(p.id);
      if (!a || a.key !== key) {
        if (a) {
          a.object.removeFromParent();
          a.person?.dispose?.();
          dropTag(a);
        }
        const worn = here ? { id: model, hunter: kit.poster } : null;
        const person: Figure | null = p.prop ? null : this.people?.figure(p.role, p.id, here ? model : DEFAULT_HUNTER) ?? new Person(p.role, p.id, this.mats.opaque, worn);
        const object = person?.root ?? this.world.propObject(p.prop!) ?? new THREE.Group();
        a = {
          key, object, person, last: new THREE.Vector3(...p.pos), speed: 0, tag: null, tagName: '',
          height: p.prop ? getProp(this.world.map, p.prop)?.size[1] ?? 1 : PERSON.height,
        };
        this.actors.set(p.id, a);
        this.dress?.(object);
        this.group.add(object);
      }
      const dx = p.pos[0] - a.last.x, dz = p.pos[2] - a.last.z;
      if (dt > 1e-4) a.speed += (Math.min(9, Math.hypot(dx, dz) / dt) - a.speed) * Math.min(1, dt * 10);
      a.last.set(...p.pos);
      a.object.position.copy(a.last);
      if (a.person) a.person.update(p, a.speed, dt);
      else a.object.rotation.y = p.yaw;

      // The local player is only passed as self in first person, where the camera sits inside the body.
      a.object.visible = !p.isSelf;

      if (p.showName && !p.isSelf) {
        if (!a.tag || a.tagName !== p.name) {
          dropTag(a);
          a.tag = makeTag(p.name);
          a.tagName = p.name;
          this.tags.add(a.tag);
        }
        const dist = camera.position.distanceTo(a.last);
        const h = Math.min(1.6, Math.max(0.22, dist * 0.028));
        a.tag.scale.set(h * (a.tag.userData.aspect as number), h, 1);
        a.tag.position.set(a.last.x, a.last.y + a.height + 0.2 + h * 0.6, a.last.z);
      } else {
        dropTag(a);
      }
    }
    for (const [id, a] of this.actors) {
      if (seen.has(id)) continue;
      a.object.removeFromParent();
      a.person?.dispose?.();
      dropTag(a);
      this.actors.delete(id);
    }

    const live = new Set<number>();
    for (const d of decoys) {
      live.add(d.id);
      let e = this.decoys.get(d.id);
      if (!e || e.prop !== d.prop) {
        e?.object.removeFromParent();
        e = { prop: d.prop, object: this.world.propObject(d.prop) ?? new THREE.Group() };
        this.decoys.set(d.id, e);
        this.dress?.(e.object);
        this.group.add(e.object);
      }
      e.object.position.set(...d.pos);
      e.object.rotation.y = d.yaw;
    }
    for (const [id, e] of this.decoys) {
      if (live.has(id)) continue;
      e.object.removeFromParent();
      this.decoys.delete(id);
    }
  }

  dispose(): void {
    for (const a of this.actors.values()) dropTag(a);
    this.cameras.dispose();
    this.actors.clear();
    this.decoys.clear();
    this.group.removeFromParent();
    this.tags.removeFromParent();
  }
}
