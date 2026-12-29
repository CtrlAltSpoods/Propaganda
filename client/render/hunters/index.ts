/**
 * The hunter models beyond the Inspector. Each lives in its own file, which
 * the browser fetches the first time somebody wears it; until it arrives the
 * player is drawn as the Inspector.
 */
import { DEFAULT_HUNTER } from '../../../shared/hunters.ts';
import type { RenderPlayer } from '../../contracts.ts';
import type { HunterKit } from './kit.ts';

const FILES: Record<string, () => Promise<{ default: HunterKit }>> = {
  gander: () => import('./gander.ts'),
  police: () => import('./police.ts'),
  gorilla: () => import('./gorilla.ts'),
  robot: () => import('./robot.ts'),
  knight: () => import('./knight.ts'),
};

/** Every id that has a model of its own here. */
export const HUNTER_IDS: readonly string[] = Object.keys(FILES);

const ready = new Map<string, HunterKit>();
const asked = new Map<string, Promise<HunterKit | null>>();

/** The model a player is drawn as: their choice when they hunt and it is known here, else the Inspector. */
export function hunterOf(p: Pick<RenderPlayer, 'role'> & { hunter?: string }): string {
  return p.role === 'hunter' && p.hunter && Object.hasOwn(FILES, p.hunter) ? p.hunter : DEFAULT_HUNTER;
}

/** Fetches a model's file. Null for the Inspector, an unknown id, or a file that would not load. */
export function loadHunter(id: string): Promise<HunterKit | null> {
  let p = asked.get(id);
  if (!p) {
    const file = Object.hasOwn(FILES, id) ? FILES[id]! : null;
    p = file
      ? file().then((m) => {
        ready.set(id, m.default);
        return m.default;
      }, (err) => {
        console.warn(`Hunter model ${id} failed to load; drawing the Inspector.`, err);
        return null;
      })
      : Promise.resolve(null);
    asked.set(id, p);
  }
  return p;
}

/** The model if its file is here already. Asking starts the fetch, so a later frame has it. */
export function hunterKit(id: string): HunterKit | null {
  if (id === DEFAULT_HUNTER) return null;
  const kit = ready.get(id);
  if (!kit) void loadHunter(id);
  return kit ?? null;
}
