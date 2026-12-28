/** The prop editor: the uploader of a map ticks which of its assets players can turn into. */
import type { MapAsset, MapSummary, PropChoices } from '../../shared/types.ts';
import type { AssetSheet } from '../contracts.ts';
import type { Ctx } from './context.ts';
import { attr, button, disable, flag, h, message, show, text } from './dom.ts';
import { assetFacts, assetFit, choicesFrom, plural, tickedAtFirst } from './format.ts';

type Filter = 'fits' | 'ticked' | 'all';
const FILTERS: Record<Filter, string> = { fits: 'Prop-sized', ticked: 'Ticked', all: 'Everything' };
/** Measuring and drawing share the page with the game's backdrop, so they stop for each frame. */
const SLICE_MS = 10;
const SPIN_MS = 60;

interface Card {
  asset: MapAsset;
  el: HTMLElement;
  box: HTMLInputElement;
  img: HTMLImageElement;
  fits: boolean;
  drawn: boolean;
}

const frame = () => new Promise((r) => setTimeout(r, 16));

export function propEditor(ctx: Ctx) {
  let map: MapSummary | null = null;
  let sheet: AssetSheet | null = null;
  let cards: Card[] = [];
  const ticked = new Set<number>();
  let saved = '';
  let filter: Filter = 'fits';
  let saving = false;
  let sure = false;
  /** Goes up whenever the editor opens or closes, to stop work begun before. */
  let turn = 0;

  const title = h('h2', { id: 'props-title' });
  const close = button('Close', () => { if (mayClose()) el.close(); }, 'plain small');
  const search = h('input', { type: 'text', placeholder: 'Find by name', 'aria-label': 'Find by name', autocomplete: 'off', spellcheck: 'false', oninput: () => drawCards() });
  const chips = (Object.keys(FILTERS) as Filter[]).map((id) => h('button', { type: 'button', class: 'chip', onclick: () => { filter = id; drawCards(); } }, FILTERS[id]));
  const grid = h('div', { class: 'assets' });
  const none = h('p', { class: 'empty' });
  const working = h('div', { class: 'working', role: 'status' }, 'Opening the map', h('i'));
  const problem = h('p', { class: 'error', role: 'alert' });
  const count = h('p', { role: 'status' });
  const notes = h('ul');
  const save = button('Save props', () => void store(), 'primary');
  const tools = h('div', { class: 'prop-tools' }, h('div', { class: 'chips', role: 'group', 'aria-label': 'Show' }, ...chips), search);
  const scroller = h('div', { class: 'prop-scroll' }, working, grid, none);
  const foot = h('div', { class: 'prop-foot' }, h('div', {}, count, problem, notes), save);
  const el = h('dialog', { class: 'sheet prop-editor', 'aria-labelledby': 'props-title' },
    h('div', { class: 'head' }, title, close),
    h('p', { class: 'hint' }, 'Tick what players can disguise themselves as. Everything else stays in the map as scenery. A saved change counts from the next round.'),
    tools, scroller, foot);

  el.addEventListener('cancel', (e) => { if (e.target === el && !mayClose()) e.preventDefault(); });
  el.addEventListener('close', () => {
    turn++;
    seen.disconnect();
    sheet?.dispose();
    sheet = null;
    map = null;
    cards = [];
    waiting.clear();
    grid.replaceChildren();
  });
  // This sits inside the map collection, which takes dropped files.
  for (const type of ['dragover', 'drop']) el.addEventListener(type, (e) => { e.preventDefault(); e.stopPropagation(); });

  // ---- pictures, drawn when a card comes into view
  const waiting = new Set<Card>();
  let drawing = false;
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const card = cards.find((c) => c.el === e.target);
      if (!card || card.drawn) continue;
      if (e.isIntersecting) waiting.add(card);
      else waiting.delete(card);
    }
    void drawPictures();
  }, { root: scroller, rootMargin: '300px' });

  async function drawPictures() {
    if (drawing) return;
    drawing = true;
    let began = performance.now();
    for (const card of waiting) {
      if (!sheet) break;
      waiting.delete(card);
      card.drawn = true;
      seen.unobserve(card.el);
      const url = sheet.picture(card.asset.id);
      if (url) card.img.src = url;
      if (performance.now() - began > SLICE_MS) {
        await frame();
        began = performance.now();
      }
    }
    drawing = false;
  }

  /** Turns an asset round while it is pointed at, since the picture shows only one side. */
  function spin(card: Card) {
    const from = sheet;
    if (!from || card.asset.catalogue || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let angle = 0;
    const timer = setInterval(() => {
      if (sheet !== from) return stop();
      angle += 0.12;
      const url = from.picture(card.asset.id, angle);
      if (url) card.img.src = url;
    }, SPIN_MS);
    const stop = () => {
      clearInterval(timer);
      card.el.removeEventListener('pointerleave', stop);
      if (sheet !== from) return;
      const url = from.picture(card.asset.id);
      if (url) card.img.src = url;
    };
    card.el.addEventListener('pointerleave', stop);
  }

  function makeCard(asset: MapAsset): Card {
    const size = sheet!.size(asset.id);
    const fit = assetFit(size);
    const box = h('input', { type: 'checkbox', onchange: () => {
      if (box.checked) ticked.add(asset.id);
      else ticked.delete(asset.id);
      flag(card.el, 'on', box.checked);
      drawCount();
    } });
    const img = h('img', { alt: '', draggable: 'false' });
    const card: Card = {
      asset, box, img, fits: fit === 'fits', drawn: false,
      el: h('label', { class: 'asset', title: asset.source ?? asset.name, onpointerenter: () => spin(card) },
        img, box, h('strong', {}, asset.name), h('span', { class: 'facts' }, assetFacts(asset, size))),
    };
    box.checked = ticked.has(asset.id);
    // Something already a prop can always be unticked.
    disable(box, fit === 'huge' && !box.checked);
    flag(card.el, 'on', box.checked);
    flag(card.el, 'off', box.disabled);
    return card;
  }

  // ---- drawing the state
  const choices = (): PropChoices => choicesFrom(cards.map((c) => c.asset), ticked);
  const dirty = () => cards.length > 0 && JSON.stringify(choices()) !== saved;

  function drawCards() {
    const wanted = search.value.trim().toLowerCase();
    let shown = 0;
    for (const c of cards) {
      const ok = (filter === 'all' || (filter === 'ticked' ? c.box.checked : c.fits || c.box.checked))
        && (!wanted || `${c.asset.name} ${c.asset.source ?? ''}`.toLowerCase().includes(wanted));
      show(c.el, ok);
      if (ok) shown++;
    }
    chips.forEach((b, i) => attr(b, 'aria-pressed', String(Object.keys(FILTERS)[i] === filter)));
    show(none, !!sheet && working.hidden && shown === 0);
    text(none, cards.length === 0 ? 'This map has no separate objects to choose from.'
      : wanted ? 'Nothing here has that name.' : filter === 'ticked' ? 'Nothing is ticked yet.' : 'Nothing here is the size of a prop. Look under Everything.');
  }

  function drawCount() {
    const on = cards.filter((c) => c.box.checked);
    const objects = on.reduce((n, c) => n + c.asset.nodes.length, 0);
    text(count, cards.length === 0 ? '' : objects === 0
      ? 'Nothing is ticked, so the game will scatter its own furniture instead.'
      : `${plural(on.length, 'kind')} ticked, ${plural(objects, 'object')} in the map.${objects < 40 ? ' Forty or more makes hiding easier.' : ''}`);
    sure = false;
    text(close, 'Close');
    text(problem, '');
    disable(save, saving || !dirty());
    text(save, saving ? 'Saving' : 'Save props');
  }

  function mayClose(): boolean {
    if (saving) return false;
    if (sure || !dirty()) return true;
    sure = true;
    text(close, 'Close without saving');
    text(problem, 'Your changes are not saved yet.');
    return false;
  }

  async function store() {
    if (!map || saving) return;
    const mine = turn, sent = choices();
    saving = true;
    notes.replaceChildren();
    for (const c of cards) disable(c.box, true);
    drawCount();
    text(count, 'Checking the map with these props. Big ones take a moment.');
    let failed = '';
    let warnings: string[] = [];
    try {
      const out = await ctx.actions.savePropChoices(map.id, sent);
      warnings = out.warnings;
      saved = JSON.stringify(sent);
      ctx.toast(`Saved. ${out.summary.name} has ${plural(out.summary.propCount, 'prop')}.`, 'good');
    } catch (e) {
      failed = message(e);
      ctx.audio.play('ui_error');
    }
    saving = false;
    if (mine !== turn) return;
    for (const c of cards) disable(c.box, c.el.classList.contains('off'));
    drawCount();
    text(problem, failed);
    notes.replaceChildren(...warnings.map((w) => h('li', {}, w)));
  }

  async function open(next: MapSummary) {
    const mine = ++turn;
    map = next;
    saved = '';
    filter = 'fits';
    search.value = '';
    ticked.clear();
    notes.replaceChildren();
    text(title, `Props in ${next.name}`);
    show(working, true);
    show(tools, false);
    show(none, false);
    drawCount();
    el.showModal();
    try {
      const got = await ctx.actions.openAssets(next.id);
      if (mine !== turn) return got.sheet.dispose();
      sheet = got.sheet;
      for (const id of tickedAtFirst(sheet.assets, got.choices)) ticked.add(id);
      const made: Card[] = [];
      let began = performance.now();
      for (const asset of sheet.assets) {
        made.push(makeCard(asset));
        if (performance.now() - began < SLICE_MS) continue;
        await frame();
        if (mine !== turn) return;
        began = performance.now();
      }
      const order = (c: Card) => (c.box.checked ? 0 : c.fits ? 1 : c.box.disabled ? 3 : 2);
      cards = made.sort((a, b) => order(a) - order(b) || a.asset.name.localeCompare(b.asset.name) || a.asset.id - b.asset.id);
      saved = JSON.stringify(choices());
      if (!cards.some((c) => c.fits || c.box.checked)) filter = 'all';
      show(working, false);
      show(tools, cards.length > 0);
      grid.replaceChildren(...cards.map((c) => c.el));
      drawCards();
      drawCount();
      for (const c of cards) seen.observe(c.el);
    } catch (e) {
      if (mine !== turn) return;
      show(working, false);
      text(problem, message(e));
    }
  }

  return { el, open };
}
