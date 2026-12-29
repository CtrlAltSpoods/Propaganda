/**
 * Looks round the realistic maps for places worth photographing: one contact sheet per map.
 *
 *   npx tsx tools/ad/scout.ts <map id> ...      writes test-output/scout/<id>.jpg
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { createServer } from 'vite';
import { launchChrome } from '../chrome.ts';

const ids = process.argv.slice(2);
mkdirSync('test-output/scout', { recursive: true });
const server = await createServer({ server: { port: 5310, strictPort: false }, logLevel: 'warn' });
await server.listen();
const browser = await launchChrome();
for (const id of ids) {
  const tiles: Buffer[] = [];
  for (const spot of [0, 3, 8, 10, 12, 14, 16, 18, 20]) {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    page.on('pageerror', (e) => console.log(`[page error] ${id}: ${e.message}`));
    await page.goto(`http://localhost:${server.config.server.port}/render/preview.html?glb=/packs/${id}/map.glb&people=0&panel=0&fx=0&q=high&frames=30&t=3&spot=${spot}`);
    await page.waitForFunction(() => document.title.startsWith('done'), null, { timeout: 180_000 });
    const url = await page.evaluate(() => (window as unknown as { shot: string }).shot);
    tiles.push(await sharp(Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')).resize(640, 360).toBuffer());
    await page.close();
  }
  await sharp({ create: { width: 1920, height: 1080, channels: 3, background: '#000' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % 3) * 640, top: Math.floor(i / 3) * 360 })))
    .jpeg({ quality: 85 }).toFile(`test-output/scout/${id}.jpg`);
  console.log(id);
}
await browser.close();
await server.close();
