/** What the device this runs on can do: touch, full screen, Home Screen web app. Safe to import in Node. */

export interface DeviceFacts {
  /** The main pointer is a finger. */
  coarse: boolean;
  /** How many fingers the screen follows; 0 without a touch screen. */
  touchPoints: number;
  /** The page may hold the mouse pointer. */
  canLock: boolean;
}

function facts(): DeviceFacts {
  if (typeof window === 'undefined') return { coarse: false, touchPoints: 0, canLock: true };
  return {
    coarse: window.matchMedia?.('(pointer: coarse)').matches ?? false,
    touchPoints: navigator.maxTouchPoints ?? 0,
    canLock: typeof Element !== 'undefined' && 'requestPointerLock' in Element.prototype,
  };
}

/**
 * True where play should begin with the on-screen controls: phones and tablets.
 * A laptop with a touch screen begins with the mouse, and changes over when the view is touched.
 */
export function startsWithTouch(d: DeviceFacts = facts()): boolean {
  return d.coarse || (d.touchPoints > 0 && !d.canLock);
}

/** iPhone, iPad or iPod. An iPad says it is a Mac, but a Mac has no touch screen. */
export function isIos(
  ua = typeof navigator === 'undefined' ? '' : navigator.userAgent,
  platform = typeof navigator === 'undefined' ? '' : navigator.platform,
  touchPoints = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints ?? 0,
): boolean {
  return /iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && touchPoints > 1);
}

/** Started from the Home Screen, so there is no browser bar around the page. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (navigator as { standalone?: boolean }).standalone === true
    || (window.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)').matches ?? false);
}

// ---- full screen. Safari took years to drop its own names for these, and an iPhone has neither.

interface OldDocument {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
}
interface OldElement {
  webkitRequestFullscreen?: () => void;
}

export const fullscreen = {
  /** False on an iPhone, where only a video may fill the screen. */
  get supported(): boolean {
    if (typeof document === 'undefined') return false;
    const d = document as Document & OldDocument;
    const el = document.documentElement as HTMLElement & OldElement;
    if (typeof el.requestFullscreen === 'function') return d.fullscreenEnabled !== false;
    return typeof el.webkitRequestFullscreen === 'function' && d.webkitFullscreenEnabled === true;
  },
  get active(): boolean {
    const d = document as Document & OldDocument;
    return !!(d.fullscreenElement ?? d.webkitFullscreenElement);
  },
  /** Must be called from a tap, click or key press. */
  toggle(): void {
    const d = document as Document & OldDocument;
    const el = document.documentElement as HTMLElement & OldElement;
    try {
      if (fullscreen.active) {
        if (d.exitFullscreen) void d.exitFullscreen().catch(() => {});
        else d.webkitExitFullscreen?.();
      } else if (el.requestFullscreen) {
        void el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
      } else {
        el.webkitRequestFullscreen?.();
      }
    } catch {
      // Refused: the page stays as it is.
    }
  },
  onChange(fn: () => void): void {
    document.addEventListener('fullscreenchange', fn);
    document.addEventListener('webkitfullscreenchange', fn);
  },
};
