import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

/** The Draco decoder in Node. */
export async function createDraco(): Promise<unknown> {
  const require = createRequire(import.meta.url);
  const create = require('draco3dgltf/draco_decoder_gltf_nodejs.js');
  return create({ wasmBinary: await readFile(require.resolve('draco3dgltf/draco_decoder_gltf.wasm')) });
}
