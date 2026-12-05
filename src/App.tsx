import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { formatMoney } from './domain/currencies';
import { getLocalToday } from './domain/dates';
import { computeDayTotals } from './domain/money';
import { useTheme } from './hooks/useTheme';
import { useShortcuts } from './hooks/useShortcuts';
import { AppShell } from './components/layout/AppShell';
import { ShortcutsModal } from './components/layout/ShortcutsModal';
import { QuickAddModal, type QuickAddMode } from './components/money/QuickAddModal';
import { CloseDayModal } from './components/money/CloseDayModal';
import { CareerLogModal } from './components/career/CareerLogModal';
import { OnboardingPage } from './pages/OnboardingPage';
import { DashboardPage } from './pages/DashboardPage';
import { MoneyPage } from './pages/MoneyPage';
import { CareerPage } from './pages/CareerPage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';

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
  const [seeded, setSeeded] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [quickAddState, setQuickAddState] = useState<{
    open: boolean;
    mode: QuickAddMode;
    date?: string;
  }>({ open: false, mode: 'expense' });

  const [closeDayState, setCloseDayState] = useState<{
    open: boolean;
    date: string;
  }>({ open: false, date: getLocalToday() });

  const [careerLogState, setCareerLogState] = useState<{
    open: boolean;
    date: string;
  }>({ open: false, date: getLocalToday() });

  const [lastSavedCareerDay, setLastSavedCareerDay] = useState<{
    date: string;
    timestamp: number;
    isGreen: boolean;
  } | null>(null);

  const [completionModalOpen, setCompletionModalOpen] = useState(false);

  useEffect(() => {
    void ensureDatabaseSeeded().then(() => setSeeded(true));
  }, []);

  const settings = useLiveQuery(() => db.settings.get('default'), [], undefined);
  const activeGoal = useLiveQuery(
    () => db.goals.where('status').equals('active').first(),
    [],
    undefined
  );

  useTheme(settings?.theme ?? 'system');

  useEffect(() => {
    document.title = ROUTE_TITLES[location.pathname] ?? 'Nimbus';
  }, [location.pathname]);

  const showToast = useCallback((msg: string) => {
    setStatusBanner(msg);
  }, []);

  const openQuickExpense = useCallback((date?: string) => {
    setQuickAddState({ open: true, mode: 'expense', date });
  }, []);

  const openQuickIncome = useCallback((date?: string) => {
    setQuickAddState({ open: true, mode: 'income', date });
  }, []);

  const openCloseDay = useCallback((date?: string) => {
    setCloseDayState({ open: true, date: date ?? getLocalToday() });
  }, []);

  const openCareerLog = useCallback(
    (date?: string) => {
      if (!activeGoal) {
        navigate('/career');
        showToast('Your current goal is complete. Set your next goal on the Career page.');
        return;
      }
      setCareerLogState({ open: true, date: date ?? getLocalToday() });
    },
    [activeGoal, navigate, showToast]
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

  const isOnboarded = Boolean(settings?.onboardingCompleted);
  useShortcuts(shortcutHandlers, isOnboarded);

  useEffect(() => {
    if (!seeded || !isOnboarded) return;
    void syncEndedPeriodAdvice(getLocalToday());
  }, [seeded, isOnboarded]);

  if (!seeded || !settings) {
    return (
      <div
        className="min-h-screen flex items-center justify-center text-sm"
        style={{ color: 'var(--text-muted)' }}
      >
        Loading Nimbus…
      </div>
    );
  }

  if (!settings.onboardingCompleted) {
    return (
      <Routes>
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="*" element={<Navigate to="/onboarding" replace />} />
      </Routes>
    );
  }

  return (
    <>
      <AppShell
        onOpenShortcuts={() => setShortcutsOpen(true)}
        statusBanner={statusBanner}
        onDismissBanner={() => setStatusBanner(null)}
      >
        <Routes>
          <Route
            path="/"
            element={
              <DashboardPage
                onNewExpense={() => openQuickExpense()}
                onNewIncome={() => openQuickIncome()}
                onCloseDay={(date) => openCloseDay(date)}
                onLogCareer={(date) => openCareerLog(date)}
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
      </AppShell>

      <QuickAddModal
        open={quickAddState.open}
        mode={quickAddState.mode}
        targetDate={quickAddState.date}
        onClose={() => setQuickAddState((s) => ({ ...s, open: false }))}
        onSaved={(msg) => showToast(msg)}
      />

      <CloseDayModal
        open={closeDayState.open}
        date={closeDayState.date}
        onClose={() => setCloseDayState((s) => ({ ...s, open: false }))}
        onClosed={(closedDay, walletCheck) => {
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
          onSaved={({ goalDay, justCompletedGoal }) => {
            setLastSavedCareerDay({
              date: goalDay.date,
              timestamp: Date.now(),
              isGreen: goalDay.result === 'green',
            });
            if (location.pathname !== '/history') {
              navigate('/career');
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
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <NimbusRoutes />
      </BrowserRouter>
    </MotionConfig>
  );
}

export default App;
