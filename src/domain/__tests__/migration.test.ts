import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CATEGORIES,
  NimbusDatabase,
  createDefaultSettings,
} from '../../db/database';

describe('db/database — Dexie schema v1 -> v5 upgrade without data loss', () => {
  it('opens a database created at schema version 1 and upgrades cleanly to version 5 preserving legacy v1 days and adding v2/v3 tables', async () => {
    const dbName = `nimbus_migration_${Date.now()}`;

    // 1. Create and populate a v1 database (before careerDrafts, budgets, and Understanding Log tables existed)
    const v1Db = new Dexie(dbName);
    v1Db.version(1).stores({
      settings: '&id',
      categories: '&id, isCustom',
      moneyDays: '&date, closed',
      goals: '&id, status',
      goalDays: '&date, goalId, result',
      periodAdvice: '&id, feature, type, periodKey',
      badges: '&id',
    });

    await v1Db.open();
    await v1Db.table('settings').put({
      ...createDefaultSettings('2026-11-01'),
      onboardingCompleted: true,
      currency: 'GHS',
    });
    await v1Db.table('categories').bulkPut(DEFAULT_CATEGORIES);
    await v1Db.table('moneyDays').put({
      date: '2026-11-15',
      currency: 'GHS',
      incomes: [{ id: 'inc-1', amount: 300, currency: 'GHS', createdAt: '' }],
      expenses: [],
      closed: true,
      isNoSpend: false,
      closingBalance: 300,
      unknownAmount: null,
      lateEntry: false,
      advice: null,
    });
    await v1Db.table('goals').put({
      id: 'legacy-goal',
      jobTitle: 'Cloud Engineer',
      startDate: '2026-11-01',
      deadline: '2027-02-01',
      dailyTargetHours: 4,
      greensNeeded: 70,
      skillTags: ['AWS', 'Linux', 'Terraform/IaC', 'Docker/Containers'],
      status: 'active',
      completedAt: null,
      extensions: [],
    });
    await v1Db.table('goalDays').put({
      date: '2026-11-15',
      goalId: 'legacy-goal',
      activities: [
        { id: 'a1', skillTag: 'AWS', mode: 'build', minutes: 180, description: 'Built VPC' },
      ],
      pipelineActions: {
        applications: 1,
        cvUpdate: false,
        githubPublish: true,
        outreach: 0,
        interviewPrep: false,
        contentPost: false,
      },
      committedTaskText: null,
      committedTaskDone: 'yes',
      proofLinks: ['https://github.com/example/vpc'],
      proofNote: '',
      artifactTypes: ['repo_commit'],
      tomorrowTask: 'Deploy ECS',
      score: 84,
      breakdown: {
        execution: 36,
        skillDepth: 25,
        pipeline: 13,
        specificity: 10,
        reasons: { execution: 'ok', skillDepth: 'ok', pipeline: 'ok', specificity: 'ok' },
        missedPoints: [],
      },
      result: 'green',
      lateEntry: false,
      advice: null,
    });
    v1Db.close();

    // 2. Re-open the same IndexedDB with the current v5 NimbusDatabase class
    const v4Db = new NimbusDatabase(dbName);
    try {
      await v4Db.open();
      expect(v4Db.verno).toBe(5);

      // All v1 records must survive intact, legacy goalDay keeps scoringVersion 1 + original score,
      // and the one-time schema v4 upgrade safety-net banner flag is set to true.
      const upgradedSettings = await v4Db.settings.get('default');
      expect(upgradedSettings?.currency).toBe('GHS');
      expect(upgradedSettings?.v4UpgradeBackupBannerPending).toBe(true);
      expect(await v4Db.categories.count()).toBe(DEFAULT_CATEGORIES.length);
      expect((await v4Db.moneyDays.get('2026-11-15'))?.closingBalance).toBe(300);
      expect((await v4Db.goals.get('legacy-goal'))?.jobTitle).toBe('Cloud Engineer');
      const legacyDay = await v4Db.goalDays.get('2026-11-15');
      expect(legacyDay?.score).toBe(84);
      expect(legacyDay?.scoringVersion).toBe(1);

      // v2 careerDrafts & v3 budgets tables remain operational
      await v4Db.careerDrafts.put({
        date: '2026-12-05',
        goalId: 'legacy-goal',
        activities: [],
        pipelineActions: {
          applications: 0,
          cvUpdate: false,
          githubPublish: false,
          outreach: 0,
          interviewPrep: false,
          contentPost: false,
        },
        committedTaskDone: null,
        proofLinksText: '',
        proofNote: 'Draft survives upgrade',
        artifactTypes: [],
        tomorrowTask: '',
        updatedAt: '2026-12-05T18:00:00Z',
      });
      expect((await v4Db.careerDrafts.get('2026-12-05'))?.proofNote).toBe(
        'Draft survives upgrade'
      );

      await v4Db.budgets.put({
        id: 'day:2026-12-06',
        period: 'day',
        periodKey: '2026-12-06',
        amount: 65,
        currency: 'GHS',
        setOnDate: '2026-12-06',
        setAt: '2026-12-06T08:00:00Z',
      });
      expect((await v4Db.budgets.get('day:2026-12-06'))?.amount).toBe(65);

      // New v4 tables (openQuestions, reRates, pipelineLogs) must be operational
      await v4Db.openQuestions.put({
        id: 'oq-1',
        goalId: 'legacy-goal',
        skillTag: 'AWS',
        topic: 'VPC Peering',
        topicKey: 'vpc peering',
        text: 'Route table priority is unclear',
        createdDate: '2026-12-06',
        status: 'open',
        resolvedDate: null,
        sourceEntryId: 'ent-1',
      });
      expect((await v4Db.openQuestions.get('oq-1'))?.topic).toBe('VPC Peering');

      await v4Db.reRates.put({
        id: 'rr-1',
        goalId: 'legacy-goal',
        skillTag: 'AWS',
        topic: 'IAM Roles',
        topicKey: 'iam roles',
        entryId: 'ent-2',
        originalRating: 4,
        intervalDays: 3,
        createdDate: '2026-12-03',
        dueDate: '2026-12-06',
        status: 'due',
        answer: null,
        doneDate: null,
      });
      expect((await v4Db.reRates.get('rr-1'))?.dueDate).toBe('2026-12-06');

      await v4Db.pipelineLogs.put({
        id: 'pl-1',
        date: '2026-12-06',
        type: 'applications',
        count: 2,
      });
      expect((await v4Db.pipelineLogs.get('pl-1'))?.count).toBe(2);

      // New v5 tables (quizSessions, secrets) & default aiQuizBlockPaste must be operational
      expect(upgradedSettings?.aiQuizBlockPaste).toBe(true);
      await v4Db.quizSessions.put({
        id: 'qs-1',
        date: '2026-12-06',
        goalId: 'legacy-goal',
        status: 'ready',
        startedAt: '2026-12-06T18:00:00Z',
        deadlineAt: '2026-12-07T00:00:00Z',
        updatedAt: '2026-12-06T18:01:00Z',
        generationAttempts: 1,
        questions: [],
        answers: {},
        grades: [],
        topicSummaries: {},
        disputes: [],
      });
      expect((await v4Db.quizSessions.get('qs-1'))?.status).toBe('ready');

      await v4Db.secrets.put({
        key: 'quiz_api_token',
        value: 'test-token-value-12345678901234567890',
        updatedAt: '2026-12-06T18:00:00Z',
      });
      expect((await v4Db.secrets.get('quiz_api_token'))?.key).toBe('quiz_api_token');
    } finally {
      await v4Db.delete();
    }
  });
});
