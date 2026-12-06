import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Coffee, Lock, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { APP_CONFIG } from '../../config/app-config';
import { db } from '../../db/database';
import {
  clearCareerDraft,
  logRestDay,
  rememberCareerDefaults,
  saveCareerDay,
  saveCareerDraft,
} from '../../db/career-actions';
import type { ProgressionSyncResult } from '../../db/progression-actions';
import {
  canEditCareerDate,
  getRestTokenStatus,
  getYesterdayCommittedTask,
} from '../../domain/career';
import {
  addDays,
  formatDateWithYear,
  isLateEntryDate,
} from '../../domain/dates';
import { useToday } from '../../hooks/useToday';
import {
  JOB_SEARCH_TAG,
  OFF_TARGET_TAG,
  SCORING_CONFIG,
  evaluateCareerDay,
  isValidProofUrl,
} from '../../domain/scoring';
import type {
  ActivityMode,
  ArtifactType,
  CareerActivity,
  CareerDraft,
  Goal,
  GoalDay,
  PipelineActions,
} from '../../domain/types';

interface CareerLogModalProps {
  open: boolean;
  date: string;
  goal: Goal;
  onClose: () => void;
  onSaved: (result: {
    goalDay: GoalDay;
    justCompletedGoal: boolean;
    progression?: ProgressionSyncResult;
  }) => void;
}

const ARTIFACT_OPTIONS: Array<{ value: ArtifactType; label: string }> = [
  { value: 'repo_commit', label: 'Repo commit' },
  { value: 'deployed_resource', label: 'Deployed resource' },
  { value: 'lab_completed', label: 'Lab completed' },
  { value: 'written_document', label: 'Written document' },
  { value: 'screenshot', label: 'Screenshot' },
  { value: 'application_sent', label: 'Application sent' },
];

const EMPTY_PIPELINE: PipelineActions = {
  applications: 0,
  cvUpdate: false,
  githubPublish: false,
  outreach: 0,
  interviewPrep: false,
  contentPost: false,
};

function createActivityRow(skillTag: string, mode: ActivityMode): CareerActivity {
  return {
    id: crypto.randomUUID(),
    skillTag,
    mode,
    minutes: 60,
    description: '',
  };
}

