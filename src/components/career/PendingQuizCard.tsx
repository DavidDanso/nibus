import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, RefreshCw, Sparkles } from 'lucide-react';
import { Card } from '../ui/Card';
import { StatusChip } from '../ui/StatusChip';
import { isQuizApiConfigured } from '../../api/quiz-client';
import { requestQuizQuestionsForSession } from '../../db/quiz-actions';
import { formatDateWithYear } from '../../domain/dates';
import type { GoalDay, QuizSession } from '../../domain/types';
import { useOnlineStatus } from '../../utils/offline';

export interface PendingQuizCardProps {
  day: GoalDay;
  session?: QuizSession | null;
  connected: boolean;
  onResume: () => void;
  compact?: boolean;
}

export function PendingQuizCard({
  day,
  session,
  connected,
  onResume,
  compact = false,
}: PendingQuizCardProps) {
  const isOnline = useOnlineStatus();
  const prevOnlineRef = useRef(isOnline);
  const [retrying, setRetrying] = useState(false);
  const [retryMsg, setRetryMsg] = useState<string | null>(null);
  const apiConfigured = isQuizApiConfigured();
  const hasQuestions = Boolean(session && session.questions.length > 0);
  const answeredCount = session
    ? Object.values(session.answers).filter((a) => a.dontKnow || a.answer.trim().length > 0).length
    : 0;
  const topicCount = day.entries?.length ?? 0;

  // Automatic background retry ONLY when browser transitions offline -> online
  useEffect(() => {
    const transitionedOnline = !prevOnlineRef.current && isOnline;
    prevOnlineRef.current = isOnline;
    if (!transitionedOnline || !connected || !apiConfigured || !session || hasQuestions) return;
    if (session.status !== 'unavailable' && session.status !== 'failed') return;
    let cancelled = false;
    void requestQuizQuestionsForSession(session.id).then((res) => {
      if (!cancelled && !res.ok && res.error) {
        setRetryMsg(res.error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOnline, connected, apiConfigured, session, hasQuestions]);

  const handleManualRetry = async () => {
    if (!session) {
      onResume();
      return;
    }
    setRetrying(true);
    setRetryMsg(null);
    try {
      const res = await requestQuizQuestionsForSession(session.id);
      if (res.ok) {
        onResume();
      } else {
        setRetryMsg(res.error ?? 'Still unable to reach the AI check right now.');
      }
    } finally {
      setRetrying(false);
    }
  };

  return (
    <Card
      data-testid="pending-quiz-card"
      className={compact ? 'space-y-3' : 'space-y-4'}
      style={{
        borderColor: 'color-mix(in srgb, var(--amber-solid) 40%, var(--border-subtle))',
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <Clock
            className="h-4 w-4 shrink-0 mt-0.5"
            style={{ color: 'var(--amber-text)' }}
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-sm font-semibold">
              AI check pending · {formatDateWithYear(day.date)}
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {hasQuestions
                ? `${answeredCount} of ${session!.questions.length} questions answered. Finish before local midnight to unlock today's final grade.`
                : `${topicCount} ${topicCount === 1 ? 'topic' : 'topics'} sealed. Complete the AI check before local midnight, or today falls back to your self-grade capped at 74.`}
            </p>
          </div>
        </div>
        <StatusChip variant="amber">Pending</StatusChip>
      </div>

      {(!connected || !isOnline || retryMsg || session?.lastError) && (
        <p className="text-xs" style={{ color: 'var(--amber-text)' }} data-testid="pending-quiz-note">
          {!connected
            ? 'AI quiz is not connected yet. Connect your token in Settings to run the check.'
            : !isOnline
              ? 'You are offline. The AI check will retry automatically when you reconnect.'
              : retryMsg || session?.lastError}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {connected && apiConfigured ? (
          <>
            <button
              type="button"
              data-testid="resume-ai-quiz-btn"
              onClick={onResume}
              className="btn-ink btn-primary-sheen btn-tactile inline-flex min-h-[44px] items-center gap-1.5 px-4 py-2 text-xs font-semibold"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Resume AI check
            </button>
            {!hasQuestions && (
              <button
                type="button"
                data-testid="retry-ai-quiz-btn"
                disabled={retrying || !isOnline}
                onClick={() => void handleManualRetry()}
                className="btn-tactile inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-control)] border px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {retrying ? 'Retrying…' : 'Retry'}
              </button>
            )}
          </>
        ) : (
          <Link
            to="/settings"
            data-testid="pending-quiz-settings-link"
            className="btn-ink inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-control)] px-4 py-2 text-xs font-semibold"
          >
            Connect AI quiz in Settings
          </Link>
        )}
      </div>
    </Card>
  );
}
