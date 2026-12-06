/**
 * Harbor & Sky Design System — Single Source of Truth for Colors, Tints,
 * WCAG 2.2 Contrast Math, and Machado Color-Vision Deficiency (CVD) Simulation.
 *
 * Every CSS token in `src/index.css` is verified against this module by
 * `src/domain/__tests__/contrast.test.ts` so CSS and TypeScript cannot drift.
 */

export interface ChipTokenPair {
  bg: string;
  text: string;
}

export interface PastelTileToken {
  id: 'sky' | 'aqua' | 'periwinkle' | 'mist' | 'sand' | 'blush';
  bg: string;
  label: string;
  amount: string;
}

export interface ThemeTokens {
  bgCanvas: string;
  bgSidebar: string;
  bgSurface: string;
  bgElevated: string;
  bgSubtle: string;
  borderSubtle: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  /** Brand fill / active chart bar / focus ring */
  accentSolid: string;
  /** Brand as text / link */
  accentText: string;
  /** Solid brand fill when white text is placed on it */
  brandFillWhite: string;
  accentSolidFg: string;
  /** Primary "ink" button (inverted in dark mode) */
  inkBg: string;
  inkBgHover: string;
  inkFg: string;
  /** Inactive track, bar, or tick */
  trackInactive: string;
  /** Spark aqua (XP bar, level badge, progress details) */
  spark: string;
  /** Semantic fills & foregrounds */
  emeraldSolid: string;
  emeraldText: string;
  crimsonSolid: string;
  crimsonText: string;
  amberSolid: string;
  amberText: string;
  amberBodyText: string;
  /** Soft tinted status chips */
  chips: {
    emerald: ChipTokenPair;
    amber: ChipTokenPair;
    rose: ChipTokenPair;
    brand: ChipTokenPair;
  };
  /** Heatmap extra semantic fills */
  heatmapSky: string;
  heatmapPeriwinkle: string;
  /** Top-6 pastel category tiles */
  pastelTiles: readonly PastelTileToken[];
}

export type CategoryColorKey =
  | 'food'
  | 'transport'
  | 'data-airtime'
  | 'rent-bills'
  | 'family'
  | 'church-giving'
  | 'shopping'
  | 'entertainment'
  | 'health'
  | 'learning'
  | 'savings'
  | 'other'
  | 'unknown';

export function parseHex(hex: string): [number, number, number] {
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

function toHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) =>
        Math.max(0, Math.min(255, Math.round(v)))
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
      .toUpperCase()
  );
}

/**
 * Composites a foreground hex color at `alpha` (0..1) over a solid background hex color.
 * Used to compute dark-mode chip and tile tints directly from the surface token so they cannot drift.
 */
export function blendOverSurface(
  foregroundHex: string,
  backgroundHex: string,
  alpha: number
): string {
  const [fr, fg, fb] = parseHex(foregroundHex);
  const [br, bg, bb] = parseHex(backgroundHex);
  return toHex(
    fr * alpha + br * (1 - alpha),
    fg * alpha + bg * (1 - alpha),
    fb * alpha + bb * (1 - alpha)
  );
}

const DARK_SURFACE = '#121C2F';

const DARK_PASTELS = [
  { id: 'sky' as const, base: '#8FCBF2' },
  { id: 'aqua' as const, base: '#8EDCE8' },
  { id: 'periwinkle' as const, base: '#AEB4D0' },
  { id: 'mist' as const, base: '#B6CBDC' },
  { id: 'sand' as const, base: '#EAD9B3' },
  { id: 'blush' as const, base: '#EDB5AE' },
] as const;

export const HERO_GRADIENTS = {
  harbor: {
    angle: '135deg',
    stops: ['#0B3D91', '#1D63E0', '#2E86F0'] as const,
    css: 'linear-gradient(135deg, #0B3D91 0%, #1D63E0 55%, #2E86F0 100%)',
    text: '#FFFFFF',
    /**
     * Minimally lightened from #C0D3F6 to #E0ECFD (same sky-blue hue family)
     * so dimmed cents pass >= 3:1 across all three Harbor gradient stops (3.04:1 on #2E86F0).
     */
    dimmedCents: '#E0ECFD',
    chipBg: '#FFFFFF',
    chipEmeraldText: '#0A7550',
    chipBrandText: '#1A56C4',
  },
  ember: {
    angle: '160deg',
    stops: ['#8F2F0A', '#C94A14', '#E8662B'] as const,
    css: 'linear-gradient(160deg, #8F2F0A 0%, #C94A14 60%, #E8662B 100%)',
    text: '#FFFFFF',
  },
} as const;

