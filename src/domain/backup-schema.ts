import { APP_CONFIG } from '../config/app-config';
import { SUPPORTED_CURRENCIES } from './currencies';
import { isValidCareerCutoffTime } from './day-status';
import type {
  Badge,
  BudgetRecord,
  Category,
  CurrencyCode,
  Goal,
  GoalDay,
  MoneyDay,
  PeriodAdvice,
  Settings,
} from './types';

export interface NimbusBackupPayload {
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  tables: {
    settings: Settings[];
    categories: Category[];
    moneyDays: MoneyDay[];
    goals: Goal[];
    goalDays: GoalDay[];
    periodAdvice: PeriodAdvice[];
    badges: Badge[];
    budgets?: BudgetRecord[];
  };
}

export interface BackupPreview {
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  moneyDaysCount: number;
  careerDaysCount: number;
  goalsCount: number;
  categoriesCount: number;
  badgesCount: number;
  periodAdviceCount: number;
  budgetsCount: number;
}

export type BackupValidationResult =
  | { ok: true; payload: NimbusBackupPayload; preview: BackupPreview }
  | { ok: false; error: string };

const VALID_CURRENCIES = new Set<string>(SUPPORTED_CURRENCIES.map((c) => c.code));
const VALID_MOTION_LEVELS = new Set<string>(['full', 'subtle', 'off']);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Builds a clean backup payload excluding any dev-only `demo: true` records.
 */
export function buildBackupPayload(params: {
  settings: Settings[];
  categories: Category[];
  moneyDays: MoneyDay[];
  goals: Goal[];
  goalDays: GoalDay[];
  periodAdvice: PeriodAdvice[];
  badges: Badge[];
  budgets?: BudgetRecord[];
  exportedAt?: string;
}): NimbusBackupPayload {
  return {
    schemaVersion: APP_CONFIG.backupSchemaVersion,
    appVersion: APP_CONFIG.appVersion,
    exportedAt: params.exportedAt ?? new Date().toISOString(),
    tables: {
      settings: params.settings,
      categories: params.categories,
      moneyDays: params.moneyDays.filter((d) => d.demo !== true),
      goals: params.goals,
      goalDays: params.goalDays.filter((d) => d.demo !== true),
      periodAdvice: params.periodAdvice.filter((p) => p.demo !== true),
      badges: params.badges,
      budgets: (params.budgets ?? []).filter((b) => b.demo !== true),
    },
  };
}

/**
 * Hand-written zero-dependency validator for Nimbus JSON backup files.
 * Rejects malformed JSON, unsupported schema versions, missing tables, and corrupted rows
 * before any database mutation begins.
 */
