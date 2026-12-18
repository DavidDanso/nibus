import { useMemo, useState } from 'react';
import {
  BookmarkCheck,
  Check,
  Copy,
  HelpCircle,
  RefreshCw,
} from 'lucide-react';
import { Card } from '../ui/Card';
import { StatusChip } from '../ui/StatusChip';
import { SkillIconBadge } from './SkillIconBadge';
import { answerReRateCheck } from '../../db/career-actions';
import { formatDateWithYear } from '../../domain/dates';
import {
  computeBankedTopics,
  computeCalibrationStats,
  getOpenQuestionAgeDays,
  isOpenQuestionStuck,
} from '../../domain/learning';
import { buildGetUnstuckPrompt } from '../../domain/scoring-v2';
import type { GoalDay, OpenQuestion, ReRateAnswer, ReRateRecord } from '../../domain/types';

interface LearningPanelProps {
  goalId: string;
  today: string;
  goalDays: readonly GoalDay[];
  openQuestions: readonly OpenQuestion[];
  reRates: readonly ReRateRecord[];
  onToast: (message: string) => void;
}

type LearningTab = 'open' | 'banked' | 'rerate';

export function LearningPanel({
  goalId,
  today,
  goalDays,
  openQuestions,
  reRates,
  onToast,
}: LearningPanelProps) {
  const [tab, setTab] = useState<LearningTab>('open');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyReRateId, setBusyReRateId] = useState<string | null>(null);

  const activeOpenQuestions = useMemo(
    () =>
      openQuestions
        .filter((q) => q.goalId === goalId && q.status === 'open')
        .sort((a, b) => (a.createdDate < b.createdDate ? -1 : 1)),
    [openQuestions, goalId]
  );

  const bankedTopics = useMemo(
    () => computeBankedTopics(goalDays, reRates, goalId),
    [goalDays, reRates, goalId]
  );

  const dueReRates = useMemo(
    () =>
      reRates
        .filter((r) => r.goalId === goalId && r.status === 'due' && r.dueDate <= today)
        .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1)),
    [reRates, goalId, today]
  );

  const calibration = useMemo(
    () =>
      computeCalibrationStats(
        reRates.filter((r) => r.goalId === goalId),
        goalDays.filter((d) => d.goalId === goalId)
      ),
    [reRates, goalDays, goalId]
  );

  const handleCopyUnstuck = async (q: OpenQuestion) => {
    const prompt = buildGetUnstuckPrompt(q.topic, q.text);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(prompt);
      } else {
        const ta = document.createElement('textarea');
        ta.value = prompt;
        ta.setAttribute('readonly', 'true');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedId(q.id);
      onToast(`Copied "Get unstuck" prompt for ${q.topic} to clipboard.`);
      window.setTimeout(() => setCopiedId((prev) => (prev === q.id ? null : prev)), 2500);
    } catch {
      onToast('Could not access clipboard — check browser clipboard permissions.');
    }
  };

  const handleAnswerReRate = async (record: ReRateRecord, answer: ReRateAnswer) => {
    setBusyReRateId(record.id);
    try {
      await answerReRateCheck({ reRateId: record.id, answer, today });
      if (answer === 'yes') {
        onToast(`"${record.topic}" stayed banked.`);
      } else if (answer === 'mostly') {
        onToast(`"${record.topic}" marked Shaky — review it soon.`);
      } else {
        onToast(`Removed "${record.topic}" from Banked and added an Open question.`);
      }
    } finally {
      setBusyReRateId(null);
    }
  };

  const tabs: Array<{ id: LearningTab; label: string; count: number; icon: typeof HelpCircle }> = [
    { id: 'open', label: 'Open questions', count: activeOpenQuestions.length, icon: HelpCircle },
    { id: 'banked', label: 'Banked', count: bankedTopics.length, icon: BookmarkCheck },
    { id: 'rerate', label: 'Re-rate due', count: dueReRates.length, icon: RefreshCw },
  ];

  return (
    <Card data-testid="career-learning-panel" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Learning memory</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Open questions resolve when you rate the topic 3+; banked topics get 3-day and 10-day recall checks.
          </p>
        </div>

        <div
          className="flex max-w-full overflow-x-auto overscroll-x-contain rounded-[var(--radius-control)] border p-1 self-start"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-subtle)',
          }}
          role="tablist"
          aria-label="Learning memory tabs"
        >
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`learning-tab-${t.id}`}
                onClick={() => setTab(t.id)}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors"
                style={{
                  backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  boxShadow: active ? 'var(--shadow-card)' : 'none',
                }}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t.label}</span>
                <span className="font-mono-num text-[11px] opacity-80">({t.count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: OPEN QUESTIONS */}
      {tab === 'open' && (
        <div className="space-y-2.5" role="tabpanel" aria-label="Open questions">
          {activeOpenQuestions.length === 0 ? (
            <p className="text-xs py-4 text-center" style={{ color: 'var(--text-muted)' }}>
              No open questions right now. Any topic rated 1 or 2 adds one here automatically.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {activeOpenQuestions.map((q) => {
                const ageDays = getOpenQuestionAgeDays(q, today);
                const stuck = isOpenQuestionStuck(q, today);
                const isCopied = copiedId === q.id;
                return (
                  <li
                    key={q.id}
                    data-testid="open-question-item"
                    className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 rounded-[var(--radius-control)] border p-3.5"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: stuck
                        ? 'color-mix(in srgb, var(--amber-solid) 45%, var(--border-subtle))'
                        : 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <SkillIconBadge skillTag={q.skillTag} size="sm" />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold">{q.topic}</span>
                          <StatusChip variant="neutral">{q.skillTag}</StatusChip>
                          {stuck && <StatusChip variant="amber">Stuck · {ageDays}d</StatusChip>}
                        </div>
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                          {q.text}
                        </p>
                        <div className="font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Opened {formatDateWithYear(q.createdDate)} ({ageDays === 0 ? 'today' : `${ageDays}d ago`})
                        </div>
                      </div>
                    </div>

                    {stuck && (
                      <button
                        type="button"
                        data-testid="get-unstuck-btn"
                        onClick={() => void handleCopyUnstuck(q)}
                        className="btn-tactile inline-flex shrink-0 min-h-[40px] items-center gap-1.5 rounded-[var(--radius-control)] border px-3 py-1.5 text-xs font-semibold"
                        style={{
                          backgroundColor: isCopied ? 'var(--emerald-soft)' : 'var(--bg-surface)',
                          borderColor: isCopied ? 'var(--emerald-solid)' : 'var(--border-strong)',
                          color: isCopied ? 'var(--emerald-text)' : 'var(--text-primary)',
                        }}
                      >
                        {isCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Prompt copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            Get unstuck
                          </>
                        )}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* TAB 2: BANKED TOPICS */}
      {tab === 'banked' && (
        <div className="space-y-2.5" role="tabpanel" aria-label="Banked topics">
          {bankedTopics.length === 0 ? (
            <p className="text-xs py-4 text-center" style={{ color: 'var(--text-muted)' }}>
              Topics with an effective rating of 4 or 5 appear here once saved.
            </p>
          ) : (
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {bankedTopics.map((item) => (
                <li
                  key={item.topicKey}
                  data-testid="banked-topic-item"
                  className="flex items-start justify-between gap-2.5 rounded-[var(--radius-control)] border p-3"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <SkillIconBadge skillTag={item.skillTag} size="sm" />
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-semibold truncate">{item.topic}</div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {item.skillTag} · Rated {item.effectiveRating}/5 on {formatDateWithYear(item.lastBankedDate)}
                      </div>
                      {item.nextReRateDate && (
                        <div className="font-mono-num text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          Next check: {formatDateWithYear(item.nextReRateDate)}
                        </div>
                      )}
                    </div>
                  </div>
                  <StatusChip variant={item.status === 'shaky' ? 'amber' : 'emerald'}>
                    {item.status === 'shaky' ? 'Shaky' : 'Banked'}
                  </StatusChip>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* TAB 3: RE-RATE DUE + CALIBRATION */}
      {tab === 'rerate' && (
        <div className="space-y-4" role="tabpanel" aria-label="Re-rate due">
          {dueReRates.length === 0 ? (
            <p className="text-xs py-3 text-center" style={{ color: 'var(--text-muted)' }}>
              No recall checks due today. Banked topics are checked 3 and 10 days after saving.
            </p>
          ) : (
            <ul className="space-y-3">
              {dueReRates.map((record) => {
                const busy = busyReRateId === record.id;
                const dayPhrase =
                  record.intervalDays === 3
                    ? 'Three days ago'
                    : `${record.intervalDays} days ago`;
                return (
                  <li
                    key={record.id}
                    data-testid={`rerate-item-${record.id}`}
                    className="rounded-[var(--radius-control)] border p-3.5 space-y-3"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusChip variant="brand">{record.skillTag}</StatusChip>
                        <span className="font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Due {formatDateWithYear(record.dueDate)}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-medium">
                        {dayPhrase} you rated <strong>{record.topic}</strong> a {record.originalRating}. Can you still explain it?
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        data-testid="panel-rerate-yes"
                        onClick={() => void handleAnswerReRate(record, 'yes')}
                        className="btn-tactile min-h-[44px] rounded-[var(--radius-control)] border px-3 py-2 text-xs font-semibold disabled:opacity-50"
                        style={{
                          backgroundColor: 'var(--emerald-soft)',
                          borderColor: 'var(--emerald-solid)',
                          color: 'var(--emerald-text)',
                        }}
                      >
                        Yes (without notes)
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        data-testid="panel-rerate-mostly"
                        onClick={() => void handleAnswerReRate(record, 'mostly')}
                        className="btn-tactile min-h-[44px] rounded-[var(--radius-control)] border px-3 py-2 text-xs font-semibold disabled:opacity-50"
                        style={{
                          backgroundColor: 'var(--amber-soft)',
                          borderColor: 'var(--amber-solid)',
                          color: 'var(--amber-text)',
                        }}
                      >
                        Mostly (need a nudge)
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        data-testid="panel-rerate-no"
                        onClick={() => void handleAnswerReRate(record, 'no')}
                        className="btn-tactile min-h-[44px] rounded-[var(--radius-control)] border px-3 py-2 text-xs font-semibold disabled:opacity-50"
                        style={{
                          backgroundColor: 'var(--crimson-soft)',
                          borderColor: 'var(--crimson-solid)',
                          color: 'var(--crimson-text)',
                        }}
                      >
                        No
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Calibration summary (last 10 completed recall checks) */}
          <div
            data-testid="calibration-summary"
            className="rounded-[var(--radius-control)] border p-3.5 space-y-1"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold">Self-rating calibration</span>
              <span className="font-mono-num font-semibold" style={{ color: calibration.isOverconfident ? 'var(--amber-text)' : 'var(--text-secondary)' }}>
                {calibration.averageGap !== null
                  ? `Avg gap: ${calibration.averageGap.toFixed(1)} (${calibration.checkedCount} checks)`
                  : 'No completed checks yet'}
              </span>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {calibration.summarySentence}
            </p>
          </div>
        </div>
      )}
    </Card>
  );
}
