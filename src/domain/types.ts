export type CurrencyCode =
  | 'GHS'
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'NGN'
  | 'KES'
  | 'ZAR'
  | 'CAD';

export type ThemePreference = 'light' | 'dark' | 'system';

export type MotionLevel = 'full' | 'subtle' | 'off';

export type ExpenseType = 'need' | 'want' | 'savings';

export type ActivityMode = 'build' | 'practice' | 'study';

export type ArtifactType =
  | 'repo_commit'
  | 'deployed_resource'
  | 'lab_completed'
  | 'written_document'
  | 'screenshot'
  | 'application_sent';

export type AdviceTone = 'positive' | 'neutral' | 'caution';

export interface AdviceNote {
  ruleId: string;
  variantIndex: number;
  headline: string;
  message: string;
  nextAction: string;
  tone: AdviceTone;
}

export type BadgeId =
  | 'first_day_closed'
  | 'seven_day_streak'
  | 'first_profit_week'
  | 'first_green'
  | 'seven_greens'
  | 'comeback';

export type MilestoneMomentId =
  | 'first_green'
  | 'seven_greens'
  | 'first_profit_week'
  | 'goal_completion';

export interface StarterChecklist {
  firstExpense: boolean;
  firstDayClosed: boolean;
  goalSet: boolean;
  firstCareerDay: boolean;
  usedTomorrowTask: boolean;
  viewedHistory: boolean;
  exportedBackup: boolean;
}

export interface Settings {
  id: 'default';
  onboardingCompleted: boolean;
  createdAt: string; // YYYY-MM-DD local date
  currency: CurrencyCode;
  currencyFirstSetAt: string; // YYYY-MM-DD
  currencyLastChangedAt: string | null; // YYYY-MM-DD
  dailyCap: number | null;
  restTokensPerWeek: number; // default 1, 0 = strict mode
  careerCutoffTime?: string; // optional "HH:mm" local cutoff time (default "21:00")
  theme: ThemePreference;
  motionLevel?: MotionLevel;
  sound: boolean; // off by default
  xp: number;
  level: 1 | 2 | 3 | 4 | 5;
  lastBackupAt: string | null; // YYYY-MM-DD
  starterChecklist: StarterChecklist;
  lastAdviceVariantByRule: Record<string, number>;
  xpAwardedMoneyDates: string[];
  xpAwardedCareerDates: string[];
  lastCareerSkillTag?: string;
  lastCareerMode?: ActivityMode;
  demoPreStartDate?: string | null;
  celebratedMilestones?: MilestoneMomentId[];
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  defaultType: ExpenseType;
  isCustom: boolean;
  isSystem?: boolean;
}

export interface IncomeEntry {
  id: string;
  amount: number;
  source?: string;
  currency: CurrencyCode;
  createdAt: string;
}

export interface ExpenseEntry {
  id: string;
  amount: number;
  categoryId: string;
  type: ExpenseType;
  note?: string;
  currency: CurrencyCode;
  isUnknown?: boolean;
  createdAt: string;
}

export interface MoneyDay {
  date: string; // YYYY-MM-DD
  currency: CurrencyCode;
  incomes: IncomeEntry[];
  expenses: ExpenseEntry[];
  closed: boolean;
  isNoSpend: boolean;
  closingBalance: number | null;
  unknownAmount: number | null;
  lateEntry: boolean;
  advice: AdviceNote | null;
  demo?: boolean;
}

export interface GoalExtension {
  date: string; // YYYY-MM-DD
  type: 'deadline_extended' | 'target_raised';
  previousValue: string | number;
  newValue: string | number;
}

export interface Goal {
  id: string;
  jobTitle: string;
  startDate: string; // YYYY-MM-DD
  createdAt?: string; // ISO timestamp when goal was created (optional for legacy records)
  deadline: string; // YYYY-MM-DD
  dailyTargetHours: number;
  greensNeeded: number;
  skillTags: string[];
  status: 'active' | 'completed' | 'archived';
  completedAt: string | null;
  extensions: GoalExtension[];
}

export interface CareerActivity {
  id: string;
  skillTag: string;
  mode: ActivityMode;
  minutes: number;
  description: string;
}

export interface PipelineActions {
  applications: number;
  cvUpdate: boolean;
  githubPublish: boolean;
  outreach: number;
  interviewPrep: boolean;
  contentPost: boolean;
}

export interface ScoreBreakdown {
  execution: number;
  skillDepth: number;
  pipeline: number;
  specificity: number;
  reasons: {
    execution: string;
    skillDepth: string;
    pipeline: string;
    specificity: string;
  };
  missedPoints: string[];
}

export interface GoalDay {
  date: string; // YYYY-MM-DD
  goalId: string;
  activities: CareerActivity[];
  pipelineActions: PipelineActions;
  committedTaskText: string | null;
  committedTaskDone: 'yes' | 'partly' | 'no' | null;
  proofLinks: string[];
  proofNote: string;
  artifactTypes: ArtifactType[];
  tomorrowTask: string;
  score: number;
  breakdown: ScoreBreakdown;
  result: 'green' | 'red' | 'rest';
  lateEntry: boolean;
  advice: AdviceNote | null;
  demo?: boolean;
}

export interface PeriodAdvice {
  id: string; // `${feature}:${type}:${periodKey}`
  feature: 'money' | 'career';
  type: 'week' | 'month' | 'year';
  periodKey: string;
  advice: AdviceNote;
  createdAt: string;
  demo?: boolean;
}

export interface Badge {
  id: BadgeId;
  earnedAt: string;
}

export type BudgetPeriod = 'day' | 'week' | 'month';

export interface BudgetRecord {
  /** Primary key: `${period}:${periodKey}` (e.g. `day:2026-12-06`, `week:2026-W49`, `month:2026-12`) */
  id: string;
  period: BudgetPeriod;
  /** Local date `YYYY-MM-DD`, ISO week `YYYY-Www`, or month `YYYY-MM` */
  periodKey: string;
  amount: number;
  currency: CurrencyCode;
  /** Local YYYY-MM-DD when first set (anchors the 2-day edit window for week/month) */
  setOnDate: string;
  setAt: string;
  updatedAt?: string;
  demo?: boolean;
}

export interface CareerDraft {
  date: string; // YYYY-MM-DD (primary key)
  goalId: string;
  activities: CareerActivity[];
  pipelineActions: PipelineActions;
  committedTaskDone: 'yes' | 'partly' | 'no' | null;
  proofLinksText: string;
  proofNote: string;
  artifactTypes: ArtifactType[];
  tomorrowTask: string;
  updatedAt: string;
}
