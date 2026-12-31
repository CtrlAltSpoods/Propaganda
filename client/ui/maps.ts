/** The map collection: choose, import and delete. Used on the home screen and in the lobby. */
import type { MapSummary } from '../../shared/types.ts';
import { MAX_GLB_BYTES } from '../../shared/constants.ts';
import { wantsLite } from '../net/packs.ts';
import { mapPicture } from './art.ts';
import type { Ctx } from './context.ts';
import { button, css, disable, flag, h, keyed, message, show, text } from './dom.ts';
import { fileProblem, megabytes, nameFromFile, plural } from './format.ts';
import { mapsIn, mapTabs } from './map-tabs.ts';
import { propEditor } from './props.ts';

const MAX_MAP_NAME = 40;
/** Both the home screen and the lobby have a library, and their tabs need names of their own. */
let libraries = 0;

export function mapLibrary(ctx: Ctx, pickLabel: string, onPick: (map: MapSummary) => void) {
  let chosen: string | null = null;
  const editor = propEditor(ctx);

  const card = (first: MapSummary) => {
    let map = first;
    const name = h('h3'), tag = h('p', { class: 'tagline' }), facts = h('p', { class: 'facts' });
    const pick = button(pickLabel, () => onPick(map), 'primary small');
    const props = button('Edit props', () => void editor.open(map), 'plain small');
    let sure = false;
    const remove = button('Delete', async () => {
      if (!sure) {
        sure = true;
        text(remove, 'Delete for good?');
        setTimeout(() => { sure = false; text(remove, 'Delete'); }, 4000);
        return;
      }
      disable(remove, true);
      try {
        await ctx.actions.deleteMap(map.id);
        ctx.toast(`Deleted ${map.name}.`, 'good');
      } catch (e) {
        ctx.toast(message(e), 'bad');
      }
      disable(remove, false);
    }, 'plain small');
    const el = h('article', { class: 'map' }, mapPicture(map), h('div', { class: 'map-text' }, name, tag, facts, h('div', { class: 'actions' }, pick, props, remove)));
    return {
      el,
      update(next: MapSummary) {
        map = next;
        text(name, map.name);
        text(tag, map.tagline || map.description);
        el.title = map.description;
        const size = map.suggestedPlayers ? `Best with ${map.suggestedPlayers[0]} to ${map.suggestedPlayers[1]} players` : '';
        const lite = wantsLite(ctx.state.settings.quality);
        const download = map.download ? `downloads ${megabytes(lite ? map.download.liteBytes : map.download.bytes)}` : '';
        text(facts, [map.imported ? 'Imported' : '', map.style === 'realistic' ? 'Realistic' : '', plural(map.propCount, 'object'), download, size].filter(Boolean).join(', '));
        const mine = map.imported && !!map.ownerId && map.ownerId === ctx.state.me?.id;
        show(props, mine);
        show(remove, mine);
        flag(el, 'chosen', map.id === chosen);
        text(pick, map.id === chosen ? 'Chosen' : pickLabel);
      },
    };
  };
  const grid = h('div', { class: 'maps' });
  const draw = keyed<MapSummary>(grid, (m) => m.id, card);
  const none = h('p', { class: 'empty' });

  const listed = h('div', { class: 'map-list' }, grid, none);
  const tabs = mapTabs(`maps-${++libraries}`, listed, () => {
    update();
    // The tabs stay in view while the list scrolls, so another list has to begin at its top.
    if (listed.getBoundingClientRect().top < tabs.el.getBoundingClientRect().bottom) listed.scrollIntoView();
  });

  // ---- importing
  let file: File | null = null;
  const input = h('input', { type: 'file', accept: '.glb,.bsp,model/gltf-binary', class: 'unseen', onchange: () => { take(input.files?.[0]); input.value = ''; } });
  const problem = h('p', { class: 'error', role: 'alert' });
  const fileName = h('p', { class: 'facts' });
  const name = h('input', { type: 'text', maxlength: MAX_MAP_NAME, required: true, autocomplete: 'off' });
  const go = h('button', { type: 'submit', class: 'btn primary' }, 'Import map');
  const bar = h('div', { class: 'bar' }, h('i'));
  const progress = h('p', { role: 'status' });
  const outcome = h('div', { class: 'outcome', role: 'status' });
  const cancel = button('Choose another file', () => { file = null; stage('pick'); }, 'plain');
  const form = h('form', { onsubmit: send }, fileName, h('label', {}, 'Map name', name), h('div', { class: 'actions' }, go, cancel));
  const working = h('div', {}, progress, bar);
  const drop = h('div', { class: 'import' },
    h('div', {}, h('h3', {}, 'Import your own map'),
      h('p', {}, `Realistic, cartoon or anything between: an imported map keeps its own materials and lighting. Use a .glb file, or a Source engine .bsp map, up to ${megabytes(MAX_GLB_BYTES)}.`),
      h('p', { class: 'hint' }, 'Once it is in, you can tick which of its objects players disguise themselves as. Objects named PROP_ are ticked already. With none ticked, the game adds its own furniture.')),
    h('div', { class: 'import-side' }, button('Choose a file', () => input.click(), 'pick'), form, working, outcome, problem, input));
  const pickButton = drop.querySelector<HTMLButtonElement>('.pick')!;

  function stage(s: 'pick' | 'name' | 'working') {
    show(pickButton, s === 'pick');
    show(form, s === 'name');
    show(working, s === 'working');
  }
  stage('pick');

  function take(next: File | undefined) {
    if (!next) return;
    outcome.replaceChildren();
    const wrong = fileProblem(next.name, next.size);
    text(problem, wrong ?? '');
    if (wrong) { ctx.audio.play('ui_error'); file = null; stage('pick'); return; }
    file = next;
    text(fileName, `${next.name}, ${megabytes(next.size)}`);
    name.value = nameFromFile(next.name);
    stage('name');
    name.focus();
    name.select();
  }
  async function send(e: Event) {
    e.preventDefault();
    if (!file || !name.value.trim()) return;
    stage('working');
    text(problem, '');
    text(progress, 'Uploading');
    css(bar, '--done', '0');
    try {
      const { summary, warnings } = await ctx.actions.importMap(file, name.value.trim(), (f) => {
        css(bar, '--done', String(Math.min(1, f)));
        text(progress, f >= 1 ? 'Checking the map. Big ones take a moment.' : `Uploading, ${Math.floor(f * 100)}%`);
      });
      file = null;
      if (tabs.current !== 'all') tabs.pick('imported');
      outcome.replaceChildren(h('p', { class: 'good' }, `${summary.name} is ready, with ${plural(summary.propCount, 'object')}.`));
      if (warnings.length) outcome.append(h('ul', {}, ...warnings.map((w) => h('li', {}, w))));
      outcome.append(button('Choose its props', () => void editor.open(ctx.state.maps.find((m) => m.id === summary.id) ?? summary), 'mustard'));
      stage('pick');
    } catch (err) {
      ctx.audio.play('ui_error');
      text(problem, message(err));
      stage('name');
    }
  }
  // Dropping a file anywhere on the panel works; missing it must not leave the game.
  const el = h('div', { class: 'library' }, tabs.el, listed, drop, editor.el);
  el.addEventListener('dragover', (e) => { e.preventDefault(); flag(drop, 'over', true); });
  el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget as Node)) flag(drop, 'over', false); });
  el.addEventListener('drop', (e) => {
    e.preventDefault();
    flag(drop, 'over', false);
    if (working.hidden) take(e.dataTransfer?.files[0]);
  });

  function update() {
    const maps = mapsIn(tabs.current, ctx.state.maps);
    tabs.count(ctx.state.maps);
    draw(maps);
    show(none, maps.length === 0);
    text(none, !ctx.state.maps.length ? 'The maps have not arrived yet.' : tabs.current === 'imported' ? 'Nobody has imported a map yet. Yours could be the first.' : 'This server has no maps of this kind.');
  }
  return { el, update, choose(id: string | null) { chosen = id; update(); } };
}
