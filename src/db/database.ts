import Dexie, { type EntityTable } from 'dexie';
import { APP_CONFIG } from '../config/app-config';
import { CATEGORY_COLORS } from '../domain/contrast';
import { getLocalToday } from '../domain/dates';
import type {
  Badge,
  BudgetRecord,
  CareerDraft,
  Category,
  Goal,
  GoalDay,
  MoneyDay,
  OpenQuestion,
  PeriodAdvice,
  PipelineLog,
  QuizSession,
  ReRateRecord,
  SecretRecord,
  Settings,
} from '../domain/types';

export const CLOUD_ENGINEER_SKILLS: string[] = [
  'AWS',
  'Linux',
  'Networking',
  'Terraform/IaC',
  'Docker/Containers',
  'CI/CD',
  'Scripting (Python/Bash)',
  'Cloud Security',
  'Monitoring',
];

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'food', name: 'Food', icon: 'Utensils', color: CATEGORY_COLORS.light.food, defaultType: 'need', isCustom: false },
  { id: 'transport', name: 'Transport', icon: 'Bus', color: CATEGORY_COLORS.light.transport, defaultType: 'need', isCustom: false },
  { id: 'data-airtime', name: 'Data/Airtime', icon: 'Wifi', color: CATEGORY_COLORS.light['data-airtime'], defaultType: 'need', isCustom: false },
  { id: 'rent-bills', name: 'Rent/Bills', icon: 'Home', color: CATEGORY_COLORS.light['rent-bills'], defaultType: 'need', isCustom: false },
  { id: 'family', name: 'Family', icon: 'Users', color: CATEGORY_COLORS.light.family, defaultType: 'need', isCustom: false },
  { id: 'church-giving', name: 'Church/Giving', icon: 'HeartHandshake', color: CATEGORY_COLORS.light['church-giving'], defaultType: 'want', isCustom: false },
  { id: 'shopping', name: 'Shopping', icon: 'ShoppingBag', color: CATEGORY_COLORS.light.shopping, defaultType: 'want', isCustom: false },
  { id: 'entertainment', name: 'Entertainment', icon: 'Film', color: CATEGORY_COLORS.light.entertainment, defaultType: 'want', isCustom: false },
  { id: 'health', name: 'Health', icon: 'HeartPulse', color: CATEGORY_COLORS.light.health, defaultType: 'need', isCustom: false },
  { id: 'learning', name: 'Learning', icon: 'BookOpen', color: CATEGORY_COLORS.light.learning, defaultType: 'need', isCustom: false },
  { id: 'savings', name: 'Savings', icon: 'PiggyBank', color: CATEGORY_COLORS.light.savings, defaultType: 'savings', isCustom: false },
  { id: 'other', name: 'Other', icon: 'CircleDot', color: CATEGORY_COLORS.light.other, defaultType: 'want', isCustom: false },
  { id: 'unknown', name: 'Unknown', icon: 'HelpCircle', color: CATEGORY_COLORS.light.unknown, defaultType: 'need', isCustom: false, isSystem: true },
];

export function createDefaultSettings(today: string = getLocalToday()): Settings {
  return {
    id: 'default',
    onboardingCompleted: false,
    createdAt: today,
    currency: 'GHS',
    currencyFirstSetAt: today,
    currencyLastChangedAt: null,
    dailyCap: null,
    restTokensPerWeek: APP_CONFIG.defaults.restTokensPerWeek,
    theme: 'system',
    motionLevel: 'full',
    sound: false,
    xp: 0,
    level: 1,
    lastBackupAt: null,
    starterChecklist: {
      firstExpense: false,
      firstDayClosed: false,
      goalSet: false,
      firstCareerDay: false,
      usedTomorrowTask: false,
      viewedHistory: false,
      exportedBackup: false,
    },
    lastAdviceVariantByRule: {},
    xpAwardedMoneyDates: [],
    xpAwardedCareerDates: [],
    aiQuizBlockPaste: APP_CONFIG.aiQuiz.defaultBlockPaste,
  };
}

export class NimbusDatabase extends Dexie {
  settings!: EntityTable<Settings, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  moneyDays!: EntityTable<MoneyDay, 'date'>;
  goals!: EntityTable<Goal, 'id'>;
  goalDays!: EntityTable<GoalDay, 'date'>;
  periodAdvice!: EntityTable<PeriodAdvice, 'id'>;
  badges!: EntityTable<Badge, 'id'>;
  careerDrafts!: EntityTable<CareerDraft, 'date'>;
  budgets!: EntityTable<BudgetRecord, 'id'>;
  openQuestions!: EntityTable<OpenQuestion, 'id'>;
  reRates!: EntityTable<ReRateRecord, 'id'>;
  pipelineLogs!: EntityTable<PipelineLog, 'id'>;
  quizSessions!: EntityTable<QuizSession, 'id'>;
  secrets!: EntityTable<SecretRecord, 'key'>;

