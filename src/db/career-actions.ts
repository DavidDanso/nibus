import { APP_CONFIG } from '../config/app-config';
import { db } from './database';
import { generateCareerDayAdvice } from './advice-actions';
import { syncProgression, type ProgressionSyncResult } from './progression-actions';
import { getLocalToday } from '../domain/dates';
import { isCareerLateEntry } from '../domain/day-status';
import {
  applyReRateAnswer,
  reconcileOpenQuestionsForDay,
  scheduleReRatesForDay,
} from '../domain/learning';
import { evaluateCareerDay } from '../domain/scoring';
import { evaluateQuizDayV3 } from '../domain/quiz/scoring-v3';
import {
  evaluateUnderstandingDay,
  normalizeTopicKey,
  validateSealedRevision,
} from '../domain/scoring-v2';
import type {
  ActivityMode,
  ArtifactType,
  CareerActivity,
  CareerDraft,
  FocusTopic,
  Goal,
  GoalDay,
  LearningEntry,
  OpenQuestion,
  PipelineActionType,
  PipelineActions,
  PipelineLog,
  ReRateAnswer,
  ReRateRecord,
} from '../domain/types';

export const CAREER_DAY_LOCKED_ERROR =
  'This career day is closed and locked. Closed days cannot be modified.';

export const CAREER_PAST_DAY_LOCKED_ERROR =
  'Past days are locked. You can only log or edit career entries for today.';

function assertCareerDateToday(date: string, today: string): void {
  if (date !== today) {
    throw new Error(CAREER_PAST_DAY_LOCKED_ERROR);
  }
}

export async function saveCareerDraft(
  draft: CareerDraft,
  today: string = getLocalToday()
): Promise<void> {
  if (draft.date !== today) return;
  const existing = await db.goalDays.get(draft.date);
  if (existing) return;
  await db.careerDrafts.put(draft);
}

export async function clearCareerDraft(date: string): Promise<void> {
  await db.careerDrafts.delete(date);
}

export async function saveCareerDay(params: {
  date: string;
  goal: Goal;
  activities: CareerActivity[];
  pipelineActions: PipelineActions;
  committedTaskText: string | null;
  committedTaskDone: 'yes' | 'partly' | 'no' | null;
  proofLinks: string[];
  proofNote: string;
  artifactTypes: ArtifactType[];
  tomorrowTask: string;
  now?: Date;
}): Promise<{
  goalDay: GoalDay;
  justCompletedGoal: boolean;
  progression: ProgressionSyncResult;
}> {
  const now = params.now ?? new Date();
  const today = getLocalToday(now);
  assertCareerDateToday(params.date, today);
  const cleanedActivities = params.activities
    .filter((a) => a.minutes > 0 || a.description.trim().length > 0)
    .map((a) => ({
      ...a,
      minutes: Math.max(0, Math.round(a.minutes)),
      description: a.description.trim(),
    }));

  const cleanedLinks = params.proofLinks
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const evaluation = evaluateCareerDay({
    activities: cleanedActivities,
    pipelineActions: params.pipelineActions,
    committedTaskDone: params.committedTaskText ? params.committedTaskDone : null,
    proofLinks: cleanedLinks,
    proofNote: params.proofNote.trim(),
    artifactTypes: params.artifactTypes,
    dailyTargetHours: params.goal.dailyTargetHours,
    goalSkillTags: params.goal.skillTags,
  });

  let savedDay!: GoalDay;
  let justCompletedGoal = false;

  await db.transaction(
    'rw',
    [db.goalDays, db.careerDrafts, db.settings, db.goals],
    async () => {
      const existing = await db.goalDays.get(params.date);
      if (existing) {
        throw new Error(CAREER_DAY_LOCKED_ERROR);
      }

      const settings = await db.settings.get('default');
      savedDay = {
        date: params.date,
        goalId: params.goal.id,
        activities: cleanedActivities,
        pipelineActions: params.pipelineActions,
        committedTaskText: params.committedTaskText,
        committedTaskDone: params.committedTaskText ? params.committedTaskDone : null,
        proofLinks: cleanedLinks,
        proofNote: params.proofNote.trim(),
        artifactTypes: params.artifactTypes,
        tomorrowTask: params.tomorrowTask.trim(),
        score: evaluation.score,
        breakdown: evaluation.breakdown,
        result: evaluation.result,
        lateEntry: isCareerLateEntry(params.date, now, settings?.careerCutoffTime),
        advice: null,
      };

      await db.goalDays.put(savedDay);
      await db.careerDrafts.delete(params.date);

      // Remember last-used skill tag and mode, plus starter checklist flags
      const lastAct = cleanedActivities[cleanedActivities.length - 1];
      if (settings) {
        await db.settings.update('default', {
          lastCareerSkillTag: lastAct?.skillTag ?? settings.lastCareerSkillTag,
          lastCareerMode: lastAct?.mode ?? settings.lastCareerMode,
          starterChecklist: {
            ...settings.starterChecklist,
            firstCareerDay: true,
            usedTomorrowTask:
              settings.starterChecklist.usedTomorrowTask ||
              params.tomorrowTask.trim().length > 0,
          },
        });
      }

      // Check goal completion
      if (params.goal.status === 'active') {
        const allGoalDays = await db.goalDays
          .where('goalId')
          .equals(params.goal.id)
          .toArray();
        const greens = allGoalDays.filter((d) => d.result === 'green').length;
        if (greens >= params.goal.greensNeeded) {
          justCompletedGoal = true;
          await db.goals.update(params.goal.id, {
            status: 'completed',
            completedAt: today,
          });
        }
      }
    }
  );

  const advice = await generateCareerDayAdvice(savedDay, params.goal);
  savedDay = { ...savedDay, advice };
  const progression = await syncProgression({ today, justCompletedGoal });

  return { goalDay: savedDay, justCompletedGoal, progression };
}

