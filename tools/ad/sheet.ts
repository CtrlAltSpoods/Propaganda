/** One numbered sheet per folder of test-output/play: npx tsx tools/ad/sheet.ts <map id> ... */
import { readdirSync } from 'node:fs';
import sharp from 'sharp';

await Promise.all(process.argv.slice(2).map(async (id) => {
  const dir = `test-output/play/${id}`;
  const names = readdirSync(dir).filter((n) => /^\d/.test(n)).sort();
  const w = 384, h = 216, across = 5;
  const tiles = await Promise.all(names.map((n) => sharp(`${dir}/${n}`).resize(w, h)
    .composite([{ input: Buffer.from(`<svg width="60" height="26"><rect width="60" height="26"/><text x="6" y="20" font-size="20" fill="#fff" font-family="Arial">${n.slice(0, 2)}</text></svg>`), left: 0, top: 0 }]).toBuffer()));
  await sharp({ create: { width: w * across, height: h * Math.ceil(names.length / across), channels: 3, background: '#000' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % across) * w, top: Math.floor(i / across) * h }))).jpeg({ quality: 82 }).toFile(`${dir}/_sheet.jpg`);
}));
