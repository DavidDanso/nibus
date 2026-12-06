import Dexie, { type EntityTable } from 'dexie';
import { APP_CONFIG } from '../config/app-config';
import { getLocalToday } from '../domain/dates';
import type {
  Badge,
  BudgetRecord,
  CareerDraft,
  Category,
  Goal,
  GoalDay,
  MoneyDay,
  PeriodAdvice,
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
  { id: 'food', name: 'Food', icon: 'Utensils', color: '#0F766E', defaultType: 'need', isCustom: false },
  { id: 'transport', name: 'Transport', icon: 'Bus', color: '#2563EB', defaultType: 'need', isCustom: false },
  { id: 'data-airtime', name: 'Data/Airtime', icon: 'Wifi', color: '#0284C7', defaultType: 'need', isCustom: false },
  { id: 'rent-bills', name: 'Rent/Bills', icon: 'Home', color: '#4F46E5', defaultType: 'need', isCustom: false },
  { id: 'family', name: 'Family', icon: 'Users', color: '#7C3AED', defaultType: 'need', isCustom: false },
  { id: 'church-giving', name: 'Church/Giving', icon: 'HeartHandshake', color: '#9333EA', defaultType: 'want', isCustom: false },
  { id: 'shopping', name: 'Shopping', icon: 'ShoppingBag', color: '#C026D3', defaultType: 'want', isCustom: false },
  { id: 'entertainment', name: 'Entertainment', icon: 'Film', color: '#DB2777', defaultType: 'want', isCustom: false },
  { id: 'health', name: 'Health', icon: 'HeartPulse', color: '#DC2626', defaultType: 'need', isCustom: false },
  { id: 'learning', name: 'Learning', icon: 'BookOpen', color: '#0891B2', defaultType: 'need', isCustom: false },
  { id: 'savings', name: 'Savings', icon: 'PiggyBank', color: '#059669', defaultType: 'savings', isCustom: false },
  { id: 'other', name: 'Other', icon: 'CircleDot', color: '#64748B', defaultType: 'want', isCustom: false },
  { id: 'unknown', name: 'Unknown', icon: 'HelpCircle', color: '#B45309', defaultType: 'need', isCustom: false, isSystem: true },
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
  }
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
