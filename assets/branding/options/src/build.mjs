// Builds every option's logo and icon as SVG and PNG into the folder above, then the contact sheet.
// Usage: npm install && sh fetch-fonts.sh && node build.mjs [option numbers]
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const OUT = process.env.OUT || '..';
const want = process.argv.slice(2).map(Number);
const files = [];
for (const f of fs.readdirSync('concepts').sort()) {
  const n = Number(f.match(/^(\d+)/)[1]);
  if (want.length && !want.includes(n)) continue;
  const m = await import('./concepts/' + f);
  fs.writeFileSync(`${OUT}/option-${n}-logo.svg`, m.logo());
  fs.writeFileSync(`${OUT}/option-${n}-icon.svg`, m.icon());
  files.push(`${OUT}/option-${n}-logo.svg`, `${OUT}/option-${n}-icon.svg`);
}
execFileSync('node', ['render.mjs', ...files], { stdio: 'inherit' });
execFileSync('node', ['sheet.mjs'], { stdio: 'inherit', env: { ...process.env, OUT } });
