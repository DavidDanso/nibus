import { describe, expect, it } from 'vitest';
import {
  CATEGORY_COLORS,
  HERO_GRADIENTS,
  THEME_COLOR_TOKENS,
  contrastRatio,
  simulatedCvdDeltaE,
} from '../contrast';

async function readIndexCss(): Promise<string> {
  const fsModuleId = 'node:fs';
  const fs = (await import(/* @vite-ignore */ fsModuleId)) as {
    readFileSync(path: URL, encoding: 'utf8'): string;
  };
  return fs.readFileSync(new URL('../../index.css', import.meta.url), 'utf8');
}

function parseLightDarkTokensFromCss(cssText: string): Record<string, { light: string; dark: string }> {
  const map: Record<string, { light: string; dark: string }> = {};
  const regex = /(--[a-z0-9-]+)\s*:\s*light-dark\(\s*(#[0-9a-fA-F]{6})\s*,\s*(#[0-9a-fA-F]{6})\s*\)\s*;/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cssText)) !== null) {
    map[match[1]] = {
      light: match[2].toUpperCase(),
      dark: match[3].toUpperCase(),
    };
  }
  return map;
}

describe('domain/contrast — Harbor & Sky WCAG 2.2 AA, CSS parity, and CVD audit', () => {
  it('src/index.css tokens match THEME_COLOR_TOKENS exactly so CSS and TS cannot drift', async () => {
    const css = await readIndexCss();
    const parsed = parseLightDarkTokensFromCss(css);

    const pairs: Array<[string, (t: typeof THEME_COLOR_TOKENS.light) => string]> = [
      ['--bg-canvas', (t) => t.bgCanvas],
      ['--bg-sidebar', (t) => t.bgSidebar],
      ['--bg-surface', (t) => t.bgSurface],
      ['--bg-elevated', (t) => t.bgElevated],
      ['--bg-subtle', (t) => t.bgSubtle],
      ['--border-subtle', (t) => t.borderSubtle],
      ['--border-strong', (t) => t.borderStrong],
      ['--text-primary', (t) => t.textPrimary],
      ['--text-secondary', (t) => t.textSecondary],
      ['--text-muted', (t) => t.textMuted],
      ['--accent-text', (t) => t.accentText],
      ['--accent-solid', (t) => t.accentSolid],
      ['--brand-fill-white', (t) => t.brandFillWhite],
      ['--accent-soft', (t) => t.chips.brand.bg],
      ['--focus-ring', (t) => t.accentSolid],
      ['--ink-bg', (t) => t.inkBg],
      ['--ink-bg-hover', (t) => t.inkBgHover],
      ['--ink-fg', (t) => t.inkFg],
      ['--track-inactive', (t) => t.trackInactive],
      ['--spark', (t) => t.spark],
      ['--emerald-text', (t) => t.emeraldText],
      ['--emerald-solid', (t) => t.emeraldSolid],
      ['--emerald-soft', (t) => t.chips.emerald.bg],
      ['--crimson-text', (t) => t.crimsonText],
      ['--crimson-solid', (t) => t.crimsonSolid],
      ['--crimson-soft', (t) => t.chips.rose.bg],
      ['--amber-text', (t) => t.amberText],
      ['--amber-body-text', (t) => t.amberBodyText],
      ['--amber-solid', (t) => t.amberSolid],
      ['--amber-soft', (t) => t.chips.amber.bg],
      ['--heatmap-sky', (t) => t.heatmapSky],
      ['--heatmap-periwinkle', (t) => t.heatmapPeriwinkle],
    ];

    for (const [varName, getter] of pairs) {
      expect(parsed[varName], `Missing light-dark() CSS token ${varName}`).toBeDefined();
      expect(parsed[varName].light, `${varName} light mismatch`).toBe(
        getter(THEME_COLOR_TOKENS.light).toUpperCase()
      );
      expect(parsed[varName].dark, `${varName} dark mismatch`).toBe(
        getter(THEME_COLOR_TOKENS.dark).toUpperCase()
      );
    }

    // Pastel tile tokens match computed TS values
    for (let i = 0; i < THEME_COLOR_TOKENS.light.pastelTiles.length; i++) {
      const lTile = THEME_COLOR_TOKENS.light.pastelTiles[i];
      const dTile = THEME_COLOR_TOKENS.dark.pastelTiles[i];
      const bgVar = `--tile-${lTile.id}-bg`;
      const labelVar = `--tile-${lTile.id}-label`;
      expect(parsed[bgVar], `Missing ${bgVar}`).toEqual({
        light: lTile.bg.toUpperCase(),
        dark: dTile.bg.toUpperCase(),
      });
      expect(parsed[labelVar], `Missing ${labelVar}`).toEqual({
        light: lTile.label.toUpperCase(),
        dark: dTile.label.toUpperCase(),
      });
    }

    // Hero gradient stops & dimmed cents match
    expect(css).toContain(HERO_GRADIENTS.harbor.css);
    expect(css).toContain(HERO_GRADIENTS.ember.css);
    expect(css.toUpperCase()).toContain(`--HERO-HARBOR-CENTS: ${HERO_GRADIENTS.harbor.dimmedCents}`);
  });

  for (const themeName of ['light', 'dark'] as const) {
    const t = THEME_COLOR_TOKENS[themeName];
    const surfaces: Array<[string, string]> = [
      ['bgCanvas', t.bgCanvas],
      ['bgSurface', t.bgSurface],
      ['bgElevated', t.bgElevated],
      ['bgSidebar', t.bgSidebar],
    ];

    it(`${themeName} theme: text, muted text, and brand text pass >= 4.5:1 on canvas, surface, elevated, and sidebar`, () => {
      const textTokens: Array<[string, string]> = [
        ['textPrimary', t.textPrimary],
        ['textSecondary', t.textSecondary],
        ['textMuted', t.textMuted],
        ['accentText', t.accentText],
      ];

      for (const [fgName, fgHex] of textTokens) {
        for (const [bgName, bgHex] of surfaces) {
          const ratio = contrastRatio(fgHex, bgHex);
          expect(
            ratio,
            `${themeName}: ${fgName} (${fgHex}) on ${bgName} (${bgHex}) = ${ratio}:1 (needs >= 4.5:1)`
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    });

    it(`${themeName} theme: status chips, brand text on chip bg, ink primary button, and solid brand-white fill pass >= 4.5:1`, () => {
      for (const [chipName, chip] of Object.entries(t.chips)) {
        const ratio = contrastRatio(chip.text, chip.bg);
        expect(
          ratio,
          `${themeName}: ${chipName} chip text (${chip.text}) on bg (${chip.bg}) = ${ratio}:1`
        ).toBeGreaterThanOrEqual(4.5);
      }

      // Brand text on brand chip background
      expect(contrastRatio(t.accentText, t.chips.brand.bg)).toBeGreaterThanOrEqual(4.5);

      // Ink primary button (default & hover)
      expect(contrastRatio(t.inkFg, t.inkBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.inkFg, t.inkBgHover)).toBeGreaterThanOrEqual(4.5);

      // Solid brand fill holding white text
      expect(contrastRatio(t.accentSolidFg, t.brandFillWhite)).toBeGreaterThanOrEqual(4.5);
    });

    it(`${themeName} theme: pastel category tiles pass >= 4.5:1 for labels and amounts`, () => {
      for (const tile of t.pastelTiles) {
        expect(
          contrastRatio(tile.label, tile.bg),
          `${themeName}: tile ${tile.id} label (${tile.label}) on bg (${tile.bg})`
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(tile.amount, tile.bg),
          `${themeName}: tile ${tile.id} amount (${tile.amount}) on bg (${tile.bg})`
        ).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`${themeName} theme: semantic fills, spark, heatmap fills, and all 12 category colors pass >= 3:1 on surface`, () => {
      const uiFills: Array<[string, string]> = [
        ['emeraldSolid', t.emeraldSolid],
        ['crimsonSolid', t.crimsonSolid],
        ['accentSolid', t.accentSolid],
        ['amberSolid', t.amberSolid],
        ['spark', t.spark],
        ['heatmapSky', t.heatmapSky],
        ['heatmapPeriwinkle', t.heatmapPeriwinkle],
      ];

      for (const [name, hex] of uiFills) {
        expect(
          contrastRatio(hex, t.bgSurface),
          `${themeName}: ${name} (${hex}) on surface (${t.bgSurface})`
        ).toBeGreaterThanOrEqual(3);
      }

      for (const [catId, catHex] of Object.entries(CATEGORY_COLORS[themeName])) {
        expect(
          contrastRatio(catHex, t.bgSurface),
          `${themeName}: category ${catId} (${catHex}) on surface (${t.bgSurface})`
        ).toBeGreaterThanOrEqual(3);
      }
    });
  }

  it('hero gradients: white text >= 4.5:1 on stops 1 & 2, >= 3:1 on stop 3; Harbor dimmed cents >= 3:1 across all stops', () => {
    const [h1, h2, h3] = HERO_GRADIENTS.harbor.stops;
    expect(contrastRatio('#FFFFFF', h1)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', h2)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', h3)).toBeGreaterThanOrEqual(3);

    // Harbor white-background chips inside hero
    expect(contrastRatio(HERO_GRADIENTS.harbor.chipEmeraldText, HERO_GRADIENTS.harbor.chipBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(HERO_GRADIENTS.harbor.chipBrandText, HERO_GRADIENTS.harbor.chipBg)).toBeGreaterThanOrEqual(4.5);

    // Dimmed cents on all Harbor stops >= 3:1
    for (const stop of HERO_GRADIENTS.harbor.stops) {
      expect(
        contrastRatio(HERO_GRADIENTS.harbor.dimmedCents, stop),
        `Harbor dimmed cents (${HERO_GRADIENTS.harbor.dimmedCents}) on ${stop}`
      ).toBeGreaterThanOrEqual(3);
    }

    const [e1, e2, e3] = HERO_GRADIENTS.ember.stops;
    expect(contrastRatio('#FFFFFF', e1)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', e2)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', e3)).toBeGreaterThanOrEqual(3);
  });

  it('color-blindness regression (Machado deuteranopia & protanopia): emerald vs rose stays >= ΔE 15 in light and >= ΔE 20 in dark', () => {
    const lightDeut = simulatedCvdDeltaE(
      THEME_COLOR_TOKENS.light.emeraldSolid,
      THEME_COLOR_TOKENS.light.crimsonSolid,
      'deuteranopia'
    );
    const lightProt = simulatedCvdDeltaE(
      THEME_COLOR_TOKENS.light.emeraldSolid,
      THEME_COLOR_TOKENS.light.crimsonSolid,
      'protanopia'
    );
    expect(lightDeut, `Light deuteranopia ΔE = ${lightDeut}`).toBeGreaterThanOrEqual(15);
    expect(lightProt, `Light protanopia ΔE = ${lightProt}`).toBeGreaterThanOrEqual(15);

    const darkDeut = simulatedCvdDeltaE(
      THEME_COLOR_TOKENS.dark.emeraldSolid,
      THEME_COLOR_TOKENS.dark.crimsonSolid,
      'deuteranopia'
    );
    const darkProt = simulatedCvdDeltaE(
      THEME_COLOR_TOKENS.dark.emeraldSolid,
      THEME_COLOR_TOKENS.dark.crimsonSolid,
      'protanopia'
    );
    expect(darkDeut, `Dark deuteranopia ΔE = ${darkDeut}`).toBeGreaterThanOrEqual(20);
    expect(darkProt, `Dark protanopia ΔE = ${darkProt}`).toBeGreaterThanOrEqual(20);
  });

  it('Understanding Log dial segments, rating labels, and skill attention chips meet WCAG 2.2 AA in both themes', () => {
    for (const themeName of ['light', 'dark'] as const) {
      const t = THEME_COLOR_TOKENS[themeName];
      // Dial segments (1-2 rose, 3 amber, 4 brand, 5 emerald) against surface >= 3:1 (non-text UI)
      const dialSegments: Array<[string, string]> = [
        ['rating 1-2 (rose)', t.crimsonSolid],
        ['rating 3 (amber)', t.amberSolid],
        ['rating 4 (brand)', t.accentSolid],
        ['rating 5 (emerald)', t.emeraldSolid],
      ];
      for (const [label, hex] of dialSegments) {
        expect(
          contrastRatio(hex, t.bgSurface),
          `${themeName} dial ${label} (${hex}) on surface (${t.bgSurface})`
        ).toBeGreaterThanOrEqual(3);
      }

      // Rating word labels on surface & soft chip backgrounds >= 4.5:1 (normal text)
      expect(contrastRatio(t.crimsonText, t.bgSurface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.amberText, t.bgSurface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.accentText, t.bgSurface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.emeraldText, t.bgSurface)).toBeGreaterThanOrEqual(4.5);

      // Skill tile attention chip (amber chip) & gate banner chip (rose chip) >= 4.5:1
      expect(contrastRatio(t.chips.amber.text, t.chips.amber.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t.chips.rose.text, t.chips.rose.bg)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
