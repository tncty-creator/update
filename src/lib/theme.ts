import type { InterfaceThemePrefs, ThemeMode } from '../types';

export const DEVICE_THEME_STORAGE_KEY = 'tncty_device_theme_v1';

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  light: InterfaceThemePrefs;
  dark: InterfaceThemePrefs;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'tenacity',
    name: 'Tenacity Classic',
    description: 'Deep teal & warm gold signature palette',
    light: {
      mode: 'light',
      accent: '#17665E',
      secondary: '#C6A15B',
      sidebar: '#103F3D',
      canvas: '#F6F8F7',
      surface: '#FFFFFF',
      presetId: 'tenacity',
    },
    dark: {
      mode: 'dark',
      accent: '#239488',
      secondary: '#D4B06A',
      sidebar: '#0C2423',
      canvas: '#0D1414',
      surface: '#141F1E',
      presetId: 'tenacity',
    },
  },
  {
    id: 'ocean',
    name: 'Midnight Ocean',
    description: 'Crisp marine blue with amber highlights',
    light: {
      mode: 'light',
      accent: '#0E7490',
      secondary: '#D97706',
      sidebar: '#0C2D48',
      canvas: '#F4F7FA',
      surface: '#FFFFFF',
      presetId: 'ocean',
    },
    dark: {
      mode: 'dark',
      accent: '#0891B2',
      secondary: '#F59E0B',
      sidebar: '#091E32',
      canvas: '#0B121B',
      surface: '#121D2B',
      presetId: 'ocean',
    },
  },
  {
    id: 'slate',
    name: 'Slate Studio',
    description: 'Architectural charcoal with emerald accents',
    light: {
      mode: 'light',
      accent: '#334155',
      secondary: '#10B981',
      sidebar: '#0F172A',
      canvas: '#F5F6F8',
      surface: '#FFFFFF',
      presetId: 'slate',
    },
    dark: {
      mode: 'dark',
      accent: '#64748B',
      secondary: '#34D399',
      sidebar: '#0B1120',
      canvas: '#0F172A',
      surface: '#1E293B',
      presetId: 'slate',
    },
  },
  {
    id: 'forest',
    name: 'Botanical Forest',
    description: 'Rich pine green and warm ochre accents',
    light: {
      mode: 'light',
      accent: '#15803D',
      secondary: '#CA8A04',
      sidebar: '#143322',
      canvas: '#F5F8F5',
      surface: '#FFFFFF',
      presetId: 'forest',
    },
    dark: {
      mode: 'dark',
      accent: '#22C55E',
      secondary: '#EAB308',
      sidebar: '#0E2417',
      canvas: '#0C1410',
      surface: '#132019',
      presetId: 'forest',
    },
  },
  {
    id: 'plum',
    name: 'Royal Plum',
    description: 'Muted violet paired with brushed gold',
    light: {
      mode: 'light',
      accent: '#6D28D9',
      secondary: '#D97706',
      sidebar: '#2E1065',
      canvas: '#F7F6FA',
      surface: '#FFFFFF',
      presetId: 'plum',
    },
    dark: {
      mode: 'dark',
      accent: '#8B5CF6',
      secondary: '#F59E0B',
      sidebar: '#1E0B45',
      canvas: '#120E1A',
      surface: '#1B1626',
      presetId: 'plum',
    },
  },
  {
    id: 'copper',
    name: 'Warm Copper',
    description: 'Terracotta bronze balanced by deep teal',
    light: {
      mode: 'light',
      accent: '#B45309',
      secondary: '#0F766E',
      sidebar: '#3B1E08',
      canvas: '#FAF7F5',
      surface: '#FFFFFF',
      presetId: 'copper',
    },
    dark: {
      mode: 'dark',
      accent: '#D97706',
      secondary: '#14B8A6',
      sidebar: '#261406',
      canvas: '#16110D',
      surface: '#211913',
      presetId: 'copper',
    },
  },
];

export function getDefaultTheme(mode: ThemeMode = 'light'): InterfaceThemePrefs {
  return mode === 'dark'
    ? { ...THEME_PRESETS[0].dark }
    : { ...THEME_PRESETS[0].light };
}

export function normalizeHex(hex: string | undefined, fallback: string): string {
  if (!hex) return fallback;
  const trimmed = hex.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^[0-9A-Fa-f]{6}$/.test(trimmed)) return `#${trimmed.toUpperCase()}`;
  return fallback;
}