export function validateBackupJson(rawText: string): BackupValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'This file is not valid JSON. Choose an unmodified Nimbus backup file.',
    };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: 'Backup file root must be a JSON object.' };
  }

  const schemaVersion = parsed.schemaVersion;
  if (
    typeof schemaVersion !== 'number' ||
    !Number.isInteger(schemaVersion) ||
    schemaVersion < 1 ||
    schemaVersion > APP_CONFIG.backupSchemaVersion
  ) {
    return {
      ok: false,
      error: `Unsupported backup schema version (${String(schemaVersion)}). Expected version 1 to ${APP_CONFIG.backupSchemaVersion}.`,
    };
  }

  if (typeof parsed.exportedAt !== 'string' || !parsed.exportedAt.trim()) {
    return { ok: false, error: 'Backup file is missing exportedAt timestamp.' };
  }

  if (!isRecord(parsed.tables)) {
    return { ok: false, error: 'Backup file is missing its tables section.' };
  }

  const tables = parsed.tables;
  const requiredTables = [
    'settings',
    'categories',
    'moneyDays',
    'goals',
    'goalDays',
    'periodAdvice',
    'badges',
  ] as const;

  for (const name of requiredTables) {
    if (!Array.isArray(tables[name])) {
      return {
        ok: false,
        error: `Backup file is missing a valid "${name}" table array.`,
      };
    }
  }

  // Validate settings singleton
  const settingsArr = tables.settings as unknown[];
  if (settingsArr.length === 0 || !isRecord(settingsArr[0])) {
    return { ok: false, error: 'Backup file must contain a valid settings record.' };
  }
  const firstSettings = settingsArr[0];
  if (
    firstSettings.id !== 'default' ||
    typeof firstSettings.currency !== 'string' ||
    !VALID_CURRENCIES.has(firstSettings.currency)
  ) {
    return {
      ok: false,
      error: 'Backup settings record is invalid or uses an unsupported currency.',
    };
  }
  if (
    firstSettings.motionLevel !== undefined &&
    (typeof firstSettings.motionLevel !== 'string' ||
      !VALID_MOTION_LEVELS.has(firstSettings.motionLevel))
  ) {
    return {
      ok: false,
      error: 'Backup settings record has an invalid motionLevel value.',
    };
  }
  if (
    firstSettings.careerCutoffTime !== undefined &&
    firstSettings.careerCutoffTime !== null &&
    (typeof firstSettings.careerCutoffTime !== 'string' ||
      !isValidCareerCutoffTime(firstSettings.careerCutoffTime))
  ) {
    return {
      ok: false,
      error: 'Backup settings record has an invalid careerCutoffTime value.',
    };
  }

  // Validate categories
  for (const cat of tables.categories as unknown[]) {
    if (
      !isRecord(cat) ||
      typeof cat.id !== 'string' ||
      typeof cat.name !== 'string'
    ) {
      return { ok: false, error: 'Backup contains an invalid category entry.' };
    }
  }

  // Validate moneyDays
  for (const mDay of tables.moneyDays as unknown[]) {
    if (
      !isRecord(mDay) ||
      typeof mDay.date !== 'string' ||
      !DATE_PATTERN.test(mDay.date) ||
      !Array.isArray(mDay.incomes) ||
      !Array.isArray(mDay.expenses) ||
      typeof mDay.currency !== 'string' ||
      !VALID_CURRENCIES.has(mDay.currency as CurrencyCode)
    ) {
      return {
        ok: false,
        error: 'Backup contains a corrupted MoneyDay record.',
      };
    }
  }

  // Validate goals
  for (const goal of tables.goals as unknown[]) {
    if (
      !isRecord(goal) ||
      typeof goal.id !== 'string' ||
      typeof goal.jobTitle !== 'string' ||
      typeof goal.deadline !== 'string' ||
      !DATE_PATTERN.test(goal.deadline) ||
      !Array.isArray(goal.skillTags)
    ) {
      return { ok: false, error: 'Backup contains a corrupted Goal record.' };
    }
  }

  // Validate goalDays
  for (const gDay of tables.goalDays as unknown[]) {
    if (
      !isRecord(gDay) ||
      typeof gDay.date !== 'string' ||
      !DATE_PATTERN.test(gDay.date) ||
      typeof gDay.goalId !== 'string' ||
      !Array.isArray(gDay.activities)
    ) {
      return {
        ok: false,
        error: 'Backup contains a corrupted GoalDay record.',
      };
    }
  }

  // Validate periodAdvice & badges
  for (const pa of tables.periodAdvice as unknown[]) {
    if (!isRecord(pa) || typeof pa.id !== 'string' || !isRecord(pa.advice)) {
      return { ok: false, error: 'Backup contains a corrupted PeriodAdvice record.' };
    }
  }
  for (const badge of tables.badges as unknown[]) {
    if (!isRecord(badge) || typeof badge.id !== 'string') {
      return { ok: false, error: 'Backup contains a corrupted Badge record.' };
    }
  }

  // Optional budgets table (backward-compatible with older backups)
  let validatedBudgets: BudgetRecord[] = [];
  if (tables.budgets !== undefined) {
    if (!Array.isArray(tables.budgets)) {
      return { ok: false, error: 'Backup contains an invalid "budgets" table.' };
    }
    const validPeriods = new Set(['day', 'week', 'month']);
    for (const b of tables.budgets as unknown[]) {
      if (
        !isRecord(b) ||
        typeof b.id !== 'string' ||
        typeof b.period !== 'string' ||
        !validPeriods.has(b.period) ||
        typeof b.periodKey !== 'string' ||
        typeof b.amount !== 'number' ||
        !Number.isFinite(b.amount) ||
        b.amount <= 0 ||
        typeof b.currency !== 'string' ||
        !VALID_CURRENCIES.has(b.currency) ||
        typeof b.setOnDate !== 'string' ||
        !DATE_PATTERN.test(b.setOnDate)
      ) {
        return { ok: false, error: 'Backup contains a corrupted Budget record.' };
      }
    }
    validatedBudgets = tables.budgets as BudgetRecord[];
  }

  const payload: NimbusBackupPayload = {
    schemaVersion,
    appVersion:
      typeof parsed.appVersion === 'string' ? parsed.appVersion : '1.0.0',
    exportedAt: parsed.exportedAt,
    tables: {
      settings: tables.settings as Settings[],
      categories: tables.categories as Category[],
      moneyDays: tables.moneyDays as MoneyDay[],
      goals: tables.goals as Goal[],
      goalDays: tables.goalDays as GoalDay[],
      periodAdvice: tables.periodAdvice as PeriodAdvice[],
      badges: tables.badges as Badge[],
      budgets: validatedBudgets,
    },
  };

  return {
    ok: true,
    payload,
    preview: {
      schemaVersion: payload.schemaVersion,
      appVersion: payload.appVersion,
      exportedAt: payload.exportedAt,
      moneyDaysCount: payload.tables.moneyDays.length,
      careerDaysCount: payload.tables.goalDays.length,
      goalsCount: payload.tables.goals.length,
      categoriesCount: payload.tables.categories.length,
      badgesCount: payload.tables.badges.length,
      periodAdviceCount: payload.tables.periodAdvice.length,
      budgetsCount: validatedBudgets.length,
    },
  };
}
