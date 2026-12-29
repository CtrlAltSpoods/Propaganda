import type { BanRecord } from '../../shared/types.ts';
import type { AdminPage } from './admin.ts';
import type { Ctx } from './context.ts';
import { busy, button, h, keyed, message, show, text } from './dom.ts';
import { banState, banWho, banWhy } from './format.ts';

const when = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function bansPage(ctx: Ctx): AdminPage {
  const { admin } = ctx.actions;
  const error = h('p', { class: 'error', role: 'alert' });

  const row = (first: BanRecord) => {
    let ban = first;
    const name = h('strong'), who = h('span', { class: 'facts who-id' }), why = h('span', { class: 'facts' }), state = h('span', { class: 'facts' });
    const act = (b: HTMLButtonElement, work: () => Promise<BanRecord[]>, done: () => string) => void busy(b, error, async () => {
      const said = done();
      draw(await work());
      ctx.toast(said, 'good');
    });
    const lift = button('Lift ban', () => act(lift, () => admin.liftBan(ban.id), () => `${ban.name} may come back.`), 'navy small');
    const extend = button('Ban from server', () => act(extend, () => admin.extendBan(ban.id), () => `${ban.name} is banned from the whole server.`), 'primary small');
    let sure = false;
    const forget = button('Remove', () => {
      if (sure) return act(forget, () => admin.forgetBan(ban.id), () => `Removed ${ban.name} from the list.`);
      sure = true;
      text(forget, 'Remove for good?');
      setTimeout(() => { sure = false; text(forget, 'Remove'); }, 4000);
    }, 'plain small');
    return {
      el: h('li', {}, h('div', {}, name, who, why, state), h('div', { class: 'actions' }, lift, extend, forget)),
      update(next: BanRecord) {
        ban = next;
        text(name, ban.name);
        text(who, banWho(ban));
        text(why, `${banWhy(ban)}, ${when(ban.at)}`);
        text(state, banState(ban, when));
        show(lift, !ban.ended);
        show(extend, !!ban.ended || !ban.server);
        show(forget, !!ban.ended);
      },
    };
  };

  const section = (title: string, none: string, hint: string) => {
    const list = h('ul', { class: 'bans' }), empty = h('p', { class: 'empty' }, none), rows = keyed<BanRecord>(list, (b) => b.id, row);
    return {
      el: h('section', {}, h('h3', {}, title), h('p', { class: 'hint' }, hint), list, empty),
      draw(bans: BanRecord[]) { rows(bans); show(empty, bans.length === 0); },
    };
  };
  const current = section('Current bans', 'Nobody is banned right now.', 'A ban lasts until its room closes, unless you extend it to the whole server.');
  const past = section('Past bans', 'No past bans.', 'Kept for 90 days.');
  function draw(bans: BanRecord[]) {
    current.draw(bans.filter((b) => !b.ended));
    past.draw(bans.filter((b) => b.ended));
    show(lists, true);
  }

  const refresh = button('Refresh', () => void busy(refresh, error, async () => draw(await admin.bans())), 'plain small');
  const lists = h('div', { class: 'ban-lists' }, current.el, past.el);
  show(lists, false);
  return {
    id: 'bans',
    label: 'Bans',
    el: h('div', {}, h('div', { class: 'head' }, h('h2', {}, 'Bans'), refresh), error, lists),
    show() {
      text(error, '');
      admin.bans().then(draw, (e: unknown) => text(error, message(e)));
    },
  };
}