export async function logRestDay(params: {
  date: string;
  goal: Goal;
  committedTaskText: string | null;
  now?: Date;
}): Promise<GoalDay> {
  const now = params.now ?? new Date();
  const today = getLocalToday(now);
  assertCareerDateToday(params.date, today);
  const [existing, settings] = await Promise.all([
    db.goalDays.get(params.date),
    db.settings.get('default'),
  ]);
  if (existing) {
    throw new Error(CAREER_DAY_LOCKED_ERROR);
  }

  const restDay: GoalDay = {
    date: params.date,
    goalId: params.goal.id,
    activities: [],
    pipelineActions: {
      applications: 0,
      cvUpdate: false,
      githubPublish: false,
      outreach: 0,
      interviewPrep: false,
      contentPost: false,
    },
    committedTaskText: params.committedTaskText,
    committedTaskDone: null,
    proofLinks: [],
    proofNote: '',
    artifactTypes: [],
    tomorrowTask: params.committedTaskText ?? '',
    score: 0,
    breakdown: {
      execution: 0,
      skillDepth: 0,
      pipeline: 0,
      specificity: 0,
      reasons: {
        execution: 'Rest token used — day skipped.',
        skillDepth: 'Rest token used — day skipped.',
        pipeline: 'Rest token used — day skipped.',
        specificity: 'Rest token used — day skipped.',
      },
      missedPoints: [],
    },
    result: 'rest',
    lateEntry: isCareerLateEntry(params.date, now, settings?.careerCutoffTime),
    advice: null,
  };

  await db.transaction('rw', db.goalDays, db.careerDrafts, async () => {
    await db.goalDays.put(restDay);
    await db.careerDrafts.delete(params.date);
  });

  const advice = await generateCareerDayAdvice(restDay, params.goal);
  await syncProgression({ today });
  return { ...restDay, advice };
}

/**
 * Logs today explicitly as a zero-activity Red (0 / 100) day when the user chooses
 * "Did nothing today" in the Career log modal. Sealed immediately like any saved day.
 */