  constructor(name: string = 'nimbus_db') {
    super(name);
    this.version(1).stores({
      settings: '&id',
      categories: '&id, isCustom',
      moneyDays: '&date, closed',
      goals: '&id, status',
      goalDays: '&date, goalId, result',
      periodAdvice: '&id, feature, type, periodKey',
      badges: '&id',
    });
    this.version(2).stores({
      settings: '&id',
      categories: '&id, isCustom',
      moneyDays: '&date, closed',
      goals: '&id, status',
      goalDays: '&date, goalId, result',
      periodAdvice: '&id, feature, type, periodKey',
      badges: '&id',
      careerDrafts: '&date',
    });
    this.version(3).stores({
      settings: '&id',
      categories: '&id, isCustom',
      moneyDays: '&date, closed',
      goals: '&id, status',
      goalDays: '&date, goalId, result',
      periodAdvice: '&id, feature, type, periodKey',
      badges: '&id',
      careerDrafts: '&date',
      budgets: '&id, period, periodKey',
    });
    this.version(4)
      .stores({
        settings: '&id',
        categories: '&id, isCustom',
        moneyDays: '&date, closed',
        goals: '&id, status',
        goalDays: '&date, goalId, result',
        periodAdvice: '&id, feature, type, periodKey',
        badges: '&id',
        careerDrafts: '&date',
        budgets: '&id, period, periodKey',
        openQuestions: '&id, goalId, skillTag, topicKey, status, createdDate',
        reRates: '&id, goalId, topicKey, entryId, status, dueDate',
        pipelineLogs: '&id, date, type',
      })
      .upgrade(async (tx) => {
        await tx
          .table('goalDays')
          .toCollection()
          .modify((day: GoalDay) => {
            if (day.scoringVersion === undefined) {
              day.scoringVersion = 1;
            }
          });
        await tx
          .table('settings')
          .where('id')
          .equals('default')
          .modify((settings: Settings) => {
            if (settings.v4UpgradeBackupBannerPending === undefined) {
              settings.v4UpgradeBackupBannerPending = true;
            }
          });
      });
    this.version(5)
      .stores({
        settings: '&id',
        categories: '&id, isCustom',
        moneyDays: '&date, closed',
        goals: '&id, status',
        goalDays: '&date, goalId, result',
        periodAdvice: '&id, feature, type, periodKey',
        badges: '&id',
        careerDrafts: '&date',
        budgets: '&id, period, periodKey',
        openQuestions: '&id, goalId, skillTag, topicKey, status, createdDate',
        reRates: '&id, goalId, topicKey, entryId, status, dueDate',
        pipelineLogs: '&id, date, type',
        quizSessions: '&id, date, goalId, status',
        secrets: '&key',
      })
      .upgrade(async (tx) => {
        await tx
          .table('settings')
          .where('id')
          .equals('default')
          .modify((settings: Settings) => {
            if (settings.aiQuizBlockPaste === undefined) {
              settings.aiQuizBlockPaste = APP_CONFIG.aiQuiz.defaultBlockPaste;
            }
          });
      });

    // Release our IndexedDB connection immediately if another tab upgrades the schema,
    // and notify the UI to show the calm Reload toast (never force-reloading automatically).
    attachDatabaseVersionChangeHandler(this);
  }
}

type VersionChangeListener = () => void;
const versionChangeListeners = new Set<VersionChangeListener>();

export function subscribeDatabaseVersionChange(
  listener: VersionChangeListener
): () => void {
  versionChangeListeners.add(listener);
  return () => {
    versionChangeListeners.delete(listener);
  };
}

export function attachDatabaseVersionChangeHandler(
  database: Dexie,
  onVersionChange?: () => void
): void {
  database.on('versionchange', () => {
    database.close();
    if (onVersionChange) {
      onVersionChange();
    } else {
      for (const listener of versionChangeListeners) {
        listener();
      }
    }
    // Suppress Dexie's default browser prompt/reload so Nimbus's calm update toast handles it.
    return false;
  });
}

export const db = new NimbusDatabase();

let initPromise: Promise<void> | null = null;

export async function ensureDatabaseSeeded(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      if (typeof indexedDB === 'undefined') {
        throw new Error('INDEXEDDB_UNAVAILABLE');
      }
      await db.open();
      const existingSettings = await db.settings.get('default');
      if (!existingSettings) {
        await db.settings.put(createDefaultSettings());
      }
      const categoryCount = await db.categories.count();
      if (categoryCount === 0) {
        await db.categories.bulkPut(DEFAULT_CATEGORIES);
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}
