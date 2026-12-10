import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_CATEGORIES,
  createDefaultSettings,
  db,
} from '../../db/database';
import { setOrUpdateBudget } from '../../db/budget-actions';
import { closeMoneyDay } from '../../db/money-actions';
import { exportBackupPayload, importBackupPayload } from '../../db/backup';
import { validateBackupJson } from '../backup-schema';
import {
  getBudgetLockStatus,
  getBudgetPeriodKeyForDate,
  makeBudgetId,
} from '../budgets';

describe('per-period budgets (Day, Week, Month) & lock rules', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await db.settings.put(createDefaultSettings('2026-12-06'));
    await db.categories.bulkPut(DEFAULT_CATEGORIES);
  });

  it('daily budget: locks immediately once set and never carries over to the next day', async () => {
    const day1 = '2026-12-06';
    const day2 = '2026-12-07';

    // Day 1 starts unset and editable
    expect(
      getBudgetLockStatus({ period: 'day', periodKey: day1, today: day1 })
    ).toMatchObject({ isSet: false, canSet: true, canEdit: false, isLocked: false });

    // Set Day 1 budget
    const saved = await setOrUpdateBudget({
      period: 'day',
      periodKey: day1,
      amount: 65,
      currency: 'GHS',
      today: day1,
    });
    expect(saved.amount).toBe(65);
    expect(saved.setOnDate).toBe(day1);

    // Immediately locked on Day 1 — cannot be changed or edited again
    expect(
      getBudgetLockStatus({
        period: 'day',
        periodKey: day1,
        record: saved,
        today: day1,
      })
    ).toMatchObject({ isSet: true, canSet: false, canEdit: false, isLocked: true });

    await expect(
      setOrUpdateBudget({
        period: 'day',
        periodKey: day1,
        amount: 80,
        currency: 'GHS',
        today: day1,
      })
    ).rejects.toThrow(/lock/i);

    // Next day (Day 2) has NO budget carried over from Day 1
    expect(await db.budgets.get(makeBudgetId('day', day2))).toBeUndefined();
    expect(
      getBudgetLockStatus({ period: 'day', periodKey: day2, today: day2 })
    ).toMatchObject({ isSet: false, canSet: true, isLocked: false });
  });

  it('weekly budget: editable for the next 2 days, locked permanently from day 3 onward (editing does not reset window)', async () => {
    // 2026-12-07 is Monday of ISO week 2026-W50 (Dec 7..Dec 13)
    const weekKey = getBudgetPeriodKeyForDate('week', '2026-12-07');
    expect(weekKey).toBe('2026-W50');

    // Day 0 (Monday Dec 7): set weekly budget
    const initial = await setOrUpdateBudget({
      period: 'week',
      periodKey: weekKey,
      amount: 400,
      currency: 'GHS',
      today: '2026-12-07',
    });
    expect(initial.setOnDate).toBe('2026-12-07');

    // Day 0: editable (2 days left)
    expect(
      getBudgetLockStatus({
        period: 'week',
        periodKey: weekKey,
        record: initial,
        today: '2026-12-07',
      })
    ).toMatchObject({ canEdit: true, isLocked: false, editDaysRemaining: 2 });

    // Day 1 (Tuesday Dec 8): editable (1 day left) — update amount
    const editedDay1 = await setOrUpdateBudget({
      period: 'week',
      periodKey: weekKey,
      amount: 450,
      currency: 'GHS',
      today: '2026-12-08',
    });
    expect(editedDay1.amount).toBe(450);
    // Original setOnDate MUST NOT reset so the 2-day window cannot be extended
    expect(editedDay1.setOnDate).toBe('2026-12-07');

    // Day 2 (Wednesday Dec 9): last day to edit (0 days remaining after today)
    expect(
      getBudgetLockStatus({
        period: 'week',
        periodKey: weekKey,
        record: editedDay1,
        today: '2026-12-09',
      })
    ).toMatchObject({ canEdit: true, isLocked: false, editDaysRemaining: 0 });

    const editedDay2 = await setOrUpdateBudget({
      period: 'week',
      periodKey: weekKey,
      amount: 420,
      currency: 'GHS',
      today: '2026-12-09',
    });
    expect(editedDay2.amount).toBe(420);

    // Day 3 (Thursday Dec 10): PERMANENTLY LOCKED!
    expect(
      getBudgetLockStatus({
        period: 'week',
        periodKey: weekKey,
        record: editedDay2,
        today: '2026-12-10',
      })
    ).toMatchObject({ canEdit: false, isLocked: true, locksOnDate: '2026-12-10' });

    await expect(
      setOrUpdateBudget({
        period: 'week',
        periodKey: weekKey,
        amount: 500,
        currency: 'GHS',
        today: '2026-12-10',
      })
    ).rejects.toThrow(/day 3/i);

    // Next week (2026-W51) does not inherit 2026-W50's budget
    expect(await db.budgets.get(makeBudgetId('week', '2026-W51'))).toBeUndefined();
  });

  it('monthly budget: editable for the next 2 days, locked permanently from day 3 onward', async () => {
    const monthKey = '2026-12';

    await setOrUpdateBudget({
      period: 'month',
      periodKey: monthKey,
      amount: 1500,
      currency: 'GHS',
      today: '2026-12-01',
    });

    // Day 2 (Dec 3): still editable
    const edited = await setOrUpdateBudget({
      period: 'month',
      periodKey: monthKey,
      amount: 1650,
      currency: 'GHS',
      today: '2026-12-03',
    });
    expect(edited.amount).toBe(1650);
    expect(edited.setOnDate).toBe('2026-12-01');

    // Day 3 (Dec 4): locked
    expect(
      getBudgetLockStatus({
        period: 'month',
        periodKey: monthKey,
        record: edited,
        today: '2026-12-04',
      })
    ).toMatchObject({ canEdit: false, isLocked: true, locksOnDate: '2026-12-04' });

    await expect(
      setOrUpdateBudget({
        period: 'month',
        periodKey: monthKey,
        amount: 1800,
        currency: 'GHS',
        today: '2026-12-04',
      })
    ).rejects.toThrow(/day 3/i);
  });

  it('blocks setting a daily budget on a day that is already closed', async () => {
    const date = '2026-12-06';
    await closeMoneyDay({
      date,
      currency: 'GHS',
      isNoSpend: true,
      actualBalance: null,
      previousClosingBalance: null,
      surplusMode: 'log_income',
      today: date,
    });

    await expect(
      setOrUpdateBudget({
        period: 'day',
        periodKey: date,
        amount: 50,
        currency: 'GHS',
        today: date,
      })
    ).rejects.toThrow(/closed/i);
  });

  it('round-trips budgets cleanly through JSON backup export and atomic restore', async () => {
    await setOrUpdateBudget({
      period: 'day',
      periodKey: '2026-12-06',
      amount: 65,
      currency: 'GHS',
      today: '2026-12-06',
    });
    await setOrUpdateBudget({
      period: 'week',
      periodKey: '2026-W49',
      amount: 400,
      currency: 'GHS',
      today: '2026-12-06',
    });
    await setOrUpdateBudget({
      period: 'month',
      periodKey: '2026-12',
      amount: 1600,
      currency: 'GHS',
      today: '2026-12-06',
    });

    const exported = await exportBackupPayload(db);
    expect(exported.tables.budgets).toHaveLength(3);

    const validated = validateBackupJson(JSON.stringify(exported));
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    expect(validated.preview.budgetsCount).toBe(3);

    await db.budgets.clear();
    expect(await db.budgets.count()).toBe(0);

    await importBackupPayload(validated.payload, db);
    expect(await db.budgets.count()).toBe(3);
    expect((await db.budgets.get('month:2026-12'))?.amount).toBe(1600);
  });
});