export async function logZeroDayRed(params: {
  date: string;
  goal: Goal;
  committedTaskText: string | null;
  tomorrowTask?: string;
  now?: Date;
}): Promise<{
  goalDay: GoalDay;
  justCompletedGoal: boolean;
  progression: ProgressionSyncResult;
}> {
  const now = params.now ?? new Date();
  const today = getLocalToday(now);
  assertCareerDateToday(params.date, today);

  const [existing, settings] = await Promise.all([
    db.goalDays.get(params.date),
    db.settings.get('default'),
  ]);
  if (existing) {
    throw new Error(CAREER_DAY_LOCKED_ERROR);
  }

  let savedDay: GoalDay = {
    date: params.date,
    goalId: params.goal.id,
    activities: [],
    pipelineActions: EMPTY_V1_PIPELINE,
    committedTaskText: params.committedTaskText,
    committedTaskDone: null,
    proofLinks: [],
    proofNote: '',
    artifactTypes: [],
    tomorrowTask: (params.tomorrowTask ?? params.committedTaskText ?? '').trim(),
    score: 0,
    breakdown: EMPTY_V2_BREAKDOWN,
    result: 'red',
    lateEntry: isCareerLateEntry(params.date, now, settings?.careerCutoffTime),
    advice: null,
    scoringVersion: 2,
    entries: [],
    focusTopics: [],
    learningGrade: 0,
    finalScore: 0,
    qualityMinutes: 0,
    gate: {
      held: false,
      reasons: ['Marked as zero study day (0 / 100).'],
      triggeringTopics: [],
    },
    sealed: true,
  };

  await db.transaction('rw', [db.goalDays, db.careerDrafts, db.settings], async () => {
    const doubleCheck = await db.goalDays.get(params.date);
    if (doubleCheck) {
      throw new Error(CAREER_DAY_LOCKED_ERROR);
    }
    await db.goalDays.put(savedDay);
    await db.careerDrafts.delete(params.date);

    if (settings && !settings.starterChecklist.firstCareerDay) {
      await db.settings.update('default', {
        starterChecklist: {
          ...settings.starterChecklist,
          firstCareerDay: true,
        },
      });
    }
  });

  const advice = await generateCareerDayAdvice(savedDay, params.goal);
  savedDay = { ...savedDay, advice };
  const progression = await syncProgression({ today, justCompletedGoal: false });
  return {
    goalDay: savedDay,
    justCompletedGoal: false,
    progression,
  };
}

export async function extendGoalDeadline(
  goal: Goal,
  newDeadline: string
): Promise<void> {
  const today = getLocalToday();
  await db.goals.update(goal.id, {
    deadline: newDeadline,
    extensions: [
      ...goal.extensions,
      {
        date: today,
        type: 'deadline_extended',
        previousValue: goal.deadline,
        newValue: newDeadline,
      },
    ],
  });
}

export async function raiseGoalDailyTarget(
  goal: Goal,
  newDailyTargetHours: number
): Promise<void> {
  const today = getLocalToday();
  await db.goals.update(goal.id, {
    dailyTargetHours: newDailyTargetHours,
    extensions: [
      ...goal.extensions,
      {
        date: today,
        type: 'target_raised',
        previousValue: goal.dailyTargetHours,
        newValue: newDailyTargetHours,
      },
    ],
  });
}

export async function updateGoalSkillTags(
  goalId: string,
  skillTags: string[]
): Promise<void> {
  await db.goals.update(goalId, { skillTags });
}

export async function startNextGoal(params: {
  jobTitle: string;
  deadline: string;
  dailyTargetHours: number;
  greensNeeded: number;
  skillTags: string[];
}): Promise<Goal> {
  const now = new Date();
  const today = getLocalToday(now);
  const nextGoal: Goal = {
    id: crypto.randomUUID(),
    jobTitle: params.jobTitle.trim(),
    startDate: today,
    createdAt: now.toISOString(),
    deadline: params.deadline,
    dailyTargetHours: params.dailyTargetHours,
    greensNeeded: params.greensNeeded,
    skillTags: params.skillTags,
    status: 'active',
    completedAt: null,
    extensions: [],
  };

  await db.transaction('rw', db.goals, async () => {
    const existing = await db.goals.toArray();
    for (const g of existing) {
      if (g.status === 'active') {
        await db.goals.update(g.id, { status: 'archived' });
      }
    }
    await db.goals.add(nextGoal);
  });

  return nextGoal;
}

