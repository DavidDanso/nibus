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
import { useTheme } from './hooks/useTheme';
import { useShortcuts } from './hooks/useShortcuts';
import { AppShell } from './components/layout/AppShell';
import { ShortcutsModal } from './components/layout/ShortcutsModal';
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

  useEffect(() => {
    void ensureDatabaseSeeded().then(() => setSeeded(true));
  }, []);

  const settings = useLiveQuery(() => db.settings.get('default'), [], undefined);

  useTheme(settings?.theme ?? 'system');

  useEffect(() => {
    document.title = ROUTE_TITLES[location.pathname] ?? 'Nimbus';
  }, [location.pathname]);

  const showMilestoneHint = useCallback((msg: string) => {
    setStatusBanner(msg);
  }, []);

  const handleNewExpense = useCallback(() => {
    navigate('/money');
    showMilestoneHint('Quick-add expense modal (E) activates in Milestone 2.');
  }, [navigate, showMilestoneHint]);

  const handleNewIncome = useCallback(() => {
    navigate('/money');
    showMilestoneHint('Quick-add income modal (I) activates in Milestone 2.');
  }, [navigate, showMilestoneHint]);

  const handleCloseDay = useCallback(() => {
    navigate('/money');
    showMilestoneHint('Close-the-day ritual (C) activates in Milestone 2.');
  }, [navigate, showMilestoneHint]);

  const handleLogCareer = useCallback(() => {
    navigate('/career');
    showMilestoneHint('Career daily log (L) activates in Milestone 3.');
  }, [navigate, showMilestoneHint]);

  const shortcutHandlers = useMemo(
    () => ({
      onNewExpense: handleNewExpense,
      onNewIncome: handleNewIncome,
      onCloseDay: handleCloseDay,
      onLogCareer: handleLogCareer,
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
    [handleCloseDay, handleLogCareer, handleNewExpense, handleNewIncome, navigate]
  );

  const isOnboarded = Boolean(settings?.onboardingCompleted);
  useShortcuts(shortcutHandlers, isOnboarded);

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
                onNewExpense={handleNewExpense}
                onNewIncome={handleNewIncome}
              />
            }
          />
          <Route path="/money" element={<MoneyPage />} />
          <Route path="/career" element={<CareerPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/onboarding" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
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
