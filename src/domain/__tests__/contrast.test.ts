import { describe, expect, it } from 'vitest';
import { THEME_COLOR_TOKENS, contrastRatio } from '../contrast';

describe('domain/contrast — WCAG 2.2 AA contrast audit (Light & Dark themes)', () => {
  for (const themeName of ['light', 'dark'] as const) {
    const t = THEME_COLOR_TOKENS[themeName];
    const surfaces: Array<[string, string]> = [
      ['bgSurface', t.bgSurface],
      ['bgCanvas', t.bgCanvas],
      ['bgSubtle', t.bgSubtle],
      ['bgSidebar', t.bgSidebar],
    ];

    it(`${themeName} theme: all text and semantic foreground tokens pass >= 4.5:1 against all surfaces`, () => {
      const textTokens: Array<[string, string]> = [
        ['textPrimary', t.textPrimary],
        ['textSecondary', t.textSecondary],
        ['textMuted', t.textMuted],
        ['accentText', t.accentText],
        ['emeraldText', t.emeraldText],
        ['crimsonText', t.crimsonText],
        ['amberText', t.amberText],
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

    it(`${themeName} theme: solid button fills pass >= 4.5:1 with white text and >= 3:1 against canvas`, () => {
      const buttonFills: Array<[string, string]> = [
        ['accentSolid', t.accentSolid],
        ['emeraldSolid', t.emeraldSolid],
        ['crimsonSolid', t.crimsonSolid],
      ];

      for (const [name, fillHex] of buttonFills) {
        const textContrast = contrastRatio(t.accentSolidFg, fillHex);
        expect(
          textContrast,
          `${themeName}: white text on ${name} (${fillHex}) = ${textContrast}:1 (needs >= 4.5:1)`
        ).toBeGreaterThanOrEqual(4.5);

        const uiContrast = contrastRatio(fillHex, t.bgCanvas);
        expect(
          uiContrast,
          `${themeName}: ${name} (${fillHex}) against canvas (${t.bgCanvas}) = ${uiContrast}:1 (needs >= 3:1)`
        ).toBeGreaterThanOrEqual(3);
      }

      // Amber solid indicator used as non-text bar/border UI component (>= 3:1)
      expect(contrastRatio(t.amberSolid, t.bgSurface)).toBeGreaterThanOrEqual(3);
    });
  }
});
