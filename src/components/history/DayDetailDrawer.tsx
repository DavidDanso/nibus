import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { formatDisplayDate } from '../../domain/dates';

interface DayDetailDrawerProps {
  open: boolean;
  date: string | null;
  subtitle: string;
  onClose: () => void;
  children: ReactNode;
}

export function DayDetailDrawer({
  open,
  date,
  subtitle,
  onClose,
  children,
}: DayDetailDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && date && !dialog.open) {
      dialog.showModal();
    } else if ((!open || !date) && dialog.open) {
      dialog.close();
    }
  }, [open, date]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    if ('closedBy' in HTMLDialogElement.prototype) {
      return () => dialog.removeEventListener('close', handleClose);
    }

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
      pressedOutside = false;
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-0 mt-auto max-w-none w-full lg:mt-0 lg:ml-auto lg:h-dvh lg:max-h-dvh lg:w-[500px] p-0 bg-transparent"
    >
      <div
        className="flex flex-col max-h-[88dvh] lg:h-dvh lg:max-h-dvh rounded-t-[var(--radius-dialog)] lg:rounded-none lg:rounded-l-[var(--radius-dialog)] border-t lg:border-t-0 lg:border-l overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        <div
          className="flex items-start justify-between gap-3 border-b px-5 py-4 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <h1 id={titleId} className="text-base font-semibold tracking-tight">
              {date ? formatDisplayDate(date) : 'Day details'}
            </h1>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close day detail panel"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] border"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </dialog>
  );
}
