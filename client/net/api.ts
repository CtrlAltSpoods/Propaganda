/** The HTTP API. Every failure is an Error whose message can be shown to the player. */
import type { BanRecord, Identity, MapSummary, PropChoices, RoomSummary } from '../../shared/types.ts';

const OFFLINE = 'The Ministry is not answering. Check your connection and try again.';

function message(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') return body.error;
  return fallback;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { credentials: 'same-origin', ...init });
  } catch {
    throw new Error(OFFLINE);
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // An empty or non-JSON answer; the status decides.
  }
  if (!res.ok) throw new Error(message(body, `The Ministry refused (${res.status}).`));
  return body as T;
}

const json = (method: string, data?: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(data ?? {}),
});

export const api = {
  me: () => call<{ identity: Identity | null; discordEnabled: boolean; admin?: boolean }>('/api/me'),
  guest: (name: string) => call<{ identity: Identity }>('/api/guest', json('POST', { name })),
  logout: () => call<unknown>('/api/logout', json('POST')),
  rooms: () => call<RoomSummary[]>('/api/rooms'),
  maps: () => call<MapSummary[]>('/api/maps'),
  deleteMap: (id: string) => call<unknown>(`/api/maps/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  /** Admin only, all four. The changes answer with the new list. */
  bans: () => call<BanRecord[]>('/api/admin/bans'),
  liftBan: (id: string) => call<BanRecord[]>(`/api/admin/bans/${encodeURIComponent(id)}/lift`, json('POST')),
  extendBan: (id: string) => call<BanRecord[]>(`/api/admin/bans/${encodeURIComponent(id)}/extend`, json('POST')),
  forgetBan: (id: string) => call<BanRecord[]>(`/api/admin/bans/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  propChoices: (id: string) => call<PropChoices>(`/api/maps/${encodeURIComponent(id)}/props`),
  savePropChoices: (id: string, choices: PropChoices) =>
    call<{ summary: MapSummary; warnings: string[] }>(`/api/maps/${encodeURIComponent(id)}/props`, json('PUT', choices)),

  async mapFile(id: string): Promise<Uint8Array> {
    let res: Response;
    try {
      res = await fetch(mapFileUrl(id), { credentials: 'same-origin' });
    } catch {
      throw new Error(OFFLINE);
    }
    if (!res.ok) throw new Error('That map could not be downloaded.');
    return new Uint8Array(await res.arrayBuffer());
  },

  /** Uploads a GLB as the raw request body, reporting progress as 0 - 1. */
  importMap(file: File, name: string, onProgress: (fraction: number) => void) {
    return new Promise<{ summary: MapSummary; warnings: string[] }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/maps?name=${encodeURIComponent(name)}`);
      xhr.setRequestHeader('content-type', 'model/gltf-binary');
      xhr.responseType = 'json';
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) onProgress(ev.loaded / ev.total);
      };
      xhr.onerror = () => reject(new Error(OFFLINE));
      xhr.onabort = () => reject(new Error('The upload was cancelled.'));
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300 && xhr.response) {
          onProgress(1);
          resolve(xhr.response as { summary: MapSummary; warnings: string[] });
        } else {
          reject(new Error(message(xhr.response, `The map was refused (${xhr.status}).`)));
        }
      };
      xhr.send(file);
    });
  },
};

export function mapFileUrl(id: string): string {
  return `/api/maps/${encodeURIComponent(id)}/file.glb`;
}
