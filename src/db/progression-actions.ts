import { db } from './database';
import { getLocalToday } from '../domain/dates';
import {
  computeTotalXp,
  evaluateNewlyEarnedBadges,
  getLevelForXp,
  selectNewMilestoneMoments,
} from '../domain/progression';
import type { BadgeId, MilestoneMomentId } from '../domain/types';

export interface ProgressionSyncResult {
  xp: number;
  level: 1 | 2 | 3 | 4 | 5;
  levelName: string;
  leveledUp: boolean;
  newlyEarnedBadges: BadgeId[];
  newMilestones: MilestoneMomentId[];
}

/**
 * Recomputes XP & level idempotently from real (non-demo) records,
 * awards any newly earned badges once, and records celebrated milestone flags.
 */
export async function syncProgression(params?: {
  today?: string;
  justCompletedGoal?: boolean;
}): Promise<ProgressionSyncResult> {
  const today = params?.today ?? getLocalToday();
  const justCompletedGoal = params?.justCompletedGoal ?? false;

  let result: ProgressionSyncResult = {
    xp: 0,
    level: 1,
    levelName: 'Foundation',
    leveledUp: false,
    newlyEarnedBadges: [],
    newMilestones: [],
  };

  await db.transaction(
    'rw',
    [db.settings, db.moneyDays, db.goalDays, db.categories, db.badges],
    async () => {
      const [settings, allMoney, allCareer, categories, existingBadges] =
        await Promise.all([
          db.settings.get('default'),
          db.moneyDays.toArray(),
          db.goalDays.toArray(),
          db.categories.toArray(),
          db.badges.toArray(),
        ]);

      if (!settings) return;

      const realMoney = allMoney.filter((d) => d.demo !== true);
      const realCareer = allCareer.filter((d) => d.demo !== true);

      const xp = computeTotalXp(realMoney, realCareer);
      const levelInfo = getLevelForXp(xp);

      const newlyEarnedBadges = evaluateNewlyEarnedBadges({
        moneyDays: realMoney,
        goalDays: realCareer,
        categories,
        existingBadges,
        today,
      });

      const nowIso = new Date().toISOString();
      if (newlyEarnedBadges.length > 0) {
        await db.badges.bulkPut(
          newlyEarnedBadges.map((id) => ({ id, earnedAt: nowIso }))
        );
      }

      const celebrated = settings.celebratedMilestones ?? [];
      const newMilestones = selectNewMilestoneMoments({
        newlyEarnedBadges,
        justCompletedGoal,
        celebratedMilestones: celebrated,
      });

      const nextCelebrated =
        newMilestones.length > 0
          ? Array.from(new Set([...celebrated, ...newMilestones]))
          : celebrated;

      if (
        settings.xp !== xp ||
        settings.level !== levelInfo.level ||
        newMilestones.length > 0
      ) {
        await db.settings.update('default', {
          xp,
          level: levelInfo.level,
          celebratedMilestones: nextCelebrated,
        });
      }

      result = {
        xp,
        level: levelInfo.level,
        levelName: levelInfo.name,
        leveledUp: levelInfo.level > settings.level,
        newlyEarnedBadges,
        newMilestones,
      };
    }
  );

  return result;
}
