/** Builds the visible map: static pieces, props, posters and lamps. */
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { partGeometry } from '../../shared/geometry.ts';
import { INK } from '../../shared/palette.ts';
import { getProp } from '../../shared/props/catalog.ts';
import * as propParts from '../../shared/props/parts.ts';
import type { ActiveProp, Lamp, LoadedMap, Part, PropDef, Vec3 } from '../../shared/types.ts';
import type { GlbVisual } from '../contracts.ts';
import { Flames, flicker, readFlames } from './flames.ts';
import { assignLamps, type LampSpot } from './lamps.ts';
import { isGlass, makeGlass, SURF, toonGradient, type Materials } from './look.ts';
import { posterTexture } from './posters.ts';
import { probeDistance, roomAt, type ProbeSpec } from './probes.ts';
import { type Sight, sightSwitch } from './sight.ts';

const color = new THREE.Color();
const one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);

/**
 * Merges parts into one geometry with vertex colours and surface kinds.
 * `glass` picks the see-through parts or everything else.
 */
export function mergeParts(parts: readonly Part[], glass: boolean, smooth = false): THREE.BufferGeometry | null {
  const picked = parts.filter((p) => (p.surface === 'glass') === glass);
  if (!picked.length) return null;
  const geos = picked.map((p) => {
    const g = partGeometry(p);
    if (!smooth || p.shape === 'box' || p.shape === 'wedge') return g;
    // Round shapes lose their facets; caps and rims stay crisp.
    const round = toCreasedNormals(g, 0.9);
    if (round !== g) g.dispose();
    return round;
  });
  const total = geos.reduce((n, g) => n + g.getAttribute('position').count, 0);
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  const surf = new Float32Array(total);
  const pbr = new Float32Array(total * 2);
  let at = 0;
  geos.forEach((g, i) => {
    const part = picked[i]!;
    const count = g.getAttribute('position').count;
    position.set(g.getAttribute('position').array, at * 3);
    normal.set(g.getAttribute('normal').array, at * 3);
    color.set(part.color);
    for (let v = 0; v < count; v++) {
      colors[(at + v) * 3] = color.r;
      colors[(at + v) * 3 + 1] = color.g;
      colors[(at + v) * 3 + 2] = color.b;
    }
    surf.fill(SURF[part.surface ?? 'matte'], at, at + count);
    const fine = part as Part & { roughness?: number; metalness?: number };
    const rough = fine.roughness ?? (part.surface === 'metal' ? 0.38 : part.surface === 'glass' ? 0.08 : 0.82);
    const metal = fine.metalness ?? (part.surface === 'metal' ? 0.85 : 0);
    for (let v = at; v < at + count; v++) {
      pbr[v * 2] = Math.max(0.04, rough);
      pbr[v * 2 + 1] = metal;
    }
    at += count;
    g.dispose();
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  out.setAttribute('aSurf', new THREE.BufferAttribute(surf, 1));
  out.setAttribute('aPbr', new THREE.BufferAttribute(pbr, 2));
  return out;
}

/**
 * Catalogue props have a second, more believable set of shapes for natural
 * maps. Read through the namespace so this builds before that part lands.
 */
const naturalPropParts = (propParts as { naturalPropParts?: (id: string) => Part[] | null }).naturalPropParts;

interface PropModel {
  def: PropDef;
  opaque: THREE.BufferGeometry | null;
  glass: THREE.BufferGeometry | null;
  /** Imported visual, cloned for each use. */
  glb: THREE.Object3D | null;
}

export interface WorldHit {
  point: THREE.Vector3;
  normal: THREE.Vector3;
}

let haloTexture: THREE.Texture | null = null;
function halo(): THREE.Texture {
  if (!haloTexture) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    haloTexture = new THREE.CanvasTexture(c);
    haloTexture.colorSpace = THREE.SRGBColorSpace;
  }
  return haloTexture;
}

export class World {
  readonly group = new THREE.Group();
  readonly map: LoadedMap;
  private readonly mats: Materials;
  private readonly models = new Map<string, PropModel>();
  private readonly owned: { dispose(): void }[] = [];
  private readonly solid: THREE.Object3D[] = [];
  private readonly placed = new Map<number, ActiveProp>();
  private readonly lamps: Lamp[];
  private readonly lights: THREE.PointLight[] = [];
  private lampTimer = 0;
  private flames: Flames | null = null;
  private readonly moving: { maps: THREE.Texture[]; frames: number; fps: number; scroll: [number, number] }[] = [];
  private clock = 0;
  /** Lamps found in a realistic map's file, lit by a few lights that move between them. */
  readonly spots: LampSpot[] = [];
  private readonly slots: { light: THREE.PointLight; lamp: number; want: number; fade: number }[] = [];
  private shadowLights = 0;
  private shadowEvery = 1;
  private frame = 0;
  /** Furniture and ornaments by room, so those of rooms out of sight can be left undrawn. */
  private sight: Sight | null = null;
  private readonly placedThings: { o: THREE.Object3D; at: Vec3 }[] = [];
  private scenery: THREE.Object3D | null = null;
  private roomThings: THREE.Object3D[][] = [];
  private roomShown: boolean[] = [];
  /** Which probe zone a point is in; set by the renderer once the probes exist. */
  zoneOf: ((p: Vec3) => number) | null = null;
  private readonly marker = new THREE.Group();
  private readonly markerMat = new THREE.MeshBasicMaterial({ color: INK.mustard, side: THREE.BackSide, fog: false });
  private marked: number | string = -1;
  private readonly ray = new THREE.Raycaster();

  /** `realistic` takes the lamps out of the map's file and lights them itself. */
  constructor(
    map: LoadedMap, active: readonly ActiveProp[], glb: GlbVisual | null, mats: Materials, private readonly realistic = false,
    /** A realistic map's rooms: furniture is drawn a room at a time. */
    private readonly rooms: readonly ProbeSpec[] = [],
  ) {
    this.map = map;
    this.mats = mats;
    this.lamps = map.def.lamps;
    this.owned.push(this.markerMat);
    this.buildPieces();
    if (glb && realistic) {
      this.takeLamps(glb.scenery);
      const fires = readFlames((glb.scenery.userData as { flames?: unknown }).flames);
      if (fires.length) {
        this.flames = new Flames(fires);
        this.owned.push(this.flames);
        this.group.add(this.flames.mesh);
      }
      for (const root of [glb.scenery, ...glb.props.values()]) this.glaze(root);
      this.findMoving([glb.scenery, ...glb.props.values()]);
      this.bareLamps(glb.scenery);
    }
    if (glb) {
      this.addScenery(glb.scenery);
      this.clearPanes(glb.scenery);
      if (realistic) {
        this.scenery = glb.scenery;
        // Nothing in the building moves, so its placing is worked out once.
        glb.scenery.updateMatrixWorld(true);
        glb.scenery.traverse((o) => { o.matrixAutoUpdate = false; });
        // For the sun, walls shade from the face it strikes, not their inner one: otherwise
        // light creeps round a thin wall onto whatever is fixed to its inside, such as a
        // ceiling moulding. Lamps keep the usual way, or a ceiling would shade itself.
        const sunDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
        // The renderer sets the side from each surface's own material; this one is always both.
        Object.defineProperty(sunDepth, 'side', { get: () => THREE.DoubleSide, set: () => {} });
        this.owned.push(sunDepth);
        glb.scenery.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh || mesh.userData.pane) return;
          const plain = [mesh.material].flat().every((m) => !m.transparent && !m.alphaTest && m.side === THREE.FrontSide);
          if (plain) mesh.customDepthMaterial = sunDepth;
        });
      }
    } else if (map.triangles && !map.def.pieces.length) this.addTriangles(map.triangles);
    for (const def of map.def.customProps ?? []) {
      if (def.glbNode) this.models.set(def.id, { def, opaque: null, glass: null, glb: glb?.props.get(def.glbNode) ?? null });
    }
    this.buildProps(active);
    this.buildPosters();
    this.buildLampGlow();
    this.marker.visible = false;
    this.group.add(this.marker);
  }

  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow;
    m.receiveShadow = true;
    this.owned.push(geo);
    this.group.add(m);
    return m;
  }

  private buildPieces(): void {
    const pieces = this.map.def.pieces;
    const sets: [typeof pieces, boolean][] = [
      [pieces.filter((p) => p.shadow !== false), true],
      [pieces.filter((p) => p.shadow === false), false],
    ];
    for (const [set, shadow] of sets) {
      const opaque = mergeParts(set, false, this.mats.style === 'natural');
      if (opaque) this.solid.push(this.mesh(opaque, this.mats.opaque, shadow));
      const glass = mergeParts(set, true, this.mats.style === 'natural');
      if (glass) this.solid.push(this.mesh(glass, this.mats.glass, false));
    }
  }

  private addScenery(scenery: THREE.Object3D): void {
    const poster = this.mats.style === 'poster';
    scenery.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = m.receiveShadow = true;
      if (!poster) return;
      // A map that asks for the poster look gets its materials flattened to ink.
      const flat = (src: THREE.Material): THREE.Material => {
        const s = src as THREE.MeshStandardMaterial;
        const t = new THREE.MeshToonMaterial({
          color: s.color ?? new THREE.Color(INK.paper), map: s.map ?? null, gradientMap: toonGradient(),
          vertexColors: s.vertexColors, transparent: s.transparent, opacity: s.opacity,
          alphaTest: s.alphaTest, side: s.side,
        });
        this.owned.push(t);
        return t;
      };
      m.material = Array.isArray(m.material) ? m.material.map(flat) : flat(m.material);
    });
    this.group.add(scenery);
    this.solid.push(scenery);
  }

  /** Last resort for an imported map whose file would not load: show what is collided with. */
  private addTriangles(tris: Float32Array): void {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(tris, 3));
    geo.computeVertexNormals();
    const cols = new Float32Array(tris.length);
    color.set(INK.paper);
    for (let i = 0; i < cols.length; i += 3) color.toArray(cols, i);
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    this.solid.push(this.mesh(geo, this.mats.opaque, true));
  }

  private model(id: string): PropModel | null {
    let m = this.models.get(id);
    if (!m) {
      const def = getProp(this.map, id);
      if (!def) return null;
      const natural = this.mats.style === 'natural';
      const parts = (natural && naturalPropParts?.(def.id)) || def.parts;
      m = { def, opaque: mergeParts(parts, false, natural), glass: mergeParts(parts, true, natural), glb: null };
      if (!m.opaque && !m.glass) {
        // No shapes at all (a missing GLB node, say): show the hit box.
        m.opaque = mergeParts([{ shape: 'box', size: def.size, pos: [0, def.size[1] / 2, 0], color: INK.tan }], false);
      }
      if (m.opaque) this.owned.push(m.opaque);
      if (m.glass) this.owned.push(m.glass);
      this.models.set(id, m);
    } else if (!m.glb && !m.opaque) {
      m.opaque = mergeParts([{ shape: 'box', size: m.def.size, pos: [0, m.def.size[1] / 2, 0], color: INK.tan }], false);
      if (m.opaque) this.owned.push(m.opaque);
    }
    return m;
  }

  /**
   * A fresh object showing a prop, base at the origin. Players in disguise and
   * decoys use this, with the same geometry and material as the real thing.
   */
  propObject(id: string): THREE.Object3D | null {
    const m = this.model(id);
    if (!m) return null;
    if (m.glb) {
      const o = m.glb.clone();
      o.traverse((c) => { c.castShadow = c.receiveShadow = true; });
      this.clearPanes(o);
      return o;
    }
    const g = new THREE.Group();
    for (const [geo, mat, shadow] of [[m.opaque, this.mats.opaque, true], [m.glass, this.mats.glass, false]] as const) {
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    return g;
  }

  private buildProps(active: readonly ActiveProp[]): void {
    const byKind = new Map<string, ActiveProp[]>();
    for (const p of active) {
      this.placed.set(p.index, p);
      let list = byKind.get(p.prop);
      if (!list) byKind.set(p.prop, (list = []));
      list.push(p);
    }
    const dummy = new THREE.Object3D();
    for (const [id, list] of byKind) {
      const m = this.model(id);
      if (!m) continue;
      if (m.glb && this.realistic) {
        this.instanceProps(m.glb, list);
        continue;
      }
      if (m.glb) {
        for (const p of list) {
          const o = m.glb.clone();
          o.position.set(...p.pos);
          o.rotation.y = p.yaw;
          o.traverse((c) => { c.castShadow = c.receiveShadow = true; });
          this.clearPanes(o);
          this.group.add(o);
          this.solid.push(o);
        }
        continue;
      }
      for (const [geo, mat, shadow] of [[m.opaque, this.mats.opaque, true], [m.glass, this.mats.glass, false]] as const) {
        if (!geo) continue;
        const inst = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((p, i) => {
          dummy.position.set(...p.pos);
          dummy.rotation.set(0, p.yaw, 0);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        inst.castShadow = shadow;
        inst.receiveShadow = true;
        this.group.add(inst);
        this.solid.push(inst);
        this.owned.push(inst);
      }
    }
  }

  /**
   * A realistic map's furniture: every copy of a model in one room is drawn
   * together, so forty dining chairs cost what one does. Kept by room so that
   * rooms out of sight can be left out.
   */
  private instanceProps(model: THREE.Object3D, list: readonly ActiveProp[]): void {
    const byRoom = new Map<number, ActiveProp[]>();
    for (const p of list) {
      const r = roomAt(this.rooms, [p.pos[0], p.pos[1] + 0.3, p.pos[2]]);
      let l = byRoom.get(r);
      if (!l) byRoom.set(r, (l = []));
      l.push(p);
    }
    // Each mesh of the model, with where it sits relative to the model's own origin.
    model.updateMatrixWorld(true);
    const undo = new THREE.Matrix4().compose(model.position, model.quaternion, one).invert();
    const parts: { mesh: THREE.Mesh; local: THREE.Matrix4 }[] = [];
    model.traverse((c) => {
      const mesh = c as THREE.Mesh;
      if (mesh.isMesh) parts.push({ mesh, local: new THREE.Matrix4().multiplyMatrices(undo, mesh.matrixWorld) });
    });
    const base = new THREE.Matrix4(), full = new THREE.Matrix4(), turn = new THREE.Quaternion(), at = new THREE.Vector3();
    for (const [, group] of byRoom) {
      for (const { mesh, local } of parts) {
        const inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, group.length);
        group.forEach((p, i) => {
          base.compose(at.set(...p.pos), turn.setFromAxisAngle(up, p.yaw), one);
          inst.setMatrixAt(i, full.multiplyMatrices(base, local));
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        inst.computeBoundingBox();
        inst.castShadow = !mesh.userData.pane;
        inst.receiveShadow = true;
        inst.userData.pane = mesh.userData.pane;
        const first = group[0]!;
        this.placedThings.push({ o: inst, at: [first.pos[0], first.pos[1] + 0.3, first.pos[2]] });
        this.group.add(inst);
        this.solid.push(inst);
        this.owned.push(inst);
      }
    }
  }

  private buildPosters(): void {
    for (const p of this.map.def.posters) {
      const tex = posterTexture(p.art, p.width / p.height);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(p.width, p.height), this.mats.textured(tex));
      mesh.position.set(...p.pos);
      mesh.rotation.y = p.yaw;
      mesh.receiveShadow = true;
      this.owned.push(mesh.geometry);
      this.group.add(mesh);
    }
  }

  private buildLampGlow(): void {
    if (!this.lamps.length) return;
    for (const l of this.lamps) {
      const mat = new THREE.SpriteMaterial({
        map: halo(), color: l.color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
        opacity: 0.55, fog: true,
      });
      const s = new THREE.Sprite(mat);
      s.position.set(...l.pos);
      s.scale.setScalar(Math.min(1.6, 0.5 + l.intensity * 0.25));
      this.owned.push(mat);
      this.group.add(s);
    }
  }

  /**
   * Pictures that move, in a realistic map: a material whose extras hold `anim`.
   * `{ frames, fps }` steps down a strip of frames laid one under the other, as a
   * game's screen does; `{ scroll: [u, v] }` slides the picture that many times
   * its own size each second, as running lights do. Everything that shares the
   * picture moves with it. They stay still for people who ask for less motion.
   */
  private findMoving(roots: readonly THREE.Object3D[]): void {
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const seen = new Set<THREE.Material>();
    for (const root of roots) root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const mat of [mesh.material].flat()) {
        const a = (mat.userData as { anim?: { frames?: number; fps?: number; scroll?: number[] } }).anim;
        if (!a || seen.has(mat)) continue;
        seen.add(mat);
        const s = mat as THREE.MeshStandardMaterial, maps = [...new Set([s.map, s.emissiveMap])].filter((t): t is THREE.Texture => !!t);
        const frames = Math.max(0, Math.floor(Number(a.frames) || 0)), scroll: [number, number] = [Number(a.scroll?.[0]) || 0, Number(a.scroll?.[1]) || 0];
        if (!maps.length || (frames < 2 && !scroll[0] && !scroll[1])) continue;
        for (const t of maps) {
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.needsUpdate = true;
        }
        // Never faster than four changes a second: flashing pictures can hurt people.
        this.moving.push({ maps, frames: frames < 2 ? 0 : frames, fps: Math.min(4, Math.max(0.1, Number(a.fps) || 2)), scroll });
      }
    });
  }

  /** Window panes of a realistic map: materials with "glass" in their name. */
  private glaze(root: THREE.Object3D): void {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      for (const mat of [m.material].flat()) {
        if (!isGlass(mat)) continue;
        makeGlass(mat);
        m.userData.pane = true;
      }
    });
  }

  /**
   * A lamp's own fitting must not shade the room from its bulb: the light sits
   * inside it, and its arms and shades would throw petal-shaped patches on the
   * ceiling and floor. Small things with a lamp inside them cast no shadow.
   */
  private bareLamps(scenery: THREE.Object3D): void {
    if (!this.spots.length) return;
    const box = new THREE.Box3(), size = new THREE.Vector3(), at = new THREE.Vector3();
    for (const o of scenery.children) {
      if (box.setFromObject(o).isEmpty()) continue;
      box.getSize(size);
      if (Math.max(size.x, size.y, size.z) > 2.5) continue;
      box.expandByScalar(0.15);
      if (this.spots.some((l) => box.containsPoint(at.set(...l.pos)))) o.traverse((c) => { c.userData.pane = true; });
    }
  }

  /** Glass lets the sun and the lamps through. */
  private clearPanes(root: THREE.Object3D): void {
    if (!this.realistic) return;
    root.traverse((o) => { if (o.userData.pane) o.castShadow = false; });
  }

  /**
   * A realistic map's lamps arrive as lights in its file, at most sixteen of
   * them and all lit at once. They become a list instead, lit a few at a time.
   * Empty nodes named `LAMP_<anything>` are lamps too, for maps with more than
   * the file format's lights allow: `extras` may give `color` ([r, g, b], 0 to
   * 1), `intensity` in candela and `range` in metres.
   */
  private takeLamps(scenery: THREE.Object3D): void {
    scenery.updateMatrixWorld(true);
    const lights: THREE.Object3D[] = [];
    const at = new THREE.Vector3();
    scenery.traverse((o) => {
      const l = o as THREE.PointLight;
      if (l.isPointLight || (o as THREE.SpotLight).isSpotLight) {
        lights.push(o);
        this.spots.push({ pos: l.getWorldPosition(at).toArray() as Vec3, color: l.color.getHex(), intensity: l.intensity, range: l.distance, zone: -1 });
      } else if (/^LAMP_/i.test(o.name) && !o.children.some((c) => (c as THREE.Light).isLight)) {
        const e = o.userData as { color?: number[]; intensity?: number; range?: number };
        const c = Array.isArray(e.color) && e.color.length >= 3 ? color.setRGB(Number(e.color[0]) || 0, Number(e.color[1]) || 0, Number(e.color[2]) || 0) : color.set('#ffd9a8');
        this.spots.push({
          pos: o.getWorldPosition(at).toArray() as Vec3, color: c.getHex(), zone: -1,
          intensity: Math.min(200, Math.max(0, Number(e.intensity) || 6)), range: Math.min(40, Math.max(0, Number(e.range) || 8)),
        });
      }
    });
    for (const l of lights) l.removeFromParent();
    // A list in the scene's extras wins over both: it can hold every lamp of a big map.
    const listed = (scenery.userData as { lamps?: unknown }).lamps;
    if (Array.isArray(listed) && listed.length) {
      this.spots.length = 0;
      for (const e of listed as { pos?: number[]; color?: number[]; intensity?: number; range?: number; flicker?: number }[]) {
        if (!Array.isArray(e?.pos) || e.pos.length !== 3 || !e.pos.every((n) => Number.isFinite(n)) || this.spots.length >= 256) continue;
        const c = Array.isArray(e.color) && e.color.length >= 3 ? color.setRGB(Number(e.color[0]) || 0, Number(e.color[1]) || 0, Number(e.color[2]) || 0) : color.set('#ffd9a8');
        this.spots.push({
          pos: e.pos as Vec3, color: c.getHex(), zone: -1,
          intensity: Math.min(200, Math.max(0, Number(e.intensity) || 6)), range: Math.min(40, Math.max(0, Number(e.range) || 8)),
          ...(Number(e.flicker) > 0 && { flicker: Math.min(1, Number(e.flicker)) }),
        });
      }
    }
  }

  /**
   * For a realistic map: how many lamps shine at once, how many of those cast
   * shadows, how sharp those are, and how many frames pass between their updates.
   */
  setLampLights(n: number, shadows: number, mapSize: number, every: number): void {
    const want = Math.min(n, this.spots.length);
    const cast = Math.min(shadows, want);
    this.shadowEvery = Math.max(1, every);
    if (want === this.slots.length && cast === this.shadowLights && (!cast || this.slots[0]!.light.shadow.mapSize.x === mapSize)) return;
    for (const s of this.slots) {
      this.group.remove(s.light);
      s.light.dispose();
    }
    this.slots.length = 0;
    this.shadowLights = cast;
    for (let i = 0; i < want; i++) {
      const light = new THREE.PointLight('#ffffff', 0, 10, 2);
      if (i < cast) {
        light.castShadow = true;
        light.shadow.mapSize.set(mapSize, mapSize);
        // Starts past the lamp's own shade and fitting, which would otherwise throw a room-wide shadow.
        light.shadow.camera.near = 0.6;
        light.shadow.intensity = 0.8;
        light.shadow.bias = -0.004;
        // The lamp hangs just under the ceiling and grazes it: with less, the ceiling shadows itself outside a bright square.
        light.shadow.normalBias = 0.1;
        light.shadow.radius = 2.5;
        light.shadow.autoUpdate = false;
      }
      this.slots.push({ light, lamp: -1, want: -1, fade: 0 });
      this.group.add(light);
    }
  }

  private place(slot: (typeof this.slots)[number], lamp: number): void {
    slot.lamp = lamp;
    const l = this.spots[lamp];
    if (!l) return;
    slot.light.position.set(...l.pos);
    slot.light.color.setHex(l.color);
    slot.light.distance = l.range;
    slot.light.shadow.camera.far = l.range || 30;
    slot.light.shadow.needsUpdate = true;
  }

  /**
   * Lights the lamps that matter most seen from `cam`. `snap` switches at
   * once, for taking a probe's picture; otherwise a light fades out, moves and
   * fades in. With `makeUp`, the lit lamps of a room also shine for the ones
   * that got no light, so that its picture is not darker for having few lights.
   */
  aimLamps(cam: Vec3, dt: number, snap = false, makeUp = 0): void {
    if (!this.slots.length) return;
    if (this.zoneOf && this.spots.length && this.spots[0]!.zone < 0) for (const s of this.spots) s.zone = this.zoneOf(s.pos);
    this.lampTimer -= dt;
    if (snap || this.lampTimer <= 0) {
      this.lampTimer = 0.2;
      const next = assignLamps(this.spots, cam, this.zoneOf?.(cam) ?? -1, this.slots.map((s) => (snap ? s.lamp : s.want)), this.shadowLights);
      this.slots.forEach((s, i) => { s.want = next[i]!; });
    }
    this.frame++;
    const zone = makeUp ? this.zoneOf?.(cam) ?? -1 : -1;
    const lit = new Set(this.slots.map((s) => s.want));
    let shining = 0, dark = 0;
    if (zone >= 0) this.spots.forEach((l, i) => { if (l.zone === zone) lit.has(i) ? shining += l.intensity : dark += l.intensity; });
    const more = shining > 0 ? 1 + Math.min(3, dark / shining) * makeUp : 1;
    this.slots.forEach((s, i) => {
      if (snap) {
        if (s.lamp !== s.want) this.place(s, s.want);
        s.fade = 1;
      } else if (s.lamp !== s.want) {
        s.fade -= dt * 7;
        if (s.fade <= 0) {
          s.fade = 0;
          this.place(s, s.want);
        }
      } else {
        s.fade = Math.min(1, s.fade + dt * 7);
      }
      const spot = this.spots[s.lamp];
      s.light.intensity = (spot?.intensity ?? 0) * s.fade;
      // A probe's picture is taken at the fire's middling strength.
      if (spot?.flicker) s.light.intensity *= snap ? 1 - spot.flicker / 2 : flicker(spot.flicker, this.clock, s.lamp);
      if (more > 1 && spot?.zone === zone) s.light.intensity *= more;
      // People walk through lamplight, so shadows are redrawn, but in turns.
      if (i < this.shadowLights && (snap || (this.frame + i) % this.shadowEvery === 0)) s.light.shadow.needsUpdate = true;
    });
  }

  /**
   * Sorts the map's furniture into rooms. A prop belongs to the room it stands
   * in. A piece of scenery belongs to a room if it lies wholly inside it and
   * is clearly smaller, which leaves walls, floors and anything shared alone.
   */
  setSight(sight: Sight | null, rooms: readonly ProbeSpec[]): void {
    this.showAll();
    this.sight = sight;
    this.roomThings = rooms.map(() => []);
    this.roomShown = rooms.map(() => true);
    if (!sight) return;
    for (const t of this.placedThings) {
      const r = sight.roomOf(t.at);
      if (r >= 0) this.roomThings[r]!.push(t.o);
    }
    const box = new THREE.Box3(), mid = new THREE.Vector3(), size = new THREE.Vector3();
    for (const o of this.scenery?.children ?? []) {
      if ((o as THREE.Light).isLight || box.setFromObject(o).isEmpty()) continue;
      const r = sight.roomOf(box.getCenter(mid).toArray() as Vec3);
      const room = r >= 0 ? rooms[r]! : null;
      if (!room?.half) continue;
      box.getSize(size);
      const inside = probeDistance(room, box.min.toArray() as Vec3) <= 0 && probeDistance(room, box.max.toArray() as Vec3) <= 0;
      if (inside && Math.max(size.x, size.z) < Math.max(room.half[0], room.half[2]) * 1.2) this.roomThings[r]!.push(o);
    }
  }

  /** Draws only the furniture of rooms that can be seen from `eye`. */
  cull(eye: Vec3): void {
    const seen = this.sight && sightSwitch.on ? this.sight.seenFrom(eye) : null;
    this.roomThings.forEach((things, r) => {
      const show = !seen || seen[r]!;
      if (show === this.roomShown[r]) return;
      this.roomShown[r] = show;
      for (const o of things) o.visible = show;
    });
  }

  /** Brings every room's furniture back, for a picture of the whole map. */
  showAll(): void {
    this.roomThings.forEach((things, r) => {
      if (this.roomShown[r]) return;
      this.roomShown[r] = true;
      for (const o of things) o.visible = true;
    });
  }

  /** The lamp lights as they shine now, for lighting things drawn outside the map's scene. */
  lampLights(): readonly THREE.PointLight[] {
    return this.slots.map((s) => s.light);
  }

  /** How many lamps may shine at once. Changing it recompiles materials, so do it rarely. */
  setLampBudget(n: number): void {
    const want = Math.min(n, this.lamps.length);
    while (this.lights.length > want) this.group.remove(this.lights.pop()!);
    while (this.lights.length < want) {
      const l = new THREE.PointLight('#ffffff', 0, 10, 2);
      this.lights.push(l);
      this.group.add(l);
    }
    this.lampTimer = 0;
  }

  /** Hands the light budget to the lamps nearest the camera. */
  update(dt: number, cam: THREE.Vector3, time: number): void {
    this.clock = time;
    this.flames?.update(time);
    for (const m of this.moving) {
      const u = m.scroll[0] * time, v = m.frames ? (Math.floor(time * m.fps) % m.frames) / m.frames : m.scroll[1] * time;
      for (const t of m.maps) t.offset.set(u - Math.floor(u), v - Math.floor(v));
    }
    if (this.realistic) this.aimLamps(cam.toArray() as Vec3, dt);
    else this.lampTimer -= dt;
    if (this.lights.length && this.lampTimer <= 0) {
      this.lampTimer = 0.25;
      const d = (l: Lamp) => (l.pos[0] - cam.x) ** 2 + (l.pos[1] - cam.y) ** 2 + (l.pos[2] - cam.z) ** 2;
      const near = this.lights.length >= this.lamps.length ? this.lamps : [...this.lamps].sort((a, b) => d(a) - d(b));
      this.lights.forEach((light, i) => {
        const l = near[i]!;
        light.position.set(...l.pos);
        light.color.set(l.color);
        light.distance = l.range;
        // Candela with inverse-square falloff, as the maps were tuned.
        light.intensity = l.intensity;
      });
    }
    if (this.marker.visible) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 6);
      this.markerMat.color.set(INK.mustard).lerp(color.set(INK.cream), pulse * 0.6);
    }
  }

  /** Rings the prop the player could turn into, or a copy of one that stands at `at`. -1 clears it. */
  highlight(index: number, at?: { prop: string; pos: Vec3; yaw: number }): void {
    const key = at ? at.prop : index;
    if (key === this.marked) {
      if (at) {
        this.marker.position.set(...at.pos);
        this.marker.rotation.y = at.yaw;
      }
      return;
    }
    this.marked = key;
    this.marker.clear();
    const p = at ?? this.placed.get(index);
    const m = p && this.model(p.prop);
    if (!p || !m) {
      this.marker.visible = false;
      return;
    }
    const [sx, sy, sz] = m.def.size;
    const grow = 0.07;
    const shell = (geo: THREE.BufferGeometry): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo, this.markerMat);
      mesh.scale.set(1 + grow / sx, 1 + grow / sy, 1 + grow / sz);
      mesh.position.y = (-sy / 2) * (grow / sy);
      return mesh;
    };
    if (m.opaque) this.marker.add(shell(m.opaque));
    if (m.glass) this.marker.add(shell(m.glass));
    if (m.glb) {
      const box = new THREE.BoxGeometry(sx, sy, sz).translate(0, sy / 2, 0);
      this.owned.push(box);
      this.marker.add(shell(box));
    }
    this.marker.position.set(...p.pos);
    this.marker.rotation.y = p.yaw;
    this.marker.visible = true;
  }

  /** Where a shot from `from` to `to` met the scenery, if it ended on any. */
  raycast(from: Vec3, to: Vec3): WorldHit | null {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const dist = a.distanceTo(b);
    if (dist < 1e-3) return null;
    this.ray.set(a, b.sub(a).divideScalar(dist));
    this.ray.far = dist + 0.6;
    for (const hit of this.ray.intersectObjects(this.solid, true)) {
      if (hit.distance < dist - 0.6 || !hit.face) continue;
      const normal = hit.face.normal.clone();
      const obj = hit.object as THREE.InstancedMesh;
      if (obj.isInstancedMesh && hit.instanceId !== undefined) {
        const m = new THREE.Matrix4();
        obj.getMatrixAt(hit.instanceId, m);
        normal.transformDirection(m);
      }
      normal.transformDirection(hit.object.matrixWorld);
      if (normal.dot(this.ray.ray.direction) > 0) normal.negate();
      return { point: hit.point, normal };
    }
    return null;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.slots.forEach((s) => s.light.dispose());
    this.owned.forEach((o) => o.dispose());
  }
}
