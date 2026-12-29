/**
 * Builds the Grand Hotel for its tests: the real building with flat colours
 * in place of the scans and a plain box as the prop in each room, compressed
 * the way the baked file is, and read by the game's own import code.
 */
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { buildNav } from '../server/game/bots.ts';
import { moveParams } from '../shared/constants.ts';
import { parseGlbMap } from '../shared/maps/glb.ts';
import { activeProps } from '../shared/maps/index.ts';
import { createCollisionWorld, type CollisionWorld } from '../shared/physics/index.ts';
import type { LoadedMap, MoveState, PropDef, Vec3 } from '../shared/types.ts';
import { buildHotel, flatMaterials, type Hotel, planHotel, standIns } from '../tools/realistic/hotel_shell.ts';
import { Builder, compress, createIo } from '../tools/realistic/kit.ts';

export interface Built {
  hotel: Hotel;
  bytes: Uint8Array;
  map: LoadedMap;
  warnings: string[];
  world: CollisionWorld;
  nav: ReturnType<typeof buildNav>;
}

let built: Promise<Built> | null = null;

export function hotelForTests(): Promise<Built> {
  built ??= (async () => {
    const io = await createIo();
    const b = new Builder(io, 'Grand Hotel');
    const hotel = planHotel();
    const material = flatMaterials(b);
    standIns(b, hotel, material('wood'));
    buildHotel(b, hotel, material);
    await b.finish();
    const { glb: bytes } = await compress(io, b.doc, null);
    const { map, warnings } = await parseGlbMap(bytes, { id: 'hotel', name: 'Grand Hotel', glbUrl: '/packs/hotel/map.glb', checkAll: true, packed: true });
    const world = createCollisionWorld(map, activeProps(map.def, 1));
    return { hotel, bytes, map, warnings, world, nav: buildNav(world, map) };
  })();
  return built;
}

/** The solid triangles as something rays can be cast at. */
export function solidOf(map: LoadedMap): MeshBVH {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(map.triangles!, 3));
  return new MeshBVH(g);
}

/**
 * Walks from one place to another with the game's own movement, along the
 * way a bot would take. Returns where the walker ended up.
 */
export function stroll(h: Pick<Built, 'nav' | 'world'>, from: Vec3, to: Vec3, prop: PropDef | null = null, seconds = 90): { end: Vec3; arrived: boolean; top: number } {
  const path = h.nav.path(from, to);
  if (!path) return { end: from, arrived: false, top: from[1] };
  const params = moveParams(prop ? 'prop' : 'hunter', prop, false);
  const state: MoveState = { pos: [...from], vel: [0, 0, 0], grounded: false };
  let next = 0, top = from[1];
  for (let step = 0; step < seconds * 60 && next < path.length; step++) {
    const target = path[next]!;
    const dx = target[0] - state.pos[0], dz = target[2] - state.pos[2];
    if (Math.hypot(dx, dz) < 0.3) {
      next++;
      continue;
    }
    h.world.step(state, { seq: step, mx: 0, mz: 1, yaw: Math.atan2(-dx, -dz), pitch: 0, buttons: 0 }, params);
    top = Math.max(top, state.pos[1]);
  }
  const end = state.pos;
  return { end, arrived: next >= path.length && Math.hypot(end[0] - to[0], end[2] - to[2]) < 1 && Math.abs(end[1] - to[1]) < 0.6, top };
}
