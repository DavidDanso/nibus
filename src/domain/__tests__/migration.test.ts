import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CATEGORIES,
  NimbusDatabase,
  createDefaultSettings,
} from '../../db/database';

describe('db/database — Dexie schema v1 -> v2 upgrade without data loss', () => {
  it('opens a database created at schema version 1 and upgrades cleanly to version 2 preserving all records', async () => {
    const dbName = `nimbus_migration_${Date.now()}`;

    // 1. Create and populate a v1 database (before careerDrafts existed)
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
    v1Db.close();

    // 2. Re-open the same IndexedDB with the current v2 NimbusDatabase class
    const v2Db = new NimbusDatabase(dbName);
    try {
      await v2Db.open();
      expect(v2Db.verno).toBe(2);

      // All v1 records must survive intact
      expect((await v2Db.settings.get('default'))?.currency).toBe('GHS');
      expect(await v2Db.categories.count()).toBe(DEFAULT_CATEGORIES.length);
      expect((await v2Db.moneyDays.get('2026-11-15'))?.closingBalance).toBe(300);
      expect((await v2Db.goals.get('legacy-goal'))?.jobTitle).toBe('Cloud Engineer');

      // New v2 careerDrafts table must be operational
      await v2Db.careerDrafts.put({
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
      expect((await v2Db.careerDrafts.get('2026-12-05'))?.proofNote).toBe(
        'Draft survives upgrade'
      );
    } finally {
      await v2Db.delete();
    }
  });
});
