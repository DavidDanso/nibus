import { Dialog } from '../ui/Dialog';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { key: 'Ctrl/Cmd + K', label: 'Open command palette', group: 'General' },
  { key: 'E', label: 'New expense', group: 'Money' },
  { key: 'I', label: 'New income', group: 'Money' },
  { key: 'C', label: 'Close the day', group: 'Money' },
  { key: 'L', label: 'Log career day', group: 'Career' },
  { key: 'G', label: 'Go to Career', group: 'Navigation' },
  { key: 'H', label: 'Go to History', group: 'Navigation' },
  { key: '?', label: 'Show or hide keyboard shortcuts', group: 'General' },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Keyboard shortcuts"
      subtitle="Shortcuts pause automatically while you are typing in any field."
      maxWidthClass="max-w-[440px]"
    >
      <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
        {SHORTCUTS.map((item) => (
          <li
            key={item.key}
            className="flex items-center justify-between py-2.5 text-sm"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div>
              <span className="font-medium">{item.label}</span>
              <span
                className="ml-2 text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                {item.group}
              </span>
            </div>
            <kbd
              className="font-mono-num inline-flex min-w-[28px] items-center justify-center rounded-md border px-2 py-0.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              {item.key}
            </kbd>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
