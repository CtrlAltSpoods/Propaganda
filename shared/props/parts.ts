import type { Part } from '../types.ts';
import { GARDEN } from './parts_garden.ts';
import { HOME } from './parts_home.ts';
import { naturalParts, posterParts, type Blueprint, type NaturalPart } from './parts_kit.ts';
import { OFFICE } from './parts_office.ts';
import { STORAGE } from './parts_storage.ts';
import { STREET } from './parts_street.ts';

export type { MaterialKind, NaturalPart } from './parts_kit.ts';

const BLUEPRINTS: Record<string, Blueprint> = { ...STORAGE, ...OFFICE, ...HOME, ...STREET, ...GARDEN };

/** Low-poly shapes for each catalogue prop, keyed by prop id. */
export const PROP_PARTS: Record<string, Part[] | undefined> = Object.fromEntries(
  Object.entries(BLUEPRINTS).map(([id, blueprint]) => [id, posterParts(blueprint)]),
);

const natural = new Map<string, NaturalPart[]>();

/**
 * The same props for maps drawn in the `natural` style: equal silhouettes, but
 * rounder curves, believable colours, and roughness and metalness values.
 * Null for ids outside the catalogue. Built on first use, then cached.
 */
export function naturalPropParts(id: string): NaturalPart[] | null {
  const blueprint = Object.hasOwn(BLUEPRINTS, id) ? BLUEPRINTS[id] : undefined;
  if (!blueprint) return null;
  let parts = natural.get(id);
  if (!parts) natural.set(id, (parts = naturalParts(blueprint)));
  return parts;
}
