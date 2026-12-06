import type { CSSProperties, ReactNode } from 'react';

export type StatusChipVariant =
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'brand'
  | 'spark'
  | 'neutral'
  | 'hero-emerald'
  | 'hero-brand'
  | 'hero-neutral';

interface StatusChipProps {
  variant: StatusChipVariant;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  'data-testid'?: string;
  'data-status'?: string;
}

const VARIANT_STYLES: Record<StatusChipVariant, CSSProperties> = {
  emerald: {
    backgroundColor: 'var(--emerald-soft)',
    color: 'var(--emerald-text)',
  },
  amber: {
    backgroundColor: 'var(--amber-soft)',
    color: 'var(--amber-text)',
  },
  rose: {
    backgroundColor: 'var(--crimson-soft)',
    color: 'var(--crimson-text)',
  },
  brand: {
    backgroundColor: 'var(--accent-soft)',
    color: 'var(--accent-text)',
  },
  spark: {
    backgroundColor: 'var(--bg-subtle)',
    color: 'var(--spark)',
    border: '1px solid var(--border-subtle)',
  },
  neutral: {
    backgroundColor: 'var(--bg-elevated)',
    color: 'var(--text-muted)',
    border: '1px solid var(--border-subtle)',
  },
  'hero-emerald': {
    backgroundColor: 'var(--hero-harbor-chip-bg)',
    color: 'var(--hero-harbor-chip-emerald)',
  },
  'hero-brand': {
    backgroundColor: 'var(--hero-harbor-chip-bg)',
    color: 'var(--hero-harbor-chip-brand)',
  },
  'hero-neutral': {
    backgroundColor: 'var(--hero-harbor-chip-bg)',
    color: 'var(--hero-harbor-chip-neutral)',
  },
};

/**
 * Shared Harbor & Sky status pill.
 * Always fully rounded (`--radius-chip`), soft-tinted with WCAG AA foregrounds.
 */
export function StatusChip({
  variant,
  children,
  className = '',
  style,
  'data-testid': testId,
  'data-status': dataStatus,
}: StatusChipProps) {
  return (
    <span
      data-testid={testId}
      data-status={dataStatus}
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold leading-5 whitespace-nowrap ${className}`}
      style={{
        borderRadius: 'var(--radius-chip)',
        ...VARIANT_STYLES[variant],
        ...style,
      }}
    >
      {children}
    </span>
  );
}
