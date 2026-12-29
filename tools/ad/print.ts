/** Prints assets/ad/discord.html as the picture for the Discord post: npx tsx tools/ad/print.ts */
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { launchChrome } from '../chrome.ts';

const browser = await launchChrome();
const page = await browser.newPage({ viewport: { width: 1920, height: 1200 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL('assets/ad/discord.html').href);
await page.evaluate(() => document.fonts.ready.then(() => undefined));
await page.waitForTimeout(300);
const png = await page.screenshot();
await browser.close();
await sharp(png).png({ compressionLevel: 9 }).toFile('assets/ad/propergander-discord.png');
// The size Discord shows it at in a chat on a computer, to judge it by.
await sharp(png).resize(550).png().toFile('test-output/ad-in-chat.png');
