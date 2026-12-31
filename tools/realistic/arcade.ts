/**
 * Bakes Hyperglow Arcade: the building from `arcade_shell.ts`, its materials
 * from `arcade_paint.ts` and the things in it from `arcade_props.ts`. Writes
 *
 *   <out>/map.glb        desktop
 *   <out>/map.lite.glb   phones and Low quality
 *
 *   npm run packs:bake arcade
 *
 * where <out> is packs/arcade. The folder's name is the map's id. `--quick`
 * makes a small desktop file only, for looking at while working.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { materials } from './arcade_paint.ts';
import { furnish, liteTriangles } from './arcade_props.ts';
import { buildArcade, looksOf, planArcade } from './arcade_shell.ts';
import { PACKS } from './fetch.ts';
import { Builder, createIo, writeVariant } from './kit.ts';

export async function bakeArcade(out: string, quick = false): Promise<void> {
  const io = await createIo(), b = new Builder(io, 'Hyperglow Arcade'), arcade = planArcade();
  console.log('Fetching surfaces');
  const material = await materials(b, looksOf(arcade));
  console.log('Furnishing');
  const placed = await furnish(b, arcade);
  buildArcade(b, arcade, material);
  await b.finish();
  console.log(`${placed.length} props of ${new Set(placed.map((p) => p.item)).size} kinds, ${arcade.lamps.length} lamps. Compressing`);
  const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
  const desktop = await writeVariant(io, b.doc, join(out, 'map.glb'), { textureSize: quick ? 256 : 1024, quality: quick ? 60 : 170, sharpNormals: false });
  console.log(`desktop ${mb(desktop.bytes)} (textures ${mb(desktop.textures)})`);
  if (quick) return;
  const lite = await writeVariant(io, b.doc, join(out, 'map.lite.glb'), { textureSize: 384, quality: 128, sharpNormals: false, budget: liteTriangles });
  console.log(`lite ${mb(lite.bytes)} (textures ${mb(lite.textures)})`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) {
  const quick = process.argv.includes('--quick');
  await bakeArcade(process.argv.slice(2).find((a) => !a.startsWith('--')) ?? join(PACKS, 'arcade'), quick);
}