export async function rememberCareerDefaults(
  skillTag: string,
  mode: ActivityMode
): Promise<void> {
  await db.settings.update('default', {
    lastCareerSkillTag: skillTag,
    lastCareerMode: mode,
  });
}

const EMPTY_V1_PIPELINE: PipelineActions = {
  applications: 0,
  cvUpdate: false,
  githubPublish: false,
  outreach: 0,
  interviewPrep: false,
  contentPost: false,
};

const EMPTY_V2_BREAKDOWN = {
  execution: 0,
  skillDepth: 0,
  pipeline: 0,
  specificity: 0,
  reasons: {
    execution: 'Understanding Log (v2)',
    skillDepth: 'Understanding Log (v2)',
    pipeline: 'Tracked via Weekly Job-Hunt Target',
    specificity: 'Understanding Log (v2)',
  },
  missedPoints: [] as string[],
};

/**
 * First save of an Understanding Log (v2) Career day.
 * - Evaluates grade & gate purely via evaluateUnderstandingDay.
 * - Reconciles Open Questions and schedules 3-day / 10-day Re-rates atomically.
 * - Writes optional Job-Hunt counters to `pipelineLogs` (independent of daily grade).
 * - Seals the day after save (subsequent edits may only lower ratings/minutes or delete entries).
 */
