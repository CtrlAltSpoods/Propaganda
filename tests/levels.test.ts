import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Logger } from '../server/contracts.ts';
import { createLevelBook, GUEST_MS, openLevelBook } from '../server/levels/book.ts';
import { DEFAULT_HUNTER, HUNTERS, unlocked } from '../shared/hunters.ts';
import { levelFor, MAX_LEVEL, roundXp, XP, xpAt, type RoundTally } from '../shared/levels.ts';

const quiet: Logger = { info() {}, warn() {}, error() {} };
const dirs: string[] = [];
afterEach(async () => { for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true }); });
async function temp() {
  const dir = await mkdtemp(path.join(tmpdir(), 'propergander-levels-'));
  dirs.push(dir);
  return path.join(dir, 'data', 'levels.json');
}
const tally = (t: Partial<RoundTally> = {}): RoundTally => ({ acted: true, won: false, survived: false, hid: 0, people: 0, bots: 0, taunts: 0, ...t });

describe('hunters', () => {
  it('start with one for everyone, and unlock in order within reach', () => {
    expect(HUNTERS[0]).toMatchObject({ id: DEFAULT_HUNTER, level: 1, drawn: true });
    expect(new Set(HUNTERS.map((m) => m.id)).size).toBe(HUNTERS.length);
    const levels = HUNTERS.map((m) => m.level);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
    expect(levels.at(-1)).toBeLessThanOrEqual(MAX_LEVEL);
    expect(unlocked('nobody', MAX_LEVEL)).toBe(false);
  });
});

describe('levels', () => {
  it('begin at the experience they say', () => {
    expect([1, 2, 3, 4, 5].map(xpAt)).toEqual([0, 100, 250, 450, 700]);
    for (let l = 2; l <= MAX_LEVEL; l++) expect([levelFor(xpAt(l) - 1), levelFor(xpAt(l))]).toEqual([l - 1, l]);
    expect(levelFor(1e9)).toBe(MAX_LEVEL);
  });

  it('reward both sides, and unlock the first model within two good rounds', () => {
    const prop = roundXp(tally({ won: true, survived: true, hid: 1, taunts: 9 }), 210, true)!;
    const hunter = roundXp(tally({ won: true, people: 3 }), 150, true)!;
    expect(prop).toMatchObject({ total: XP.part + XP.win + XP.survive + XP.hiding + XP.tauntMax, limit: null });
    expect(hunter).toMatchObject({ total: XP.part + XP.win + 3 * XP.catch, limit: null });
    expect(prop.total).toBeGreaterThanOrEqual(xpAt(2));
    expect(hunter.total).toBeGreaterThanOrEqual(xpAt(2));
  });

  it('give little for a rush, a quarter among bots, and nothing for standing by', () => {
    expect(roundXp(tally({ won: true, people: 1 }), 6.9, true)).toMatchObject({ total: 6, limit: 'short' });
    expect(roundXp(tally({ won: true, bots: 10 }), 210, false)).toMatchObject({ total: 25, limit: 'bots' });
    expect(roundXp(tally({ acted: false, won: true }), 210, true)).toBeNull();
    expect(roundXp(tally(), 0, true)).toBeNull();
  });
});

describe('the book of levels', () => {
  it('limits what bots give in a day', () => {
    let now = 1e12;
    const book = createLevelBook({ now: () => now });
    expect([book.award('d_1', 80, true), book.award('d_1', 80, true), book.award('d_1', 80, true)]).toEqual([80, 20, 0]);
    expect(book.award('d_1', 80, false)).toBe(80);
    now += 24 * 3600_000;
    expect(book.award('d_1', 30, true)).toBe(30);
    expect(book.get('d_1').xp).toBe(210);
  });

  it('allows only unlocked hunters, also after experience is taken back', () => {
    const book = createLevelBook();
    expect(book.choose('d_1', 'gander')).toBe(false);
    expect(book.choose('d_1', 'nobody')).toBe(false);
    book.award('d_1', 120, false);
    expect(book.choose('d_1', 'gander')).toBe(true);
    expect(book.get('d_1')).toEqual({ xp: 120, hunter: 'gander' });
    book.takeBack('d_1', 50);
    expect(book.get('d_1')).toEqual({ xp: 70, hunter: DEFAULT_HUNTER });
    book.takeBack('d_1', 500);
    expect(book.get('d_1').xp).toBe(0);
  });

  it('keeps a guest through a reload, and forgets them soon after they go', () => {
    let now = 1e12;
    const book = createLevelBook({ now: () => now });
    book.present('g_1', true);
    book.award('g_1', 120, false);
    book.present('g_1', false);
    now += GUEST_MS - 1;
    book.present('g_1', true);
    now += 10 * GUEST_MS;
    expect(book.get('g_1').xp).toBe(120);
    book.present('g_1', false);
    now += GUEST_MS + 1;
    book.present('g_1', true);
    expect(book.get('g_1').xp).toBe(0);
    book.award('d_1', 120, false);
    book.present('d_1', false);
    now += 10 * GUEST_MS;
    book.present('d_1', true);
    expect(book.get('d_1').xp).toBe(120);
  });

  it('saves Discord players through a restart, and never guests', async () => {
    const file = await temp();
    const book = await openLevelBook({ file, log: quiet });
    book.award('d_1', 120, false);
    book.choose('d_1', 'gander');
    book.award('g_1', 40, false);
    expect(await book.flush()).toBe(true);
    expect(await readFile(file, 'utf8')).not.toContain('g_1');
    const again = await openLevelBook({ file, log: quiet });
    expect(again.get('d_1')).toEqual({ xp: 120, hunter: 'gander' });
    expect(again.get('g_1').xp).toBe(0);
  });

  it('saves by itself shortly after a change', async () => {
    const file = await temp();
    const book = await openLevelBook({ file, log: quiet });
    book.award('d_1', 5, false);
    await expect.poll(() => readFile(file, 'utf8').catch(() => ''), { timeout: 5000 }).toContain('"d_1"');
  });

  it('sets a damaged file aside instead of losing it', async () => {
    const file = await temp();
    await (await openLevelBook({ file, log: quiet })).flush();
    const first = await openLevelBook({ file, log: quiet });
    first.award('d_1', 5, false);
    await first.flush();
    await writeFile(file, '{"players":{"d_1"');
    const book = await openLevelBook({ file, log: quiet });
    expect(book.get('d_1').xp).toBe(0);
    const left = await readdir(path.dirname(file));
    expect(left.filter((f) => f.includes('.broken-'))).toHaveLength(1);
  });
});
