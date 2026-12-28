// Builds the contact sheet of all eight options.
import fs from 'node:fs';
const OUT = process.env.OUT || '..';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const names = ['The Lampshade Gander', 'Eyes Peeled', 'The Cone', 'Ministry of Plain Sight', 'The Searchlight', 'The Monogram', 'The Crate', 'Props of the World'];
const b64 = (f) => fs.readFileSync(f).toString('base64');
const img = (f) => `data:image/png;base64,${b64(f)}`;
const cells = names.map((n, i) => `
  <div class="cell"><div class="head"><span class="num">${i + 1}</span><span class="name">${n}</span></div>
  <div class="body"><div class="logo"><img src="${img(`${OUT}/option-${i + 1}-logo.png`)}"></div>
  <div class="icons"><img class="big" src="${img(`${OUT}/option-${i + 1}-icon.png`)}"><div class="small"><img width="72" src="${img(`${OUT}/option-${i + 1}-icon.png`)}"><img width="36" src="${img(`${OUT}/option-${i + 1}-icon.png`)}"></div></div></div></div>`).join('');
const html = `<html><head><style>
@font-face{font-family:Anton;src:url(data:font/ttf;base64,${b64('fonts/Anton-Regular.ttf')})}
@font-face{font-family:Bebas;src:url(data:font/ttf;base64,${b64('fonts/BebasNeue-Regular.ttf')})}
body{margin:0;background:#2e2b2c;font-family:Bebas;width:2400px}
h1{font-family:Anton;font-weight:400;color:#f3e3c3;font-size:64px;margin:0;padding:44px 60px 6px;letter-spacing:2px}
h1 span{color:#e8b23d}
p{color:#f3e3c3;opacity:.75;font-size:34px;letter-spacing:3px;margin:0;padding:0 60px 30px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:28px;padding:0 60px 60px}
.cell{background:#ece4d2;border-radius:22px;overflow:hidden}
.head{background:#d6332a;color:#f3e3c3;display:flex;align-items:center;gap:22px;padding:10px 26px}
.num{font-family:Anton;font-size:54px;line-height:1.1}
.name{font-size:44px;letter-spacing:4px;padding-top:6px}
.body{display:flex;align-items:center;height:470px;padding:22px 26px;box-sizing:border-box;gap:26px}
.logo{flex:1;height:100%;display:flex;align-items:center;justify-content:center;min-width:0}
.logo img{max-width:100%;max-height:100%}
.icons{display:flex;flex-direction:column;align-items:center;gap:18px}
.big{width:230px}
.small{display:flex;align-items:center;gap:18px;background:#2e2b2c;border-radius:14px;padding:14px 20px}
</style></head><body><h1>PROPERGANDER <span>LOGO AND ICON OPTIONS</span></h1><p>EIGHT DIRECTIONS · EACH WITH A LOGO AND A MATCHING ICON, SHOWN LARGE AND AT TASKBAR SIZE</p><div class="grid">${cells}</div></body></html>`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 2400, height: 1000 } });
await p.setContent(html);
await p.screenshot({ path: `${OUT}/propergander-options.png`, fullPage: true });
await b.close();
