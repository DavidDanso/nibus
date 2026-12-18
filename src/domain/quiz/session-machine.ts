import { APP_CONFIG } from '../../config/app-config';
import type {
  QuizAnswerEntry,
  QuizDisputeRecord,
  QuizQuestion,
  QuizQuestionGrade,
  QuizSession,
  QuizSessionStatus,
  QuizUsageSummary,
} from '../types';

/**
 * Pure state machine reducer for the in-modal AI Quiz stage.
 * Zero React or Dexie imports.
 */

export interface QuizMachineState {
  status: QuizSessionStatus;
  sessionId: string | null;
  questions: QuizQuestion[];
  currentIndex: number;
  answers: Record<string, QuizAnswerEntry>;
  grades: QuizQuestionGrade[];
  topicSummaries: Record<string, string>;
  overallNote: string | null;
  disputes: QuizDisputeRecord[];
  generationAttempts: number;
  error: string | null;
  errorRetryable: boolean;
  model: string | null;
  promptVersion: string | null;
  usage: QuizUsageSummary | null;
  submittedAt: string | null;
  gradedAt: string | null;
}

export function createInitialQuizMachineState(): QuizMachineState {
  return {
    status: 'idle',
    sessionId: null,
    questions: [],
    currentIndex: 0,
    answers: {},
    grades: [],
    topicSummaries: {},
    overallNote: null,
    disputes: [],
    generationAttempts: 0,
    error: null,
    errorRetryable: true,
    model: null,
    promptVersion: null,
    usage: null,
    submittedAt: null,
    gradedAt: null,
  };
}

export type QuizMachineAction =
  | { type: 'HYDRATE'; session: QuizSession }
  | { type: 'START_GENERATE'; sessionId: string }
  | {
      type: 'GENERATE_SUCCESS';
      questions: QuizQuestion[];
      model: string;
      promptVersion: string;
      usage?: QuizUsageSummary | null;
    }
  | { type: 'GENERATE_FAILURE'; error: string; retryable: boolean }
  | { type: 'MARK_UNAVAILABLE'; error: string }
  | { type: 'SET_ANSWER'; questionId: string; answer: string; nowIso: string }
  | { type: 'TOGGLE_DONT_KNOW'; questionId: string; nowIso: string }
  | { type: 'GO_NEXT' }
  | { type: 'GO_PREV' }
  | { type: 'GO_TO_INDEX'; index: number }
  | { type: 'START_SUBMIT'; nowIso: string }
  | { type: 'START_GRADING' }
  | {
      type: 'GRADE_SUCCESS';
      grades: QuizQuestionGrade[];
      topicSummaries: Record<string, string>;
      overallNote: string;
      model: string;
      promptVersion: string;
      usage?: QuizUsageSummary | null;
      gradedAt: string;
    }
  | { type: 'GRADE_FAILURE'; error: string; retryable: boolean }
  | { type: 'DISPUTE_QUESTION'; questionId: string; nowIso: string; reason?: string }
  | { type: 'RESET' };

function isEditableStatus(status: QuizSessionStatus): boolean {
  return status === 'ready' || status === 'answering';
}

