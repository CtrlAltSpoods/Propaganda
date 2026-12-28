/** The baked map packs: which variant suits this device, and their download. */
import { packUrl, type PackIndex, peopleFiles, readPackIndex, variantOf } from '../../shared/packs.ts';
import type { Quality } from '../contracts.ts';
import { startsWithTouch } from '../ui/device.ts';

const TRIES = 3;

/** True where the lighter files are enough: phones, tablets and Low quality. */
export function wantsLite(quality: Quality, touch = startsWithTouch()): boolean {
  return quality === 'low' || touch;
}

let index: Promise<PackIndex> | null = null;

/** What the server has. Read once, and `again` when a file was not where it said. */
export function packIndex(again = false): Promise<PackIndex> {
  if (!index || again) {
    const mine = fetch('/packs/index.json', { credentials: 'same-origin', cache: 'no-cache' }).then(async (res) => {
      const found = res.ok ? readPackIndex(await res.json()) : null;
      if (!found) throw new Error('This server does not have the files for that map.');
      return found;
    });
    index = mine;
    mine.catch(() => { if (index === mine) index = null; });
  }
  return index;
}

/** One pack file as bytes. `onBytes` hears how many have arrived. */
export async function downloadPack(name: string, onBytes: (n: number) => void, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  for (let attempt = 1; ; attempt++) {
    try {
      const list = await packIndex(attempt > 1);
      const file = list.files[name];
      if (!file) throw new Error('This server does not have the files for that map.');
      const res = await fetch(packUrl(list, name), { credentials: 'same-origin', signal });
      if (!res.ok || !res.body) throw new Error('That map could not be downloaded.');
      const out = new Uint8Array(file.bytes);
      let at = 0;
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (at + value.length > out.length) throw new Error('That map did not arrive in one piece.');
        out.set(value, at);
        at += value.length;
        onBytes(at);
      }
      if (at !== out.length) throw new Error('That map did not arrive in one piece.');
      return out;
    } catch (err) {
      if (signal?.aborted || attempt >= TRIES) throw err;
      onBytes(0);
      await new Promise((done) => setTimeout(done, 1000 * attempt));
    }
  }
}

/** Files of the people pack that are here or on their way, as addresses in this page's memory. */
const kept = new Map<string, Promise<string>>();

const glbBlob = (bytes: Uint8Array<ArrayBuffer>) => URL.createObjectURL(new Blob([bytes], { type: 'model/gltf-binary' }));

export { glbBlob as blobUrl };

/** Fetches the people ahead of the round, so that `packFile` finds them. */
export function keepPeople(list: PackIndex, lite: boolean, onBytes: (name: string, n: number) => void): Promise<unknown> {
  return Promise.allSettled(peopleFiles(list, lite).map((name) => {
    let job = kept.get(name);
    if (!job) {
      job = downloadPack(name, (n) => onBytes(name, n)).then(glbBlob);
      kept.set(name, job);
      job.catch(() => kept.delete(name));
    } else {
      void job.then(() => onBytes(name, list.files[name]!.bytes), () => {});
    }
    return job;
  }));
}

/**
 * Where to load a pack file from, such as `people/guest_m1.glb`. Pass the plain
 * name: with `lite` its lighter twin is used where there is one. Files the
 * lobby fetched already cost nothing.
 */
export async function packFile(name: string, lite: boolean): Promise<string> {
  const list = await packIndex();
  const wanted = variantOf(list, name, lite);
  if (!list.files[wanted]) throw new Error(`There is no pack file ${wanted}`);
  return (await kept.get(wanted)?.catch(() => null)) ?? packUrl(list, wanted);
}
