// Renders SVG files to PNG with the pre-installed Chromium. Usage: node render.mjs a.svg[:scale] b.svg ...
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';

const jobs = process.argv.slice(2).map((a) => {
  const [file, scale] = a.split('::');
  return { file, scale: Number(scale || 1) };
});
const browser = await chromium.launch();
for (const { file, scale } of jobs) {
  const src = fs.readFileSync(file, 'utf8');
  const m = src.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  const w = Math.round(Number(m[1]) * scale), h = Math.round(Number(m[2]) * scale);
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${src.replace(/width="[\d.]+" height="[\d.]+"/, `width="${w}" height="${h}"`)}</body></html>`,
  );
  await page.screenshot({ path: file.replace(/\.svg$/, '.png'), omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
  await page.close();
}
await browser.close();
