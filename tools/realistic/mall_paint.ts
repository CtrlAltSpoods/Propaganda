/**
 * The mall's materials: scans (all CC0, from Poly Haven), its own drawings, and
 * what shines. The building and the things made for it share them, so that each
 * is in the file once.
 */
import type { Material } from '@gltf-transform/core';
import { texture, type TextureSet } from './fetch.ts';
import type { Builder, V3 } from './kit.ts';
import { carpet, checker, dusk, pale, type Png, printSheet, ripples, screenSheet, signSheet, smudges, terrazzo } from './mall_art.ts';
import { type Look, NEON, type NeonColour, SURFACES, type SurfaceId } from './mall_shell.ts';
import { haloSpot } from './market_art.ts';

/** How brightly each kind of light shines, against a sunlit floor at about 1. */
const SHINE = { neon: 5, halo: 0.6, signs: 1.15, screens: 1.1, lightbox: 2.6, bulb: 6, dusk: 0.95 };

const once = <T>(make: () => Promise<T>) => {
  let made: Promise<T> | null = null;
  return () => (made ??= make());
};
const PICTURES = { signs: once(signSheet), screens: once(screenSheet), print: once(printSheet), dusk: once(dusk), smudges: once(smudges), spot: once(haloSpot), terrazzo: once(terrazzo), carpet: once(carpet), checker: once(checker), ripples: once(ripples) };
const paled = new Map<string, Promise<Png>>();
const paleOf = (id: string, set: TextureSet): Promise<Png> => {
  if (!paled.has(id)) paled.set(id, pale(set.color));
  return paled.get(id)!;
};

export const ALL_LOOKS: Look[] = [
  ...(Object.keys(SURFACES) as SurfaceId[]), 'signs', 'screens', 'print', 'lightbox', 'bulb', 'dusk', ...(Object.keys(NEON) as NeonColour[]).flatMap((k): Look[] => [`neon_${k}`, `halo_${k}`]),
];

async function one(b: Builder, id: Look): Promise<Material> {
  const picture = (name: string, image: Png) => b.doc.createTexture(name).setImage(image).setMimeType('image/png');
  if (id === 'signs' || id === 'screens') return b.glow(id, [1, 1, 1], SHINE[id], await PICTURES[id]()).setRoughnessFactor(0.22);
  if (id === 'dusk') {
    const m = b.glow(id, [1, 1, 1], SHINE.dusk, await PICTURES.dusk(), [0, 0, 0]).setRoughnessFactor(1);
    m.getEmissiveTexture()!.setExtras({ photo: true });
    return m;
  }
  if (id === 'print') return b.plain(id, [1, 1, 1], { roughness: 0.55 }).setBaseColorTexture(picture('print', await PICTURES.print()));
  if (id === 'lightbox') return b.glow(id, [1, 0.96, 0.9], SHINE.lightbox, undefined, [0.8, 0.8, 0.8]);
  if (id === 'bulb') return b.glow(id, [...NEON.warm], SHINE.bulb);
  if (!(id in SURFACES)) {
    const [kind, colour] = id.split('_') as ['neon' | 'halo', NeonColour];
    if (kind === 'neon') return b.glow(id, NEON[colour].map((v) => 0.1 + v * 0.9) as V3, SHINE.neon);
    return b.glow(id, [...NEON[colour]], SHINE.halo, undefined, [0, 0, 0]).setBaseColorTexture(picture('halo', await PICTURES.spot())).setAlphaMode('BLEND').setRoughnessFactor(1);
  }
  const s: { scan?: string; roughness: number; metal?: true; pale?: true } = SURFACES[id as SurfaceId];
  if (id === 'glass') return b.plain(id, [0.62, 0.74, 0.74], { roughness: s.roughness, alpha: 0.1 });
  if (id === 'water') {
    // Lit a little by itself: the lamps under the surface.
    const m = b.plain(id, [0.2, 0.62, 0.66], { roughness: s.roughness, alpha: 0.42 }).setEmissiveFactor([0.02, 0.14, 0.15]);
    return m.setNormalTexture(picture('ripples', await PICTURES.ripples()).setExtras({ smooth: true }));
  }
  if (!s.scan) {
    const m = b.plain(id, [1, 1, 1], { roughness: s.roughness });
    return m.setMetallicFactor(s.metal ? 1 : 0).setMetallicRoughnessTexture(picture('smudges', await PICTURES.smudges())).setRoughnessFactor(s.roughness * 1.35);
  }
  const set = await texture(s.scan), m = b.surface(id, set, { roughness: s.roughness });
  if (id === 'terrazzo' || id === 'carpet' || id === 'checker') m.setBaseColorTexture(picture(id, await PICTURES[id]()));
  else if (s.pale) m.setBaseColorTexture(picture(`${id}_pale`, await paleOf(s.scan, set)));
  return m;
}

export async function materials(b: Builder, looks: readonly Look[] = ALL_LOOKS): Promise<(id: Look) => Material> {
  const made = new Map<Look, Material>();
  for (const id of looks) made.set(id, await one(b, id));
  return (id) => {
    const m = made.get(id);
    if (!m) throw new Error(`No material for ${id}`);
    return m;
  };
}
