/** A player's level: the button that shows it, the window to pick a hunter in, and what a round earned. */
import { DEFAULT_HUNTER, HUNTERS, hunterModel, unlocked, type HunterModel } from '../../shared/hunters.ts';
import { levelFor, MAX_LEVEL, xpAt, type XpGain, type XpReason } from '../../shared/levels.ts';
import type { Ctx, Slice } from './context.ts';
import { attr, button, css, disable, flag, h, show, text } from './dom.ts';
import './levels.css';

const WHY: Record<XpReason, string> = {
  part: 'Played the round', win: 'Your side won', survive: 'Never found', hiding: 'Time in hiding', catch: 'Catches', taunt: 'Taunts', egg: 'Golden eggs',
};
const LIMIT: Record<NonNullable<XpGain['limit']>, string> = {
  short: 'A quick hunt gives less.',
  bots: 'Playing only with bots gives a quarter, up to a daily limit.',
};

/** Where `xp` stands within its level. */
export function standing(xp: number): { level: number; share: number; note: string } {
  const level = levelFor(xp);
  if (level >= MAX_LEVEL) return { level, share: 1, note: 'Highest level' };
  const from = xpAt(level), to = xpAt(level + 1);
  return { level, share: (xp - from) / (to - from), note: `${to - xp} points to level ${level + 1}` };
}

/** Hunters that this gain unlocked. */
export const newlyUnlocked = (xp: number, gain: number): HunterModel[] =>
  HUNTERS.filter((m) => unlocked(m.id, levelFor(xp)) && !unlocked(m.id, levelFor(xp - gain)));

/** Joined to the renderer by whoever creates both, like the pictures of props. */
let picture: (id: string) => string = () => '';
export function useHunterIcons(from: (id: string) => string): void {
  picture = from;
}

export function levelsUi(ctx: Ctx) {
  const bar = () => h('div', { class: 'level-bar', 'aria-hidden': 'true' }, h('i'));
  const chips: { el: HTMLButtonElement; level: HTMLElement; hunter: HTMLElement }[] = [];

  // ---- the window
  const level = h('strong', { class: 'level-now' }), note = h('span'), progress = bar();
  const guestNote = h('span');
  const signIn = button('Sign in with Discord', () => ctx.actions.loginDiscord(), 'navy small');
  const guest = h('div', { class: 'level-guest' }, guestNote, signIn);
  const cards = HUNTERS.map((m) => {
    const img = h('img', { alt: '' }), state = h('span', { class: 'hunter-state' });
    const el = h('button', { type: 'button', class: 'hunter', onclick: () => ctx.actions.pickHunter(m.id) },
      img, h('strong', {}, m.name), h('span', { class: 'facts' }, m.about), !m.drawn && h('span', { class: 'facts' }, 'Looks like the Inspector for now.'), state);
    return { m, el, img, state };
  });
  const dialog = h('dialog', { class: 'sheet picker levels', 'aria-labelledby': 'levels-title' },
    h('div', { class: 'head' }, h('h2', { id: 'levels-title' }, 'Your hunter'), button('Close', () => dialog.close(), 'plain small')),
    h('div', { class: 'level-line' }, level, progress, note), guest,
    h('div', { class: 'hunters' }, ...cards.map((c) => c.el)),
    h('p', { class: 'hint' }, 'Every round you play to the end gives points: more for winning, catching people, and staying hidden. '
      + 'A model only changes how you look when you hunt. A choice made during a match counts from the next round.'));
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  // ---- after a round
  const total = h('strong'), reached = h('span'), gainBar = bar(), left = h('span', { class: 'gain-left' });
  const why = h('p', { class: 'gain-why' }), prize = h('p', { class: 'gain-prize' });
  const gain = h('div', { class: 'gain' }, h('div', { class: 'gain-line' }, total, reached, gainBar, left), why, prize);
  show(gain, false);

  function draw(): void {
    const p = ctx.state.progress;
    const xp = p?.xp ?? 0, worn = p?.hunter ?? DEFAULT_HUNTER;
    const now = standing(xp);
    for (const c of chips) {
      show(c.el, !!p);
      text(c.level, `Level ${now.level}`);
      text(c.hunter, hunterModel(worn)?.name ?? '');
    }
    text(level, `Level ${now.level}`);
    text(note, now.note);
    css(progress, '--done', now.share.toFixed(3));
    const isGuest = ctx.state.me?.kind === 'guest';
    show(guest, isGuest);
    show(signIn, ctx.state.discordEnabled);
    text(guestNote, ctx.state.discordEnabled
      ? 'You are playing as a guest, so your level is not saved. Sign in with Discord to keep what you earn from then on.'
      : 'You are playing as a guest, so your level is not saved.');
    for (const c of cards) {
      const open = unlocked(c.m.id, now.level), chosen = c.m.id === worn;
      disable(c.el, !open || ctx.state.connection !== 'online');
      flag(c.el, 'locked', !open);
      flag(c.el, 'chosen', chosen);
      attr(c.el, 'aria-pressed', String(chosen));
      text(c.state, chosen ? 'Chosen' : open ? 'Choose' : `Unlocks at level ${c.m.level}`);
    }

    const g = p?.gain ?? null;
    show(gain, !!g);
    if (!g) return;
    text(total, `+${g.total} points`);
    text(reached, `Level ${now.level}`);
    css(gainBar, '--done', now.share.toFixed(3));
    text(left, now.note);
    text(why, `${g.parts.map((x) => `${WHY[x.why]} ${x.xp}`).join(', ')}.${g.limit ? ` ${LIMIT[g.limit]}` : ''}`);
    const prizes = newlyUnlocked(xp, g.total), up = now.level > levelFor(xp - g.total);
    show(prize, up);
    text(prize, prizes.length ? `Level ${now.level}! You can now hunt as ${prizes.map((m) => m.name).join(' and ')}.` : `Level ${now.level}!`);
  }

  return {
    dialog,
    gain,
    /** A button for a screen's top strip. It opens the window. */
    chip(): HTMLElement {
      const c = { level: h('strong'), hunter: h('span') };
      const el = h('button', { type: 'button', class: 'btn mustard small level-chip', onclick: open }, c.level, c.hunter);
      el.setAttribute('aria-haspopup', 'dialog');
      show(el, false);
      chips.push({ el, ...c });
      return el;
    },
    update(changed: ReadonlySet<Slice>): void {
      if (changed.has('progress') || changed.has('me') || changed.has('discordEnabled') || changed.has('connection')) draw();
    },
  };

  /** Pictures are drawn when first looked at. A model still being fetched has none yet, so ask again shortly. */
  function pictures(): void {
    let waiting = false;
    for (const c of cards) {
      const src = picture(c.m.id);
      // Hidden without giving up its place, so that the cards do not jump when it arrives.
      css(c.img, 'visibility', src ? 'visible' : 'hidden');
      if (src && c.img.src !== src) c.img.src = src;
      waiting ||= !src;
    }
    if (waiting) setTimeout(() => { if (dialog.open) pictures(); }, 200);
  }

  function open(): void {
    draw();
    dialog.showModal();
    pictures();
  }
}
