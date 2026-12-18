import { db, type NimbusDatabase } from './database';
import {
  buildBackupPayload,
  type NimbusBackupPayload,
} from '../domain/backup-schema';
import { getLocalToday } from '../domain/dates';

export async function exportBackupPayload(
  database: NimbusDatabase = db
): Promise<NimbusBackupPayload> {
  const [
    settings,
    categories,
    moneyDays,
    goals,
    goalDays,
    periodAdvice,
    badges,
    budgets,
    openQuestions,
    reRates,
    pipelineLogs,
    quizSessions,
  ] = await Promise.all([
    database.settings.toArray(),
    database.categories.toArray(),
    database.moneyDays.toArray(),
    database.goals.toArray(),
    database.goalDays.toArray(),
    database.periodAdvice.toArray(),
    database.badges.toArray(),
    database.budgets.toArray(),
    database.openQuestions.toArray(),
    database.reRates.toArray(),
    database.pipelineLogs.toArray(),
    database.quizSessions.toArray(),
  ]);

  // Note: `database.secrets` is intentionally EXCLUDED from backup export.
  return buildBackupPayload({
    settings,
    categories,
    moneyDays,
    goals,
    goalDays,
    periodAdvice,
    badges,
    budgets,
    openQuestions,
    reRates,
    pipelineLogs,
    quizSessions,
  });
}

function triggerJsonDownload(filename: string, payload: NimbusBackupPayload): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

async function markBackupExported(today: string): Promise<void> {
  const existing = await db.settings.get('default');
  if (existing) {
    await db.settings.update('default', {
      lastBackupAt: today,
      starterChecklist: {
        ...existing.starterChecklist,
        exportedBackup: true,
      },
    });
  }
}

export async function downloadNimbusBackup(
  today: string = getLocalToday(),
  options?: { updateBackupTimestamp?: boolean; prefix?: string }
): Promise<NimbusBackupPayload> {
  const payload = await exportBackupPayload(db);
  const prefix = options?.prefix ?? 'nimbus-backup';
  triggerJsonDownload(`${prefix}-${today}.json`, payload);

  if (options?.updateBackupTimestamp !== false) {
    await markBackupExported(today);
  }

  return payload;
}

/**
 * Progressive enhancement check for Web Share API with file attachments (mobile browsers).
 */
export function canShareBackupFile(): boolean {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function' ||
    typeof File === 'undefined'
  ) {
    return false;
  }
  try {
    const probe = new File(['{}'], 'nimbus-backup.json', {
      type: 'application/json',
    });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

/**
 * Shares the JSON backup via the device's native share sheet (iOS/Android progressive enhancement).
 * Updates `lastBackupAt` only when sharing succeeds; treats user dismissal as a non-error cancel.
 */
export async function shareNimbusBackup(
  today: string = getLocalToday(),
  options?: { prefix?: string }
): Promise<{
  shared: boolean;
  cancelled?: boolean;
  payload: NimbusBackupPayload;
}> {
  const payload = await exportBackupPayload(db);
  const prefix = options?.prefix ?? 'nimbus-backup';
  const filename = `${prefix}-${today}.json`;
  const json = JSON.stringify(payload, null, 2);
  const file = new File([json], filename, { type: 'application/json' });

  try {
    await navigator.share({
      title: 'Nimbus Backup',
      text: `Nimbus local backup (${today})`,
      files: [file],
    });
    await markBackupExported(today);
    return { shared: true, payload };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { shared: false, cancelled: true, payload };
    }
    throw err;
  }
}

/**
 * Replaces all tables atomically inside a single Dexie read-write transaction.
 * Any failure inside the transaction rolls back automatically so existing data is untouched.
 */
export async function importBackupPayload(
  payload: NimbusBackupPayload,
  database: NimbusDatabase = db,
  hooks?: { beforePut?: () => void }
): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.settings,
      database.categories,
      database.moneyDays,
      database.goals,
      database.goalDays,
      database.periodAdvice,
      database.badges,
      database.careerDrafts,
      database.budgets,
      database.openQuestions,
      database.reRates,
      database.pipelineLogs,
      database.quizSessions,
    ],
    async () => {
      // Note: `database.secrets` is intentionally NOT included and NEVER cleared or overwritten on import.
      await Promise.all([
        database.settings.clear(),
        database.categories.clear(),
        database.moneyDays.clear(),
        database.goals.clear(),
        database.goalDays.clear(),
        database.periodAdvice.clear(),
        database.badges.clear(),
        database.careerDrafts.clear(),
        database.budgets.clear(),
        database.openQuestions.clear(),
        database.reRates.clear(),
        database.pipelineLogs.clear(),
        database.quizSessions.clear(),
      ]);

      hooks?.beforePut?.();

      if (payload.tables.settings.length > 0) {
        await database.settings.bulkPut(payload.tables.settings);
      }
      if (payload.tables.categories.length > 0) {
        await database.categories.bulkPut(payload.tables.categories);
      }
      if (payload.tables.moneyDays.length > 0) {
        await database.moneyDays.bulkPut(payload.tables.moneyDays);
      }
      if (payload.tables.goals.length > 0) {
        await database.goals.bulkPut(payload.tables.goals);
      }
      if (payload.tables.goalDays.length > 0) {
        await database.goalDays.bulkPut(payload.tables.goalDays);
      }
      if (payload.tables.periodAdvice.length > 0) {
        await database.periodAdvice.bulkPut(payload.tables.periodAdvice);
      }
      if (payload.tables.badges.length > 0) {
        await database.badges.bulkPut(payload.tables.badges);
      }
      if (payload.tables.budgets && payload.tables.budgets.length > 0) {
        await database.budgets.bulkPut(payload.tables.budgets);
      }
      if (payload.tables.openQuestions && payload.tables.openQuestions.length > 0) {
        await database.openQuestions.bulkPut(payload.tables.openQuestions);
      }
      if (payload.tables.reRates && payload.tables.reRates.length > 0) {
        await database.reRates.bulkPut(payload.tables.reRates);
      }
      if (payload.tables.pipelineLogs && payload.tables.pipelineLogs.length > 0) {
        await database.pipelineLogs.bulkPut(payload.tables.pipelineLogs);
      }
      if (payload.tables.quizSessions && payload.tables.quizSessions.length > 0) {
        await database.quizSessions.bulkPut(payload.tables.quizSessions);
      }
    }
  );
}

/**
 * Automatically downloads a safety backup of current data before replacing it atomically.
 */
export async function safeImportBackup(
  payload: NimbusBackupPayload,
  today: string = getLocalToday()
): Promise<void> {
  await downloadNimbusBackup(today, {
    updateBackupTimestamp: false,
    prefix: 'nimbus-safety-backup',
  });
  await importBackupPayload(payload, db);
}
