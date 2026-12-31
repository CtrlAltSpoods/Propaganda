/**
 * Builds the Moonglow Mall for its tests: the real building with
 * flat colours in place of the scans and every prop as a plain box of its true
 * size, compressed the way the baked file is, and read by the game's own code.
 */
import { buildNav } from '../server/game/bots.ts';
import { parseGlbMap } from '../shared/maps/glb.ts';
import { activeProps } from '../shared/maps/index.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import { Builder, compress, createIo } from '../tools/realistic/kit.ts';
import { MALL_ITEMS, planProps, SIZES } from '../tools/realistic/mall_props.ts';
import { buildMall, flatMaterials, type Mall, planMall } from '../tools/realistic/mall_shell.ts';
import type { Built as Hotel } from './map-hotel-build.ts';

export interface Built extends Omit<Hotel, 'hotel'> { mall: Mall }

let built: Promise<Built> | null = null;

export function mallForTests(): Promise<Built> {
  built ??= (async () => {
    const io = await createIo(), b = new Builder(io, 'Moonglow Mall'), mall = planMall(), material = flatMaterials(b);
    const boxes = new Map<string, ReturnType<typeof b.doc.createMesh>>(), wood = material('walnut');
    for (const p of planProps(mall)) {
      if (!boxes.has(p.item)) {
        const [w, h, d] = SIZES[p.item], part = new Builder(io, p.item);
        part.slab('x', [-w / 2, 0, -d / 2], [w / 2, h, d / 2], part.plain('x', [1, 1, 1]), 1);
        await part.finish();
        const from = part.doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
        const copy = (name: string, type: 'VEC3' | 'SCALAR') => {
          const a = name === 'index' ? from.getIndices()! : from.getAttribute(name)!;
          return b.doc.createAccessor().setType(type).setArray(a.getArray()!.slice()).setBuffer(b.doc.getRoot().listBuffers()[0] ?? b.doc.createBuffer());
        };
        boxes.set(p.item, b.doc.createMesh(p.item).addPrimitive(b.doc.createPrimitive().setMaterial(wood).setIndices(copy('index', 'SCALAR')).setAttribute('POSITION', copy('POSITION', 'VEC3')).setAttribute('NORMAL', copy('NORMAL', 'VEC3'))));
      }
      b.scene.addChild(b.doc.createNode(`PROP_${MALL_ITEMS[p.item].name}${p.optional ? '_OPT' : ''}`).setMesh(boxes.get(p.item)!).setTranslation(p.pos).setRotation([0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)]));
    }
    buildMall(b, mall, material);
    await b.finish();
    const { glb: bytes } = await compress(io, b.doc, null);
    const { map, warnings } = await parseGlbMap(bytes, { id: 'mall', name: 'Moonglow Mall', glbUrl: '/packs/mall/map.glb', checkAll: true, packed: true });
    const world = createCollisionWorld(map, activeProps(map.def, 1));
    return { mall, bytes, map, warnings, world, nav: buildNav(world, map) };
  })();
  return built;
}
