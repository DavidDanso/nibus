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
      data-testid="day-detail-drawer"
      {...({ closedby: 'any' } as Record<string, string>)}
      className="nimbus-drawer"
    >
      <div className="nimbus-dialog-surface lg:rounded-none lg:rounded-l-[var(--radius-dialog)] lg:border-y-0 lg:border-r-0">
        <div
          className="flex shrink-0 items-start justify-between gap-3 border-b px-4 py-3 sm:px-5 sm:py-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="min-w-0 flex-1">
            <h1 id={titleId} className="nimbus-dialog-title font-semibold tracking-tight break-words">
              {date ? formatDisplayDate(date) : 'Day details'}
            </h1>
            <p className="text-xs mt-0.5 break-words" style={{ color: 'var(--text-muted)' }}>
              {subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close day detail panel"
            className="btn-tactile inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="scroll-shadow-y flex-1 min-h-0 px-4 py-4 sm:px-5">{children}</div>
      </div>
    </dialog>
  );
}
