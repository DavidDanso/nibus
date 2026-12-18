import { useState } from 'react';
import { AlertCircle, Flag, Sparkles } from 'lucide-react';
import { StatusChip } from '../ui/StatusChip';
import { APP_CONFIG } from '../../config/app-config';
import type { GoalDay, QuizSession } from '../../domain/types';

export interface QuizBreakdownSectionProps {
  day: GoalDay;
  quizSession?: QuizSession | null;
  onDisputeQuestion?: (questionId: string) => Promise<void> | void;
  compact?: boolean;
}

export function QuizBreakdownSection({
  day,
  quizSession,
  onDisputeQuestion,
  compact = false,
}: QuizBreakdownSectionProps) {
  const [disputingId, setDisputingId] = useState<string | null>(null);
  const weights = day.weights ?? {
    self: APP_CONFIG.aiQuiz.weights.self,
    quiz: APP_CONFIG.aiQuiz.weights.quiz,
  };
  const selfGrade = day.selfGrade ?? day.learningGrade ?? day.score;
  const quizPercent = day.quizPercent ?? null;
  const perTopic = day.perTopic ?? [];
  const disputes = quizSession?.disputes ?? [];
  const disputedIds = new Set(disputes.map((d) => d.questionId));
  const disputesRemaining = Math.max(0, APP_CONFIG.aiQuiz.maxDisputesPerDay - disputes.length);
  const gradeByQid = new Map((quizSession?.grades ?? []).map((g) => [g.questionId, g]));

  const isUnavailable =
    day.aiStatus === 'unavailable' || day.aiStatus === 'incomplete';

  const handleDispute = async (questionId: string) => {
    if (!onDisputeQuestion || disputingId) return;
    setDisputingId(questionId);
    try {
      await onDisputeQuestion(questionId);
    } finally {
      setDisputingId(null);
    }
  };

  return (
    <div className="space-y-3.5" data-testid="ai-quiz-breakdown">
      {/* Blend summary line */}
      <div
        className="reveal-pillar-card rounded-[var(--radius-control)] border p-3.5 space-y-2"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
        data-testid="ai-quiz-blend-summary"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <Sparkles
              className="h-3.5 w-3.5 shrink-0"
              style={{ color: 'var(--accent-text)' }}
              aria-hidden="true"
            />
            <span>
              {quizPercent !== null
                ? `Self grade ${selfGrade}, AI check ${quizPercent}%`
                : day.aiStatus === 'incomplete'
                  ? 'AI check not completed'
                  : 'AI check unavailable'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {quizPercent !== null ? (
              <StatusChip variant="brand" className="font-mono-num">
                {weights.self}% self · {weights.quiz}% AI
              </StatusChip>
            ) : (
              <StatusChip variant="amber">
                Capped at {APP_CONFIG.aiQuiz.unavailableCapScore}
              </StatusChip>
            )}
            {day.model && (
              <span
                className="font-mono-num text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                {day.model}
              </span>
            )}
          </div>
        </div>

        {isUnavailable && (
          <div
            data-testid="ai-quiz-unavailable-note"
            className="flex items-start gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-xs"
            style={{
              backgroundColor: 'var(--amber-soft)',
              borderColor: 'color-mix(in srgb, var(--amber-solid) 35%, transparent)',
              color: 'var(--amber-text)',
            }}
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {day.aiNote ||
                (day.aiStatus === 'incomplete'
                  ? 'AI check not completed'
                  : 'AI check unavailable')}{' '}
              — fell back to self grade ({selfGrade}) capped at{' '}
              {APP_CONFIG.aiQuiz.unavailableCapScore}.
            </span>
          </div>
        )}

        {/* Per-topic AI percentages (existing progress bar style) */}
        {perTopic.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1" data-testid="ai-quiz-topic-bars">
            {perTopic.map((topic) => {
              const pct = topic.topicPercent ?? 0;
              const barColor =
                topic.topicPercent === null
                  ? 'var(--text-muted)'
                  : topic.banked
                    ? 'var(--emerald-solid)'
                    : topic.heldByGate
                      ? 'var(--crimson-solid)'
                      : 'var(--amber-solid)';
              return (
                <div
                  key={topic.topicKey}
                  className="rounded-[var(--radius-control)] border p-2.5 space-y-1.5"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold break-words min-w-0 flex-1">
                      {topic.topic}
                    </span>
                    <span className="font-mono-num font-semibold shrink-0">
                      {topic.topicPercent !== null ? `${topic.topicPercent}%` : '—'}
                    </span>
                  </div>
                  <div
                    className="h-1.5 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--track-inactive)' }}
                  >
                    <div
                      className="reveal-pillar-bar h-full rounded-full"
                      style={{
                        width: `${Math.min(100, Math.max(0, pct))}%`,
                        transformOrigin: 'left center',
                        backgroundColor: barColor,
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                    <span style={{ color: 'var(--text-muted)' }}>
                      Self {topic.selfRating}/5 · {topic.countedQuestions} graded
                      {topic.disputedQuestions > 0 ? ` · ${topic.disputedQuestions} disputed` : ''}
                    </span>
                    {topic.banked ? (
                      <span style={{ color: 'var(--emerald-text)' }} className="font-medium">
                        Banked
                      </span>
                    ) : topic.heldByGate ? (
                      <span style={{ color: 'var(--crimson-text)' }} className="font-medium">
                        Held (&lt;{APP_CONFIG.aiQuiz.topicGateMinPercent}%)
                      </span>
                    ) : null}
                  </div>
                  {topic.summary && !compact && (
                    <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {topic.summary}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* AI Overall Note */}
      {day.aiNote && !isUnavailable && (
        <div
          data-testid="ai-quiz-overall-note"
          className="reveal-missed-points rounded-[var(--radius-control)] border p-3.5 space-y-1"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--accent-text)' }}>
            AI check note
          </div>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-primary)' }}>
            {day.aiNote}
          </p>
        </div>
      )}

      {/* Per-Question Rows */}
      {quizSession && quizSession.questions.length > 0 && (
        <div
          data-testid="ai-quiz-questions-list"
          className="rounded-[var(--radius-control)] border overflow-hidden"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2.5 text-xs"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <span className="font-semibold">
              AI check questions ({quizSession.questions.length})
            </span>
            {onDisputeQuestion && (
              <span className="font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Disputes left today: {disputesRemaining}/{APP_CONFIG.aiQuiz.maxDisputesPerDay}
              </span>
            )}
          </div>

          <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {quizSession.questions.map((q, idx) => {
              const grade = gradeByQid.get(q.id);
              const ans = quizSession.answers[q.id];
              const isDisputed = disputedIds.has(q.id);
              const score = grade?.score ?? null;
              const scoreVariant =
                isDisputed
                  ? 'neutral'
                  : score === null
                    ? 'neutral'
                    : score >= 2
                      ? 'emerald'
                      : score === 1
                        ? 'amber'
                        : 'rose';

              return (
                <li
                  key={q.id}
                  data-testid="ai-quiz-question-row"
                  data-question-id={q.id}
                  data-disputed={isDisputed ? 'true' : 'false'}
                  className="p-3.5 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Q{idx + 1}
                        </span>
                        <StatusChip variant="neutral">{q.topic}</StatusChip>
                        {isDisputed && (
                          <StatusChip variant="amber" data-testid={`disputed-badge-${q.id}`}>
                            Disputed · excluded
                          </StatusChip>
                        )}
                      </div>
                      <p className="font-semibold break-words" style={{ color: 'var(--text-primary)' }}>
                        {q.text}
                      </p>
                    </div>
                    {score !== null && (
                      <StatusChip variant={scoreVariant} className="font-mono-num shrink-0">
                        {isDisputed ? 'Excluded' : `${score} / 3`}
                      </StatusChip>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div
                      className="rounded-[var(--radius-control)] border p-2.5 space-y-1"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                        Your answer
                      </div>
                      <p className="leading-relaxed break-words" style={{ color: 'var(--text-primary)' }}>
                        {ans?.dontKnow
                          ? 'Marked as "I don\'t know".'
                          : ans?.answer?.trim()
                            ? ans.answer
                            : 'No answer entered.'}
                      </p>
                    </div>

                    <div
                      className="rounded-[var(--radius-control)] border p-2.5 space-y-1"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                        Model answer
                      </div>
                      <p className="leading-relaxed break-words" style={{ color: 'var(--text-secondary)' }}>
                        {q.modelAnswer}
                      </p>
                    </div>
                  </div>

                  {grade && (
                    <div className="space-y-1 pt-0.5">
                      <p className="leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                        <span className="font-semibold">Feedback: </span>
                        {grade.feedback}
                      </p>
                      {grade.improveHint && (
                        <p className="leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                          <span className="font-semibold">Improve: </span>
                          {grade.improveHint}
                        </p>
                      )}
                    </div>
                  )}

                  {onDisputeQuestion && !isDisputed && grade && (
                    <div className="pt-1 flex items-center justify-between gap-2">
                      {grade.disputeLikely ? (
                        <span className="text-[11px]" style={{ color: 'var(--amber-text)' }}>
                          Alternative valid reasoning noted — you may dispute if needed.
                        </span>
                      ) : (
                        <span />
                      )}
                      <button
                        type="button"
                        data-testid={`dispute-question-${q.id}`}
                        disabled={disputesRemaining <= 0 || disputingId !== null}
                        onClick={() => void handleDispute(q.id)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-control)] border px-2.5 py-1 text-[11px] font-medium disabled:opacity-40"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-strong)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <Flag className="h-3 w-3" aria-hidden="true" />
                        {disputingId === q.id ? 'Updating…' : 'Dispute this question'}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