export const CATEGORY_COLORS: Record<'light' | 'dark', Record<CategoryColorKey, string>> = {
  light: {
    food: '#D2670F',
    transport: '#2F73E0',
    'data-airtime': '#5058E0',
    'rent-bills': '#5F6F94',
    family: '#C94F8C',
    'church-giving': '#8A55E0',
    shopping: '#9E7A00',
    entertainment: '#B040CC',
    health: '#DB4F33',
    learning: '#0E8794',
    savings: '#0B8F63',
    other: '#6B7288',
    unknown: '#6B7288',
  },
  dark: {
    food: '#F2A65A',
    transport: '#5FA0FF',
    'data-airtime': '#8E93FF',
    'rent-bills': '#8D9AB8',
    family: '#E88FBC',
    'church-giving': '#B793FF',
    shopping: '#E6C65C',
    entertainment: '#D983EB',
    health: '#FF8E6E',
    learning: '#4CC3CF',
    savings: '#3DD39A',
    other: '#8A91A8',
    unknown: '#8A91A8',
  },
};

export const CATEGORY_COLOR_ORDER: readonly CategoryColorKey[] = [
  'food',
  'transport',
  'data-airtime',
  'rent-bills',
  'family',
  'church-giving',
  'shopping',
  'entertainment',
  'health',
  'learning',
  'savings',
  'other',
] as const;

/**
 * Resolves the theme-aware Harbor & Sky color for any built-in or custom category.
 * Built-in categories map directly; custom categories cycle through the same ordered palette.
 */
export function resolveCategoryColor(
  categoryId: string,
  theme: 'light' | 'dark',
  fallbackColor?: string,
  customIndex: number = 0
): string {
  const table = CATEGORY_COLORS[theme];
  if (categoryId in table) {
    return table[categoryId as CategoryColorKey];
  }
  // If a custom category picked a light-mode color from the palette, map it to its dark counterpart in dark mode
  if (fallbackColor) {
    const normalized = fallbackColor.toUpperCase();
    for (const key of CATEGORY_COLOR_ORDER) {
      if (
        CATEGORY_COLORS.light[key].toUpperCase() === normalized ||
        CATEGORY_COLORS.dark[key].toUpperCase() === normalized
      ) {
        return table[key];
      }
    }
  }
  const key = CATEGORY_COLOR_ORDER[Math.abs(customIndex) % CATEGORY_COLOR_ORDER.length];
  return table[key];
}

