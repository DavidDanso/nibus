/**
 * Shared lazy module loaders and idle/hover prefetchers.
 * Keeps React.lazy() and prefetching pointing to the exact same ES module promises so
 * navigating between pages or opening modals (`L`, `Cmd+K`) is instant with zero skeleton
 * flash both online and offline.
 */

export const loadOnboardingPage = () => import('../pages/OnboardingPage');
export const loadDashboardPage = () => import('../pages/DashboardPage');
export const loadMoneyPage = () => import('../pages/MoneyPage');
export const loadCareerPage = () => import('../pages/CareerPage');
export const loadHistoryPage = () => import('../pages/HistoryPage');
export const loadSettingsPage = () => import('../pages/SettingsPage');
export const loadCommandPalette = () => import('../components/layout/CommandPalette');
export const loadCareerLogModal = () => import('../components/career/CareerLogModal');

const ROUTE_LOADERS: Record<string, () => Promise<unknown>> = {
  '/': loadDashboardPage,
  '/money': loadMoneyPage,
  '/career': loadCareerPage,
  '/history': loadHistoryPage,
  '/settings': loadSettingsPage,
  '/onboarding': loadOnboardingPage,
};

const prefetched = new Set<string>();

/**
 * Prefetches a single route chunk once (used on sidebar/bottom-nav hover or focus).
 */
export function prefetchRoute(path: string): void {
  if (prefetched.has(path)) return;
  const loader = ROUTE_LOADERS[path];
  if (!loader) return;
  prefetched.add(path);
  void loader().catch(() => {
    // Allow retry later if temporarily unreachable before SW finished installing
    prefetched.delete(path);
  });
}

let hasScheduledWarmup = false;

/**
 * Silently warms all core route and modal chunks during browser idle time after first paint,
 * respecting `Save-Data` hints. Makes tab switching and `L` / `Cmd+K` modals instantaneous
 * and guarantees modules are parsed in memory even if connectivity drops immediately.
 */
export function scheduleIdleAppWarmup(): void {
  if (hasScheduledWarmup || typeof window === 'undefined') return;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return;

  hasScheduledWarmup = true;

  const tasks: Array<{ key: string; load: () => Promise<unknown> }> = [
    { key: '/money', load: loadMoneyPage },
    { key: '/career', load: loadCareerPage },
    { key: 'modal:career-log', load: loadCareerLogModal },
    { key: '/history', load: loadHistoryPage },
    { key: '/settings', load: loadSettingsPage },
    { key: 'modal:command-palette', load: loadCommandPalette },
  ];

  const runNext = (index: number) => {
    if (index >= tasks.length) return;
    const step = () => {
      const task = tasks[index];
      if (!prefetched.has(task.key)) {
        prefetched.add(task.key);
        void task.load().catch(() => {
          prefetched.delete(task.key);
        });
      }
      runNext(index + 1);
    };

    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(step, { timeout: 3000 });
    } else {
      globalThis.setTimeout(step, 350);
    }
  };

  // Start warming only after initial paint has completely settled
  window.setTimeout(() => runNext(0), 900);
}