export function CareerLogModal({
  open,
  date: initialDate,
  goal,
  onClose,
  onSaved,
}: CareerLogModalProps) {
  const settings = useLiveQuery(() => db.settings.get('default'));
  const allGoalDays = useLiveQuery(() => db.goalDays.toArray());

  const today = useToday();
  const minDate = addDays(today, -APP_CONFIG.lateEntryWindows.careerDays);

  const [selectedDate, setSelectedDate] = useState(initialDate);
  const existingSelectedGoalDay = useMemo(
    () => (allGoalDays ?? []).find((d) => d.date === selectedDate),
    [allGoalDays, selectedDate]
  );
  const isSelectedDateLocked = Boolean(existingSelectedGoalDay);
  const [hydrated, setHydrated] = useState(false);
  const [draftStatus, setDraftStatus] = useState<'none' | 'restored' | 'saved'>('none');

  const [activities, setActivities] = useState<CareerActivity[]>([]);
  const [pipelineActions, setPipelineActions] = useState<PipelineActions>({ ...EMPTY_PIPELINE });
  const [committedTaskDone, setCommittedTaskDone] = useState<'yes' | 'partly' | 'no' | null>(null);
  const [proofLinksText, setProofLinksText] = useState('');
  const [proofNote, setProofNote] = useState('');
  const [artifactTypes, setArtifactTypes] = useState<ArtifactType[]>([]);
  const [tomorrowTask, setTomorrowTask] = useState('');

  const [lastUsedSkill, setLastUsedSkill] = useState<string>(goal.skillTags[0] ?? JOB_SEARCH_TAG);
  const [lastUsedMode, setLastUsedMode] = useState<ActivityMode>('build');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activitySkillRefs = useRef<Array<HTMLSelectElement | null>>([]);
  const draftTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedDate(initialDate);
      setError(null);
    }
  }, [open, initialDate]);

  // Hydrate form for selectedDate: Draft -> Existing GoalDay -> Fresh row with remembered defaults
  useEffect(() => {
    if (!open) {
      setHydrated(false);
      return;
    }

    let cancelled = false;
    setHydrated(false);

    const loadForDate = async () => {
      const [draft, existingDay, currentSettings] = await Promise.all([
        db.careerDrafts.get(selectedDate),
        db.goalDays.get(selectedDate),
        db.settings.get('default'),
      ]);

      if (cancelled) return;

      const defaultSkill =
        currentSettings?.lastCareerSkillTag &&
        (goal.skillTags.includes(currentSettings.lastCareerSkillTag) ||
          currentSettings.lastCareerSkillTag === JOB_SEARCH_TAG)
          ? currentSettings.lastCareerSkillTag
          : goal.skillTags[0] ?? JOB_SEARCH_TAG;
      const defaultMode: ActivityMode = currentSettings?.lastCareerMode ?? 'build';

      setLastUsedSkill(defaultSkill);
      setLastUsedMode(defaultMode);

      if (draft && draft.goalId === goal.id) {
        setActivities(
          draft.activities.length > 0
            ? draft.activities
            : [createActivityRow(defaultSkill, defaultMode)]
        );
        setPipelineActions(draft.pipelineActions);
        setCommittedTaskDone(draft.committedTaskDone);
        setProofLinksText(draft.proofLinksText);
        setProofNote(draft.proofNote);
        setArtifactTypes(draft.artifactTypes);
        setTomorrowTask(draft.tomorrowTask);
        setDraftStatus('restored');
      } else if (existingDay && existingDay.goalId === goal.id && existingDay.result !== 'rest') {
        setActivities(
          existingDay.activities.length > 0
            ? existingDay.activities
            : [createActivityRow(defaultSkill, defaultMode)]
        );
        setPipelineActions({ ...existingDay.pipelineActions });
        setCommittedTaskDone(existingDay.committedTaskDone);
        setProofLinksText(existingDay.proofLinks.join('\n'));
        setProofNote(existingDay.proofNote);
        setArtifactTypes([...existingDay.artifactTypes]);
        setTomorrowTask(existingDay.tomorrowTask);
        setDraftStatus('none');
      } else {
        setActivities([createActivityRow(defaultSkill, defaultMode)]);
        setPipelineActions({ ...EMPTY_PIPELINE });
        setCommittedTaskDone(null);
        setProofLinksText('');
        setProofNote('');
        setArtifactTypes([]);
        setTomorrowTask('');
        setDraftStatus('none');
      }

      setHydrated(true);
    };

    void loadForDate();
    return () => {
      cancelled = true;
    };
  }, [open, selectedDate, goal.id, goal.skillTags]);

  // Autosave draft to IndexedDB whenever form fields change
  useEffect(() => {
    if (!open || !hydrated) return;

    const draft: CareerDraft = {
      date: selectedDate,
      goalId: goal.id,
      activities,
      pipelineActions,
      committedTaskDone,
      proofLinksText,
      proofNote,
      artifactTypes,
      tomorrowTask,
      updatedAt: new Date().toISOString(),
    };

    if (draftTimerRef.current) {
      window.clearTimeout(draftTimerRef.current);
    }
    draftTimerRef.current = window.setTimeout(() => {
      void saveCareerDraft(draft).then(() => setDraftStatus('saved'));
    }, 250);

    return () => {
      if (draftTimerRef.current) {
        window.clearTimeout(draftTimerRef.current);
      }
    };
  }, [
    open,
    hydrated,
    selectedDate,
    goal.id,
    activities,
    pipelineActions,
    committedTaskDone,
    proofLinksText,
    proofNote,
    artifactTypes,
    tomorrowTask,
  ]);

  const yesterdayTask = useMemo(
    () => getYesterdayCommittedTask(allGoalDays ?? [], selectedDate),
    [allGoalDays, selectedDate]
  );

  const restStatus = useMemo(
    () =>
      getRestTokenStatus(
        allGoalDays ?? [],
        selectedDate,
        settings?.restTokensPerWeek ?? APP_CONFIG.defaults.restTokensPerWeek
      ),
    [allGoalDays, selectedDate, settings?.restTokensPerWeek]
  );

  const parsedLinks = useMemo(
    () =>
      proofLinksText
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    [proofLinksText]
  );

  const liveEvaluation = useMemo(
    () =>
      evaluateCareerDay({
        activities,
        pipelineActions,
        committedTaskDone: yesterdayTask ? committedTaskDone : null,
        proofLinks: parsedLinks,
        proofNote,
        artifactTypes,
        dailyTargetHours: goal.dailyTargetHours,
        goalSkillTags: goal.skillTags,
      }),
    [
      activities,
      pipelineActions,
      yesterdayTask,
      committedTaskDone,
      parsedLinks,
      proofNote,
      artifactTypes,
      goal.dailyTargetHours,
      goal.skillTags,
    ]
  );

  const skillOptions = useMemo(
    () => [...goal.skillTags, JOB_SEARCH_TAG, OFF_TARGET_TAG],
    [goal.skillTags]
  );

  const addActivityRow = (focusNew: boolean = true) => {
    const nextIdx = activities.length;
    setActivities((prev) => [...prev, createActivityRow(lastUsedSkill, lastUsedMode)]);
    if (focusNew) {
      window.setTimeout(() => {
        activitySkillRefs.current[nextIdx]?.focus();
      }, 15);
    }
  };

  const updateActivity = (
    id: string,
    patch: Partial<Pick<CareerActivity, 'skillTag' | 'mode' | 'minutes' | 'description'>>
  ) => {
    setActivities((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
    if (patch.skillTag && patch.skillTag !== OFF_TARGET_TAG) {
      setLastUsedSkill(patch.skillTag);
      void rememberCareerDefaults(patch.skillTag, patch.mode ?? lastUsedMode);
    } else if (patch.mode) {
      setLastUsedMode(patch.mode);
      void rememberCareerDefaults(lastUsedSkill, patch.mode);
    }
  };

  const removeActivity = (id: string) => {
    setActivities((prev) =>
      prev.length > 1
        ? prev.filter((row) => row.id !== id)
        : [createActivityRow(lastUsedSkill, lastUsedMode)]
    );
  };

  const toggleArtifact = (artifact: ArtifactType) => {
    setArtifactTypes((prev) =>
      prev.includes(artifact)
        ? prev.filter((a) => a !== artifact)
        : [...prev, artifact]
    );
  };

  const handleDiscardDraft = async () => {
    await clearCareerDraft(selectedDate);
    setActivities([createActivityRow(lastUsedSkill, lastUsedMode)]);
    setPipelineActions({ ...EMPTY_PIPELINE });
    setCommittedTaskDone(null);
    setProofLinksText('');
    setProofNote('');
    setArtifactTypes([]);
    setTomorrowTask('');
    setDraftStatus('none');
  };

  const handleUseRestToken = async () => {
    if (!restStatus.canUseRest) return;
    setError(null);
    if (isSelectedDateLocked) {
      setError('This career day is closed and locked. Choose an open date to log.');
      return;
    }
    if (!canEditCareerDate(selectedDate, today)) {
      setError(`Career logs can only be recorded for today or the past ${APP_CONFIG.lateEntryWindows.careerDays} days.`);
      return;
    }
    setSaving(true);
    try {
      const restDay = await logRestDay({
        date: selectedDate,
        goal,
        committedTaskText: yesterdayTask,
      });
      onSaved({ goalDay: restDay, justCompletedGoal: false });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error && err.message ? err.message : 'Could not save rest day.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSelectedDateLocked) {
      setError('This career day is closed and locked. Choose an open date to log.');
      return;
    }

    if (!canEditCareerDate(selectedDate, today)) {
      setError(
        `Career logs can only be recorded for today or the past ${APP_CONFIG.lateEntryWindows.careerDays} days.`
      );
      return;
    }

    if (draftTimerRef.current) {
      window.clearTimeout(draftTimerRef.current);
    }

    setSaving(true);
    try {
      const res = await saveCareerDay({
        date: selectedDate,
        goal,
        activities,
        pipelineActions,
        committedTaskText: yesterdayTask,
        committedTaskDone: yesterdayTask ? committedTaskDone : null,
        proofLinks: parsedLinks,
        proofNote,
        artifactTypes,
        tomorrowTask,
      });
      onSaved(res);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not save career log. Your draft is still preserved.'
      );
    } finally {
      setSaving(false);
    }
  };

  const isLate = isLateEntryDate(selectedDate, today);
  const validUrlCount = parsedLinks.filter(isValidProofUrl).length;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Log career day"
      subtitle={`${goal.jobTitle} · Target ${goal.dailyTargetHours}h/day`}
      maxWidthClass="max-w-[740px]"
    >
      <form onSubmit={handleSubmit} className="space-y-5 max-h-[78vh] overflow-y-auto pr-1">
        {/* Sticky Live Score Preview & Date Row */}
        <div
          className="sticky top-0 z-10 rounded-lg border p-3.5 space-y-2.5"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Live preview
              </span>
              <span
                className="font-mono-num text-lg font-semibold"
                style={{
                  color:
                    liveEvaluation.result === 'green'
                      ? 'var(--emerald-text)'
                      : 'var(--crimson-text)',
                }}
              >
                {liveEvaluation.score} / 100
              </span>
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor:
                    liveEvaluation.result === 'green'
                      ? 'var(--emerald-soft)'
                      : 'var(--crimson-soft)',
                  color:
                    liveEvaluation.result === 'green'
                      ? 'var(--emerald-text)'
                      : 'var(--crimson-text)',
                }}
              >
                {liveEvaluation.result === 'green'
                  ? `Green (${SCORING_CONFIG.greenThreshold}+)`
                  : `Red (<${SCORING_CONFIG.greenThreshold})`}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {draftStatus !== 'none' && (
                <span
                  className="inline-flex items-center gap-1 text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Check className="h-3 w-3" style={{ color: 'var(--emerald-text)' }} aria-hidden="true" />
                  {draftStatus === 'restored' ? 'Draft restored' : 'Draft saved'}
                </span>
              )}
              <input
                id="career-log-date"
                aria-label="Career log date"
                type="date"
                min={minDate}
                max={today}
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="font-mono-num rounded-md border px-2 py-1 text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-strong)',
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num" style={{ color: 'var(--text-secondary)' }}>
            <span>
              Exec {liveEvaluation.breakdown.execution}/{SCORING_CONFIG.pillarMax.execution}
            </span>
            <span>
              Depth {liveEvaluation.breakdown.skillDepth}/{SCORING_CONFIG.pillarMax.skillDepth}
            </span>
            <span>
              Pipeline {liveEvaluation.breakdown.pipeline}/{SCORING_CONFIG.pillarMax.pipeline}
            </span>
            <span>
              Specificity {liveEvaluation.breakdown.specificity}/{SCORING_CONFIG.pillarMax.specificity}
            </span>
          </div>

          {isLate && (
            <p className="text-[11px]" style={{ color: 'var(--amber-text)' }}>
              Logging for {formatDateWithYear(selectedDate)} — marked as late entry (7-day window).
            </p>
          )}
        </div>

        {/* 1. Activities */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">1. Activities</h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Build (1.0×), Practice (0.9×), Study (0.5×). Press Enter in Minutes or Description to add another row.
              </p>
            </div>
            <button
              type="button"
              onClick={() => addActivityRow(true)}
              className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add row
            </button>
          </div>

          <div className="space-y-2.5">
            {activities.map((row, idx) => (
              <div
                key={row.id}
                className="rounded-lg border p-3 space-y-2.5"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-5">
                    <label htmlFor={`act-skill-${row.id}`} className="block text-[11px] font-medium mb-1">
                      Skill tag
                    </label>
                    <select
                      ref={(el) => {
                        activitySkillRefs.current[idx] = el;
                      }}
                      id={`act-skill-${row.id}`}
                      value={row.skillTag}
                      onChange={(e) => updateActivity(row.id, { skillTag: e.target.value })}
                      className="w-full rounded-md border px-2.5 py-1.5 text-xs"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-strong)',
                      }}
                    >
                      {skillOptions.map((tag) => (
                        <option key={tag} value={tag}>
                          {tag}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-4">
                    <label htmlFor={`act-mode-${row.id}`} className="block text-[11px] font-medium mb-1">
                      Mode
                    </label>
                    <select
                      id={`act-mode-${row.id}`}
                      value={row.mode}
                      onChange={(e) =>
                        updateActivity(row.id, { mode: e.target.value as ActivityMode })
                      }
                      className="w-full rounded-md border px-2.5 py-1.5 text-xs"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-strong)',
                      }}
                    >
                      <option value="build">Build (shipping/coding)</option>
                      <option value="practice">Practice (labs/exams)</option>
                      <option value="study">Study (reading/videos)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor={`act-min-${row.id}`} className="block text-[11px] font-medium mb-1">
                      Minutes
                    </label>
                    <input
                      id={`act-min-${row.id}`}
                      type="number"
                      min="0"
                      max="720"
                      step="5"
                      value={row.minutes}
                      onChange={(e) =>
                        updateActivity(row.id, { minutes: Number(e.target.value) })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addActivityRow(true);
                        }
                      }}
                      className="font-mono-num w-full rounded-md border px-2.5 py-1.5 text-xs"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-strong)',
                      }}
                    />
                  </div>

                  <div className="sm:col-span-1 flex items-end justify-end">
                    <button
                      type="button"
                      aria-label={`Remove activity ${idx + 1}`}
                      onClick={() => removeActivity(row.id)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor={`act-desc-${row.id}`} className="block text-[11px] font-medium mb-1">
                    What exactly did you do? (Name tools &amp; concrete outcome)
                  </label>
                  <input
                    id={`act-desc-${row.id}`}
                    type="text"
                    value={row.description}
                    onChange={(e) => updateActivity(row.id, { description: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addActivityRow(true);
                      }
                    }}
                    placeholder="e.g. Configured Terraform VPC with 2 public/private subnets and deployed staging ECS task cleanly"
                    className="w-full rounded-md border px-2.5 py-1.5 text-xs"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-strong)',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Hiring Pipeline Actions */}
        <section className="space-y-2.5">
          <div>
            <h2 className="text-sm font-semibold">2. Hiring pipeline actions</h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Capped at {SCORING_CONFIG.pipeline.cap} points total.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div
              className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div>
                <label htmlFor="pipe-apps" className="font-medium">
                  Job applications sent
                </label>
                <span className="font-mono-num ml-1.5" style={{ color: 'var(--text-muted)' }}>
                  +{SCORING_CONFIG.pipeline.points.application} each
                </span>
              </div>
              <input
                id="pipe-apps"
                type="number"
                min="0"
                max="50"
                value={pipelineActions.applications}
                onChange={(e) =>
                  setPipelineActions((p) => ({
                    ...p,
                    applications: Math.max(0, Number(e.target.value)),
                  }))
                }
                className="font-mono-num w-16 rounded-md border px-2 py-1 text-center text-xs"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                }}
              />
            </div>

            <div
              className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div>
                <label htmlFor="pipe-outreach" className="font-medium">
                  Networking / outreach
                </label>
                <span className="font-mono-num ml-1.5" style={{ color: 'var(--text-muted)' }}>
                  +{SCORING_CONFIG.pipeline.points.outreach} each
                </span>
              </div>
              <input
                id="pipe-outreach"
                type="number"
                min="0"
                max="50"
                value={pipelineActions.outreach}
                onChange={(e) =>
                  setPipelineActions((p) => ({
                    ...p,
                    outreach: Math.max(0, Number(e.target.value)),
                  }))
                }
                className="font-mono-num w-16 rounded-md border px-2 py-1 text-center text-xs"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              {
                key: 'cvUpdate' as const,
                label: 'Tailored CV / LinkedIn',
                pts: SCORING_CONFIG.pipeline.points.cvUpdate,
              },
              {
                key: 'githubPublish' as const,
                label: 'GitHub / portfolio publish',
                pts: SCORING_CONFIG.pipeline.points.githubPublish,
              },
              {
                key: 'interviewPrep' as const,
                label: 'Interview prep / mock',
                pts: SCORING_CONFIG.pipeline.points.interviewPrep,
              },
              {
                key: 'contentPost' as const,
                label: 'Public content post',
                pts: SCORING_CONFIG.pipeline.points.contentPost,
              },
            ].map((item) => {
              const checked = pipelineActions[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={checked}
                  onClick={() =>
                    setPipelineActions((p) => ({ ...p, [item.key]: !p[item.key] }))
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: checked ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                    borderColor: checked ? 'var(--accent-solid)' : 'var(--border-subtle)',
                    color: checked ? 'var(--accent-text)' : 'var(--text-primary)',
                  }}
                >
                  <span>{item.label}</span>
                  <span className="font-mono-num opacity-75">+{item.pts}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. Yesterday's Committed Task (shown ONLY if one existed) */}
        {yesterdayTask && (
          <section
            className="rounded-lg border p-3.5 space-y-2.5"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div>
              <h2 className="text-sm font-semibold">3. Yesterday&apos;s committed task</h2>
              <p className="mt-1 text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                &ldquo;{yesterdayTask}&rdquo;
              </p>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Committed task status">
              {(
                [
                  { value: 'yes', label: 'Yes (+12)' },
                  { value: 'partly', label: 'Partly (+6)' },
                  { value: 'no', label: 'No (0)' },
                ] as const
              ).map((opt) => {
                const selected = committedTaskDone === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setCommittedTaskDone(opt.value)}
                    className="rounded-lg border px-3 py-1.5 text-xs font-medium"
                    style={{
                      backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      borderColor: selected ? 'var(--accent-solid)' : 'var(--border-subtle)',
                      color: selected ? 'var(--accent-text)' : 'var(--text-primary)',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 4. Proof of Work */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold">
            {yesterdayTask ? '4' : '3'}. Proof of work
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-baseline justify-between mb-1">
                <label htmlFor="proof-links" className="text-xs font-medium">
                  Proof URL(s)
                </label>
                <span className="font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {validUrlCount > 0 ? `${validUrlCount} valid URL (+6)` : 'https://… (+6)'}
                </span>
              </div>
              <textarea
                id="proof-links"
                rows={2}
                value={proofLinksText}
                onChange={(e) => setProofLinksText(e.target.value)}
                placeholder="https://github.com/you/repo/commit/..."
                className="font-mono-num w-full rounded-lg border px-2.5 py-1.5 text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-strong)',
                }}
              />
            </div>

            <div>
              <label htmlFor="proof-note" className="block text-xs font-medium mb-1">
                Proof note (optional)
              </label>
              <textarea
                id="proof-note"
                rows={2}
                value={proofNote}
                onChange={(e) => setProofNote(e.target.value)}
                placeholder="Short evidence summary if no link is available (+3)"
                className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-strong)',
                }}
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium mb-1.5">
              Artifact types (selecting any with proof guarantees Output ≥ 8)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {ARTIFACT_OPTIONS.map((opt) => {
                const selected = artifactTypes.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleArtifact(opt.value)}
                    className="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors"
                    style={{
                      backgroundColor: selected ? 'var(--emerald-soft)' : 'var(--bg-canvas)',
                      borderColor: selected ? 'var(--emerald-solid)' : 'var(--border-subtle)',
                      color: selected ? 'var(--emerald-text)' : 'var(--text-secondary)',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 5. Tomorrow's One Big Task */}
        <section className="space-y-1.5">
          <label htmlFor="tomorrow-task" className="block text-sm font-semibold">
            {yesterdayTask ? '5' : '4'}. Tomorrow&apos;s one big task
          </label>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            One concrete sentence. Appears on your Dashboard tomorrow and unlocks Output points.
          </p>
          <input
            id="tomorrow-task"
            type="text"
            value={tomorrowTask}
            onChange={(e) => setTomorrowTask(e.target.value)}
            placeholder="e.g. Deploy Terraform RDS module and document architecture in GitHub README"
            className="w-full rounded-lg border px-3 py-2 text-sm"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-strong)',
            }}
          />
        </section>

        {isSelectedDateLocked && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-secondary)',
            }}
          >
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {formatDateWithYear(selectedDate)} is already closed and locked. Closed career days cannot be edited — select an open date above.
            </span>
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs font-medium" style={{ color: 'var(--crimson-text)' }}>
            {error}
          </p>
        )}

        {/* Footer Actions: Rest Token, Discard Draft, Cancel, Save */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!restStatus.canUseRest || saving || isSelectedDateLocked}
              onClick={() => void handleUseRestToken()}
              title={
                restStatus.isStrictMode
                  ? 'Strict mode enabled (0 rest tokens per week)'
                  : restStatus.canUseRest
                    ? `Use 1 rest token (${restStatus.remaining} left this week)`
                    : 'No rest tokens remaining this week'
              }
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium disabled:opacity-45 disabled:cursor-not-allowed"
              style={{
                backgroundColor: 'var(--amber-soft)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--amber-text)',
              }}
            >
              <Coffee className="h-3.5 w-3.5" aria-hidden="true" />
              {restStatus.isStrictMode
                ? 'Rest off (strict)'
                : `Use rest token (${restStatus.remaining}/${restStatus.quota})`}
            </button>

            {draftStatus !== 'none' && (
              <button
                type="button"
                onClick={() => void handleDiscardDraft()}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset draft
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border px-3.5 py-2 text-sm font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving || isSelectedDateLocked}
              className="rounded-lg px-4 py-2 text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-60 disabled:cursor-not-allowed"
              style={{
                backgroundColor: 'var(--accent-solid)',
                color: 'var(--accent-solid-fg)',
              }}
            >
              {saving ? 'Closing…' : 'Save & reveal score'}
            </button>
          </div>
        </div>
        <p className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Drafts auto-save as you work. Submitting closes and locks this career day permanently.</span>
        </p>
      </form>
    </Dialog>
  );
}
