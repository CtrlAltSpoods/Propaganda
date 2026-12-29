/**
 * Builds the Night Market for its tests: the real streets and buildings with
 * flat colours in place of the scans and every prop as a plain box of its true
 * size, compressed the way the baked file is, and read by the game's own code.
 */
import { buildNav } from '../server/game/bots.ts';
import { parseGlbMap } from '../shared/maps/glb.ts';
import { activeProps } from '../shared/maps/index.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import { Builder, compress, createIo } from '../tools/realistic/kit.ts';
import { MARKET_ITEMS, planProps, SIZES } from '../tools/realistic/market_props.ts';
import { buildMarket, flatMaterials, type Market, planMarket } from '../tools/realistic/market_shell.ts';
import type { Built as Hotel } from './map-hotel-build.ts';

export interface Built extends Omit<Hotel, 'hotel'> { market: Market }

let built: Promise<Built> | null = null;

export function marketForTests(): Promise<Built> {
  built ??= (async () => {
    const io = await createIo(), b = new Builder(io, 'Night Market'), market = planMarket(), material = flatMaterials(b);
    const boxes = new Map<string, ReturnType<typeof b.doc.createMesh>>(), wood = material('wood');
    for (const p of planProps(market)) {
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
      b.scene.addChild(b.doc.createNode(`PROP_${MARKET_ITEMS[p.item].name}${p.optional ? '_OPT' : ''}`).setMesh(boxes.get(p.item)!).setTranslation(p.pos).setRotation([0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)]));
    }
    buildMarket(b, market, material);
    await b.finish();
    const { glb: bytes } = await compress(io, b.doc, null);
    const { map, warnings } = await parseGlbMap(bytes, { id: 'nightmarket', name: 'Night Market', glbUrl: '/packs/nightmarket/map.glb', checkAll: true, packed: true });
    const world = createCollisionWorld(map, activeProps(map.def, 1));
    return { market, bytes, map, warnings, world, nav: buildNav(world, map) };
  })();
  return built;
}
