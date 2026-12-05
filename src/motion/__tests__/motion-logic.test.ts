import { describe, expect, it } from 'vitest';
import { SUPPORTED_CURRENCIES } from '../../domain/currencies';
import {
  ambientTone,
  getMoneyDisplaySpec,
  getStreakFlameTier,
  moneyToDisplayNumber,
  normalizeConfettiOrigin,
  resolveEffectiveMotionLevel,
} from '../motion-logic';
import { buildBackupPayload, validateBackupJson } from '../../domain/backup-schema';
import { selectNewMilestoneMoments } from '../../domain/progression';
import { createDefaultSettings, DEFAULT_CATEGORIES } from '../../db/database';
import {
  CONFETTI_MILESTONE_IDS,
  isConfettiEligibleMilestone,
  MILESTONE_LABELS,
} from '../../utils/celebration';

describe('motion/motion-logic', () => {
  describe('resolveEffectiveMotionLevel', () => {
    it('defaults to full when OS does not prefer reduced motion', () => {
      expect(resolveEffectiveMotionLevel(undefined, false)).toBe('full');
      expect(resolveEffectiveMotionLevel('full', false)).toBe('full');
      expect(resolveEffectiveMotionLevel('subtle', false)).toBe('subtle');
      expect(resolveEffectiveMotionLevel('off', false)).toBe('off');
    });

    it('defaults to off when OS prefers reduced motion, and caps user override at subtle', () => {
      expect(resolveEffectiveMotionLevel(undefined, true)).toBe('off');
      expect(resolveEffectiveMotionLevel('full', true)).toBe('off');
      expect(resolveEffectiveMotionLevel('off', true)).toBe('off');
      expect(resolveEffectiveMotionLevel('subtle', true)).toBe('subtle');
    });
  });

  describe('ambientTone', () => {
    it('returns neutral by default and never returns crimson on red/loss days', () => {
      expect(ambientTone({})).toBe('neutral');
      expect(
        ambientTone({
          todayCareerResult: 'red',
          todayMoneyNet: -250,
          todayMoneyHasEntries: true,
        })
      ).toBe('neutral');
    });

    it('returns emerald when today is green or profitable', () => {
      expect(ambientTone({ todayCareerResult: 'green' })).toBe('emerald');
      expect(
        ambientTone({ todayMoneyNet: 45.5, todayMoneyHasEntries: true })
      ).toBe('emerald');
    });

    it('returns amber when near (>= 85%) or over the daily cap', () => {
      expect(ambientTone({ capRatio: 0.85, todayCareerResult: 'green' })).toBe('amber');
      expect(ambientTone({ capRatio: 1.25 })).toBe('amber');
      expect(ambientTone({ capRatio: 0.84, todayCareerResult: 'green' })).toBe('emerald');
    });
  });

  describe('getStreakFlameTier', () => {
    it('maps streak counts to the exact 4 spec tiers (1-2 small, 3-6 medium, 7-13 large+glow, 14+ largest+inner highlight) with no extra 30/60/100 tiers', () => {
      expect(getStreakFlameTier(-3)).toMatchObject({ tier: 'none', hasGlow: false, hasInnerHighlight: false });
      expect(getStreakFlameTier(0)).toMatchObject({ tier: 'none', hasGlow: false, hasInnerHighlight: false });
      expect(getStreakFlameTier(1)).toMatchObject({ tier: 'small', hasGlow: false, hasInnerHighlight: false });
      expect(getStreakFlameTier(2)).toMatchObject({ tier: 'small', hasGlow: false, hasInnerHighlight: false });
      expect(getStreakFlameTier(3)).toMatchObject({ tier: 'medium', hasGlow: false, hasInnerHighlight: false });
      expect(getStreakFlameTier(6)).toMatchObject({ tier: 'medium', hasGlow: false, hasInnerHighlight: false });
      expect(getStreakFlameTier(7)).toMatchObject({ tier: 'large', hasGlow: true, hasInnerHighlight: false });
      expect(getStreakFlameTier(13)).toMatchObject({ tier: 'large', hasGlow: true, hasInnerHighlight: false });

      const fourteen = getStreakFlameTier(14);
      expect(fourteen).toMatchObject({ tier: 'blaze', hasGlow: true, hasInnerHighlight: true });
      // Strictly increasing visual scale across the 4 active tiers
      expect(getStreakFlameTier(1).scale).toBeLessThan(getStreakFlameTier(3).scale);
      expect(getStreakFlameTier(3).scale).toBeLessThan(getStreakFlameTier(7).scale);
      expect(getStreakFlameTier(7).scale).toBeLessThan(fourteen.scale);
      // 30, 60, and 100 share the exact 14+ tier with no separate higher tiers
      expect(getStreakFlameTier(30)).toEqual(fourteen);
      expect(getStreakFlameTier(60)).toEqual(fourteen);
      expect(getStreakFlameTier(100)).toEqual(fourteen);
    });
  });

  describe('confetti milestone eligibility and once-ever gating', () => {
    it('allows confetti ONLY for the exact 4 spec milestones and never for streak or other badges', () => {
      const expected = [
        'first_green',
        'seven_greens',
        'first_profit_week',
        'goal_completion',
      ] as const;

      expect([...CONFETTI_MILESTONE_IDS]).toEqual([...expected]);
      expect(Object.keys(MILESTONE_LABELS).sort()).toEqual([...expected].sort());

      for (const id of expected) {
        expect(isConfettiEligibleMilestone(id)).toBe(true);
      }
      for (const nonConfetti of [
        'seven_day_streak',
        'thirty_day_streak',
        'first_day_closed',
        'comeback',
      ]) {
        expect(isConfettiEligibleMilestone(nonConfetti)).toBe(false);
      }

      // Even when every badge (including seven_day_streak) + goal completion are earned,
      // only the exact 4 milestone IDs are returned.
      const selected = selectNewMilestoneMoments({
        newlyEarnedBadges: [
          'first_day_closed',
          'seven_day_streak',
          'first_profit_week',
          'first_green',
          'seven_greens',
          'comeback',
        ],
        justCompletedGoal: true,
        celebratedMilestones: [],
      });
      expect(selected.sort()).toEqual([...expected].sort());

      // Streak-only badges never trigger a confetti milestone
      expect(
        selectNewMilestoneMoments({
          newlyEarnedBadges: ['seven_day_streak', 'first_day_closed', 'comeback'],
          justCompletedGoal: false,
          celebratedMilestones: [],
        })
      ).toEqual([]);
    });

    it('enforces once-ever gating for each of the 4 confetti milestones individually', () => {
      const allFour = [...CONFETTI_MILESTONE_IDS];
      for (const milestone of allFour) {
        const firstPass = selectNewMilestoneMoments({
          newlyEarnedBadges: ['first_green', 'seven_greens', 'first_profit_week'],
          justCompletedGoal: true,
          celebratedMilestones: [],
        });
        expect(firstPass).toContain(milestone);

        const secondPass = selectNewMilestoneMoments({
          newlyEarnedBadges: ['first_green', 'seven_greens', 'first_profit_week'],
          justCompletedGoal: true,
          celebratedMilestones: [milestone],
        });
        expect(secondPass).not.toContain(milestone);
      }

      // Once all 4 have been celebrated, none can ever fire again
      expect(
        selectNewMilestoneMoments({
          newlyEarnedBadges: ['first_green', 'seven_greens', 'first_profit_week'],
          justCompletedGoal: true,
          celebratedMilestones: allFour,
        })
      ).toEqual([]);
    });
  });

  describe('normalizeConfettiOrigin', () => {
    it('normalizes element rect center into [0..1] viewport coordinates', () => {
      const origin = normalizeConfettiOrigin(
        { left: 200, top: 100, width: 200, height: 100 },
        { width: 1000, height: 1000 }
      );
      expect(origin).toEqual({ x: 0.3, y: 0.15 });
    });

    it('clamps near-edge elements inside [0.08, 0.92] and handles null rect safely', () => {
      expect(
        normalizeConfettiOrigin(
          { left: -50, top: 990, width: 20, height: 20 },
          { width: 1000, height: 1000 }
        )
      ).toEqual({ x: 0.08, y: 0.92 });

      expect(normalizeConfettiOrigin(null, { width: 1000, height: 1000 })).toEqual({
        x: 0.5,
        y: 0.65,
      });
    });
  });

  describe('money display conversion (NumberFlow / Intl)', () => {
    it('eliminates IEEE-754 floating-point drift on 0.1 + 0.2 and -0', () => {
      expect(moneyToDisplayNumber(0.1 + 0.2)).toBe(0.3);
      expect(Object.is(moneyToDisplayNumber(-0), 0)).toBe(true);
      const spec = getMoneyDisplaySpec(0.1 + 0.2, 'USD');
      expect(spec.minorUnits).toBe(30);
      expect(spec.value).toBe(0.3);
      expect(spec.plainText).toBe('$0.30');
    });

    it('handles negative amounts and optional plus sign accurately', () => {
      const neg = getMoneyDisplaySpec(-1234.5, 'USD');
      expect(neg.minorUnits).toBe(-123450);
      expect(neg.value).toBe(-1234.5);
      expect(neg.plainText).toBe('-$1,234.50');

      const posSigned = getMoneyDisplaySpec(42.1, 'EUR', { showPlusSign: true });
      expect(posSigned.plainText).toBe('+€42.10');

      const zeroSigned = getMoneyDisplaySpec(0, 'GBP', { showPlusSign: true });
      expect(zeroSigned.plainText).toBe('£0.00');
    });

    it('produces valid Intl currency display specs for all 8 supported currencies', () => {
      expect(SUPPORTED_CURRENCIES).toHaveLength(8);
      for (const meta of SUPPORTED_CURRENCIES) {
        const pos = getMoneyDisplaySpec(1250.75, meta.code);
        const neg = getMoneyDisplaySpec(-89.4, meta.code);
        expect(pos.format.style).toBe('currency');
        expect(pos.format.currency).toBe(meta.code);
        expect(pos.value).toBe(1250.75);
        expect(pos.plainText).toContain('1,250.75');
        expect(neg.plainText).toContain('89.40');
        expect(neg.plainText.startsWith('-')).toBe(true);
      }
    });
  });

  describe('backup compatibility for optional settings.motionLevel', () => {
    it('accepts legacy backups without motionLevel and backups with valid motionLevel, rejecting invalid values', () => {
      const legacySettings = createDefaultSettings('2026-05-01');
      delete legacySettings.motionLevel;
      const legacyPayload = buildBackupPayload({
        settings: [legacySettings],
        categories: DEFAULT_CATEGORIES,
        moneyDays: [],
        goals: [],
        goalDays: [],
        periodAdvice: [],
        badges: [],
      });
      expect(validateBackupJson(JSON.stringify(legacyPayload)).ok).toBe(true);

      const modernSettings = { ...createDefaultSettings('2026-05-01'), motionLevel: 'subtle' as const };
      const modernPayload = buildBackupPayload({
        settings: [modernSettings],
        categories: DEFAULT_CATEGORIES,
        moneyDays: [],
        goals: [],
        goalDays: [],
        periodAdvice: [],
        badges: [],
      });
      const validated = validateBackupJson(JSON.stringify(modernPayload));
      expect(validated.ok).toBe(true);
      if (validated.ok) {
        expect(validated.payload.tables.settings[0].motionLevel).toBe('subtle');
      }

      const invalidPayload = JSON.parse(JSON.stringify(modernPayload));
      invalidPayload.tables.settings[0].motionLevel = 'turbo';
      expect(validateBackupJson(JSON.stringify(invalidPayload)).ok).toBe(false);
    });
  });
});