export function resolveTheme(theme?: Partial<InterfaceThemePrefs> | null): InterfaceThemePrefs {
  const mode: ThemeMode = theme?.mode === 'dark' ? 'dark' : 'light';
  const def = getDefaultTheme(mode);
  return {
    mode,
    accent: normalizeHex(theme?.accent, def.accent),
    secondary: normalizeHex(theme?.secondary, def.secondary),
    sidebar: normalizeHex(theme?.sidebar, def.sidebar),
    canvas: normalizeHex(theme?.canvas, def.canvas),
    surface: normalizeHex(theme?.surface, def.surface),
    presetId: theme?.presetId || 'custom',
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHex(hex, '#17665E').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function getLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getReadableContrastColor(bgHex: string): string {
  return getLuminance(bgHex) > 0.42 ? '#102422' : '#FFFFFF';
}

export function adjustHex(hex: string, delta: number): string {
  const [r, g, b] = hexToRgb(hex);
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const toHex = (n: number) => clamp(n).toString(16).padStart(2, '0');
  return `#${toHex(r + delta)}${toHex(g + delta)}${toHex(b + delta)}`.toUpperCase();
}

export function switchThemeMode(
  current: InterfaceThemePrefs,
  nextMode: ThemeMode
): InterfaceThemePrefs {
  if (current.mode === nextMode) return current;
  const preset = THEME_PRESETS.find((p) => p.id === current.presetId);
  if (preset) {
    return nextMode === 'dark' ? { ...preset.dark } : { ...preset.light };
  }
  const defNext = getDefaultTheme(nextMode);
  return {
    ...current,
    mode: nextMode,
    canvas: defNext.canvas,
    surface: defNext.surface,
    sidebar:
      nextMode === 'dark' && getLuminance(current.sidebar) > 0.25
        ? defNext.sidebar
        : current.sidebar,
  };
}

export function loadDeviceTheme(): InterfaceThemePrefs {
  try {
    const raw = localStorage.getItem(DEVICE_THEME_STORAGE_KEY);
    if (!raw) return getDefaultTheme('light');
    return resolveTheme(JSON.parse(raw) as Partial<InterfaceThemePrefs>);
  } catch {
    return getDefaultTheme('light');
  }
}

export function applyThemeToDocument(
  prefs?: Partial<InterfaceThemePrefs> | null,
  persistDeviceFallback = true
): InterfaceThemePrefs {
  const t = resolveTheme(prefs);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle('dark', t.mode === 'dark');

    const isSurfaceDark = getLuminance(t.surface) < 0.35;
    const isCanvasDark = getLuminance(t.canvas) < 0.35;
    const isSidebarLight = getLuminance(t.sidebar) > 0.42;

    const ink = isSurfaceDark ? '#EDF4F2' : '#1D2D2B';
    const heading = isSurfaceDark ? '#F5FAF8' : '#103F3D';
    const muted = isSurfaceDark ? '#9DB0AC' : '#5D6F6C';
    const canvasInk = isCanvasDark ? '#EDF4F2' : '#1D2D2B';

    const border = isSurfaceDark ? adjustHex(t.surface, 22) : adjustHex(t.canvas, -18);
    const borderStrong = isSurfaceDark ? adjustHex(t.surface, 34) : adjustHex(t.canvas, -34);
    const surfaceSubtle = isSurfaceDark ? adjustHex(t.surface, 10) : adjustHex(t.surface, -8);

    const accentHover =
      getLuminance(t.accent) > 0.35 ? adjustHex(t.accent, -20) : adjustHex(t.accent, 18);
    const accentContrast = getReadableContrastColor(t.accent);
    const secondaryContrast = getReadableContrastColor(t.secondary);
    const sidebarText = getReadableContrastColor(t.sidebar);
    const sidebarMuted = isSidebarLight
      ? 'rgba(16, 36, 34, 0.72)'
      : 'rgba(255, 255, 255, 0.74)';
    const sidebarHover = isSidebarLight
      ? 'rgba(16, 36, 34, 0.08)'
      : 'rgba(255, 255, 255, 0.11)';

    root.style.setProperty('--ui-canvas', t.canvas);
    root.style.setProperty('--ui-canvas-ink', canvasInk);
    root.style.setProperty('--ui-surface', t.surface);
    root.style.setProperty('--ui-surface-subtle', surfaceSubtle);
    root.style.setProperty('--ui-border', border);
    root.style.setProperty('--ui-border-strong', borderStrong);
    root.style.setProperty('--ui-ink', ink);
    root.style.setProperty('--ui-heading', heading);
    root.style.setProperty('--ui-muted', muted);
    root.style.setProperty('--ui-accent', t.accent);
    root.style.setProperty('--ui-accent-hover', accentHover);
    root.style.setProperty('--ui-accent-contrast', accentContrast);
    root.style.setProperty(
      '--ui-accent-soft',
      isSurfaceDark
        ? `color-mix(in srgb, ${t.accent} 22%, ${t.surface})`
        : `color-mix(in srgb, ${t.accent} 12%, ${t.surface})`
    );
    root.style.setProperty('--ui-secondary', t.secondary);
    root.style.setProperty('--ui-secondary-contrast', secondaryContrast);
    root.style.setProperty('--ui-sidebar', t.sidebar);
    root.style.setProperty('--ui-sidebar-text', sidebarText);
    root.style.setProperty('--ui-sidebar-muted', sidebarMuted);
    root.style.setProperty('--ui-sidebar-hover', sidebarHover);
    root.style.setProperty('--color-brand-teal', t.accent);
    root.style.setProperty('--color-brand-gold', t.secondary);
  }

  if (persistDeviceFallback) {
    try {
      localStorage.setItem(DEVICE_THEME_STORAGE_KEY, JSON.stringify(t));
    } catch {
      // Ignore storage quota errors for theme mirror
    }
  }
  return t;
}

/**
 * Compresses and center-crops an uploaded profile photo into a compact 192x192 JPEG
 * data URL (<= 60 KB) so it syncs safely inside Firestore documents.
 */
export function compressProfilePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const size = 192;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processor unavailable in this browser.'));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = Math.max(0, (img.width - minSide) / 2);
        const sy = Math.max(0, (img.height - minSide) / 2);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

        let url = canvas.toDataURL('image/jpeg', 0.8);
        if (url.length > 58000) {
          url = canvas.toDataURL('image/jpeg', 0.6);
        }
        if (url.length > 62000) {
          reject(new Error('Photo is still too large after compression. Try a smaller image.'));
          return;
        }
        resolve(url);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
