import { bansPage } from './admin-bans.ts';
import { signInPage } from './admin-signin.ts';
import { soundsPage } from './admin-sounds.ts';
import type { Ctx } from './context.ts';
import { attr, button, h, show } from './dom.ts';

/** One page of the admin menu. To add one, write it in its own file and put it in the list in `adminDialog`. */
export interface AdminPage {
  id: string;
  /** Its name on the tab. */
  label: string;
  el: HTMLElement;
  /** Called each time the page comes into view: fetch what it shows here, never earlier. */
  show(): void;
}

/**
 * The menu of whoever runs the server. Hiding it from others is a courtesy
 * only: the server checks the admin on every request under /api/admin/.
 */
export function adminDialog(ctx: Ctx) {
  const pages: AdminPage[] = [bansPage(ctx), soundsPage(ctx), signInPage(ctx)];

  const tabs = pages.map((p) => h('button', { type: 'button', role: 'tab', id: `tab-admin-${p.id}`, 'aria-controls': `page-admin-${p.id}`, onclick: () => turnTo(p) }, p.label));
  const tabBar = h('div', {
    class: 'tabs', role: 'tablist',
    onkeydown: (e: KeyboardEvent) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      const next = (tabs.indexOf(document.activeElement as HTMLButtonElement) + step + tabs.length) % tabs.length;
      turnTo(pages[next]!);
      tabs[next]!.focus();
    },
  }, ...tabs);
  for (const p of pages) {
    p.el.id = `page-admin-${p.id}`;
    p.el.setAttribute('role', 'tabpanel');
    p.el.setAttribute('aria-labelledby', `tab-admin-${p.id}`);
  }
  // One tab alone is no choice.
  show(tabBar, pages.length > 1);
  let current = pages[0]!;
  function turnTo(page: AdminPage) {
    current = page;
    pages.forEach((p, i) => {
      show(p.el, p === page);
      attr(tabs[i]!, 'aria-selected', String(p === page));
      attr(tabs[i]!, 'tabindex', p === page ? '0' : '-1');
    });
    page.show();
  }

  const el = h('dialog', { class: 'sheet admin', 'aria-labelledby': 'admin-title' },
    h('div', { class: 'head' }, h('h2', { id: 'admin-title' }, 'Admin'), button('Done', () => el.close(), 'primary small')),
    tabBar,
    h('div', { class: 'admin-pages' }, ...pages.map((p) => p.el)));
  // The game listens for keys too; what happens in here is not for it.
  el.addEventListener('keydown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => { if (e.target === el) el.close(); });

  return {
    el,
    open() {
      if (!ctx.state.admin || el.open) return;
      el.showModal();
      turnTo(current);
    },
    close() { if (el.open) el.close(); },
  };
}
