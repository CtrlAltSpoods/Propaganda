/**
 * Prop pictures for the in-game display. The interface has no route to the
 * renderer in the contract, so whoever creates both joins them once:
 *   usePropIcons((id) => renderer.propIcon(currentMap, id));
 * Without that, props are shown by name only.
 */
let source: (propId: string) => string = () => '';

export function usePropIcons(from: (propId: string) => string): void {
  source = from;
}
export const propIcon = (propId: string): string => source(propId);
