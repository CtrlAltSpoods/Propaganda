/** Player settings, kept in localStorage. */
import type { ClientSettings, Quality } from '../contracts.ts';

const KEY = 'propergander.settings.v1';

export const DEFAULT_CLIENT_SETTINGS: ClientSettings = {
  sensitivity: 1,
  invertY: false,
  fov: 80,
  quality: 'medium',
  master: 0.8,
  sfx: 0.9,
  music: 0.5,
  showFps: false,
  voice: 1,
  voiceMode: 'push',
  voiceMic: false,
};

const QUALITIES: readonly Quality[] = ['low', 'medium', 'high'];

function num(v: unknown, lo: number, hi: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
}

/** Returns settings with every value present and inside its limits. */
export function sanitiseSettings(raw: unknown, base: ClientSettings = DEFAULT_CLIENT_SETTINGS): ClientSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    sensitivity: num(r.sensitivity, 0.2, 3, base.sensitivity),
    invertY: typeof r.invertY === 'boolean' ? r.invertY : base.invertY,
    fov: num(r.fov, 60, 100, base.fov),
    quality: QUALITIES.includes(r.quality as Quality) ? (r.quality as Quality) : base.quality,
    master: num(r.master, 0, 1, base.master),
    sfx: num(r.sfx, 0, 1, base.sfx),
    music: num(r.music, 0, 1, base.music),
    showFps: typeof r.showFps === 'boolean' ? r.showFps : base.showFps,
    voice: num(r.voice, 0, 1, base.voice),
    voiceMode: r.voiceMode === 'push' || r.voiceMode === 'open' ? r.voiceMode : base.voiceMode,
    voiceMic: typeof r.voiceMic === 'boolean' ? r.voiceMic : base.voiceMic,
  };
}

export function loadSettings(): ClientSettings {
  try {
    return sanitiseSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return { ...DEFAULT_CLIENT_SETTINGS };
  }
}

export function saveSettings(settings: ClientSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private browsing or a full store: the settings last for this visit only.
  }
}
