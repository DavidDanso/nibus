import {
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type FocusEvent,
  type ReactNode,
} from 'react';
import { X } from 'lucide-react';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  /** Responsive dialog sizing preset. `'wide'` uses the 960/720/full-sheet Understanding Log shell. */
  variant?: 'default' | 'wide';
  /** Optional custom desktop max-width in px for `'default'` variant (defaults to 560). */
  maxWidthPx?: number;
  /** Legacy prop preserved for compatibility; mapped cleanly to `--dialog-max-w`. */
  maxWidthClass?: string;
  /**
   * When true, children own the inner body/scroll/footer layout directly inside the fixed-height shell
   * (used by Understanding Log modal so its rail, scroll pane, action bar, and footer stay pinned).
   */
  managedBody?: boolean;
  /** Optional pinned footer rendered below the scrollable body when `managedBody` is false. */
  footer?: ReactNode;
  children: ReactNode;
}

function parseMaxWidthPx(maxWidthClass?: string): number | undefined {
  if (!maxWidthClass) return undefined;
  const match = maxWidthClass.match(/max-w-\[(\d+)px\]/);
  if (match) return Number(match[1]);
  return undefined;
}

export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  variant = 'default',
  maxWidthPx,
  maxWidthClass,
  managedBody = false,
  footer,
  children,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Fallback for browsers without native closedby="any" support (e.g. Safari)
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
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [onClose]);

  const resolvedMaxW = maxWidthPx ?? parseMaxWidthPx(maxWidthClass);
  const dialogStyle: CSSProperties | undefined =
    variant === 'default' && resolvedMaxW
      ? ({ '--dialog-max-w': `${resolvedMaxW}px` } as CSSProperties)
      : undefined;

  const handleFocusCapture = (e: FocusEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT'
    ) {
      if (
        typeof window !== 'undefined' &&
        (window.innerWidth < 640 || window.innerHeight < 500)
      ) {
        window.requestAnimationFrame(() => {
          target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        });
      }
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      style={dialogStyle}
      className={
        variant === 'wide'
          ? 'nimbus-dialog nimbus-dialog--wide'
          : 'nimbus-dialog nimbus-dialog--default'
      }
    >
      <div
        className="nimbus-dialog-surface"
        onFocusCapture={handleFocusCapture}
      >
        <div
          className="flex shrink-0 items-start justify-between gap-3 border-b px-4 py-3 sm:px-6 sm:py-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="min-w-0 flex-1">
            <h1
              id={titleId}
              className="nimbus-dialog-title font-semibold tracking-tight break-words"
            >
              {title}
            </h1>
            {subtitle && (
              <p
                className="mt-0.5 text-xs sm:text-sm break-words"
                style={{ color: 'var(--text-muted)' }}
              >
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close dialog"
            className="btn-tactile inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border transition-colors hover:opacity-80"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {managedBody ? (
          <div className="flex flex-1 min-h-0 flex-col">{children}</div>
        ) : (
          <>
            <div className="scroll-shadow-y flex-1 min-h-0 px-4 py-4 sm:px-6 sm:py-5">
              {children}
            </div>
            {footer && (
              <div
                className="shrink-0 border-t px-4 py-3 sm:px-6 sm:py-4"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                }}
              >
                {footer}
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
