import { useEffect, useRef } from 'react';
import { APP_CONFIG } from '../../config/app-config';
import type { UnderstandingRating } from '../../domain/types';
import { useMotionLevel } from '../../motion/MotionProvider';
import { useMatchedGsap } from '../../motion/gsap-setup';
import { MOTION_DURATIONS, MOTION_EASINGS } from '../../motion/tokens';

export interface UnderstandingDialProps {
  value: UnderstandingRating | null;
  onChange: (rating: UnderstandingRating) => void;
  topicLabel: string;
}

const RATINGS: readonly UnderstandingRating[] = [1, 2, 3, 4, 5];

const CX = 160;
const CY = 152;
const R = 114;
const STROKE_W = 24;

/**
 * Angles in degrees relative to 12 o'clock (0° = straight up, -90° = 9 o'clock left, +90° = 3 o'clock right).
 * Five equal 36° slices across 180°, inset by 3.5° on each side for crisp gaps.
 */
const SEGMENT_BOUNDS: Record<
  UnderstandingRating,
  { startDeg: number; endDeg: number; centerDeg: number; colorToken: string; textToken: string }
> = {
  1: {
    startDeg: -88,
    endDeg: -56.5,
    centerDeg: -72,
    colorToken: 'var(--crimson-solid)',
    textToken: 'var(--crimson-text)',
  },
  2: {
    startDeg: -51.5,
    endDeg: -20.5,
    centerDeg: -36,
    colorToken: 'var(--crimson-solid)',
    textToken: 'var(--crimson-text)',
  },
  3: {
    startDeg: -15.5,
    endDeg: 15.5,
    centerDeg: 0,
    colorToken: 'var(--amber-solid)',
    textToken: 'var(--amber-text)',
  },
  4: {
    startDeg: 20.5,
    endDeg: 51.5,
    centerDeg: 36,
    colorToken: 'var(--accent-solid)',
    textToken: 'var(--accent-text)',
  },
  5: {
    startDeg: 56.5,
    endDeg: 88,
    centerDeg: 72,
    colorToken: 'var(--emerald-solid)',
    textToken: 'var(--emerald-text)',
  },
};

