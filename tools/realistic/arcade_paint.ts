/**
 * The arcade's materials. Scans and plain paints are the mall's (all CC0, from
 * Poly Haven); the pictures are the arcade's own, and some of them move: the
 * game reads `anim` from a material's extras (see `findMoving` in
 * client/render/world.ts).
 */
import type { Material } from '@gltf-transform/core';
import * as art from './arcade_art.ts';
import { texture } from './fetch.ts';
import type { Builder } from './kit.ts';
import { smudges } from './mall_art.ts';
import { materials as mallMaterials } from './mall_paint.ts';
import { type Look, NEON, type NeonColour } from './mall_shell.ts';

/** How brightly each kind of light shines. The place is dark, so these are what light it. */
const SHINE = { neon: 2.1, signs: 1.25, screens: 1.5, big: 1.7, ticker: 1.5, chase: 3.2, stars: 0.55, dance: 1.0, night: 0.8, band: 0.45 };

export const CHASE = ['pink', 'teal', 'sun', 'violet'] as const;
export type ExtraLook = 'floor' | 'starcarpet' | 'stars' | 'dance' | 'night' | 'bigscreen' | 'ticker' | `chase_${(typeof CHASE)[number]}` | `band_${NeonColour}`;
export type ArcadeLook = Look | ExtraLook;
/** How many metres one repeat of a surface covers. */
export const TILES: Partial<Record<ExtraLook, number>> = { floor: 2, starcarpet: 3.2 };

const once = <T>(make: () => Promise<T>) => {
  let made: Promise<T> | null = null;
  return () => (made ??= make());
};
const PICTURES = {
  signs: once(art.signSheet), screens: once(art.screenSheet), print: once(art.printSheet), big: once(art.bigScreen), ticker: once(art.ticker), chase: once(art.chase), stars: once(art.starCeiling),
  dance: once(art.danceTiles), night: once(art.night), floor: once(art.blackTiles), carpet: once(art.starCarpet), band: once(art.bandHalo), smudges: once(smudges),
};

async function own(b: Builder, id: ArcadeLook): Promise<Material | null> {
  const picture = (name: string, image: Uint8Array) => b.doc.createTexture(name).setImage(image).setMimeType('image/png');
  switch (id) {
    case 'signs': return b.glow('arcade_signs', [1, 1, 1], SHINE.signs, await PICTURES.signs()).setRoughnessFactor(0.22);
    // Two pictures a second on small screens, one on the big one: lively, and nowhere near a flash.
    case 'screens': return b.glow('arcade_screens', [1, 1, 1], SHINE.screens, await PICTURES.screens()).setRoughnessFactor(0.2).setExtras({ anim: { frames: art.FRAMES, fps: 2 } });
    case 'bigscreen': return b.glow('arcade_bigscreen', [1, 1, 1], SHINE.big, await PICTURES.big()).setRoughnessFactor(0.2).setExtras({ anim: { frames: 4, fps: 1 } });
    case 'ticker': return b.glow('arcade_ticker', [1, 1, 1], SHINE.ticker, await PICTURES.ticker(), [0, 0, 0]).setRoughnessFactor(0.6).setExtras({ anim: { scroll: [0.035, 0] } });
    case 'stars': return b.glow('arcade_stars', [1, 1, 1], SHINE.stars, await PICTURES.stars(), [0, 0, 0]).setRoughnessFactor(1);
    case 'dance': return b.glow('arcade_dance', [1, 1, 1], SHINE.dance, await PICTURES.dance()).setRoughnessFactor(0.16);
    case 'night': {
      const m = b.glow('arcade_night', [1, 1, 1], SHINE.night, await PICTURES.night(), [0, 0, 0]).setRoughnessFactor(1);
      m.getEmissiveTexture()!.setExtras({ photo: true });
      return m;
    }
    case 'print': return b.plain('arcade_print', [1, 1, 1], { roughness: 0.55 }).setBaseColorTexture(picture('arcade_print', await PICTURES.print()));
    case 'floor': return b.plain('arcade_floor', [1, 1, 1], { roughness: 0.3 }).setBaseColorTexture(picture('arcade_floor', await PICTURES.floor())).setMetallicRoughnessTexture(picture('smudges', await PICTURES.smudges()));
    case 'starcarpet': return b.surface('arcade_starcarpet', await texture('velour_velvet'), { roughness: 1 }).setBaseColorTexture(picture('arcade_starcarpet', await PICTURES.carpet()));
    default:
  }
  const [kind, colour] = id.split('_') as [string, NeonColour];
  // Dimmer than the mall's tubes, which burn out to white: in the dark these keep their colour.
  if (kind === 'neon') return b.glow(`arcade_${id}`, [...NEON[colour]], SHINE.neon);
  if (id === 'glass') return b.plain('arcade_glass', [0.55, 0.66, 0.78], { roughness: 0.06, alpha: 0.05 });
  if (kind === 'chase') return b.glow(`arcade_${id}`, [...NEON[colour]], SHINE.chase, await PICTURES.chase(), [0, 0, 0]).setRoughnessFactor(0.5).setExtras({ anim: { scroll: [-0.22, 0] } });
  if (kind === 'band') return b.glow(`arcade_${id}`, [...NEON[colour]], SHINE.band, undefined, [0, 0, 0]).setBaseColorTexture(picture('arcade_band', await PICTURES.band())).setAlphaMode('BLEND').setRoughnessFactor(1);
  return null;
}

/** The materials for these looks, made once each. */
export async function materials(b: Builder, looks: readonly ArcadeLook[]): Promise<(id: ArcadeLook) => Material> {
  const made = new Map<ArcadeLook, Material>(), rest: Look[] = [];
  for (const id of new Set(looks)) {
    const m = await own(b, id);
    if (m) made.set(id, m);
    else rest.push(id as Look);
  }
  const mall = await mallMaterials(b, rest);
  return (id) => {
    const m = made.get(id) ?? (rest.includes(id as Look) ? mall(id as Look) : null);
    if (!m) throw new Error(`No material for ${id}`);
    return m;
  };
}
