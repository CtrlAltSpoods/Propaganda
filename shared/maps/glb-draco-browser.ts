// @ts-expect-error: the package has no types
import create from 'draco3dgltf/draco_decoder_gltf_nodejs.js';
import wasmUrl from 'draco3dgltf/draco_decoder_gltf.wasm?url';

/** The Draco decoder in a browser: the same build Node uses, so results match exactly. */
export async function createDraco(): Promise<unknown> {
  const response = await fetch(wasmUrl);
  if (!response.ok) throw new Error(`Could not load the Draco decoder (${response.status})`);
  return create({ wasmBinary: await response.arrayBuffer() });
}
