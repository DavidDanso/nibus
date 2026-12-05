import { useEffect, useRef, useState } from 'react';
import { Command, useCommandState } from 'cmdk';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarClock,
  CalendarSearch,
  CheckCircle2,
  Download,
  LayoutDashboard,
  Moon,
  PenLine,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
  Target,
  Wallet,
} from 'lucide-react';
import type { MotionLevel, ThemePreference } from '../../domain/types';
import { useMotionLevel } from '../../motion/MotionProvider';
import { MOTION_DURATIONS, MOTION_EASINGS, MOTION_SPRINGS } from '../../motion/tokens';

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  today: string;
  currentTheme: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  currentMotionLevel: MotionLevel;
  onNavigate: (path: string) => void;
  onNewExpense: () => void;
  onNewIncome: () => void;
  onCloseDay: () => void;
  onLogCareer: () => void;
  onJumpToHistoryDate: (date: string) => void;
  onToggleTheme: (next: ThemePreference) => void;
  onChangeMotionLevel: (next: MotionLevel) => void;
  onExportBackup: () => void;
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

interface PaletteRowProps {
  value: string;
  keywords?: string[];
  label: string;
  hint?: string;
  shortcut?: string;
  icon: typeof LayoutDashboard;
  onSelect: () => void;
  animateHighlight: boolean;
}

function PaletteRow({
  value,
  keywords,
  label,
  hint,
  shortcut,
  icon: Icon,
  onSelect,
  animateHighlight,
}: PaletteRowProps) {
  const selectedValue = useCommandState((state) => state.value);
  const isActive =
    Boolean(selectedValue) && selectedValue.toLowerCase() === value.toLowerCase();

  return (
    <Command.Item
      value={value}
      keywords={keywords}
      onSelect={onSelect}
      className="relative flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm outline-none select-none"
      style={{
        color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
      }}
    >
      {isActive &&
        (animateHighlight ? (
          <motion.span
            layoutId="cmdk-active-highlight"
            aria-hidden="true"
            transition={MOTION_SPRINGS.indicator}
            className="pointer-events-none absolute inset-0 rounded-lg"
            style={{ backgroundColor: 'var(--accent-soft)' }}
          />
        ) : (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-lg"
            style={{ backgroundColor: 'var(--accent-soft)' }}
          />
        ))}
      <span className="relative z-10 flex items-center gap-2.5 min-w-0">
        <Icon
          className="h-4 w-4 shrink-0"
          style={{ color: isActive ? 'var(--accent-text)' : 'var(--text-muted)' }}
          aria-hidden="true"
        />
        <span className="truncate font-medium">{label}</span>
        {hint && (
          <span className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
            {hint}
          </span>
        )}
      </span>
      {shortcut && (
        <kbd
          className="relative z-10 font-mono-num shrink-0 rounded border px-1.5 py-0.5 text-[11px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-muted)',
          }}
        >
          {shortcut}
        </kbd>
      )}
    </Command.Item>
  );
}

