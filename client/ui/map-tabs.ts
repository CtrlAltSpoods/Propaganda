/** The kinds of map, and the tabs that show one kind at a time wherever a map is chosen. */
import type { MapSummary } from '../../shared/types.ts';
import { attr, h, text } from './dom.ts';

export type MapKind = 'poster' | 'realistic' | 'imported';
export type MapTab = 'all' | MapKind;

export const MAP_KINDS: readonly MapKind[] = ['poster', 'realistic', 'imported'];
export const MAP_TAB_NAMES: Record<MapTab, string> = { all: 'All', poster: 'Poster', realistic: 'Realistic', imported: 'Imported' };
const TABS: readonly MapTab[] = ['all', ...MAP_KINDS];

/** Every map has one kind only: an import counts as imported, whatever it looks like. */
export function mapKind(map: Pick<MapSummary, 'imported' | 'style'>): MapKind {
  if (map.imported) return 'imported';
  return (map.style ?? 'poster') === 'poster' ? 'poster' : 'realistic';
}

export const mapsIn = (tab: MapTab, maps: readonly MapSummary[]) => maps.filter((m) => tab === 'all' || mapKind(m) === tab);

/** Tabs over `panel`. `onPick` runs when a player turns to another tab. */
export function mapTabs(id: string, panel: HTMLElement, onPick: () => void) {
  let current: MapTab = 'all';
  const counts = TABS.map(() => h('span', { class: 'tab-count' }));
  const tabs = TABS.map((tab, i) => h('button', {
    type: 'button', role: 'tab', id: `${id}-${tab}`, 'aria-controls': `${id}-panel`, onclick: () => pick(tab),
  }, `${MAP_TAB_NAMES[tab]} `, counts[i]));
  panel.id = `${id}-panel`;
  panel.setAttribute('role', 'tabpanel');

  function mark() {
    TABS.forEach((tab, i) => {
      attr(tabs[i]!, 'aria-selected', String(tab === current));
      attr(tabs[i]!, 'tabindex', tab === current ? '0' : '-1');
    });
    attr(panel, 'aria-labelledby', `${id}-${current}`);
  }
  function pick(tab: MapTab) {
    if (tab === current) return;
    current = tab;
    mark();
    onPick();
  }
  mark();

  const el = h('div', {
    class: 'map-tabs', role: 'tablist', 'aria-label': 'Kind of map',
    onkeydown: (e: KeyboardEvent) => {
      const at = TABS.indexOf(current), end = TABS.length - 1;
      const to = { ArrowRight: at === end ? 0 : at + 1, ArrowLeft: at === 0 ? end : at - 1, Home: 0, End: end }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      pick(TABS[to]!);
      tabs[to]!.focus();
    },
  }, ...tabs);

  return {
    el,
    pick,
    get current() { return current; },
    count(maps: readonly MapSummary[]) { TABS.forEach((tab, i) => text(counts[i]!, mapsIn(tab, maps).length)); },
  };
}
