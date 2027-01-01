export type HudOrientation = 'portrait' | 'landscape';

export type HudControlId =
  | 'joystick'
  | 'fire'
  | 'ads'
  | 'jump'
  | 'crouch'
  | 'reload'
  | 'pickup'
  | 'weapon';

export interface HudControlPlacement {
  xPct: number;
  yPct: number;
  scale: number;
  opacity: number;
}

export type MobileHudLayout = Record<HudControlId, HudControlPlacement>;

export const HUD_CONTROL_IDS: readonly HudControlId[] = [
  'joystick',
  'fire',
  'ads',
  'jump',
  'crouch',
  'reload',
  'pickup',
  'weapon',
] as const;

export const HUD_CONTROL_LABELS: Record<HudControlId, string> = {
  joystick: 'Move Stick',
  fire: 'Fire',
  ads: 'ADS',
  jump: 'Jump',
  crouch: 'Crouch',
  reload: 'Reload',
  pickup: 'Pick Up',
  weapon: 'Weapon Display',
};

export const HUD_SCALE_MIN = 0.7;
export const HUD_SCALE_MAX = 1.45;
export const HUD_OPACITY_MIN = 0.35;
export const HUD_OPACITY_MAX = 1.0;

export const HUD_COOKIE_NAME = 'fieldline_mobile_hud_v1';
const STORAGE_KEY = 'fieldline_mobile_hud_v1';
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365; // 1 year

const DEFAULT_LANDSCAPE: MobileHudLayout = {
  joystick: { xPct: 0.11, yPct: 0.78, scale: 1.0, opacity: 0.9 },
  fire: { xPct: 0.92, yPct: 0.83, scale: 1.0, opacity: 0.95 },
  ads: { xPct: 0.85, yPct: 0.56, scale: 1.0, opacity: 0.9 },
  jump: { xPct: 0.94, yPct: 0.56, scale: 1.0, opacity: 0.9 },
  crouch: { xPct: 0.81, yPct: 0.83, scale: 1.0, opacity: 0.9 },
  reload: { xPct: 0.71, yPct: 0.83, scale: 1.0, opacity: 0.9 },
  pickup: { xPct: 0.72, yPct: 0.56, scale: 1.0, opacity: 0.95 },
  weapon: { xPct: 0.68, yPct: 0.12, scale: 1.0, opacity: 0.95 },
};

const DEFAULT_PORTRAIT: MobileHudLayout = {
  joystick: { xPct: 0.21, yPct: 0.84, scale: 1.0, opacity: 0.9 },
  fire: { xPct: 0.82, yPct: 0.84, scale: 1.05, opacity: 0.95 },
  ads: { xPct: 0.72, yPct: 0.71, scale: 1.0, opacity: 0.9 },
  jump: { xPct: 0.87, yPct: 0.71, scale: 1.0, opacity: 0.9 },
  crouch: { xPct: 0.62, yPct: 0.86, scale: 0.95, opacity: 0.9 },
  reload: { xPct: 0.62, yPct: 0.77, scale: 0.95, opacity: 0.9 },
  pickup: { xPct: 0.50, yPct: 0.67, scale: 1.0, opacity: 0.95 },
  weapon: { xPct: 0.79, yPct: 0.14, scale: 1.0, opacity: 0.95 },
};

type HudStoreMap = Partial<Record<HudOrientation, MobileHudLayout>>;
type CompactTuple = [number, number, number, number];
type CompactStore = { l?: Partial<Record<HudControlId, CompactTuple>>; p?: Partial<Record<HudControlId, CompactTuple>> };

export function getDefaultHudLayout(orientation: HudOrientation): MobileHudLayout {
  const src = orientation === 'landscape' ? DEFAULT_LANDSCAPE : DEFAULT_PORTRAIT;
  const out = {} as MobileHudLayout;
  for (const id of HUD_CONTROL_IDS) {
    out[id] = { ...src[id] };
  }
  return out;
}

export function clampHudControlPos(xPct: number, yPct: number): { xPct: number; yPct: number } {
  const x = Number.isFinite(xPct) ? Math.min(0.95, Math.max(0.05, xPct)) : 0.5;
  const y = Number.isFinite(yPct) ? Math.min(0.92, Math.max(0.11, yPct)) : 0.5;
  return {
    xPct: Number(x.toFixed(4)),
    yPct: Number(y.toFixed(4)),
  };
}

export function clampHudControlScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1.0;
  return Number(Math.min(HUD_SCALE_MAX, Math.max(HUD_SCALE_MIN, scale)).toFixed(2));
}

export function clampHudControlOpacity(opacity: number): number {
  if (!Number.isFinite(opacity)) return 0.92;
  return Number(Math.min(HUD_OPACITY_MAX, Math.max(HUD_OPACITY_MIN, opacity)).toFixed(2));
}

