/** Small DOM helpers. Setters remember the last value, so repeating a call costs nothing. */

type Child = Node | string | null | undefined | false;
type Props = Record<string, string | number | boolean | null | undefined | ((e: any) => void)>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (typeof value === 'function') el.addEventListener(name.slice(2).toLowerCase(), value);
    else if (value === true) el.setAttribute(name, '');
    else if (value !== false && value != null) el.setAttribute(name, String(value));
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

/** Only for markup written in this folder; never pass it anything a player typed. */
export function svg(markup: string): SVGSVGElement {
  const box = document.createElement('div');
  box.innerHTML = markup;
  return box.firstElementChild as SVGSVGElement;
}

const last = new WeakMap<Element, Record<string, unknown>>();
function changed(el: Element, key: string, value: unknown): boolean {
  let seen = last.get(el);
  if (!seen) last.set(el, (seen = {}));
  if (seen[key] === value) return false;
  seen[key] = value;
  return true;
}

export function text(el: Element, value: string | number): void {
  if (changed(el, 'text', value)) el.textContent = String(value);
}
export function show(el: HTMLElement, visible: boolean): void {
  if (changed(el, 'show', visible)) el.hidden = !visible;
}
export function flag(el: Element, name: string, on: boolean): void {
  if (changed(el, `.${name}`, on)) el.classList.toggle(name, on);
}
export function css(el: HTMLElement, name: string, value: string): void {
  if (changed(el, name, value)) el.style.setProperty(name, value);
}
export function attr(el: Element, name: string, value: string | null): void {
  if (!changed(el, `@${name}`, value)) return;
  if (value === null) el.removeAttribute(name);
  else el.setAttribute(name, value);
}
export function disable(el: HTMLButtonElement | HTMLInputElement, off: boolean): void {
  if (el.disabled !== off) el.disabled = off;
}

/** Keeps one row per item, so focus and hover survive updates. */
export function keyed<T>(box: HTMLElement, key: (item: T) => string, make: (item: T) => { el: HTMLElement; update(item: T): void }) {
  const rows = new Map<string, { el: HTMLElement; update(item: T): void }>();
  return (items: readonly T[]) => {
    const keep = new Set(items.map(key));
    for (const [k, row] of rows) if (!keep.has(k)) { row.el.remove(); rows.delete(k); }
    items.forEach((item, i) => {
      let row = rows.get(key(item));
      if (!row) rows.set(key(item), (row = make(item)));
      row.update(item);
      if (box.children[i] !== row.el) box.insertBefore(row.el, box.children[i] ?? null);
    });
  };
}

/** A key name for those at a keyboard, with what to do instead on a touch screen. Styles show one of the two. */
export const keyOr = (key: string, touch: string) => [h('kbd', { class: 'for-keys' }, key), h('kbd', { class: 'for-touch' }, touch)];

export const button = (label: string, onclick: () => void, cls = '') => h('button', { type: 'button', class: `btn ${cls}`, onclick }, label);

/** Runs a promise for a button: disabled while it runs, message on failure. */
export async function busy(el: HTMLButtonElement, error: HTMLElement, work: () => Promise<unknown>): Promise<boolean> {
  text(error, '');
  el.disabled = true;
  try {
    await work();
    return true;
  } catch (e) {
    text(error, message(e));
    return false;
  } finally {
    el.disabled = false;
  }
}

export const message = (e: unknown) => (e instanceof Error && e.message ? e.message : 'That did not work. Try again.');
