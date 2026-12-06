import type { CurrencyCode } from '../domain/types';
import { SCORING_CONFIG } from '../domain/scoring';

/**
 * Central editable configuration for all tunable Nimbus constants.
 * No magic numbers should be embedded inside domain or UI logic.
 */
export const APP_CONFIG = {
  /** App & backup metadata. */
  appVersion: '1.0.0',
  backupSchemaVersion: 2,

  /** Scale factor for integer minor-unit money arithmetic (cents / pesewas / kobo). */
  moneyMinorUnitFactor: 100,

  /** Currency lock policy (days from first set, and days after any subsequent change). */
  currencyLockDays: {
    initial: 60,
    subsequent: 30,
  },

  /** Allowed late-entry lookback windows in local calendar days. */
  lateEntryWindows: {
    moneyDays: 14,
    careerDays: 7,
  },

  /** Daily Career cutoff time (device local time, HH:mm) and allowed Settings range. */
  careerCutoff: {
    defaultTime: '21:00',
    minTime: '18:00',
    maxTime: '23:00',
    stepMinutes: 30,
  },

  /** Default share of days until deadline required as green career days. */
  defaultGreensRatio: 0.8,

  /** Default career daily target hours and weekly rest tokens. */
  defaults: {
    dailyTargetHours: 4,
    restTokensPerWeek: 1,
    onboardingDeadlineOffsetDays: 90,
    minDeadlineOffsetDays: 7,
    minSkillTags: 4,
    maxSkillTags: 8,
  },

  /** Number of days between gentle local JSON backup reminders. */
  backupReminderDays: 30,

  /** Daily spending cap ring visual threshold ratios (spent / cap). */
  dailyCapThresholds: {
    amberRatio: 0.75,
    redRatio: 1.0,
  },

  /**
   * Money leak detection: minimum number of small expenses in the same category
   * within a single week, and the per-currency ceiling defining a "small" expense.
   */
  moneyLeaks: {
    minCountPerWeek: 3,
    smallExpenseThresholdByCurrency: {
      GHS: 100,
      USD: 15,
      EUR: 15,
      GBP: 12,
      NGN: 10000,
      KES: 1000,
      ZAR: 200,
      CAD: 20,
    } as Record<CurrencyCode, number>,
  },

  /** Thresholds used by the rule-based advice engine. */
  adviceThresholds: {
    wantSharePercent: 35,
    savingsMinPercentOfIncome: 10,
    noPipelineActionDays: 3,
    careerHighHoursRatio: 0.75,
    careerLowOutputMax: 6,
    greenStreakMilestones: [14, 7, 3] as readonly number[],
    consecutiveRedsAlert: 2,
    minStreakBeforeFirstRed: 2,
  },

  /** Priority ranks (lower number = higher priority) when multiple advice rules fire. */
  advicePriority: {
    moneyDay: [
      'money_wallet_unknown',
      'money_over_cap',
      'money_loss_day',
      'money_want_high',
      'money_no_income_day',
      'money_savings_low',
      'money_no_spend_day',
      'money_profit_day',
    ] as const,
    moneyWeek: [
      'money_leaks_week',
      'money_week_vs_last_week',
    ] as const,
    moneyMonth: ['money_month_biggest_category'] as const,
    moneyYear: ['money_year_summary'] as const,
    careerDay: [
      'career_at_risk',
      'career_two_reds',
      'career_first_red_after_streak',
      'career_high_hours_low_output',
      'career_no_pipeline_3_days',
      'career_green_streak_milestone',
      'career_pace_behind',
      'career_weakest_pillar',
      'career_pace_on_track',
    ] as const,
    careerWeek: ['career_week_summary'] as const,
    careerMonth: ['career_month_summary'] as const,
    careerYear: ['career_year_summary'] as const,
  },

  /** Maximum number of ended periods to backfill advice for after a long absence. */
  adviceCatchUpCaps: {
    maxWeeks: 8,
    maxMonths: 3,
    maxYears: 1,
  },

  /** XP awards (idempotent per day), 5-level thresholds, and badge thresholds. */
  progression: {
    xpAwards: {
      moneyDayClosed: 10,
      moneyNoSpendBonus: 5,
      careerDayLogged: 15,
      careerGreenBonus: 15,
    },
    levels: [
      { level: 1 as const, name: 'Foundation', minXp: 0 },
      { level: 2 as const, name: 'Builder', minXp: 150 },
      { level: 3 as const, name: 'Operator', minXp: 450 },
      { level: 4 as const, name: 'Engineer', minXp: 1000 },
      { level: 5 as const, name: 'Architect', minXp: 2000 },
    ],
    badges: {
      streakTargetDays: 7,
      profitWeekMinClosedDays: 4,
      greensMilestoneCount: 7,
    },
    starterWeekDays: 7,
  },

  /** Re-export of the single authoritative Career scoring config. */
  scoring: SCORING_CONFIG,
} as const;
