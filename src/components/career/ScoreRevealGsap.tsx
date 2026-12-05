import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, Info } from 'lucide-react';
import { Card } from '../ui/Card';
import { SCORING_CONFIG } from '../../domain/scoring';
import type { GoalDay } from '../../domain/types';
import { useMotionLevel } from '../../motion/MotionProvider';
import { useMatchedGsap } from '../../motion/gsap-setup';
import { MOTION_EASINGS } from '../../motion/tokens';

export interface ScoreRevealGsapProps {
  day: GoalDay;
  animate: boolean;
  previousDayScore?: number | null;
}

const RADIUS = 62;
const CX = 80;
const CY = 80;
// 240-degree radial gauge starting at 150deg (bottom-left) sweeping clockwise to 390deg (bottom-right)
function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

// Clockwise arc path from 240deg (-120) to +120deg (240 total sweep)
function describeClockwiseGauge(cx: number, cy: number, r: number): string {
  const start = polarToCartesian(cx, cy, r, -120);
  const end = polarToCartesian(cx, cy, r, 120);
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 1 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const GAUGE_PATH = describeClockwiseGauge(CX, CY, RADIUS);
// 75% along the 240-degree sweep = -120 + 0.75 * 240 = +60 degrees
const NOTCH_ANGLE = -120 + (SCORING_CONFIG.greenThreshold / 100) * 240;
const NOTCH_INNER = polarToCartesian(CX, CY, RADIUS - 8, NOTCH_ANGLE);
const NOTCH_OUTER = polarToCartesian(CX, CY, RADIUS + 8, NOTCH_ANGLE);
const NOTCH_CENTER = polarToCartesian(CX, CY, RADIUS, NOTCH_ANGLE);

export function ScoreRevealGsap({
  day,
  animate,
  previousDayScore = null,
}: ScoreRevealGsapProps) {
  const { level } = useMotionLevel();
  const gradId = useId().replace(/:/g, '');
  const scopeRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);

  const shouldPlay = animate && level !== 'off';
  const [displayScore, setDisplayScore] = useState(shouldPlay ? 0 : day.score);
  const [crossedThreshold, setCrossedThreshold] = useState(
    !shouldPlay && day.score >= SCORING_CONFIG.greenThreshold
  );
  const [revealing, setRevealing] = useState(shouldPlay);
  const [announced, setAnnounced] = useState(!shouldPlay);

  const isGreen = day.result === 'green';
  const threshold = SCORING_CONFIG.greenThreshold;
  const clampedScore = Math.min(100, Math.max(0, day.score));

  const delta =
    previousDayScore !== null && previousDayScore !== undefined
      ? day.score - previousDayScore
      : null;

  const pillars = [
    {
      key: 'execution',
      label: 'Execution & Tangible Output',
      value: day.breakdown.execution,
      max: SCORING_CONFIG.pillarMax.execution,
      reason: day.breakdown.reasons.execution,
    },
    {
      key: 'skillDepth',
      label: 'Role-Aligned Skill Depth',
      value: day.breakdown.skillDepth,
      max: SCORING_CONFIG.pillarMax.skillDepth,
      reason: day.breakdown.reasons.skillDepth,
    },
    {
      key: 'pipeline',
      label: 'Hiring Pipeline Momentum',
      value: day.breakdown.pipeline,
      max: SCORING_CONFIG.pillarMax.pipeline,
      reason: day.breakdown.reasons.pipeline,
    },
    {
      key: 'specificity',
      label: 'Specificity & Clarity',
      value: day.breakdown.specificity,
      max: SCORING_CONFIG.pillarMax.specificity,
      reason: day.breakdown.reasons.specificity,
    },
  ];

  const handleSkip = useCallback(() => {
    if (timelineRef.current) {
      timelineRef.current.progress(1);
    }
    setDisplayScore(day.score);
    setCrossedThreshold(day.score >= threshold);
    setRevealing(false);
    setAnnounced(true);
  }, [day.score, threshold]);

  useEffect(() => {
    if (!revealing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        // Never intercept Esc/Enter when a modal or Command Palette is open, or while typing in an input
        if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
        const target = e.target as HTMLElement | null;
        if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
        e.preventDefault();
        handleSkip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [revealing, handleSkip]);

  useMatchedGsap(
    scopeRef,
    level,
    ({ gsap }) => {
      if (!shouldPlay) return;

      const proxy = { val: 0 };
      let pulsedNotch = false;

      const tl = gsap.timeline({
        defaults: { ease: MOTION_EASINGS.gsapOut },
        onComplete: () => {
          setDisplayScore(day.score);
          setCrossedThreshold(day.score >= threshold);
          setRevealing(false);
          setAnnounced(true);
        },
      });
      timelineRef.current = tl;

      // 1. Draw radial gauge arc & count up score (0.0 -> 1.05s)
      tl.fromTo(
        '.gauge-arc-fill',
        { drawSVG: '0%' },
        {
          drawSVG: `0% ${clampedScore}%`,
          duration: 1.05,
          ease: 'power2.out',
        },
        0
      );

      tl.to(
        proxy,
        {
          val: day.score,
          duration: 1.05,
          ease: 'power2.out',
          onUpdate: () => {
            const current = Math.round(proxy.val);
            setDisplayScore(current);
            if (!pulsedNotch && current >= threshold) {
              pulsedNotch = true;
              setCrossedThreshold(true);
              gsap.fromTo(
                '.gauge-notch-glow',
                { scale: 0.7, opacity: 0.9, transformOrigin: 'center center' },
                { scale: 2.1, opacity: 0, duration: 0.55, ease: 'power2.out' }
              );
            }
          },
        },
        0
      );

      // 2. Verdict chip + delta chip spring in (0.95 -> 1.3s)
      tl.fromTo(
        '.reveal-verdict-chip',
        { opacity: 0, scale: 0.84, y: 6 },
        { opacity: 1, scale: 1, y: 0, duration: 0.36, ease: MOTION_EASINGS.gsapPop },
        0.95
      );

      // 3. Four pillar cards + scaleX bars stagger in (1.18 -> 1.92s)
      tl.fromTo(
        '.reveal-pillar-card',
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.28, stagger: 0.11 },
        1.18
      );
      tl.fromTo(
        '.reveal-pillar-bar',
        { scaleX: 0 },
        { scaleX: 1, duration: 0.36, stagger: 0.11, ease: 'power2.out' },
        1.26
      );

      // 4. "What would have added points" slides in last (1.82 -> 2.18s)
      tl.fromTo(
        '.reveal-missed-points',
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.34 },
        1.82
      );
    },
    [day.date, day.score, shouldPlay]
  );

  // Set static gauge stroke length via strokeDasharray when not running GSAP DrawSVG
  const arcTotalLen = (240 / 360) * 2 * Math.PI * RADIUS;
  const staticDashOffset = arcTotalLen * (1 - clampedScore / 100);

  const activeGradient = crossedThreshold ? `url(#${gradId}-emerald)` : `url(#${gradId}-crimson)`;
  const accentColor = isGreen ? 'var(--emerald-solid)' : 'var(--crimson-solid)';
  const accentText = isGreen ? 'var(--emerald-text)' : 'var(--crimson-text)';
  const softBg = isGreen ? 'var(--emerald-soft)' : 'var(--crimson-soft)';

  // Keep unused helper referenced cleanly if needed later
  void describeArc;

  return (
    <div
      ref={scopeRef}
      role="region"
      aria-label={`Career day verdict: ${isGreen ? 'Emerald' : 'Crimson'} day, score ${day.score} out of 100`}
      className="rounded-xl"
      style={
        isGreen
          ? {
              boxShadow: '0 0 0 1px var(--emerald-solid), 0 8px 24px rgba(4, 120, 87, 0.12)',
            }
          : undefined
      }
    >
      {/* Screen-reader announcement: announces ONLY the final verdict once ready */}
      <div aria-live="polite" className="visually-hidden">
        {announced
          ? `${isGreen ? 'Emerald day' : 'Crimson day'}: ${day.score} out of 100.${
              delta !== null
                ? ` ${delta > 0 ? `+${delta}` : delta} points versus yesterday.`
                : ''
            }`
          : ''}
      </div>

      <Card className="relative space-y-5">
        {revealing && (
          <button
            type="button"
            data-testid="skip-score-reveal"
            onClick={handleSkip}
            className="compact-target absolute right-4 top-4 z-10 rounded-md border px-2.5 py-1 text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            Skip
          </button>
        )}

        {/* Radial Gauge + Verdict Row */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          {/* SVG Radial Gauge */}
          <div className="relative mx-auto sm:mx-0 flex h-[156px] w-[160px] shrink-0 items-center justify-center">
            <svg
              width="160"
              height="156"
              viewBox="0 0 160 156"
              fill="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={`${gradId}-emerald`} x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#0F766E" />
                  <stop offset="55%" stopColor="#047857" />
                  <stop offset="100%" stopColor="#34D399" />
                </linearGradient>
                <linearGradient id={`${gradId}-crimson`} x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#64748B" />
                  <stop offset="100%" stopColor="#BE123C" />
                </linearGradient>
              </defs>

              {/* Background Track */}
              <path
                d={GAUGE_PATH}
                stroke="var(--bg-subtle)"
                strokeWidth="10"
                strokeLinecap="round"
              />

              {/* Active Score Arc */}
              <path
                className="gauge-arc-fill"
                d={GAUGE_PATH}
                stroke={activeGradient}
                strokeWidth="10"
                strokeLinecap="round"
                style={
                  !shouldPlay
                    ? {
                        strokeDasharray: arcTotalLen,
                        strokeDashoffset: staticDashOffset,
                      }
                    : undefined
                }
              />

              {/* 75 Threshold Notch + Pulse Glow */}
              <circle
                className="gauge-notch-glow"
                cx={NOTCH_CENTER.x}
                cy={NOTCH_CENTER.y}
                r="7"
                fill="var(--emerald-solid)"
                opacity="0"
              />
              <line
                x1={NOTCH_INNER.x}
                y1={NOTCH_INNER.y}
                x2={NOTCH_OUTER.x}
                y2={NOTCH_OUTER.y}
                stroke={crossedThreshold ? 'var(--emerald-text)' : 'var(--text-primary)'}
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>

            {/* Center Score Number */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-1">
              <span
                className="font-mono-num text-3xl font-semibold tracking-tight leading-none"
                style={{ color: crossedThreshold ? 'var(--emerald-text)' : accentText }}
                data-testid="score-reveal-number"
              >
                {displayScore}
              </span>
              <span className="font-mono-num mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                / 100
              </span>
              <span className="font-mono-num mt-2 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                75 green line
              </span>
            </div>
          </div>

          {/* Verdict + Delta + Explanation */}
          <div className="flex-1 space-y-2.5 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <span
                className="reveal-verdict-chip inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold"
                style={{
                  backgroundColor: softBg,
                  borderColor: accentColor,
                  color: accentText,
                }}
              >
                {isGreen && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                {isGreen ? 'Emerald day' : 'Crimson day'}
              </span>

              {delta !== null && (
                <span
                  className="reveal-verdict-chip font-mono-num inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-medium"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color:
                      delta > 0
                        ? 'var(--emerald-text)'
                        : delta < 0
                          ? 'var(--text-secondary)'
                          : 'var(--text-muted)',
                  }}
                >
                  {delta > 0
                    ? `+${delta} vs yesterday`
                    : delta < 0
                      ? `${delta} vs yesterday`
                      : 'Same as yesterday'}
                </span>
              )}
            </div>

            <h2 className="text-base font-semibold">
              {isGreen ? 'Emerald Day Earned' : 'Crimson Day Logged'}
            </h2>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {isGreen
                ? `Scored ${threshold}+ — fills the next segment on your Journey bar.`
                : `Below ${threshold} — calm reset tomorrow; existing greens stay untouched.`}
            </p>
          </div>
        </div>

        {/* Four pillars revealed in a stagger */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
          {pillars.map((p) => {
            const pct = Math.min(100, Math.round((p.value / p.max) * 100));
            return (
              <div
                key={p.key}
                className="reveal-pillar-card rounded-lg border p-3.5 space-y-2"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold">{p.label}</span>
                  <span className="font-mono-num text-xs font-semibold">
                    {p.value} / {p.max}
                  </span>
                </div>
                <div
                  className="h-1.5 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--bg-subtle)' }}
                >
                  <div
                    className="reveal-pillar-bar h-full rounded-full"
                    style={{
                      width: `${pct}%`,
                      transformOrigin: 'left center',
                      backgroundColor: accentColor,
                    }}
                  />
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {p.reason}
                </p>
              </div>
            );
          })}
        </div>

        {/* What would have added points */}
        {day.breakdown.missedPoints.length > 0 && (
          <div
            className="reveal-missed-points rounded-lg border p-3.5 space-y-2"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Info className="h-3.5 w-3.5" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
              <span>What would have added points</span>
            </div>
            <ul className="space-y-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
              {day.breakdown.missedPoints.slice(0, 4).map((tip) => (
                <li key={tip}>• {tip}</li>
              ))}
            </ul>
          </div>
        )}
      </Card>
    </div>
  );
}

export default ScoreRevealGsap;
