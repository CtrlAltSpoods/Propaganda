/** Development page: hear every sound in different kinds of map and place. */
import type { LoadedMap, MapStyle, Vec3 } from '../../shared/types.ts';
import { TAUNT_NAMES, type Sfx } from '../contracts.ts';
import { createAudio } from './index.ts';
import { INTERFACE_SOUNDS, SFX } from './sfx.ts';
import type { Probe } from './space.ts';

const PLACES = {
  'Small room': { up: 2.6, side: 3 },
  'Large hall': { up: 14, side: 22 },
  Street: { up: Infinity, side: 9 },
  'Open field': { up: Infinity, side: Infinity },
} as const;
const WHERE: Record<string, Vec3> = {
  'Close by': [0, 0, -2], 'To the left': [-8, 0, 0], 'To the right': [8, 0, 0], Behind: [0, 0, 8], 'Far away': [0, 0, -35],
};

const audio = createAudio();
const board = document.querySelector('#board')!;
let style: MapStyle = 'poster';
let place: keyof typeof PLACES = 'Small room';
let pos: Vec3 = WHERE['Close by']!;
let walled = false;

function update(): void {
  const { up, side } = PLACES[place];
  const world: Probe = {
    raycast(_from, dir, max) {
      // Rays towards a sound are level or slope down; surroundings rays are level or point up.
      const distance = dir[1] > 0.5 ? up : max === 60 ? side : walled ? 1 : Infinity;
      return distance > max ? null : { distance, point: [0, 0, 0], normal: [0, 1, 0], propIndex: -1 };
    },
  };
  const def = { look: { style }, bounds: { min: [-30, 0, -30], max: [30, 10, 30] } };
  audio.setMap({ def } as unknown as LoadedMap, world);
}

function section(title: string): HTMLElement {
  const h = document.createElement('h2');
  h.textContent = title;
  const row = document.createElement('div');
  row.className = 'row';
  board.append(h, row);
  return row;
}

function button(row: HTMLElement, text: string, press: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = text;
  b.onclick = () => {
    audio.unlock();
    press();
  };
  row.append(b);
  return b;
}

function choice(title: string, options: readonly string[], pick: (option: string) => void): void {
  const row = section(title);
  const all = options.map((o, i) => {
    const b = button(row, o, () => {
      all.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      pick(o);
      update();
    });
    b.setAttribute('aria-pressed', String(i === 0));
    return b;
  });
}

const label = (s: string) => (s.charAt(0).toUpperCase() + s.slice(1)).replaceAll('_', ' ').replace('Ui ', 'Interface ');

choice('Map look', ['Poster', 'Realistic or custom'], (o) => (style = o === 'Poster' ? 'poster' : 'natural'));
choice('Place', Object.keys(PLACES), (o) => (place = o as keyof typeof PLACES));
choice('Sound comes from', Object.keys(WHERE), (o) => (pos = WHERE[o]!));
choice('In the way', ['Nothing', 'A wall'], (o) => (walled = o === 'A wall'));

const music = section('Music');
for (const t of ['menu', 'hiding', 'hunting', 'none'] as const) button(music, t === 'none' ? 'Stop' : label(t), () => audio.music(t));
button(music, 'Musical chairs', () => audio.tune('on'));
button(music, 'Musical chairs: stop', () => { audio.tune('off'); audio.play('music_stop'); });
const taunts = section('Taunts');
TAUNT_NAMES.forEach((name, id) => button(taunts, name, () => audio.taunt(id, pos)));
const world = section('In the world');
const menus = section('Interface and rounds');
for (const name of Object.keys(SFX) as Sfx[]) {
  const flat = INTERFACE_SOUNDS.has(name);
  button(flat ? menus : world, label(name), () => audio.play(name, flat ? undefined : pos));
}

const sliders = section('Volume');
const volumes = { master: 1, sfx: 1, music: 0.7 };
audio.setVolumes(volumes);
for (const key of ['master', 'sfx', 'music'] as const) {
  const l = document.createElement('label');
  const input = Object.assign(document.createElement('input'), { type: 'range', min: '0', max: '1', step: '0.05', value: String(volumes[key]) });
  input.oninput = () => {
    volumes[key] = Number(input.value);
    audio.setVolumes(volumes);
  };
  l.append(key === 'sfx' ? 'Sounds' : label(key), input);
  sliders.append(l);
}

update();
setInterval(() => audio.setListener([0, 1.6, 0], 0), 16);
