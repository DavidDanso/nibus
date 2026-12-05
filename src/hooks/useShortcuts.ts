import { useEffect } from 'react';

export interface ShortcutHandlers {
  onNewExpense: () => void;
  onNewIncome: () => void;
  onCloseDay: () => void;
  onLogCareer: () => void;
  onGoCareer: () => void;
  onGoHistory: () => void;
  onToggleHelp: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

export function useShortcuts(handlers: ShortcutHandlers, enabled: boolean = true) {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;

      const key = event.key;

      if (key === '?') {
        event.preventDefault();
        handlers.onToggleHelp();
        return;
      }

      // Avoid triggering single-letter shortcuts if a modal dialog is open
      if (document.querySelector('dialog[open]')) return;

      switch (key.toLowerCase()) {
        case 'e':
          event.preventDefault();
          handlers.onNewExpense();
          break;
        case 'i':
          event.preventDefault();
          handlers.onNewIncome();
          break;
        case 'c':
          event.preventDefault();
          handlers.onCloseDay();
          break;
        case 'l':
          event.preventDefault();
          handlers.onLogCareer();
          break;
        case 'g':
          event.preventDefault();
          handlers.onGoCareer();
          break;
        case 'h':
          event.preventDefault();
          handlers.onGoHistory();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, handlers]);
}
