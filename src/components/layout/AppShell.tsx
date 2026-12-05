import { useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Award,
  CalendarClock,
  HelpCircle,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Target,
  Wallet,
} from 'lucide-react';
import { SidebarXpBar } from './SidebarXpBar';

interface AppShellProps {
  children: ReactNode;
  onOpenShortcuts: () => void;
  statusBanner?: string | null;
  onDismissBanner?: () => void;
  milestoneBanner?: { title: string; subtitle: string } | null;
  onDismissMilestone?: () => void;
}

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/money', label: 'Money', icon: Wallet, end: false },
  { to: '/career', label: 'Career', icon: Target, shortcut: 'G', end: false },
  { to: '/history', label: 'History', icon: CalendarClock, shortcut: 'H', end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
];

function NimbusMark() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="24" height="24" rx="6" fill="var(--accent-solid)" />
      <path
        d="M6.5 14.5C6.5 12.8431 7.84315 11.5 9.5 11.5C9.68 11.5 9.856 11.516 10.027 11.546C10.562 9.93 12.086 8.75 13.875 8.75C16.084 8.75 17.875 10.541 17.875 12.75C17.875 12.84 17.872 12.929 17.866 13.017C18.54 13.41 19 14.14 19 14.98C19 16.234 17.984 17.25 16.73 17.25H9.25C7.731 17.25 6.5 16.019 6.5 14.5Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function AppShell({
  children,
  onOpenShortcuts,
  statusBanner,
  onDismissBanner,
  milestoneBanner,
  onDismissMilestone,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      <a
        href="#main-content"
        className="visually-hidden fixed top-3 left-3 z-50 rounded-lg px-3 py-2 text-sm font-medium"
        style={{
          backgroundColor: 'var(--accent-solid)',
          color: 'var(--accent-solid-fg)',
        }}
      >
        Skip to main content
      </a>

      {/* Desktop Left Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:shrink-0 border-r transition-[width] duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[236px]'
        }`}
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div
          className={`flex h-15 items-center border-b px-4 ${
            collapsed ? 'justify-center' : 'justify-between'
          }`}
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5 overflow-hidden">
            <NimbusMark />
            {!collapsed && (
              <span className="text-[15px] font-semibold tracking-tight">
                Nimbus
              </span>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/5"
              style={{ color: 'var(--text-muted)' }}
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <nav aria-label="Primary" className="flex-1 px-2.5 py-3">
          <ul className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    title={collapsed ? item.label : undefined}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                        collapsed ? 'justify-center' : 'justify-between'
                      } ${isActive ? '' : 'hover:opacity-90'}`
                    }
                    style={({ isActive }) => ({
                      backgroundColor: isActive ? 'var(--bg-surface)' : 'transparent',
                      color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                      boxShadow: isActive ? 'var(--shadow-card)' : 'none',
                      border: isActive
                        ? '1px solid var(--border-subtle)'
                        : '1px solid transparent',
                    })}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {!collapsed && <span>{item.label}</span>}
                    </span>
                    {!collapsed && item.shortcut && (
                      <kbd
                        className="font-mono-num rounded border px-1.5 py-0.5 text-[11px]"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {item.shortcut}
                      </kbd>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>

        <div
          className="border-t p-2.5 space-y-2"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <SidebarXpBar collapsed={collapsed} />

          {collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              className="flex w-full items-center justify-center rounded-lg py-2 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
              style={{ color: 'var(--text-muted)' }}
            >
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts"
            className={`flex w-full items-center rounded-lg px-2.5 py-2 text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/5 ${
              collapsed ? 'justify-center' : 'justify-between'
            }`}
            style={{ color: 'var(--text-muted)' }}
          >
            <span className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {!collapsed && <span>Shortcuts</span>}
            </span>
            {!collapsed && (
              <kbd
                className="font-mono-num rounded border px-1.5 py-0.5 text-[11px]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                ?
              </kbd>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Top Header */}
      <header
        className="sticky top-0 z-30 flex h-14 items-center justify-between border-b px-4 lg:hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2.5">
          <NimbusMark />
          <span className="text-sm font-semibold tracking-tight">Nimbus</span>
        </div>
        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label="Keyboard shortcuts"
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg border"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
        </button>
      </header>

      {/* Main Content */}
      <main id="main-content" tabIndex={-1} className="flex-1 min-w-0 pb-20 lg:pb-10">
        <div className="mx-auto w-full max-w-[1160px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {milestoneBanner && (
            <div
              role="status"
              aria-live="polite"
              className="mb-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
              style={{
                backgroundColor: 'var(--emerald-soft)',
                borderColor: 'var(--emerald-solid)',
              }}
            >
              <div className="flex items-start gap-2.5">
                <Award
                  className="h-4 w-4 shrink-0 mt-0.5"
                  style={{ color: 'var(--emerald-text)' }}
                  aria-hidden="true"
                />
                <div>
                  <div className="font-semibold" style={{ color: 'var(--emerald-text)' }}>
                    {milestoneBanner.title}
                  </div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {milestoneBanner.subtitle}
                  </div>
                </div>
              </div>
              {onDismissMilestone && (
                <button
                  type="button"
                  onClick={onDismissMilestone}
                  className="text-xs font-medium underline underline-offset-2 shrink-0"
                  style={{ color: 'var(--emerald-text)' }}
                >
                  Dismiss
                </button>
              )}
            </div>
          )}

          {statusBanner && (
            <div
              role="status"
              aria-live="polite"
              className="mb-5 flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <span>{statusBanner}</span>
              {onDismissBanner && (
                <button
                  type="button"
                  onClick={onDismissBanner}
                  className="text-xs font-medium underline underline-offset-2 shrink-0"
                  style={{ color: 'var(--accent-text)' }}
                >
                  Dismiss
                </button>
              )}
            </div>
          )}

          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            {children}
          </motion.div>
        </div>
      </main>

      {/* Mobile / Tablet Bottom Navigation Bar */}
      <nav
        aria-label="Mobile"
        className="fixed inset-x-0 bottom-0 z-30 border-t lg:hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <ul className="grid grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className="flex min-h-[52px] flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium"
                  style={({ isActive }) => ({
                    color: isActive ? 'var(--accent-text)' : 'var(--text-muted)',
                  })}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
