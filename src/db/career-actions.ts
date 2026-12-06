import { db } from './database';
import { generateCareerDayAdvice } from './advice-actions';
import { syncProgression, type ProgressionSyncResult } from './progression-actions';
import { getLocalToday } from '../domain/dates';
import { isCareerLateEntry } from '../domain/day-status';
import { evaluateCareerDay } from '../domain/scoring';
import type {
  ActivityMode,
  ArtifactType,
  CareerActivity,
  CareerDraft,
  Goal,
  GoalDay,
  PipelineActions,
} from '../domain/types';

export const CAREER_DAY_LOCKED_ERROR =
  'This career day is closed and locked. Closed days cannot be modified.';

export async function saveCareerDraft(draft: CareerDraft): Promise<void> {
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
}): Promise<{
  goalDay: GoalDay;
  justCompletedGoal: boolean;
  progression: ProgressionSyncResult;
}> {
  const now = new Date();
  const today = getLocalToday(now);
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
}): Promise<GoalDay> {
  const now = new Date();
  const today = getLocalToday(now);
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
