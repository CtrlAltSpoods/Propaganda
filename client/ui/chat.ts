import { MAX_CHAT } from '../../shared/constants.ts';
import type { Ctx } from './context.ts';
import { startsWithTouch } from './device.ts';
import { h } from './dom.ts';

const KEEP = 60;

/** One conversation shown in two places: the lobby, and over the game. */
export function chatLog(ctx: Ctx) {
  const views: HTMLElement[] = [];

  const box = (inGame: boolean) => {
    const log = h('div', { class: 'chat-log', role: 'log', 'aria-label': 'Chat' });
    const input = h('input', {
      type: 'text', maxlength: MAX_CHAT, autocomplete: 'off', 'aria-label': 'Message',
      placeholder: inGame && !startsWithTouch() ? 'Enter to send, Esc to close' : 'Say something', enterkeyhint: 'send',
      onkeydown: (e: KeyboardEvent) => {
        // Typing must never steer the player. Key releases still pass, or a key held down before typing would stick.
        e.stopPropagation();
        if (e.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          const value = input.value.trim();
          input.value = '';
          if (value) ctx.actions.chat(value);
          if (inGame) ctx.actions.setChatOpen(false);
        } else if (e.key === 'Escape' && inGame) {
          e.preventDefault();
          ctx.actions.setChatOpen(false);
        }
      },
   });
    views.push(log);
    return { el: h('div', { class: inGame ? 'chat game-chat' : 'chat' }, log, input), log, input };
  };

  return {
    lobby: box(false),
    game: box(true),
    add(from: string | null, name: string, text: string, aside = false) {
      for (const log of views) {
        const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 30;
        log.append(from === null
          ? h('p', { class: 'notice' }, text)
          : h('p', from === ctx.state.me?.id ? { class: 'mine' } : {}, h('b', {}, aside ? `${name} (to spectators)` : name), ' ', text));
        while (log.childElementCount > KEEP) log.firstElementChild!.remove();
        if (atEnd) log.scrollTop = log.scrollHeight;
      }
    },
    clear() { views.forEach((v) => v.replaceChildren()); },
  };
}