function polar(cx: number, cy: number, radius: number, degFromTop: number) {
  const rad = ((degFromTop - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function describeArc(startDeg: number, endDeg: number): string {
  const s = polar(CX, CY, R, startDeg);
  const e = polar(CX, CY, R, endDeg);
  return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${R} ${R} 0 0 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
}

export function UnderstandingDial({
  value,
  onChange,
  topicLabel,
}: UnderstandingDialProps) {
  const { level } = useMotionLevel();
  const scopeRef = useRef<HTMLDivElement>(null);
  const prevDegRef = useRef<number>(-86);
  const radioRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const targetDeg = value ? SEGMENT_BOUNDS[value].centerDeg : -86;
  const ratingMeta = value ? APP_CONFIG.understandingLog.ratings[value] : null;
  const activeColor = value ? SEGMENT_BOUNDS[value].colorToken : 'var(--text-muted)';
  const activeTextColor = value ? SEGMENT_BOUNDS[value].textToken : 'var(--text-secondary)';

  useMatchedGsap(
    scopeRef,
    level,
    ({ gsap }) => {
      const needle = scopeRef.current?.querySelector('.understanding-dial-needle');
      if (!needle) return;
      const fromDeg = prevDegRef.current;
      const duration =
        level === 'full'
          ? MOTION_DURATIONS.understandingLog.dialNeedle
          : MOTION_DURATIONS.understandingLog.dialNeedleSubtle;
      const ease =
        level === 'full' ? MOTION_EASINGS.gsapPop : MOTION_EASINGS.gsapOut;

      gsap.fromTo(
        needle,
        { rotation: fromDeg, svgOrigin: `${CX} ${CY}` },
        {
          rotation: targetDeg,
          svgOrigin: `${CX} ${CY}`,
          duration,
          ease,
          onComplete: () => {
            prevDegRef.current = targetDeg;
          },
        }
      );
    },
    [targetDeg]
  );

  // Sync ref in off mode so if user switches motion level later, needle starts accurately
  useEffect(() => {
    if (level === 'off') {
      prevDegRef.current = targetDeg;
    }
  }, [level, targetDeg]);

  const dialAriaLabel = ratingMeta && value
    ? `Understanding dial for ${topicLabel || 'topic'}: rated ${value} out of 5, ${ratingMeta.word} — ${ratingMeta.meaning} Counts ${ratingMeta.sharePercent}% of your time.`
    : `Understanding dial for ${topicLabel || 'topic'}: no rating chosen yet.`;

  const handleRadioKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentRating: UnderstandingRating) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (currentRating === 5 ? 1 : currentRating + 1) as UnderstandingRating;
      onChange(next);
      radioRefs.current[next - 1]?.focus();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = (currentRating === 1 ? 5 : currentRating - 1) as UnderstandingRating;
      onChange(prev);
      radioRefs.current[prev - 1]?.focus();
    }
  };

  return (
    <div ref={scopeRef} className="space-y-4">
      {/* Semicircle SVG Dial (decorative visual with accessible summary label) */}
      <div className="flex flex-col items-center">
        <svg
          viewBox="0 0 320 172"
          className="w-full max-w-[300px] overflow-visible select-none"
          role="img"
          aria-label={dialAriaLabel}
          data-testid="understanding-dial"
          data-rating={value ?? 'none'}
        >
          {/* Five gapped rating segments */}
          {RATINGS.map((r) => {
            const seg = SEGMENT_BOUNDS[r];
            const isSelected = value === r;
            const pathD = describeArc(seg.startDeg, seg.endDeg);
            const labelPos = polar(CX, CY, R - 26, seg.centerDeg);
            return (
              <g
                key={r}
                onClick={() => onChange(r)}
                className="cursor-pointer"
              >
                <path
                  d={pathD}
                  fill="none"
                  stroke={seg.colorToken}
                  strokeWidth={isSelected ? STROKE_W + 3 : STROKE_W}
                  strokeLinecap="round"
                  opacity={value === null ? 0.55 : isSelected ? 1 : 0.35}
                />
                <text
                  x={labelPos.x}
                  y={labelPos.y + 4}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={isSelected ? '700' : '600'}
                  fill={isSelected ? 'var(--text-primary)' : 'var(--text-muted)'}
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {r}
                </text>
              </g>
            );
          })}

          {/* Animated Needle */}
          <g
            className="understanding-dial-needle"
            transform={level === 'off' ? `rotate(${targetDeg} ${CX} ${CY})` : undefined}
          >
            <line
              x1={CX}
              y1={CY}
              x2={CX}
              y2={CY - (R - 22)}
              stroke={activeColor}
              strokeWidth="4"
              strokeLinecap="round"
            />
            <circle
              cx={CX}
              cy={CY - (R - 22)}
              r="3.5"
              fill={activeColor}
            />
          </g>

          {/* Center Pivot */}
          <circle
            cx={CX}
            cy={CY}
            r="10"
            fill="var(--bg-elevated)"
            stroke={activeColor}
            strokeWidth="3.5"
          />
          <circle cx={CX} cy={CY} r="3" fill={activeColor} />
        </svg>

        {/* Rating headline, meaning & counted time share */}
        <div className="mt-1 text-center space-y-1 min-h-[72px]">
          {ratingMeta && value ? (
            <>
              <div className="flex items-center justify-center gap-2">
                <span
                  className="font-mono-num text-2xl font-bold tracking-tight"
                  style={{ color: activeTextColor }}
                >
                  {value}
                </span>
                <span className="text-xl font-semibold tracking-tight">
                  {ratingMeta.word}
                </span>
              </div>
              <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
                {ratingMeta.meaning}
              </p>
              <p
                className="font-mono-num text-xs font-semibold"
                style={{ color: activeTextColor }}
                data-testid="dial-share-label"
              >
                Counts {ratingMeta.sharePercent}% of your time
              </p>
            </>
          ) : (
            <>
              <div className="text-base font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Pick a rating from 1 to 5
              </div>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Press keys 1–5 or choose a button below.
              </p>
            </>
          )}
        </div>
      </div>

      {/* Accessible 1–5 Radio Group (44px targets, color never sole signal) */}
      <div
        role="radiogroup"
        aria-label="Understanding rating"
        className="grid grid-cols-5 gap-2"
      >
        {RATINGS.map((r, idx) => {
          const meta = APP_CONFIG.understandingLog.ratings[r];
          const seg = SEGMENT_BOUNDS[r];
          const checked = value === r;
          const tabIndex = value === null ? (r === 1 ? 0 : -1) : checked ? 0 : -1;
          return (
            <button
              key={r}
              ref={(el) => {
                radioRefs.current[idx] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={tabIndex}
              data-testid={`rating-option-${r}`}
              onClick={() => onChange(r)}
              onKeyDown={(e) => handleRadioKeyDown(e, r)}
              className="btn-tactile flex min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-[var(--radius-control)] border px-1.5 py-2 text-center transition-colors"
              style={{
                backgroundColor: checked ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                borderColor: checked ? seg.colorToken : 'var(--border-subtle)',
                boxShadow: checked
                  ? `0 0 0 2px color-mix(in srgb, ${seg.colorToken} 28%, transparent)`
                  : 'none',
              }}
            >
              <span
                className="font-mono-num text-sm font-bold leading-none"
                style={{ color: checked ? seg.textToken : 'var(--text-primary)' }}
              >
                {r}
              </span>
              <span
                className="text-[11px] font-medium leading-tight truncate max-w-full"
                style={{ color: checked ? 'var(--text-primary)' : 'var(--text-muted)' }}
              >
                {meta.word}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default UnderstandingDial;
