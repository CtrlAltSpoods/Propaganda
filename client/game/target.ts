/** Which object a prop is pointing at to copy. */
import { DISGUISE_RANGE } from '../../shared/constants.ts';
import { rayBox } from '../../shared/geometry.ts';
import { getProp } from '../../shared/props/catalog.ts';
import type { ActiveProp, LoadedMap, RayHit, Vec3 } from '../../shared/types.ts';

/** Something that looks like an object of the map and is not: a decoy or a disguised player. */
export interface Standing {
  prop: string;
  pos: Vec3;
  yaw: number;
}

export interface Target {
  /** In MapDef.props. */
  index: number;
  /** Set for a decoy or a player; `index` is then an object of the same kind. */
  at?: Standing;
}

/**
 * Decoys and disguised players can be copied like the objects they pose as. If they could not,
 * pointing at things would show which of them are real.
 */
export function pickTarget(
  origin: Vec3, dir: Vec3, hit: RayHit | null, from: Vec3, wearing: string | null,
  map: LoadedMap, active: readonly ActiveProp[], standing: readonly Standing[],
): Target | null {
  let near = hit?.distance ?? DISGUISE_RANGE + 2;
  let at: Standing | null = null;
  for (const s of standing) {
    const size = getProp(map, s.prop)?.size;
    const d = size ? rayBox(origin, dir, s.pos, s.yaw, size) : null;
    if (d !== null && d < near) [near, at] = [d, s];
  }
  const what = at ?? (hit && hit.propIndex >= 0 ? map.def.props[hit.propIndex] : null);
  if (!what || what.prop === wearing) return null;
  if (Math.hypot(what.pos[0] - from[0], what.pos[1] - from[1], what.pos[2] - from[2]) > DISGUISE_RANGE) return null;
  if (!at) return { index: hit!.propIndex };
  const same = active.find((a) => a.prop === what.prop);
  return same ? { index: same.index, at: { prop: at.prop, pos: at.pos, yaw: at.yaw } } : null;
}
