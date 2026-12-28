import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STICK_RADIUS, isTap, stickMove } from '../client/game/touch.ts';
import { isIos, startsWithTouch } from '../client/ui/device.ts';

describe('the on-screen stick', () => {
  it('does nothing while the thumb rests near the middle', () => {
    expect(stickMove(0, 0)).toMatchObject({ mx: 0, mz: 0, sprint: false });
    expect(stickMove(4, -5)).toMatchObject({ mx: 0, mz: 0, sprint: false });
  });

  it('goes forwards when pushed up the screen, and sideways with the thumb', () => {
    const up = stickMove(0, -STICK_RADIUS * 0.8);
    expect(up.mz).toBe(1);
    expect(up.mx).toBe(0);
    expect(up.sprint).toBe(false);
    expect(stickMove(STICK_RADIUS * 0.8, 0).mx).toBe(1);
    expect(stickMove(0, STICK_RADIUS * 0.8).mz).toBe(-1);
  });

  it('walks slowly when pushed a little', () => {
    const { mz } = stickMove(0, -STICK_RADIUS * 0.4);
    expect(mz).toBeGreaterThan(0.2);
    expect(mz).toBeLessThan(0.7);
  });

  it('sprints only at the edge, and never asks for more than full speed', () => {
    expect(stickMove(0, -STICK_RADIUS * 0.9).sprint).toBe(false);
    const far = stickMove(300, -300);
    expect(far.sprint).toBe(true);
    expect(Math.hypot(far.mx, far.mz)).toBeLessThanOrEqual(1.01);
    expect(Math.hypot(...far.knob)).toBeCloseTo(STICK_RADIUS, 5);
  });

  it('sends short numbers', () => {
    const { mx, mz } = stickMove(17, -23);
    expect(String(mx).length).toBeLessThanOrEqual(5);
    expect(String(mz).length).toBeLessThanOrEqual(5);
  });
});

describe('taps', () => {
  it('are short and still', () => {
    expect(isTap(120, 3, -2)).toBe(true);
    expect(isTap(600, 0, 0)).toBe(false);
    expect(isTap(100, 30, 0)).toBe(false);
  });
});

describe('which device this is', () => {
  it('begins with touch on phones and tablets, and with the mouse on a touch laptop', () => {
    expect(startsWithTouch({ coarse: true, touchPoints: 5, canLock: false })).toBe(true); // iPhone
    expect(startsWithTouch({ coarse: true, touchPoints: 5, canLock: true })).toBe(true); // Android phone
    expect(startsWithTouch({ coarse: false, touchPoints: 5, canLock: false })).toBe(true); // iPad with a trackpad
    expect(startsWithTouch({ coarse: false, touchPoints: 10, canLock: true })).toBe(false); // touch laptop
    expect(startsWithTouch({ coarse: false, touchPoints: 0, canLock: true })).toBe(false); // desktop
  });

  it('knows an iPad even when it says it is a Mac', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)', 'iPhone', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0)).toBe(false);
    expect(isIos('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Win32', 10)).toBe(false);
  });
});

describe('the Home Screen web app', () => {
  const page = readFileSync('client/index.html', 'utf8');
  const manifest = JSON.parse(readFileSync('client/public/manifest.webmanifest', 'utf8')) as { display: string; icons: { src: string }[] };

  it('is offered by the page, and reaches under the notch', () => {
    expect(page).toContain('rel="manifest"');
    expect(page).toContain('apple-mobile-web-app-capable');
    expect(page).toContain('viewport-fit=cover');
  });

  it('opens without browser bars, with icons that exist', () => {
    expect(manifest.display).toBe('fullscreen');
    for (const icon of manifest.icons) expect(readFileSync(`client/public${icon.src}`).length).toBeGreaterThan(500);
    expect(readFileSync('client/public/apple-touch-icon.png').length).toBeGreaterThan(500);
  });
});