export async function saveCareerDayV2(params: {
  date: string;
  goal: Goal;
  entries: LearningEntry[];
  tomorrowTask: string;
  focusTopics?: FocusTopic[];
  jobHuntCounts?: Partial<Record<PipelineActionType, number>>;
  now?: Date;
}): Promise<{
  goalDay: GoalDay;
  justCompletedGoal: boolean;
  progression: ProgressionSyncResult;
  createdOpenQuestions: OpenQuestion[];
  resolvedOpenQuestions: OpenQuestion[];
}> {
  const now = params.now ?? new Date();
  const today = getLocalToday(now);
  assertCareerDateToday(params.date, today);

  const cleanedEntries: LearningEntry[] = params.entries
    .filter((e) => e.minutes > 0 && e.topic.trim().length > 0)
    .slice(0, APP_CONFIG.understandingLog.maxEntriesPerDay)
    .map((e) => ({
      ...e,
      topic: e.topic.trim(),
      topicKey: normalizeTopicKey(e.topic),
      minutes: Math.min(
        APP_CONFIG.understandingLog.maxEntryMinutes,
        Math.max(APP_CONFIG.understandingLog.minEntryMinutes, Math.round(e.minutes))
      ),
      explanation: e.explanation?.trim() || undefined,
      proofLink: e.proofLink?.trim() || undefined,
      proofNote: e.proofNote?.trim() || undefined,
      unclearText: e.unclearText?.trim() || undefined,
    }));

  if (cleanedEntries.length === 0) {
    throw new Error('Add at least one learning topic before saving the day.');
  }

  let savedDay!: GoalDay;
  let justCompletedGoal = false;
  let createdOpenQuestions: OpenQuestion[] = [];
  let resolvedOpenQuestions: OpenQuestion[] = [];

  await db.transaction(
    'rw',
    [
      db.goalDays,
      db.careerDrafts,
      db.settings,
      db.goals,
      db.openQuestions,
      db.reRates,
      db.pipelineLogs,
    ],
    async () => {
      const existing = await db.goalDays.get(params.date);
      if (existing) {
        throw new Error(CAREER_DAY_LOCKED_ERROR);
      }

      const settings = await db.settings.get('default');
      const guardMode = settings?.guardMode ?? APP_CONFIG.understandingLog.defaultGuardMode;
      const evaluation = evaluateUnderstandingDay({
        entries: cleanedEntries,
        dailyTargetHours: params.goal.dailyTargetHours,
        guardMode,
      });

      const cleanedFocusTopics: FocusTopic[] = (params.focusTopics ?? [])
        .filter((f) => f.topic.trim().length > 0)
        .slice(0, APP_CONFIG.understandingLog.maxFocusTopicsPerDay)
        .map((f) => ({
          ...f,
          topic: f.topic.trim(),
          topicKey: normalizeTopicKey(f.topic),
        }));

      savedDay = {
        date: params.date,
        goalId: params.goal.id,
        activities: [],
        pipelineActions: { ...EMPTY_V1_PIPELINE },
        committedTaskText: null,
        committedTaskDone: null,
        proofLinks: [],
        proofNote: '',
        artifactTypes: [],
        tomorrowTask: params.tomorrowTask.trim(),
        score: evaluation.finalScore,
        breakdown: { ...EMPTY_V2_BREAKDOWN, missedPoints: [] },
        result: evaluation.result,
        lateEntry: isCareerLateEntry(params.date, now, settings?.careerCutoffTime),
        advice: null,
        scoringVersion: 2,
        entries: evaluation.entries,
        learningGrade: evaluation.learningGrade,
        finalScore: evaluation.finalScore,
        qualityMinutes: evaluation.qualityMinutes,
        gate: evaluation.gate,
        focusTopics: cleanedFocusTopics,
        sealed: APP_CONFIG.understandingLog.sealAfterSave,
      };

      await db.goalDays.put(savedDay);
      await db.careerDrafts.delete(params.date);

      // Reconcile Open Questions
      const existingQuestions = await db.openQuestions
        .where('goalId')
        .equals(params.goal.id)
        .toArray();
      const qRes = reconcileOpenQuestionsForDay({
        goalId: params.goal.id,
        date: params.date,
        entries: evaluation.entries,
        existingQuestions,
      });
      if (qRes.toUpsert.length > 0) {
        await db.openQuestions.bulkPut(qRes.toUpsert);
      }
      createdOpenQuestions = qRes.createdOrUpdated;
      resolvedOpenQuestions = qRes.resolved;

      // Schedule 3-day & 10-day Re-rates for effective rating 4 or 5
      const existingReRates = await db.reRates
        .where('goalId')
        .equals(params.goal.id)
        .toArray();
      const rrRes = scheduleReRatesForDay({
        goalId: params.goal.id,
        date: params.date,
        entries: evaluation.entries,
        existingReRates,
      });
      if (rrRes.toUpsert.length > 0) {
        await db.reRates.bulkPut(rrRes.toUpsert);
      }

      // Log optional Job-Hunt counters to pipelineLogs
      if (params.jobHuntCounts) {
        const logsToAdd: PipelineLog[] = [];
        for (const [type, count] of Object.entries(params.jobHuntCounts)) {
          if (typeof count === 'number' && count > 0) {
            logsToAdd.push({
              id: crypto.randomUUID(),
              date: params.date,
              type: type as PipelineActionType,
              count: Math.floor(count),
            });
          }
        }
        if (logsToAdd.length > 0) {
          await db.pipelineLogs.bulkPut(logsToAdd);
        }
      }

      // Update remembered skill tag and starter checklist
      const lastEntry = cleanedEntries[cleanedEntries.length - 1];
      if (settings) {
        await db.settings.update('default', {
          lastCareerSkillTag: lastEntry?.skillTag ?? settings.lastCareerSkillTag,
          starterChecklist: {
            ...settings.starterChecklist,
            firstCareerDay: true,
            usedTomorrowTask:
              settings.starterChecklist.usedTomorrowTask ||
              params.tomorrowTask.trim().length > 0,
          },
        });
      }

      // Check goal completion
      if (params.goal.status === 'active') {
        const allGoalDays = await db.goalDays
          .where('goalId')
          .equals(params.goal.id)
          .toArray();
        const greens = allGoalDays.filter((d) => d.result === 'green').length;
        if (greens >= params.goal.greensNeeded) {
          justCompletedGoal = true;
          await db.goals.update(params.goal.id, {
            status: 'completed',
            completedAt: today,
          });
        }
      }
    }
  );

  const advice = await generateCareerDayAdvice(savedDay, params.goal);
  savedDay = { ...savedDay, advice };
  const progression = await syncProgression({ today, justCompletedGoal });

  return {
    goalDay: savedDay,
    justCompletedGoal,
    progression,
    createdOpenQuestions,
    resolvedOpenQuestions,
  };
}