export function CommandPalette({
  open,
  onClose,
  today,
  resolvedTheme,
  currentMotionLevel,
  onNavigate,
  onNewExpense,
  onNewIncome,
  onCloseDay,
  onLogCareer,
  onJumpToHistoryDate,
  onToggleTheme,
  onChangeMotionLevel,
  onExportBackup,
}: CommandPaletteProps) {
  const { level, osPrefersReduced } = useMotionLevel();
  const [search, setSearch] = useState('');
  const [dateJump, setDateJump] = useState(today);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setSearch('');
      setDateJump(today);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open, today]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  const run = (fn: () => void) => {
    onClose();
    fn();
  };

  const animateUi = level !== 'off';
  const typedDate = DATE_REGEX.test(search.trim()) ? search.trim() : null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="command-palette-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
          initial={animateUi ? { opacity: 0 } : false}
          animate={{ opacity: 1 }}
          exit={animateUi ? { opacity: 0 } : undefined}
          transition={{ duration: MOTION_DURATIONS.micro, ease: MOTION_EASINGS.out }}
          className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]"
          style={{
            backgroundColor: 'rgba(11, 13, 17, 0.52)',
            backdropFilter: 'blur(4px)',
          }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={animateUi ? { opacity: 0, scale: 0.97, y: -6 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={animateUi ? { opacity: 0, scale: 0.98, y: -4 } : undefined}
            transition={{ duration: MOTION_DURATIONS.fast, ease: MOTION_EASINGS.out }}
            className="w-full max-w-[560px] overflow-hidden rounded-2xl border"
            style={{
              backgroundColor: 'var(--bg-glass)',
              backdropFilter: 'blur(18px) saturate(150%)',
              WebkitBackdropFilter: 'blur(18px) saturate(150%)',
              borderColor: 'var(--border-strong)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <Command
              label="Command palette"
              className="flex flex-col"
            >
              <div
                className="flex items-center gap-2.5 border-b px-4 py-3"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                <Command.Input
                  ref={inputRef}
                  value={search}
                  onValueChange={setSearch}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      const selected = document.querySelector<HTMLElement>(
                        '[cmdk-item][aria-selected="true"]'
                      );
                      if (selected) {
                        e.preventDefault();
                        e.stopPropagation();
                        selected.click();
                      }
                    }
                  }}
                  placeholder="Jump to page, log an entry, or enter YYYY-MM-DD…"
                  aria-label="Search commands"
                  className="w-full bg-transparent text-sm outline-none placeholder:opacity-60"
                  style={{ color: 'var(--text-primary)' }}
                />
                <kbd
                  className="font-mono-num shrink-0 rounded border px-1.5 py-0.5 text-[11px]"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  Esc
                </kbd>
              </div>

              <Command.List className="max-h-[60vh] overflow-y-auto p-2 space-y-2">
                <Command.Empty className="px-4 py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                  No matching command. Type a YYYY-MM-DD date to jump in History.
                </Command.Empty>

                {typedDate && (
                  <Command.Group heading="History date">
                    <PaletteRow
                      value={`Jump to ${typedDate} in History`}
                      keywords={['history', 'date', typedDate]}
                      label={`Jump to ${typedDate} in History`}
                      icon={CalendarSearch}
                        onSelect={() => run(() => onJumpToHistoryDate(typedDate))}
                      animateHighlight={animateUi}
                    />
                  </Command.Group>
                )}

                <Command.Group heading="Quick actions">
                  <PaletteRow
                    value="Add expense"
                    keywords={['new', 'money', 'spend', 'log']}
                    label="Add expense"
                    shortcut="E"
                    icon={Plus}
                    onSelect={() => run(onNewExpense)}
                    animateHighlight={animateUi}
                  />
                  <PaletteRow
                    value="Add income"
                    keywords={['new', 'money', 'earn', 'log']}
                    label="Add income"
                    shortcut="I"
                    icon={Plus}
                    onSelect={() => run(onNewIncome)}
                    animateHighlight={animateUi}
                  />
                  <PaletteRow
                    value="Close the day"
                    keywords={['seal', 'wallet', 'check', 'money']}
                    label="Close the day"
                    shortcut="C"
                    icon={CheckCircle2}
                    onSelect={() => run(onCloseDay)}
                    animateHighlight={animateUi}
                  />
                  <PaletteRow
                    value="Log career day"
                    keywords={['score', 'activity', 'goal']}
                    label="Log career day"
                    shortcut="L"
                    icon={PenLine}
                    onSelect={() => run(onLogCareer)}
                    animateHighlight={animateUi}
                  />
                  <PaletteRow
                    value="Export JSON backup"
                    keywords={['download', 'save', 'data']}
                    label="Export JSON backup"
                    icon={Download}
                    onSelect={() => run(onExportBackup)}
                    animateHighlight={animateUi}
                  />
                </Command.Group>

                <Command.Group heading="Navigation">
                  <PaletteRow
                    value="Go to Dashboard"
                    keywords={['home', 'today', 'overview']}
                    label="Go to Dashboard"
                    icon={LayoutDashboard}
                    onSelect={() => run(() => onNavigate('/'))}
                    animateHighlight={animateUi}
                  />
                  <PaletteRow
                    value="Go to Money"
                    keywords={['expenses', 'income', 'budget']}
                    label="Go to Money"
                    icon={Wallet}
                    onSelect={() => run(() => onNavigate('/money'))}
                    animateHighlight={animateUi}
                  />
                  <PaletteRow
                    value="Go to Career"
                    keywords={['goal', 'journey', 'tracker']}
                    label="Go to Career"
                    shortcut="G"
                    icon={Target}
                    onSelect={() => run(() => onNavigate('/career'))}
                    animateHighlight={animateUi}
                  />
                  <PaletteRow
                    value="Go to History"
                    keywords={['calendar', 'heatmap', 'charts']}
                    label="Go to History"
                    shortcut="H"
                    icon={CalendarClock}
                    onSelect={() => run(() => onNavigate('/history'))}
                    animateHighlight={animateUi}
                  />
                  <PaletteRow
                    value="Go to Settings"
                    keywords={['preferences', 'currency', 'backup']}
                    label="Go to Settings"
                    icon={Settings}
                    onSelect={() => run(() => onNavigate('/settings'))}
                    animateHighlight={animateUi}
                  />
                </Command.Group>

                <Command.Group heading="Preferences">
                  <PaletteRow
                    value={resolvedTheme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
                    keywords={['theme', 'mode', 'appearance', 'toggle']}
                    label={resolvedTheme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
                    icon={resolvedTheme === 'dark' ? Sun : Moon}
                    onSelect={() => run(() => onToggleTheme(resolvedTheme === 'dark' ? 'light' : 'dark'))}
                    animateHighlight={animateUi}
                  />
                  {!osPrefersReduced && (
                    <PaletteRow
                      value="Motion level: Full"
                      keywords={['animations', 'motion', 'full']}
                      label="Motion level: Full"
                      hint={currentMotionLevel === 'full' ? 'Active' : undefined}
                      icon={SlidersHorizontal}
                        onSelect={() => run(() => onChangeMotionLevel('full'))}
                      animateHighlight={animateUi}
                    />
                  )}
                  <PaletteRow
                    value="Motion level: Subtle"
                    keywords={['animations', 'motion', 'subtle']}
                    label="Motion level: Subtle"
                    hint={currentMotionLevel === 'subtle' ? 'Active' : undefined}
                    icon={SlidersHorizontal}
                    onSelect={() => run(() => onChangeMotionLevel('subtle'))}
                    animateHighlight={animateUi}
                  />
                  <PaletteRow
                    value="Motion level: Off"
                    keywords={['animations', 'motion', 'off', 'instant', 'reduced']}
                    label="Motion level: Off"
                    hint={currentMotionLevel === 'off' ? 'Active' : undefined}
                    icon={SlidersHorizontal}
                    onSelect={() => run(() => onChangeMotionLevel('off'))}
                    animateHighlight={animateUi}
                  />
                </Command.Group>
              </Command.List>

              {/* Inline date jump bar for History */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (DATE_REGEX.test(dateJump)) {
                    run(() => onJumpToHistoryDate(dateJump));
                  }
                }}
                className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-xs"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-subtle)',
                }}
              >
                <label htmlFor="cmdk-history-date" className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-secondary)' }}>
                  <CalendarSearch className="h-3.5 w-3.5" aria-hidden="true" />
                  Jump to date in History
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="cmdk-history-date"
                    type="date"
                    value={dateJump}
                    onChange={(e) => setDateJump(e.target.value)}
                    className="compact-target font-mono-num rounded-md border px-2 py-1 text-xs"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="submit"
                    className="compact-target rounded-md px-2.5 py-1 text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--accent-solid)',
                      color: 'var(--accent-solid-fg)',
                    }}
                  >
                    Open
                  </button>
                </div>
              </form>
            </Command>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default CommandPalette;