export function sanitizeHudLayout(raw: unknown, orientation: HudOrientation): MobileHudLayout {
  const defaults = getDefaultHudLayout(orientation);
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Partial<Record<HudControlId, Partial<HudControlPlacement>>>;
  const out = {} as MobileHudLayout;
  for (const id of HUD_CONTROL_IDS) {
    const entry = obj[id];
    if (!entry || typeof entry !== 'object') {
      out[id] = { ...defaults[id] };
      continue;
    }
    const pos = clampHudControlPos(
      typeof entry.xPct === 'number' ? entry.xPct : defaults[id].xPct,
      typeof entry.yPct === 'number' ? entry.yPct : defaults[id].yPct
    );
    out[id] = {
      xPct: pos.xPct,
      yPct: pos.yPct,
      scale: clampHudControlScale(
        typeof entry.scale === 'number' ? entry.scale : defaults[id].scale
      ),
      opacity: clampHudControlOpacity(
        typeof entry.opacity === 'number' ? entry.opacity : defaults[id].opacity
      ),
    };
  }
  return out;
}

export function detectHudOrientation(width: number, height: number): HudOrientation {
  return width >= height ? 'landscape' : 'portrait';
}

/** Encodes both portrait & landscape layouts into a compact URI-safe cookie string (<400 bytes). */
export function serializeHudCookieValue(store: HudStoreMap): string {
  const compact: CompactStore = {};
  for (const orientation of ['landscape', 'portrait'] as const) {
    const layout = store[orientation];
    if (!layout) continue;
    const key = orientation === 'landscape' ? 'l' : 'p';
    const entry: Partial<Record<HudControlId, CompactTuple>> = {};
    for (const id of HUD_CONTROL_IDS) {
      const p = layout[id];
      entry[id] = [
        Number(p.xPct.toFixed(3)),
        Number(p.yPct.toFixed(3)),
        Number(p.scale.toFixed(2)),
        Number(p.opacity.toFixed(2)),
      ];
    }
    compact[key] = entry;
  }
  return encodeURIComponent(JSON.stringify(compact));
}

/** Decodes a compact cookie string back into sanitized per-orientation HUD layouts. */
export function parseHudCookieValue(encoded: string): HudStoreMap {
  try {
    const parsed = JSON.parse(decodeURIComponent(encoded)) as CompactStore;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: HudStoreMap = {};
    const decodeOne = (
      src: Partial<Record<HudControlId, CompactTuple>> | undefined,
      orientation: HudOrientation
    ): MobileHudLayout | null => {
      if (!src || typeof src !== 'object') return null;
      const expanded: Partial<Record<HudControlId, Partial<HudControlPlacement>>> = {};
      for (const id of HUD_CONTROL_IDS) {
        const tuple = src[id];
        if (Array.isArray(tuple) && tuple.length >= 4) {
          expanded[id] = {
            xPct: tuple[0],
            yPct: tuple[1],
            scale: tuple[2],
            opacity: tuple[3],
          };
        }
      }
      return sanitizeHudLayout(expanded, orientation);
    };
    const l = decodeOne(parsed.l, 'landscape');
    const p = decodeOne(parsed.p, 'portrait');
    if (l) out.landscape = l;
    if (p) out.portrait = p;
    return out;
  } catch {
    return {};
  }
}

export function getCookieByName(cookieHeader: string, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  const target = `${name}=`;
  for (const part of pairs) {
    const trimmed = part.trim();
    if (trimmed.startsWith(target)) {
      return trimmed.slice(target.length);
    }
  }
  return null;
}

function readHudStore(): HudStoreMap {
  // 1. Primary persistence: browser cookie (1-year SameSite=Lax)
  try {
    if (typeof document !== 'undefined') {
      const cookieRaw = getCookieByName(document.cookie, HUD_COOKIE_NAME);
      if (cookieRaw) {
        const decoded = parseHudCookieValue(cookieRaw);
        if (decoded.landscape || decoded.portrait) {
          return decoded;
        }
      }
    }
  } catch {
    // Fall through to localStorage backup if cookies are inaccessible
  }

  // 2. Fallback / migration from legacy localStorage entry
  try {
    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<HudOrientation, unknown>>;
        const store: HudStoreMap = {};
        if (parsed?.landscape) store.landscape = sanitizeHudLayout(parsed.landscape, 'landscape');
        if (parsed?.portrait) store.portrait = sanitizeHudLayout(parsed.portrait, 'portrait');
        return store;
      }
    }
  } catch {
    // Ignore storage errors
  }

  return {};
}

export function loadMobileHudLayout(orientation: HudOrientation): MobileHudLayout {
  const store = readHudStore();
  const saved = store[orientation];
  return saved ? sanitizeHudLayout(saved, orientation) : getDefaultHudLayout(orientation);
}

export function saveMobileHudLayout(orientation: HudOrientation, layout: MobileHudLayout): void {
  const store = readHudStore();
  store[orientation] = sanitizeHudLayout(layout, orientation);

  // Primary write: persistent browser cookie
  try {
    if (typeof document !== 'undefined') {
      const encoded = serializeHudCookieValue(store);
      document.cookie = `${HUD_COOKIE_NAME}=${encoded}; max-age=${COOKIE_MAX_AGE_SECONDS}; path=/; SameSite=Lax`;
    }
  } catch {
    // Ignore restricted cookie contexts
  }

  // Secondary backup mirror in localStorage
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    }
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}