/**
 * Post-save sealed revision for a v2 Understanding Log day.
 * Strictly enforces downgrade-only rules via validateSealedRevision:
 * - Ratings can only be lowered (never raised).
 * - Minutes can only be lowered or entries deleted (no additions).
 */
export async function reviseSealedCareerDayV2(params: {
  date: string;
  goal: Goal;
  nextEntries: LearningEntry[];
  now?: Date;
}): Promise<{
  goalDay: GoalDay;
  previousResult: 'green' | 'red' | 'rest';
  progression: ProgressionSyncResult;
}> {
  const now = params.now ?? new Date();
  const today = getLocalToday(now);
  assertCareerDateToday(params.date, today);

  let updatedDay!: GoalDay;
  let previousResult: 'green' | 'red' | 'rest' = 'red';

  await db.transaction(
    'rw',
    [db.goalDays, db.quizSessions, db.settings, db.openQuestions, db.reRates],
    async () => {
      const existing = await db.goalDays.get(params.date);
      const version = existing?.scoringVersion ?? 1;
      if (
        !existing ||
        (version !== 2 && version !== 3) ||
        existing.result === 'rest' ||
        existing.result === 'pendingQuiz'
      ) {
        throw new Error(CAREER_DAY_LOCKED_ERROR);
      }
      previousResult = existing.result;

      const check = validateSealedRevision(existing.entries ?? [], params.nextEntries);
      if (!check.ok) {
        throw new Error(check.error);
      }

      const settings = await db.settings.get('default');
      const guardMode = settings?.guardMode ?? APP_CONFIG.understandingLog.defaultGuardMode;

      if (version === 3) {
        const session = await db.quizSessions.get(`quiz-${params.date}`);
        const v3Eval = evaluateQuizDayV3({
          entries: params.nextEntries,
          dailyTargetHours: params.goal.dailyTargetHours,
          guardMode,
          unquizzedTopicKeys: existing.unquizzedTopicKeys,
          questions: session?.questions ?? [],
          grades: session?.grades ?? [],
          disputes: session?.disputes ?? [],
          aiStatus: existing.aiStatus === 'incomplete' || existing.aiStatus === 'unavailable'
            ? existing.aiStatus
            : 'graded',
          topicSummaries: session?.topicSummaries,
          overallNote: existing.aiNote ?? session?.overallNote,
          model: existing.model ?? session?.model,
          promptVersion: existing.promptVersion ?? session?.promptVersion,
        });

        updatedDay = {
          ...existing,
          score: v3Eval.finalScore,
          finalScore: v3Eval.finalScore,
          learningGrade: v3Eval.selfGrade,
          selfGrade: v3Eval.selfGrade,
          quizPercent: v3Eval.quizPercent,
          perTopic: v3Eval.perTopic,
          qualityMinutes: v3Eval.qualityMinutes,
          entries: v3Eval.entries,
          gate: v3Eval.gate,
          result: v3Eval.result,
          sealed: true,
        };
        await db.goalDays.put(updatedDay);
        return;
      }

      const evaluation = evaluateUnderstandingDay({
        entries: params.nextEntries,
        dailyTargetHours: params.goal.dailyTargetHours,
        guardMode,
      });

      updatedDay = {
        ...existing,
        score: evaluation.finalScore,
        result: evaluation.result,
        entries: evaluation.entries,
        learningGrade: evaluation.learningGrade,
        finalScore: evaluation.finalScore,
        qualityMinutes: evaluation.qualityMinutes,
        gate: evaluation.gate,
        sealed: true,
      };
      await db.goalDays.put(updatedDay);

      // Reconcile any newly weak entries into Open Questions
      const existingQuestions = await db.openQuestions
        .where('goalId')
        .equals(params.goal.id)
        .toArray();
      const qRes = reconcileOpenQuestionsForDay({
        goalId: params.goal.id,
        date: params.date,
        entries: evaluation.entries,
        existingQuestions,
      });
      if (qRes.toUpsert.length > 0) {
        await db.openQuestions.bulkPut(qRes.toUpsert);
      }

      // Skip pending re-rates tied to removed or downgraded entries (< 4)
      const activeBankedIds = new Set(
        evaluation.entries.filter((e) => e.effectiveRating >= 4).map((e) => e.id)
      );
      const dayReRates = await db.reRates
        .where('goalId')
        .equals(params.goal.id)
        .filter((r) => r.createdDate === params.date && r.status === 'due')
        .toArray();
      const toSkip = dayReRates
        .filter((r) => !activeBankedIds.has(r.entryId))
        .map((r) => ({ ...r, status: 'skipped' as const, doneDate: today }));
      if (toSkip.length > 0) {
        await db.reRates.bulkPut(toSkip);
      }
    }
  );

  const advice = await generateCareerDayAdvice(updatedDay, params.goal);
  updatedDay = { ...updatedDay, advice };
  const progression = await syncProgression({ today });

  return { goalDay: updatedDay, previousResult, progression };
}

