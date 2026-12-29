/**
 * The browser every tool here uses: Chrome with no window, which never takes the
 * real mouse. Someone may be working on this computer while the tests run, and
 * even without a window Chrome holds the computer's own pointer when a page asks
 * for it. So pages get a stand-in for pointer lock that looks the same to them.
 */
import { chromium, type Browser, type Page } from 'playwright-core';

const FAKE_LOCK = `(() => {
  let held = null;
  const hold = (el) => {
    if (held === el) return;
    held = el;
    setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')));
  };
  Element.prototype.requestPointerLock = function () { hold(this); return Promise.resolve(); };
  Document.prototype.exitPointerLock = () => hold(null);
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => held });
  // Esc lets go, and the page is not told of the key.
  addEventListener('keydown', (ev) => {
    if (!held || ev.code !== 'Escape') return;
    ev.stopImmediatePropagation();
    hold(null);
  }, true);
})()`;

/** `args` come on top of those that make Chrome draw with the graphics card. */
export async function launchChrome(args: string[] = []): Promise<Browser> {
  const browser = await chromium.launch({
    channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', ...args],
  });
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await newContext(options);
    await context.addInitScript(FAKE_LOCK);
    return context;
  };
  browser.newPage = async (options) => (await browser.newContext(options)).newPage();
  return browser;
}

/** Presses "Play as guest", and "Continue as guest" where the server offers Discord too and the page asks. */
export async function enterAsGuest(page: Page, press: 'click' | 'tap' = 'click'): Promise<void> {
  await page.getByRole('button', { name: 'Play as guest' })[press]();
  const sure = page.getByRole('button', { name: 'Continue as guest' });
  await sure.or(page.locator('.home, .lobby, .loading').filter({ visible: true })).first().waitFor();
  if (await sure.isVisible()) await sure[press]();
}