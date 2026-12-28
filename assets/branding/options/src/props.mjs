// Small prop drawings shared by several options. Each is drawn standing on (0,0), y up is negative.
import { P, rect, circ, ell, poly, eyes } from './lib.mjs';

// Pointed leaf from (0,0) up to (0,-len), rotated by `rot` degrees about its base.
export function leaf(x, y, len, wid, rot, fill, rib = null) {
  const d = `M0 0C${wid} ${-len * 0.25} ${wid * 0.85} ${-len * 0.72} 0 ${-len}C${-wid * 0.85} ${-len * 0.72} ${-wid} ${-len * 0.25} 0 0Z`;
  return `<g transform="translate(${x} ${y}) rotate(${rot})">${P(d, fill)}${rib ? `<path d="M0 ${-len * 0.08}V${-len * 0.86}" stroke="${rib}" stroke-width="${Math.max(3, wid * 0.12)}" stroke-linecap="round" fill="none"/>` : ''}</g>`;
}

// Side-on kitchen chair pictogram, 64 wide x 100 tall at s=1, back on the left.
export function chairSide(fill, s = 1) {
  return `<g transform="scale(${s})" fill="${fill}">
    <path d="M-32 -100h13v100h-13z"/><path d="M-34 -100h17v34h-17z"/>
    <path d="M-32 -55h64v12h-64z"/><path d="M20 -50h12v50h-12z"/><path d="M-26 -24h50v7h-50z"/></g>`;
}

// Traffic cone, h tall, base w wide. Eyes look out of a dark slot.
export function cone(h, w, { body = '#f0782d', dark = '#c9571a', band = '#f3e3c3', slot = '#2e2b2c', look = [0.5, 0.1], withEyes = true } = {}) {
  const bh = h * 0.1, top = -h, bw = w * 0.62, tw = w * 0.13;
  const xAt = (t) => (bw + (tw - bw) * t) / 2; // half-width at fraction t of the body height
  const yAt = (t) => -bh - (h - bh) * t;
  const trap = (t0, t1) => `M${-xAt(t0)} ${yAt(t0)}L${xAt(t0)} ${yAt(t0)}L${xAt(t1)} ${yAt(t1)}L${-xAt(t1)} ${yAt(t1)}Z`;
  const rtop = tw / 2;
  let out = rect(-w / 2, -bh, w, bh, dark, bh * 0.35) + rect(-w / 2, -bh, w, bh * 0.55, body, bh * 0.3);
  out += P(`M${-bw / 2} ${-bh}L${bw / 2} ${-bh}L${tw / 2} ${top + rtop}A${rtop} ${rtop} 0 0 0 ${-tw / 2} ${top + rtop}Z`, body);
  out += P(`M${bw * 0.18} ${-bh}L${bw / 2} ${-bh}L${tw / 2} ${top + rtop}A${rtop} ${rtop} 0 0 0 ${tw * 0.1} ${top}Z`, dark);
  out += P(trap(0.62, 0.78), band);
  if (withEyes) {
    const k = 0.8; // the slot stops short of the edges so the cone stays in one piece
    out += P(`M${-xAt(0.2) * k} ${yAt(0.2)}L${xAt(0.2) * k} ${yAt(0.2)}L${xAt(0.47) * k} ${yAt(0.47)}L${-xAt(0.47) * k} ${yAt(0.47)}Z`, slot, `stroke="${slot}" stroke-width="${h * 0.02}" stroke-linejoin="round"`);
    out += eyes(0, yAt(0.335), (h - bh) * 0.08, xAt(0.33) * 0.84, { look });
  } else out += P(trap(0.24, 0.42), band);
  return out;
}