export function quizSessionReducer(
  state: QuizMachineState,
  action: QuizMachineAction
): QuizMachineState {
  const cfg = APP_CONFIG.aiQuiz;

  switch (action.type) {
    case 'RESET':
      return createInitialQuizMachineState();

    case 'HYDRATE': {
      const s = action.session;
      const firstUnanswered = s.questions.findIndex((q) => {
        const ans = s.answers[q.id];
        return !ans || (!ans.dontKnow && ans.answer.trim().length === 0);
      });
      const currentIndex =
        s.questions.length === 0
          ? 0
          : firstUnanswered >= 0
            ? firstUnanswered
            : s.questions.length - 1;

      return {
        status: s.status,
        sessionId: s.id,
        questions: s.questions,
        currentIndex,
        answers: { ...s.answers },
        grades: [...s.grades],
        topicSummaries: { ...s.topicSummaries },
        overallNote: s.overallNote ?? null,
        disputes: [...s.disputes],
        generationAttempts: s.generationAttempts,
        error: s.lastError ?? null,
        errorRetryable: s.generationAttempts < cfg.maxGenerationAttemptsPerDay,
        model: s.model ?? null,
        promptVersion: s.promptVersion ?? null,
        usage: s.usage ?? null,
        submittedAt: s.submittedAt ?? null,
        gradedAt: s.gradedAt ?? null,
      };
    }

    case 'START_GENERATE': {
      // Never regenerate once questions already exist or attempt budget exhausted
      if (state.questions.length > 0) {
        return {
          ...state,
          status: state.submittedAt ? state.status : 'answering',
          error: null,
        };
      }
      if (state.generationAttempts >= cfg.maxGenerationAttemptsPerDay) {
        return {
          ...state,
          status: 'unavailable',
          error: 'Daily question generation retry limit reached.',
          errorRetryable: false,
        };
      }
      return {
        ...state,
        sessionId: action.sessionId,
        status: 'generating',
        generationAttempts: state.generationAttempts + 1,
        error: null,
        errorRetryable: true,
      };
    }

    case 'GENERATE_SUCCESS':
      return {
        ...state,
        status: 'ready',
        questions: action.questions,
        currentIndex: 0,
        model: action.model,
        promptVersion: action.promptVersion,
        usage: action.usage ?? state.usage,
        error: null,
        errorRetryable: false,
      };

    case 'GENERATE_FAILURE': {
      const canRetry =
        action.retryable && state.generationAttempts < cfg.maxGenerationAttemptsPerDay;
      return {
        ...state,
        status: canRetry ? 'failed' : 'unavailable',
        error: action.error,
        errorRetryable: canRetry,
      };
    }

    case 'MARK_UNAVAILABLE':
      return {
        ...state,
        status: 'unavailable',
        error: action.error,
        errorRetryable: state.generationAttempts < cfg.maxGenerationAttemptsPerDay,
      };

    case 'SET_ANSWER': {
      if (!isEditableStatus(state.status)) return state;
      const clampedAnswer = action.answer.slice(0, cfg.maxAnswerInputChars);
      return {
        ...state,
        status: 'answering',
        answers: {
          ...state.answers,
          [action.questionId]: {
            questionId: action.questionId,
            answer: clampedAnswer,
            dontKnow: false,
            updatedAt: action.nowIso,
          },
        },
        error: null,
      };
    }

    case 'TOGGLE_DONT_KNOW': {
      if (!isEditableStatus(state.status)) return state;
      const existing = state.answers[action.questionId];
      const nextDontKnow = !(existing?.dontKnow ?? false);
      return {
        ...state,
        status: 'answering',
        answers: {
          ...state.answers,
          [action.questionId]: {
            questionId: action.questionId,
            answer: nextDontKnow ? '' : existing?.answer ?? '',
            dontKnow: nextDontKnow,
            updatedAt: action.nowIso,
          },
        },
        error: null,
      };
    }

    case 'GO_NEXT': {
      if (state.questions.length === 0) return state;
      const nextIdx = Math.min(state.questions.length - 1, state.currentIndex + 1);
      return {
        ...state,
        status: state.status === 'ready' ? 'answering' : state.status,
        currentIndex: nextIdx,
      };
    }

    case 'GO_PREV': {
      if (state.questions.length === 0) return state;
      return {
        ...state,
        currentIndex: Math.max(0, state.currentIndex - 1),
      };
    }

    case 'GO_TO_INDEX': {
      if (state.questions.length === 0) return state;
      const clamped = Math.max(0, Math.min(state.questions.length - 1, action.index));
      return {
        ...state,
        status: state.status === 'ready' ? 'answering' : state.status,
        currentIndex: clamped,
      };
    }

    case 'START_SUBMIT': {
      if (!isEditableStatus(state.status) && state.status !== 'failed') return state;
      if (state.questions.length === 0) return state;
      return {
        ...state,
        status: 'submitting',
        submittedAt: state.submittedAt ?? action.nowIso,
        error: null,
      };
    }

    case 'START_GRADING':
      return {
        ...state,
        status: 'grading',
        error: null,
      };

    case 'GRADE_SUCCESS':
      return {
        ...state,
        status: 'done',
        grades: action.grades,
        topicSummaries: action.topicSummaries,
        overallNote: action.overallNote,
        model: action.model,
        promptVersion: action.promptVersion,
        usage: action.usage ?? state.usage,
        gradedAt: action.gradedAt,
        error: null,
        errorRetryable: false,
      };

    case 'GRADE_FAILURE':
      return {
        ...state,
        status: 'failed',
        error: action.error,
        errorRetryable: action.retryable,
      };

    case 'DISPUTE_QUESTION': {
      if (state.status !== 'done') return state;
      if (state.disputes.length >= cfg.maxDisputesPerDay) return state;
      if (state.disputes.some((d) => d.questionId === action.questionId)) return state;
      if (!state.questions.some((q) => q.id === action.questionId)) return state;
      return {
        ...state,
        disputes: [
          ...state.disputes,
          {
            questionId: action.questionId,
            reason: action.reason,
            disputedAt: action.nowIso,
          },
        ],
      };
    }

    default:
      return state;
  }
}
