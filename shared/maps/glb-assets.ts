/**
 * The assets of an imported map, and an uploader's choice of which are props.
 *
 * A choice is carried out by renaming objects before anything else reads the
 * file, so collision, drawing, hit boxes and bots need no code of their own.
 * The server and every browser do this to the same file and must agree.
 */
import type { MapAsset, PropChoices } from '../types.ts';
import { INSTANCING, type Json } from './glb-file.ts';
import { kindOfName, parsePropName, type WalkedNode, walkScene } from './glb-nodes.ts';

/** Entries in each list. A map may have 400 kinds of prop, so this is plenty. */
export const MAX_CHOICES = 1000;
/** A group of more pieces than this is taken for a part of the map, not one object. */
const MAX_PIECES = 12;

/**
 * Checks choices that came from outside; null when they make no sense.
 * Numbers that name nothing in the map are dropped later, by applyPropChoices.
 */
export function readChoices(v: unknown): PropChoices | null {
  if (!v || typeof v !== 'object') return null;
  const { on, off } = v as Record<string, unknown>;
  const good = (list: unknown): list is number[] =>
    Array.isArray(list) && list.length <= MAX_CHOICES && list.every((n) => Number.isSafeInteger(n) && n >= 0);
  if (!good(on) || !good(off)) return null;
  if (new Set([...on, ...off]).size !== on.length + off.length) return null;
  const sorted = (list: number[]) => [...list].sort((a, b) => a - b);
  return { on: sorted(on), off: sorted(off) };
}

/** Same choices, same text. No choices is ''. */
export const choicesKey = (c: PropChoices | null | undefined): string =>
  c && c.on.length + c.off.length > 0 ? `${c.on.join()}/${c.off.join()}` : '';

const nameOf = (v: Json): string => (typeof v?.name === 'string' ? v.name.slice(0, 200) : '');
/** 'Object_12', 'mesh.003' and the like say nothing about the object. */
const isGeneric = (name: string) => /^(?:object|mesh|node|geometry|primitive|group)?[\s_.-]*\d*$/i.test(name);
const baseOf = (name: string) => parsePropName(`PROP_${name}`).base;
/** Whole maps are often wrapped in objects with these names. */
const isWrapper = (name: string) => /^(?:root|scene|world|map|level|sketchfab|gltf|armature|collada)/i.test(name);

/** 'Chair_seat' is a piece of 'Chair', but 'Chair_2' is another chair. */
function isPieceOf(child: string, parent: string): boolean {
  const base = baseOf(parent);
  if (base.length < 2 || !child.startsWith(base)) return false;
  const rest = child.slice(base.length);
  return /^[\s_.-]/.test(rest) && /[^\d\s_.-]/.test(rest);
}

/** Lists every object of the map that is, or could be, a prop. `json` must have been checked. */
export function listAssets(json: Json): MapAsset[] {
  return listFrom(json, walkScene(json));
}