// Terracotta pot with a leafy plant; eyes peer out between the leaves. About 2.1 wide x 2.6 tall times u.
export function potPlant(u, { pot = '#c8552f', potDark = '#9c3d1f', leafA = '#3f7d4e', leafB = '#2c5f3a', gap = '#1b2a22', look = [0.5, 0], withEyes = true } = {}) {
  const L = (x, len, wid, rot, f) => leaf(x * u, -1.02 * u, len * u, wid * u, rot, f, f === leafA ? leafB : leafA);
  let out = '';
  out += L(-0.2, 1.25, 0.3, -52, leafB) + L(0.2, 1.25, 0.3, 52, leafB) + L(-0.1, 1.55, 0.3, -24, leafB) + L(0.1, 1.55, 0.3, 24, leafB);
  out += L(0, 1.7, 0.32, 0, leafA) + L(-0.3, 1.1, 0.3, -74, leafA) + L(0.3, 1.1, 0.3, 74, leafA) + L(-0.16, 1.4, 0.3, -38, leafA) + L(0.16, 1.4, 0.3, 38, leafA);
  if (withEyes) {
    out += ell(0, -1.16 * u, 0.6 * u, 0.36 * u, gap);
    out += eyes(0, -1.27 * u, 0.185 * u, 0.48 * u, { look });
  }
  out += poly([[-0.62 * u, -0.9 * u], [0.62 * u, -0.9 * u], [0.44 * u, 0], [-0.44 * u, 0]], pot);
  out += poly([[0.22 * u, -0.9 * u], [0.62 * u, -0.9 * u], [0.44 * u, 0], [0.16 * u, 0]], potDark);
  out += rect(-0.74 * u, -1.08 * u, 1.48 * u, 0.26 * u, pot, 0.05 * u) + rect(0.26 * u, -1.08 * u, 0.48 * u, 0.26 * u, potDark, 0.05 * u);
  return out;
}

// Floor lamp pictogram ~ 60 x 150.
export function floorLamp(fill, s = 1) {
  return `<g transform="scale(${s})" fill="${fill}"><path d="M-30 0h60v-8h-60z"/><path d="M-4 -8h8v-100h-8z"/><path d="M-16 -150h32l16 46h-64z"/></g>`;
}
// Barrel ~ 80 x 104. Colours optional; `eyesOn` adds wide startled eyes.
export function barrel(s = 1, { body = '#8a5a2b', dark = '#6b4320', hoop = '#2e2b2c', eyesOn = false } = {}) {
  let o = `<g transform="scale(${s})">`;
  o += P('M-34 0C-46 -34 -46 -70 -34 -104H34C46 -70 46 -34 34 0Z', body);
  o += P('M10 0C18 -34 18 -70 10 -104H34C46 -70 46 -34 34 0Z', dark);
  o += P('M-40 -88h80v10h-80zM-40 -26h80v10h-80z', hoop);
  if (eyesOn) o += eyes(0, -54, 12, 30, { look: [0, 0] });
  return o + '</g>';
}
// Crate ~ 96 x 84.
export function crate(s = 1, { body = '#c99a5b', dark = '#8a6233' } = {}) {
  return `<g transform="scale(${s})">${rect(-48, -84, 96, 84, body)}<path d="M-48 -84h96v12h-96zM-48 -12h96v12h-96zM-48 -84h12v84h-12zM36 -84h12v84h-12z" fill="${dark}"/><path d="M-38 -74L38 -10" stroke="${dark}" stroke-width="10"/></g>`;
}

// Front-on kitchen chair pictogram, 80 wide x 100 tall at s=1.
export function chairFront(fill, s = 1) {
  return `<g transform="scale(${s})" fill="${fill}">
    <path d="M-30 -100Q0 -108 30 -100V-84Q0 -90 -30 -84Z"/><path d="M-30 -96h9v50h-9zM21 -96h9v50h-9z"/><path d="M-26 -72h52v8h-52z"/>
    <path d="M-33 -50h66l7 13h-80z"/><path d="M-39 -37h10l-2 37h-8zM29 -37h10v37h-8z"/><path d="M-22 -37h6v24h-6zM16 -37h6v24h-6z"/></g>`;
}
