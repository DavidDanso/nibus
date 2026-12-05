import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, ensureDatabaseSeeded } from './db/database';
import { syncEndedPeriodAdvice } from './db/advice-actions';
import { syncProgression } from './db/progression-actions';
import { formatMoney } from './domain/currencies';
import { computeDayTotals } from './domain/money';
import type { MilestoneMomentId } from './domain/types';
import { useTheme } from './hooks/useTheme';
import { useShortcuts } from './hooks/useShortcuts';
import { TodayProvider, useToday } from './hooks/useToday';
import { useStoragePersistence } from './hooks/useStoragePersistence';
import { playSubtleSound } from './hooks/useSound';
import { MILESTONE_LABELS, triggerMilestoneConfetti } from './utils/celebration';
import { AppShell } from './components/layout/AppShell';
import { ShortcutsModal } from './components/layout/ShortcutsModal';
import { QuickAddModal, type QuickAddMode } from './components/money/QuickAddModal';
import { CloseDayModal } from './components/money/CloseDayModal';
import { CareerLogModal } from './components/career/CareerLogModal';
import { ErrorBoundary, StorageUnavailableScreen } from './components/ui/ErrorBoundary';
import { PageSkeleton } from './components/ui/Skeleton';

const OnboardingPage = lazy(() => import('./pages/OnboardingPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const MoneyPage = lazy(() => import('./pages/MoneyPage'));
const CareerPage = lazy(() => import('./pages/CareerPage'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Dashboard | Nimbus',
  '/money': 'Money | Nimbus',
  '/career': 'Career | Nimbus',
  '/history': 'History | Nimbus',
  '/settings': 'Settings | Nimbus',
  '/onboarding': 'Setup | Nimbus',
};

function NimbusRoutes() {
  const location = useLocation();
  const navigate = useNavigate();
  const today = useToday();

  const [seeded, setSeeded] = useState(false);
  const [storageBlocked, setStorageBlocked] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [milestoneBanner, setMilestoneBanner] = useState<{
    title: string;
    subtitle: string;
  } | null>(null);

  const [quickAddState, setQuickAddState] = useState<{
    open: boolean;
    mode: QuickAddMode;
    date?: string;
  }>({ open: false, mode: 'expense' });

  const [closeDayState, setCloseDayState] = useState<{
    open: boolean;
    date: string;
  }>({ open: false, date: today });

  const [careerLogState, setCareerLogState] = useState<{
    open: boolean;
    date: string;
  }>({ open: false, date: today });

  const [lastSavedCareerDay, setLastSavedCareerDay] = useState<{
    date: string;
    timestamp: number;
    isGreen: boolean;
  } | null>(null);

  const [completionModalOpen, setCompletionModalOpen] = useState(false);

  useEffect(() => {
    void ensureDatabaseSeeded()
      .then(() => setSeeded(true))
      .catch(() => setStorageBlocked(true));
  }, []);

  const settings = useLiveQuery(
    () => (seeded ? db.settings.get('default') : undefined),
    [seeded],
    undefined
  );
  const activeGoal = useLiveQuery(
    () => (seeded ? db.goals.where('status').equals('active').first() : undefined),
    [seeded],
    undefined
  );

  useTheme(settings?.theme ?? 'system');

  const isOnboarded = Boolean(settings?.onboardingCompleted);
  const soundEnabled = Boolean(settings?.sound);

  // Request persistent storage automatically once onboarding is completed
  useStoragePersistence(isOnboarded);

  useEffect(() => {
    document.title = ROUTE_TITLES[location.pathname] ?? 'Nimbus';
  }, [location.pathname]);

  const celebrateMilestones = useCallback(
    (milestones: readonly MilestoneMomentId[]) => {
      if (milestones.length === 0) return;
      const primary = milestones[0];
      triggerMilestoneConfetti();
      playSubtleSound(soundEnabled, 'milestone');
      setMilestoneBanner(MILESTONE_LABELS[primary]);
    },
    [soundEnabled]
  );

  // Sync ended-period advice and progression on app open and on midnight rollover
  useEffect(() => {
    if (!seeded || !isOnboarded) return;
    void (async () => {
      await syncEndedPeriodAdvice(today);
      const prog = await syncProgression({ today });
      if (prog.newMilestones.length > 0) {
        celebrateMilestones(prog.newMilestones);
      }
    })();
  }, [seeded, isOnboarded, today, celebrateMilestones]);

  const showToast = useCallback((msg: string) => {
    setStatusBanner(msg);
  }, []);

  const openQuickExpense = useCallback((date?: string) => {
    setQuickAddState({ open: true, mode: 'expense', date });
  }, []);

  const openQuickIncome = useCallback((date?: string) => {
    setQuickAddState({ open: true, mode: 'income', date });
  }, []);

  const openCloseDay = useCallback(
    (date?: string) => {
      setCloseDayState({ open: true, date: date ?? today });
    },
    [today]
  );

  const openCareerLog = useCallback(
    (date?: string) => {
      if (!activeGoal) {
        navigate('/career');
        showToast('Your current goal is complete. Set your next goal on the Career page.');
        return;
      }
      setCareerLogState({ open: true, date: date ?? today });
    },
    [activeGoal, navigate, showToast, today]
  );

  const shortcutHandlers = useMemo(
    () => ({
      onNewExpense: () => openQuickExpense(),
      onNewIncome: () => openQuickIncome(),
      onCloseDay: () => openCloseDay(),
      onLogCareer: () => openCareerLog(),
      onGoCareer: () => {
        setStatusBanner(null);
        navigate('/career');
      },
      onGoHistory: () => {
        setStatusBanner(null);
        navigate('/history');
      },
      onToggleHelp: () => setShortcutsOpen((open) => !open),
    }),
    [navigate, openCareerLog, openCloseDay, openQuickExpense, openQuickIncome]
  );

  useShortcuts(shortcutHandlers, isOnboarded);

  if (storageBlocked) {
    return <StorageUnavailableScreen />;
  }

  if (!seeded || !settings) {
    return (
      <div className="mx-auto max-w-[1160px] px-4 py-10">
        <PageSkeleton />
      </div>
    );
  }

  if (!settings.onboardingCompleted) {
    return (
      <Suspense
        fallback={
          <div className="mx-auto max-w-[640px] px-4 py-12">
            <PageSkeleton />
          </div>
        }
      >
        <Routes>
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route path="*" element={<Navigate to="/onboarding" replace />} />
        </Routes>
      </Suspense>
    );
  }

  return (
    <>
      <AppShell
        onOpenShortcuts={() => setShortcutsOpen(true)}
        statusBanner={statusBanner}
        onDismissBanner={() => setStatusBanner(null)}
        milestoneBanner={milestoneBanner}
        onDismissMilestone={() => setMilestoneBanner(null)}
      >
        <Suspense fallback={<PageSkeleton />}>
          <Routes>
            <Route
              path="/"
              element={
                <DashboardPage
                  onNewExpense={() => openQuickExpense()}
                  onNewIncome={() => openQuickIncome()}
                  onCloseDay={(date) => openCloseDay(date)}
                  onLogCareer={(date) => openCareerLog(date)}
                  onToast={showToast}
                />
              }
            />
            <Route
              path="/money"
              element={
                <MoneyPage
                  onNewExpense={(date) => openQuickExpense(date)}
                  onNewIncome={(date) => openQuickIncome(date)}
                  onCloseDay={(date) => openCloseDay(date)}
                />
              }
            />
            <Route
              path="/career"
              element={
                <CareerPage
                  onOpenLog={(date) => openCareerLog(date)}
                  lastSavedDay={lastSavedCareerDay}
                  completionModalOpen={completionModalOpen}
                  onOpenCompletionModal={() => setCompletionModalOpen(true)}
                  onCloseCompletionModal={() => setCompletionModalOpen(false)}
                  onToast={showToast}
                />
              }
            />
            <Route
              path="/history"
              element={
                <HistoryPage
                  onNewExpense={(date) => openQuickExpense(date)}
                  onNewIncome={(date) => openQuickIncome(date)}
                  onCloseDay={(date) => openCloseDay(date)}
                  onLogCareer={(date) => openCareerLog(date)}
                />
              }
            />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/onboarding" element={<Navigate to="/" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </AppShell>

      <QuickAddModal
        open={quickAddState.open}
        mode={quickAddState.mode}
        targetDate={quickAddState.date}
        onClose={() => setQuickAddState((s) => ({ ...s, open: false }))}
        onSaved={(msg) => {
          playSubtleSound(soundEnabled, 'save');
          showToast(msg);
        }}
      />

      <CloseDayModal
        open={closeDayState.open}
        date={closeDayState.date}
        onClose={() => setCloseDayState((s) => ({ ...s, open: false }))}
        onClosed={(closedDay, walletCheck, progression) => {
          if (progression.newMilestones.length > 0) {
            celebrateMilestones(progression.newMilestones);
          } else {
            playSubtleSound(soundEnabled, 'save');
          }

          const totals = computeDayTotals(closedDay);
          if (closedDay.isNoSpend) {
            showToast(`Closed ${closedDay.date} as a no-spend day.`);
            return;
          }
          const resultStr = `${totals.net >= 0 ? '+' : ''}${formatMoney(totals.net, closedDay.currency)}`;
          if (walletCheck?.status === 'shortfall') {
            showToast(
              `Closed ${closedDay.date} (${resultStr}). Logged ${formatMoney(walletCheck.unknownExpenseAmount, closedDay.currency)} as Unknown so your balance reconciles.`
            );
          } else if (walletCheck?.status === 'surplus') {
            showToast(
              `Closed ${closedDay.date} (${resultStr}). Reconciled ${formatMoney(walletCheck.unrecordedIncomeAmount, closedDay.currency)} surplus.`
            );
          } else {
            showToast(`Closed ${closedDay.date} · Day Result ${resultStr}.`);
          }
        }}
      />

      {activeGoal && (
        <CareerLogModal
          open={careerLogState.open}
          date={careerLogState.date}
          goal={activeGoal}
          onClose={() => setCareerLogState((s) => ({ ...s, open: false }))}
          onSaved={({ goalDay, justCompletedGoal, progression }) => {
            setLastSavedCareerDay({
              date: goalDay.date,
              timestamp: Date.now(),
              isGreen: goalDay.result === 'green',
            });
            if (location.pathname !== '/history') {
              navigate('/career');
            }

            const newMilestones = progression?.newMilestones ?? [];
            if (newMilestones.length > 0) {
              celebrateMilestones(newMilestones);
            } else if (goalDay.result === 'green') {
              playSubtleSound(soundEnabled, 'green');
            } else {
              playSubtleSound(soundEnabled, 'save');
            }

            if (justCompletedGoal) {
              setCompletionModalOpen(true);
              showToast(`Goal complete! You reached ${activeGoal.greensNeeded} emerald days.`);
            } else if (goalDay.result === 'rest') {
              showToast(`Logged rest day for ${goalDay.date}. Your career streak remains intact.`);
            } else {
              showToast(
                `Saved ${goalDay.date}: ${goalDay.score}/100 (${goalDay.result === 'green' ? 'Emerald day' : 'Crimson day'}).`
              );
            }
          }}
        />
      )}

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <TodayProvider>
        <MotionConfig reducedMotion="user">
          <BrowserRouter>
            <NimbusRoutes />
          </BrowserRouter>
        </MotionConfig>
      </TodayProvider>
    </ErrorBoundary>
  );
}

export default App;
