import type { VoiceView } from '../contracts.ts';
import { self, type Ctx } from './context.ts';
import { attr, button, flag, h, show, text } from './dom.ts';
import { KEYS } from './keys.ts';

const WHY: Record<Exclude<VoiceView['support'], 'yes'>, string> = {
  insecure: 'Voice chat only works at the game’s https address.',
  old: 'Voice chat needs a newer browser. On iPhone and iPad that means iOS 26.',
};

/**
 * The microphone button and who is speaking. Shown in a room: in the lobby it
 * sits in the strip along the top, over the game in a corner of its own, and on
 * a touch screen among the buttons at the top left, where it is a short word.
 */
export function voiceChip(ctx: Ctx, root: HTMLElement) {
  const mic = button('', () => ctx.actions.toggleMic(), 'small voice-mic');
  const who = h('p', { class: 'voice-who', role: 'status' });
  const why = h('p', { class: 'voice-why' });
  const el = h('div', { class: 'voice', 'data-no-lock': true }, mic, who, why);

  function label(v: VoiceView, short: boolean, muted: boolean): string {
    if (muted && v.mic === 'on') return short ? 'Muted by host' : 'The host has muted you';
    if (short) return v.mic === 'on' ? (v.talking ? 'Talking' : 'Mic on') : v.mic === 'blocked' ? 'Mic blocked' : v.mic === 'missing' ? 'No mic' : 'Mic off';
    switch (v.mic) {
      case 'off': return 'Turn on microphone';
      case 'asking': return 'Allow the microphone';
      case 'blocked': return 'Microphone blocked';
      case 'missing': return 'No microphone found';
      case 'on': return v.talking ? 'Talking' : v.hold ? `Mic on: hold ${KEYS.talk} to talk` : 'Mic on';
    }
  }

  return {
    el,
    update() {
      const s = ctx.state;
      const v = s.voice;
      const inRoom = !!s.room && (s.screen === 'lobby' || s.screen === 'loading' || s.screen === 'game');
      show(el, inRoom && !!v);
      if (!inRoom || !v) return;
      const strip = s.screen === 'lobby' ? root.querySelector('.lobby .strip .gap') : null;
      const bar = s.screen === 'game' && root.classList.contains('touch') ? root.querySelector('.touch-pad .tp-left') : null;
      if (strip) {
        if (el.previousElementSibling !== strip) strip.after(el);
      } else if (bar) {
        if (el.parentElement !== bar) bar.append(el);
      } else if (el.parentElement !== root) root.append(el);
      flag(el, 'inline', strip !== null || bar !== null);
      const works = v.support === 'yes';
      show(mic, works);
      // Why there is no voice is said once, in the lobby, and not over the game.
      show(why, !works && s.screen === 'lobby');
      if (v.support !== 'yes') text(why, WHY[v.support]);
      else {
        const muted = (self(s) ?? s.room?.watchers.find((w) => w.id === s.me?.id))?.muted ?? false;
        text(mic, label(v, bar !== null, muted));
        flag(mic, 'on', v.mic === 'on' && !muted);
        flag(mic, 'live', v.talking && !muted);
        attr(mic, 'aria-pressed', v.mic === 'on' ? 'true' : 'false');
        attr(mic, 'title', v.mic === 'on' ? 'Turn your microphone off' : 'Others nearby will hear you');
      }
      show(who, v.speakers.length > 0);
      text(who, v.speakers.length ? `Speaking: ${v.speakers.join(', ')}` : '');
      attr(el, 'data-mic', v.mic);
      attr(el, 'data-heard', String(v.heard));
      attr(el, 'data-sent', String(v.sent));
      attr(el, 'data-played', String(v.played));
      attr(el, 'data-peak', String(v.peak));
    },
  };
}
