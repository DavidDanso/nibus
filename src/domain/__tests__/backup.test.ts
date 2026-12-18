import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CATEGORIES,
  NimbusDatabase,
  createDefaultSettings,
} from '../../db/database';
import { exportBackupPayload, importBackupPayload } from '../../db/backup';
import { validateBackupJson } from '../backup-schema';

describe('db/backup & domain/backup-schema — round-trip, validation & transactional rollback', () => {
  it('round-trips all real tables cleanly while excluding demo-tagged records', async () => {
    const srcDb = new NimbusDatabase(`nimbus_test_src_${Date.now()}`);
    const dstDb = new NimbusDatabase(`nimbus_test_dst_${Date.now()}`);

    try {
      await srcDb.settings.put({
        ...createDefaultSettings('2026-12-01'),
        onboardingCompleted: true,
        currency: 'USD',
        dailyCap: 45,
      });
      await srcDb.categories.bulkPut(DEFAULT_CATEGORIES);
      await srcDb.moneyDays.bulkPut([
        {
          date: '2026-12-04',
          currency: 'USD',
          incomes: [{ id: 'i1', amount: 120, source: 'Client', currency: 'USD', createdAt: '2026-12-04T10:00:00Z' }],
          expenses: [{ id: 'e1', amount: 15.5, categoryId: 'food', type: 'need', currency: 'USD', createdAt: '2026-12-04T12:00:00Z' }],
          closed: true,
          isNoSpend: false,
          closingBalance: 204.5,
          unknownAmount: null,
          lateEntry: false,
          advice: null,
        },
        {
          date: '2026-12-03',
          currency: 'USD',
          incomes: [],
          expenses: [],
          closed: true,
          isNoSpend: true,
          closingBalance: 100,
          unknownAmount: null,
          lateEntry: false,
          advice: null,
          demo: true,
        },
      ]);
      await srcDb.goals.put({
        id: 'goal-1',
        jobTitle: 'Cloud Engineer',
        startDate: '2026-12-01',
        deadline: '2027-03-01',
        dailyTargetHours: 4,
        greensNeeded: 72,
        skillTags: ['AWS', 'Linux', 'Terraform/IaC', 'Docker/Containers'],
        status: 'active',
        completedAt: null,
        extensions: [],
      });
      await srcDb.badges.put({ id: 'first_day_closed', earnedAt: '2026-12-04T20:00:00Z' });

      const exported = await exportBackupPayload(srcDb);
      // Demo record must be excluded from export
      expect(exported.tables.moneyDays).toHaveLength(1);
      expect(exported.tables.moneyDays[0].date).toBe('2026-12-04');

      const serialized = JSON.stringify(exported);
      const validated = validateBackupJson(serialized);
      expect(validated.ok).toBe(true);
      if (!validated.ok) return;

      expect(validated.preview.moneyDaysCount).toBe(1);
      expect(validated.preview.goalsCount).toBe(1);
      expect(validated.preview.badgesCount).toBe(1);

      await importBackupPayload(validated.payload, dstDb);

      expect((await dstDb.settings.get('default'))?.currency).toBe('USD');
      expect((await dstDb.moneyDays.get('2026-12-04'))?.closingBalance).toBe(204.5);
      expect(await dstDb.moneyDays.get('2026-12-03')).toBeUndefined();
      expect((await dstDb.goals.get('goal-1'))?.jobTitle).toBe('Cloud Engineer');
      expect((await dstDb.badges.get('first_day_closed'))?.id).toBe('first_day_closed');
    } finally {
      await srcDb.delete();
      await dstDb.delete();
    }
  });

  it('rejects corrupt JSON, unsupported schemaVersion, and malformed tables before touching IndexedDB', () => {
    expect(validateBackupJson('{not json')).toMatchObject({ ok: false });
    expect(validateBackupJson(JSON.stringify({ schemaVersion: 99, exportedAt: '2026-12-05', tables: {} }))).toMatchObject({
      ok: false,
    });
    expect(
      validateBackupJson(
        JSON.stringify({
          schemaVersion: 2,
          exportedAt: '2026-12-05',
          tables: {
            settings: [{ id: 'default', currency: 'BTC' }],
            categories: [],
            moneyDays: [],
            goals: [],
            goalDays: [],
            periodAdvice: [],
            badges: [],
          },
        })
      )
    ).toMatchObject({ ok: false });
  });

  it('rolls back atomically on transaction failure so existing data is completely untouched', async () => {
    const testDb = new NimbusDatabase(`nimbus_test_rollback_${Date.now()}`);
    try {
      await testDb.settings.put({
        ...createDefaultSettings('2026-12-01'),
        onboardingCompleted: true,
        currency: 'GHS',
      });
      await testDb.moneyDays.put({
        date: '2026-12-05',
        currency: 'GHS',
        incomes: [{ id: 'orig', amount: 500, currency: 'GHS', createdAt: '' }],
        expenses: [],
        closed: true,
        isNoSpend: false,
        closingBalance: 500,
        unknownAmount: null,
        lateEntry: false,
        advice: null,
      });

      const incoming = await exportBackupPayload(testDb);
      incoming.tables.settings[0] = {
        ...incoming.tables.settings[0],
        currency: 'EUR',
      };

      await expect(
        importBackupPayload(incoming, testDb, {
          beforePut: () => {
            throw new Error('Simulated disk/write failure mid-import');
          },
        })
      ).rejects.toThrow('Simulated disk/write failure');

      // Existing data must be 100% preserved after rollback
      expect((await testDb.settings.get('default'))?.currency).toBe('GHS');
      expect((await testDb.moneyDays.get('2026-12-05'))?.closingBalance).toBe(500);
    } finally {
      await testDb.delete();
    }
  });

  it('round-trips careerCutoffTime and accepts older backups that omit the field', async () => {
    const srcDb = new NimbusDatabase(`nimbus_test_cutoff_src_${Date.now()}`);
    const dstDb = new NimbusDatabase(`nimbus_test_cutoff_dst_${Date.now()}`);
    try {
      await srcDb.settings.put({
        ...createDefaultSettings('2026-12-01'),
        onboardingCompleted: true,
        careerCutoffTime: '19:30',
      });
      await srcDb.categories.bulkPut(DEFAULT_CATEGORIES);

      const exported = await exportBackupPayload(srcDb);
      const validatedWithCutoff = validateBackupJson(JSON.stringify(exported));
      expect(validatedWithCutoff.ok).toBe(true);
      if (!validatedWithCutoff.ok) return;

      await importBackupPayload(validatedWithCutoff.payload, dstDb);
      expect((await dstDb.settings.get('default'))?.careerCutoffTime).toBe('19:30');

      // Older backup lacking careerCutoffTime must validate and import cleanly
      const legacyExport = JSON.parse(JSON.stringify(exported)) as typeof exported;
      delete legacyExport.tables.settings[0].careerCutoffTime;
      const validatedLegacy = validateBackupJson(JSON.stringify(legacyExport));
      expect(validatedLegacy.ok).toBe(true);
      if (!validatedLegacy.ok) return;

      await importBackupPayload(validatedLegacy.payload, dstDb);
      expect((await dstDb.settings.get('default'))?.careerCutoffTime).toBeUndefined();

      // Out-of-range careerCutoffTime must be rejected before DB mutation
      const badExport = JSON.parse(JSON.stringify(exported)) as typeof exported;
      badExport.tables.settings[0].careerCutoffTime = '17:00';
      expect(validateBackupJson(JSON.stringify(badExport))).toMatchObject({ ok: false });
    } finally {
      await srcDb.delete();
      await dstDb.delete();
    }
  });

  it('imports a legacy v1-era backup fixture cleanly and round-trips v2 Understanding Log tables', async () => {
    const legacyDb = new NimbusDatabase(`nimbus_test_v1_fixture_${Date.now()}`);
    const v2SrcDb = new NimbusDatabase(`nimbus_test_v2_src_${Date.now()}`);
    const v2DstDb = new NimbusDatabase(`nimbus_test_v2_dst_${Date.now()}`);

    try {
      // 1. Legacy v1-era backup fixture (schemaVersion 1, missing budgets/openQuestions/reRates/pipelineLogs/guardMode/weeklyTargets)
      const legacyFixture = JSON.stringify({
        schemaVersion: 1,
        appVersion: '1.0.0',
        exportedAt: '2026-11-20T18:00:00Z',
        tables: {
          settings: [{ ...createDefaultSettings('2026-11-01'), onboardingCompleted: true }],
          categories: DEFAULT_CATEGORIES,
          moneyDays: [],
          goals: [
            {
              id: 'legacy-g1',
              jobTitle: 'Cloud Engineer',
              startDate: '2026-11-01',
              deadline: '2027-02-01',
              dailyTargetHours: 4,
              greensNeeded: 60,
              skillTags: ['AWS', 'Linux', 'Terraform/IaC', 'Docker/Containers'],
              status: 'active',
              completedAt: null,
              extensions: [],
            },
          ],
          goalDays: [
            {
              date: '2026-11-19',
              goalId: 'legacy-g1',
              activities: [{ id: 'a1', skillTag: 'AWS', mode: 'build', minutes: 180, description: 'Built VPC' }],
              pipelineActions: { applications: 1, cvUpdate: false, githubPublish: true, outreach: 0, interviewPrep: false, contentPost: false },
              committedTaskText: null,
              committedTaskDone: 'yes',
              proofLinks: ['https://github.com/example/vpc'],
              proofNote: '',
              artifactTypes: ['repo_commit'],
              tomorrowTask: 'Ship ECS',
              score: 83,
              breakdown: { execution: 35, skillDepth: 25, pipeline: 13, specificity: 10, reasons: { execution: 'ok', skillDepth: 'ok', pipeline: 'ok', specificity: 'ok' }, missedPoints: [] },
              result: 'green',
              lateEntry: false,
              advice: null,
            },
          ],
          periodAdvice: [],
          badges: [],
        },
      });

      const v1Validated = validateBackupJson(legacyFixture);
      expect(v1Validated.ok).toBe(true);
      if (!v1Validated.ok) return;
      await importBackupPayload(v1Validated.payload, legacyDb);
      expect((await legacyDb.goalDays.get('2026-11-19'))?.score).toBe(83);
      expect(await legacyDb.openQuestions.count()).toBe(0);

      // 2. Full v2 Understanding Log round-trip (guardMode, weeklyTargets, openQuestions, reRates, pipelineLogs)
      await v2SrcDb.settings.put({
        ...createDefaultSettings('2026-12-01'),
        onboardingCompleted: true,
        guardMode: 'strict',
        weeklyTargets: { applications: 6, outreach: 4, githubPublish: 2, cvUpdate: 1, interviewPrep: 2, contentPost: 1 },
      });
      await v2SrcDb.categories.bulkPut(DEFAULT_CATEGORIES);
      await v2SrcDb.openQuestions.put({
        id: 'oq-1',
        goalId: 'g-v2',
        skillTag: 'AWS',
        topic: 'IAM Trust Policy',
        topicKey: 'iam trust policy',
        text: 'Principal vs Condition distinction is unclear',
        createdDate: '2026-12-05',
        status: 'open',
        resolvedDate: null,
        sourceEntryId: 'e-1',
      });
      await v2SrcDb.reRates.put({
        id: 'rr-1',
        goalId: 'g-v2',
        skillTag: 'AWS',
        topic: 'VPC Subnets',
        topicKey: 'vpc subnets',
        entryId: 'e-2',
        originalRating: 4,
        intervalDays: 3,
        createdDate: '2026-12-02',
        dueDate: '2026-12-05',
        status: 'due',
        answer: null,
        doneDate: null,
      });
      await v2SrcDb.pipelineLogs.put({
        id: 'pl-1',
        date: '2026-12-05',
        type: 'outreach',
        count: 2,
      });

      const exported = await exportBackupPayload(v2SrcDb);
      const validated = validateBackupJson(JSON.stringify(exported));
      expect(validated.ok).toBe(true);
      if (!validated.ok) return;
      expect(validated.preview.openQuestionsCount).toBe(1);
      expect(validated.preview.reRatesCount).toBe(1);
      expect(validated.preview.pipelineLogsCount).toBe(1);

      await importBackupPayload(validated.payload, v2DstDb);
      expect((await v2DstDb.settings.get('default'))?.guardMode).toBe('strict');
      expect((await v2DstDb.settings.get('default'))?.weeklyTargets?.applications).toBe(6);
      expect((await v2DstDb.openQuestions.get('oq-1'))?.topic).toBe('IAM Trust Policy');
      expect((await v2DstDb.reRates.get('rr-1'))?.dueDate).toBe('2026-12-05');
      expect((await v2DstDb.pipelineLogs.get('pl-1'))?.count).toBe(2);

      // Optional v4UpgradeBackupBannerPending flag: missing is accepted, boolean is accepted, non-boolean is rejected
      const withFlag = structuredClone(exported);
      withFlag.tables.settings[0].v4UpgradeBackupBannerPending = false;
      expect(validateBackupJson(JSON.stringify(withFlag)).ok).toBe(true);

      const withoutFlag = structuredClone(exported);
      delete withoutFlag.tables.settings[0].v4UpgradeBackupBannerPending;
      expect(validateBackupJson(JSON.stringify(withoutFlag)).ok).toBe(true);

      const badFlag = structuredClone(exported);
      (badFlag.tables.settings[0] as unknown as Record<string, unknown>).v4UpgradeBackupBannerPending = 'yes';
      expect(validateBackupJson(JSON.stringify(badFlag)).ok).toBe(false);
    } finally {
      await legacyDb.delete();
      await v2SrcDb.delete();
      await v2DstDb.delete();
    }
  });

  it('round-trips v3 quizSessions & v3 GoalDay fields while strictly excluding secrets from export and preserving secrets on import', async () => {
    const srcDb = new NimbusDatabase(`nimbus_test_v3_src_${Date.now()}`);
    const dstDb = new NimbusDatabase(`nimbus_test_v3_dst_${Date.now()}`);

    try {
      await srcDb.settings.put({
        ...createDefaultSettings('2026-12-01'),
        onboardingCompleted: true,
        aiQuizBlockPaste: false,
      });
      await srcDb.categories.bulkPut(DEFAULT_CATEGORIES);
      await srcDb.secrets.put({
        key: 'quiz_api_token',
        value: 'SOURCE_SECRET_TOKEN_SHOULD_NOT_EXPORT_12345',
        updatedAt: '2026-12-05T10:00:00Z',
      });
      await srcDb.quizSessions.bulkPut([
        {
          id: 'qs-real',
          date: '2026-12-05',
          goalId: 'g-v3',
          status: 'done',
          startedAt: '2026-12-05T19:00:00Z',
          deadlineAt: '2026-12-06T00:00:00Z',
          updatedAt: '2026-12-05T19:15:00Z',
          generationAttempts: 1,
          model: 'gemini-3.6-flash',
          promptVersion: 'v1.0.0',
          questions: [],
          answers: {},
          grades: [],
          topicSummaries: {},
          disputes: [],
        },
        {
          id: 'qs-demo',
          date: '2026-12-04',
          goalId: 'g-v3',
          status: 'done',
          startedAt: '2026-12-04T19:00:00Z',
          deadlineAt: '2026-12-05T00:00:00Z',
          updatedAt: '2026-12-04T19:15:00Z',
          generationAttempts: 1,
          questions: [],
          answers: {},
          grades: [],
          topicSummaries: {},
          disputes: [],
          demo: true,
        },
      ]);

      // Put a local secret in dstDb BEFORE import — it must survive import untouched
      await dstDb.secrets.put({
        key: 'quiz_api_token',
        value: 'LOCAL_DEVICE_SECRET_MUST_SURVIVE_IMPORT_999',
        updatedAt: '2026-12-05T11:00:00Z',
      });

      const exported = await exportBackupPayload(srcDb);
      const serialized = JSON.stringify(exported);
      expect(serialized).not.toContain('SOURCE_SECRET_TOKEN');
      expect((exported.tables as Record<string, unknown>).secrets).toBeUndefined();
      expect(exported.tables.quizSessions).toHaveLength(1);
      expect(exported.tables.quizSessions?.[0].id).toBe('qs-real');

      const validated = validateBackupJson(serialized);
      expect(validated.ok).toBe(true);
      if (!validated.ok) return;
      expect(validated.preview.quizSessionsCount).toBe(1);

      await importBackupPayload(validated.payload, dstDb);
      expect((await dstDb.quizSessions.get('qs-real'))?.model).toBe('gemini-3.6-flash');
      expect(await dstDb.quizSessions.get('qs-demo')).toBeUndefined();
      expect((await dstDb.settings.get('default'))?.aiQuizBlockPaste).toBe(false);
      // Local device secret is preserved untouched!
      expect((await dstDb.secrets.get('quiz_api_token'))?.value).toBe(
        'LOCAL_DEVICE_SECRET_MUST_SURVIVE_IMPORT_999'
      );
    } finally {
      await srcDb.delete();
      await dstDb.delete();
    }
  });
});