export const THEME_COLOR_TOKENS: Record<'light' | 'dark', ThemeTokens> = {
  light: {
    bgCanvas: '#F3F7FB',
    bgSidebar: '#E8EFF6',
    bgSurface: '#FFFFFF',
    bgElevated: '#FFFFFF',
    bgSubtle: '#E5ECF4',
    borderSubtle: '#DCE5EF',
    borderStrong: '#C5D2E2',
    textPrimary: '#0E1B2E',
    textSecondary: '#33455E',
    textMuted: '#51627A',
    accentSolid: '#1D63E0',
    accentText: '#1A56C4',
    brandFillWhite: '#1D63E0',
    accentSolidFg: '#FFFFFF',
    inkBg: '#16151F',
    inkBgHover: '#282736',
    inkFg: '#FFFFFF',
    trackInactive: '#E5ECF4',
    spark: '#0A7FA3',
    emeraldSolid: '#0B7F58',
    emeraldText: '#0A7550',
    crimsonSolid: '#C9254A',
    crimsonText: '#C2234A',
    amberSolid: '#C77A00',
    amberText: '#8A5200',
    amberBodyText: '#9A5B00',
    chips: {
      emerald: { bg: '#E3F4EC', text: '#0A7550' },
      amber: { bg: '#FBEFD8', text: '#8A5200' },
      rose: { bg: '#FBE4EA', text: '#C2234A' },
      brand: { bg: '#E8EFFC', text: '#1A56C4' },
    },
    heatmapSky: '#1F86C8',
    heatmapPeriwinkle: '#6470C8',
    pastelTiles: [
      { id: 'sky', bg: '#A9D8F5', label: '#0E1B2E', amount: '#0E1B2E' },
      { id: 'aqua', bg: '#A5E3EE', label: '#0E1B2E', amount: '#0E1B2E' },
      { id: 'periwinkle', bg: '#B9BDD2', label: '#0E1B2E', amount: '#0E1B2E' },
      { id: 'mist', bg: '#CFE0EC', label: '#0E1B2E', amount: '#0E1B2E' },
      { id: 'sand', bg: '#F1E6CE', label: '#0E1B2E', amount: '#0E1B2E' },
      { id: 'blush', bg: '#F2C9C4', label: '#0E1B2E', amount: '#0E1B2E' },
    ],
  },
  dark: {
    bgCanvas: '#0A1220',
    bgSidebar: '#070D18',
    bgSurface: DARK_SURFACE,
    bgElevated: '#1A2640',
    bgSubtle: '#1A2640',
    borderSubtle: '#26344F',
    borderStrong: '#36476A',
    textPrimary: '#EAF1FA',
    textSecondary: '#C5D4E8',
    textMuted: '#9DB0C9',
    accentSolid: '#7DB2FF',
    accentText: '#7DB2FF',
    brandFillWhite: '#2F6FE0',
    accentSolidFg: '#FFFFFF',
    inkBg: '#F4F4FA',
    inkBgHover: '#E4E7F2',
    inkFg: '#16151F',
    trackInactive: '#26344F',
    spark: '#35C9E8',
    emeraldSolid: '#6EEBB8',
    emeraldText: '#6EEBB8',
    crimsonSolid: '#EE5575',
    crimsonText: '#F27C95',
    amberSolid: '#F2B544',
    amberText: '#F2B544',
    amberBodyText: '#F2B544',
    chips: {
      emerald: { bg: blendOverSurface('#6EEBB8', DARK_SURFACE, 0.14), text: '#6EEBB8' },
      amber: { bg: blendOverSurface('#F2B544', DARK_SURFACE, 0.14), text: '#F2B544' },
      rose: { bg: blendOverSurface('#EE5575', DARK_SURFACE, 0.14), text: '#F27C95' },
      brand: { bg: blendOverSurface('#7DB2FF', DARK_SURFACE, 0.16), text: '#7DB2FF' },
    },
    heatmapSky: '#5FB8F0',
    heatmapPeriwinkle: '#9AA6E8',
    pastelTiles: DARK_PASTELS.map((p) => ({
      id: p.id,
      bg: blendOverSurface(p.base, DARK_SURFACE, 0.16),
      label: p.base,
      amount: '#EAF1FA',
    })),
  },
};

function channelToLinear(channel255: number): number {
  const s = channel255 / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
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

// ============================================================================
// COLOR-BLINDNESS SIMULATION (Machado et al. 2009 matrices on linear sRGB + CIE Lab ΔE)
// ============================================================================

const MACHADO_DEUTERANOPIA: readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
] = [
  [0.367322, 0.860646, -0.227968],
  [0.280085, 0.672501, 0.047413],
  [-0.01182, 0.04294, 0.968881],
];

const MACHADO_PROTANOPIA: readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
] = [
  [0.152286, 1.052583, -0.204868],
  [0.114503, 0.786281, 0.099216],
  [-0.003882, -0.048116, 1.051998],
];

function applyMatrix3(
  matrix: typeof MACHADO_DEUTERANOPIA,
  rgb: [number, number, number]
): [number, number, number] {
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  return [
    clamp(matrix[0][0] * rgb[0] + matrix[0][1] * rgb[1] + matrix[0][2] * rgb[2]),
    clamp(matrix[1][0] * rgb[0] + matrix[1][1] * rgb[1] + matrix[1][2] * rgb[2]),
    clamp(matrix[2][0] * rgb[0] + matrix[2][1] * rgb[1] + matrix[2][2] * rgb[2]),
  ];
}

function linearRgbToLab([r, g, b]: [number, number, number]): [number, number, number] {
  // sRGB D65 -> XYZ
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = (0.2126729 * r + 0.7151522 * g + 0.072175 * b) / 1.0;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/**
 * Simulates deuteranopia or protanopia via Machado et al. (2009) linear-RGB matrices
 * and returns the CIE76 Lab ΔE perceptual separation between two hex colors.
 */
export function simulatedCvdDeltaE(
  hexA: string,
  hexB: string,
  deficiency: 'deuteranopia' | 'protanopia'
): number {
  const mat = deficiency === 'deuteranopia' ? MACHADO_DEUTERANOPIA : MACHADO_PROTANOPIA;
  const linA = parseHex(hexA).map(channelToLinear) as [number, number, number];
  const linB = parseHex(hexB).map(channelToLinear) as [number, number, number];
  const labA = linearRgbToLab(applyMatrix3(mat, linA));
  const labB = linearRgbToLab(applyMatrix3(mat, linB));
  return Number(
    Math.hypot(labA[0] - labB[0], labA[1] - labB[1], labA[2] - labB[2]).toFixed(2)
  );
}
