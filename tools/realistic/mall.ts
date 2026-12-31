/**
 * Bakes Moonglow Mall: the building from `mall_shell.ts`, its materials from
 * `mall_paint.ts` and the things in it from `mall_props.ts`. Writes
 *
 *   <out>/map.glb        desktop
 *   <out>/map.lite.glb   phones and Low quality
 *
 *   npm run packs:bake mall
 *
 * where <out> is packs/mall. The folder's name is the map's id. `--quick` makes
 * a small desktop file only, for looking at while working.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PACKS } from './fetch.ts';
import { Builder, createIo, writeVariant } from './kit.ts';
import { materials } from './mall_paint.ts';
import { dress, furnish, liteTriangles } from './mall_props.ts';
import { buildMall, planMall } from './mall_shell.ts';

export async function bakeMall(out: string, quick = false): Promise<void> {
  const io = await createIo(), b = new Builder(io, 'Moonglow Mall'), mall = planMall();
  console.log('Fetching surfaces');
  const material = await materials(b);
  console.log('Furnishing');
  const placed = await furnish(b, mall);
  await dress(b, mall);
  buildMall(b, mall, material);
  await b.finish();
  console.log(`${placed.length} props of ${new Set(placed.map((p) => p.item)).size} kinds, ${mall.lamps.length} lamps. Compressing`);
  const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
  const desktop = await writeVariant(io, b.doc, join(out, 'map.glb'), { textureSize: quick ? 256 : 1024, quality: quick ? 60 : 170, sharpNormals: false });
  console.log(`desktop ${mb(desktop.bytes)} (textures ${mb(desktop.textures)})`);
  if (quick) return;
  const lite = await writeVariant(io, b.doc, join(out, 'map.lite.glb'), { textureSize: 384, quality: 128, sharpNormals: false, budget: liteTriangles });
  console.log(`lite ${mb(lite.bytes)} (textures ${mb(lite.textures)})`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) {
  const quick = process.argv.includes('--quick');
  await bakeMall(process.argv.slice(2).find((a) => !a.startsWith('--')) ?? join(PACKS, 'mall'), quick);
}
