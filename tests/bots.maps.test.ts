// Bots on the real maps with the real collision world: every starting place must connect.
import { expect, it } from 'vitest';
import { buildNav } from '../server/game/bots.ts';
import { activeProps, BUILTIN_MAPS } from '../shared/maps/index.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';

it.each(BUILTIN_MAPS.map((m) => [m.id, m] as const))('%s: bots can walk between all spawns', (_id, def) => {
  const world = createCollisionWorld({ def }, activeProps(def, 1));
  const nav = buildNav(world, { def });
  const from = def.spawns.hunters[0]!.pos;
  const cutOff = def.spawns.props.filter((s) => {
    const path = nav.path(from, s.pos);
    const end = path?.[path.length - 1];
    return !end || Math.hypot(end[0] - s.pos[0], end[2] - s.pos[2]) > 1 || Math.abs(end[1] - s.pos[1]) > 0.5;
  });
  expect(cutOff.map((s) => s.pos.join(', '))).toEqual([]);
  world.dispose();
});