function listFrom(json: Json, walked: WalkedNode[]): MapAsset[] {
  const nodes: Json[] = json.nodes;
  const kinds = new Map(walked.map((w) => [w.index, w]));
  const shown = (i: number) => {
    const kind = kinds.get(i)!.kind;
    return (kind === 'scenery' || kind === 'nocol') && nodes[i].mesh !== undefined;
  };
  /** An object without a mesh that only holds the pieces of one thing. */
  const isGroup = (i: number): boolean => {
    const name = nameOf(nodes[i]);
    if (nodes[i].mesh !== undefined || isGeneric(name) || isWrapper(name)) return false;
    const pieces = (nodes[i].children as number[]).filter(shown);
    return pieces.length > 0 && pieces.length <= MAX_PIECES
      && (nodes[i].children as number[]).every((c) => !kinds.has(c) || shown(c) || nodes[c].children.length === 0)
      && pieces.every((c) => isPieceOf(nameOf(nodes[c]), name) || (isGeneric(nameOf(nodes[c])) && nodes[c].children.length === 0));
  };

  /** Object -> the pieces that make it up, itself included. */
  const objects = new Map<number, number[]>();
  const owner = new Map<number, number>();
  const groups = new Set<number>();
  // Parents always come before their children in this list.
  const parentOf = new Map<number, number>();
  for (const { index, kind, prop } of walked) {
    for (const c of nodes[index].children as number[]) parentOf.set(c, index);
    if (prop >= 0) {
      if (prop === index) objects.set(index, []);
      if (nodes[index].mesh !== undefined && kind === 'prop') objects.get(prop)!.push(index);
      continue;
    }
    if (kind !== 'scenery' && kind !== 'nocol') continue;
    const parent = parentOf.get(index);
    const root = parent === undefined ? undefined : owner.get(parent);
    if (root !== undefined && shown(index) && (groups.has(parent!) || isPieceOf(nameOf(nodes[index]), nameOf(nodes[parent!])))) {
      owner.set(index, root);
      objects.get(root)!.push(index);
    } else if (shown(index) || isGroup(index)) {
      owner.set(index, index);
      objects.set(index, shown(index) ? [index] : []);
      if (!shown(index)) groups.add(index);
    }
  }

  // ---- put copies together
  const out: MapAsset[] = [];
  const byKey = new Map<string, MapAsset>();
  for (const [index, pieces] of objects) {
    const marked = kinds.get(index)!.prop === index;
    // One node that draws many copies cannot be split up, and skeletons cannot be props.
    if (!marked && pieces.some((p) => nodes[p].extensions?.[INSTANCING] || nodes[p].skin !== undefined)) continue;
    let own = nameOf(nodes[index]);
    if (marked) own = own.slice(5);
    else if (kindOfName(own) === 'nocol') own = own.replace(/^NOCOL[\s_.-]*/, '');
    else if (isGeneric(own)) own = nameOf(json.meshes[nodes[index].mesh]) || own;
    const base = baseOf(own || 'Object');
    const name = tidy(base) || 'Object';

    const catalogue = marked && pieces.length === 0 ? base.toLowerCase().replace(/[^a-z0-9]+/g, '_') : undefined;
    const source = pieces.length === 0 ? sourceOf(nodes[index]) : '';
    // Copies share a mesh; if the editor gave each its own, they share a name and a shape.
    const same = JSON.stringify([marked, marked ? base : '', pieces.map((p) => nodes[p].mesh)]);
    const alike = JSON.stringify([marked, base, source, pieces.map((p) => (json.meshes[nodes[p].mesh].primitives as Json[])
      .map((q) => [json.accessors[q.attributes.POSITION].count, q.material ?? -1, extent(json.accessors[q.attributes.POSITION])]))]);
    const found = (pieces.length > 0 ? byKey.get(same) : undefined) ?? byKey.get(alike);
    const asset = found ?? { id: index, name, nodes: [], marked, ...(catalogue && { catalogue }), ...(source && { source }) };
    asset.nodes.push(index);
    if (!found) out.push(asset);
    if (pieces.length > 0) byKey.set(same, asset);
    byKey.set(alike, asset);
  }
  return out;
}

/** Rounded size of a mesh from the file's description. Tells apart boxes that only have as many points as each other. */
function extent(accessor: Json): number[] {
  const { min, max } = accessor;
  if (!Array.isArray(min) || !Array.isArray(max)) return [];
  return [0, 1, 2].map((a) => Number((Number(max[a]) - Number(min[a])).toPrecision(3)));
}

/** BSP imports note which model a stand-in replaces: 'models/props/oil_drum.mdl' -> 'oil_drum'. */
function sourceOf(node: Json): string {
  const model: unknown = node.extras?.bsp?.model;
  if (typeof model !== 'string') return '';
  return tidy(model.slice(0, 300).replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]+$/i, ''));
}

const tidy = (base: string) => [...base.replace(/[\p{Cc}\p{Cf}\s_]+/gu, ' ').trim()].slice(0, 30).join('').trim();

/**
 * Renames objects in `json` so that the chosen assets are props and the others
 * are not. Returns the choices that changed something (undefined for none) and
 * the objects that stopped being props, with everything inside them.
 */
export function applyPropChoices(json: Json, choices: PropChoices | null | undefined): { applied?: PropChoices; demoted: Set<number> } {
  const demoted = new Set<number>();
  if (!choicesKey(choices)) return { demoted };
  const on = new Set(choices!.on), off = new Set(choices!.off);
  const applied: PropChoices = { on: [], off: [] };
  for (const asset of listAssets(json)) {
    if (!asset.marked && on.has(asset.id)) {
      applied.on.push(asset.id);
      for (const i of asset.nodes) json.nodes[i].name = `PROP_${asset.name}`;
    } else if (asset.marked && off.has(asset.id)) {
      applied.off.push(asset.id);
      for (const i of asset.nodes) demote(json, i, demoted);
    }
  }
  const byId = (a: number, b: number) => a - b;
  applied.on.sort(byId);
  applied.off.sort(byId);
  return { ...(choicesKey(applied) && { applied }), demoted };
}

function demote(json: Json, root: number, demoted: Set<number>): void {
  const stack = [root];
  while (stack.length > 0) {
    const i = stack.pop()!;
    const node = json.nodes[i];
    demoted.add(i);
    const kind = kindOfName(node.name);
    if (kind === 'col') {
      // Nothing inside a prop was ever solid by itself. Left as it is, this would become the map's only floor.
      delete node.mesh;
      node.children = [];
    }
    if (kind && kind !== 'nocol') node.name = `was ${node.name}`;
    stack.push(...node.children);
  }
}
