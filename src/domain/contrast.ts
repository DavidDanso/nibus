/**
 * Pure WCAG 2.2 relative luminance and contrast ratio calculator,
 * plus the canonical Light and Dark theme token palette mirrored in src/index.css.
 */

export interface ThemeTokens {
  bgCanvas: string;
  bgSurface: string;
  bgSubtle: string;
  bgSidebar: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accentText: string;
  accentSolid: string;
  accentSolidFg: string;
  emeraldText: string;
  emeraldSolid: string;
  crimsonText: string;
  crimsonSolid: string;
  amberText: string;
  amberSolid: string;
}

export const THEME_COLOR_TOKENS: Record<'light' | 'dark', ThemeTokens> = {
  light: {
    bgCanvas: '#f8f9fa',
    bgSurface: '#ffffff',
    bgSubtle: '#f1f3f5',
    bgSidebar: '#f3f4f6',
    textPrimary: '#0f172a',
    textSecondary: '#475569',
    textMuted: '#526074',
    accentText: '#0f766e',
    accentSolid: '#0f766e',
    accentSolidFg: '#ffffff',
    emeraldText: '#047857',
    emeraldSolid: '#047857',
    crimsonText: '#be123c',
    crimsonSolid: '#be123c',
    amberText: '#9a4306',
    amberSolid: '#b45309',
  },
  dark: {
    bgCanvas: '#0b0d11',
    bgSurface: '#13161c',
    bgSubtle: '#1b1f28',
    bgSidebar: '#0e1015',
    textPrimary: '#f1f5f9',
    textSecondary: '#cbd5e1',
    textMuted: '#94a3b8',
    accentText: '#2dd4bf',
    accentSolid: '#0f766e',
    accentSolidFg: '#ffffff',
    emeraldText: '#34d399',
    emeraldSolid: '#047857',
    crimsonText: '#fb7185',
    crimsonSolid: '#be123c',
    amberText: '#fbbf24',
    amberSolid: '#d97706',
  },
};

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, '');
  if (clean.length !== 6) {
    throw new Error(`Expected 6-digit hex color, got "${hex}"`);
  }
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function channelToLinear(channel255: number): number {
  const s = channel255 / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return (
    0.2126 * channelToLinear(r) +
    0.7152 * channelToLinear(g) +
    0.0722 * channelToLinear(b)
  );
}

export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}