/**
 * Records a user's answer to a due Re-rate check without modifying any past GoalDay or XP.
 */
export async function answerReRateCheck(params: {
  reRateId: string;
  answer: ReRateAnswer;
  today?: string;
}): Promise<{ updated: ReRateRecord; openedQuestion: OpenQuestion | null }> {
  const today = params.today ?? getLocalToday();
  let updated!: ReRateRecord;
  let openedQuestion: OpenQuestion | null = null;

  await db.transaction('rw', [db.reRates, db.openQuestions], async () => {
    const record = await db.reRates.get(params.reRateId);
    if (!record) {
      throw new Error('Re-rate check not found.');
    }
    const existingQuestions = await db.openQuestions
      .where('goalId')
      .equals(record.goalId)
      .toArray();

    const res = applyReRateAnswer({
      record,
      answer: params.answer,
      today,
      existingQuestions,
    });
    updated = res.updatedReRate;
    openedQuestion = res.openQuestionToUpsert;

    await db.reRates.put(updated);
    if (openedQuestion) {
      await db.openQuestions.put(openedQuestion);
    }
  });

  return { updated, openedQuestion };
}

/**
 * Logs a standalone Job-Hunt action to `pipelineLogs` (works without logging a study day).
 */
export async function logPipelineAction(params: {
  date?: string;
  type: PipelineActionType;
  count?: number;
}): Promise<PipelineLog> {
  const date = params.date ?? getLocalToday();
  const count = Math.max(1, Math.floor(params.count ?? 1));
  const record: PipelineLog = {
    id: crypto.randomUUID(),
    date,
    type: params.type,
    count,
  };
  await db.pipelineLogs.put(record);
  return record;
}

/**
 * Adds a new unique skill tag (case-insensitive) to a goal up to APP_CONFIG.defaults.maxSkillTags (12).
 */
export async function addGoalSkillTag(
  goalId: string,
  rawSkillTag: string
): Promise<{ added: boolean; skillTags: string[]; error?: string }> {
  const trimmed = rawSkillTag.trim();
  if (!trimmed) {
    return { added: false, skillTags: [], error: 'Enter a skill name.' };
  }
  const goal = await db.goals.get(goalId);
  if (!goal) {
    return { added: false, skillTags: [], error: 'Goal not found.' };
  }
  if (goal.skillTags.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
    return { added: false, skillTags: goal.skillTags, error: 'That skill already exists.' };
  }
  if (goal.skillTags.length >= APP_CONFIG.defaults.maxSkillTags) {
    return {
      added: false,
      skillTags: goal.skillTags,
      error: `You can have at most ${APP_CONFIG.defaults.maxSkillTags} skills.`,
    };
  }
  const next = [...goal.skillTags, trimmed];
  await db.goals.update(goalId, { skillTags: next });
  return { added: true, skillTags: next };
}
