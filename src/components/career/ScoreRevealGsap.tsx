import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  CheckCircle2,
  HelpCircle,
  Info,
  Pin,
  Sparkles,
} from 'lucide-react';
import { Card } from '../ui/Card';
import { StatusChip } from '../ui/StatusChip';
import { QuizBreakdownSection } from './QuizBreakdownSection';
import { APP_CONFIG } from '../../config/app-config';
import {
  VERDICT_COPY,
  buildComebackPlan,
  buildVerdictAriaAnnouncement,
  pointsToGreenThreshold,
  verdictTier,
} from '../../domain/day-status';
import { selectNextMove } from '../../domain/learning';
import { SCORING_CONFIG } from '../../domain/scoring';
import { normalizeTopicKey } from '../../domain/scoring-v2';
import type { GoalDay, OpenQuestion, QuizSession } from '../../domain/types';
import { useMotionLevel } from '../../motion/MotionProvider';
import { useMatchedGsap } from '../../motion/gsap-setup';
import { MOTION_DURATIONS, MOTION_EASINGS, MOTION_LIMITS } from '../../motion/tokens';

export interface ScoreRevealGsapProps {
  day: GoalDay;
  animate: boolean;
  previousDayScore?: number | null;
  xpAwarded?: number;
  openQuestions?: OpenQuestion[];
  quizSession?: QuizSession | null;
  onPinFocusTopic?: (topic: string, skillTag?: string) => void;
  onDisputeQuestion?: (questionId: string) => Promise<void> | void;
}

const RADIUS = 62;
const CX = 80;
const CY = 80;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

// Clockwise arc segment between two angles along the gauge
function describeClockwiseArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArcFlag = endAngle - startAngle > 180 ? '1' : '0';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const GAUGE_PATH = describeClockwiseArc(CX, CY, RADIUS, -120, 120);
const NOTCH_ANGLE = -120 + (SCORING_CONFIG.greenThreshold / 100) * 240;
const NOTCH_INNER = polarToCartesian(CX, CY, RADIUS - 8, NOTCH_ANGLE);
const NOTCH_OUTER = polarToCartesian(CX, CY, RADIUS + 8, NOTCH_ANGLE);
const NOTCH_CENTER = polarToCartesian(CX, CY, RADIUS, NOTCH_ANGLE);

interface SparkleSpec {
  id: number;
  dx: number;
  dy: number;
  size: number;
  accent: 'emerald' | 'amber' | 'sky';
}

function buildSparkles(count: number): SparkleSpec[] {
  const list: SparkleSpec[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.11;
    const dist = 36 + (i % 4) * 18;
    const size = i % 3 === 0 ? 6 : 4;
    const accent: SparkleSpec['accent'] =
      i % 4 === 0 ? 'amber' : i % 5 === 0 ? 'sky' : 'emerald';
    list.push({
      id: i,
      dx: Math.round(Math.cos(angle) * dist),
      dy: Math.round(Math.sin(angle) * dist),
      size,
      accent,
    });
  }
  return list;
}

export function ScoreRevealGsap({
  day,
  animate,
  previousDayScore = null,
  xpAwarded = 0,
  openQuestions = [],
  quizSession = null,
  onPinFocusTopic,
  onDisputeQuestion,
}: ScoreRevealGsapProps) {
  const { level } = useMotionLevel();
  const scopeRef = useRef<HTMLDivElement>(null);
  const xpChipRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);

  const isV3 = day.scoringVersion === 3;
  const isV2 = (day.scoringVersion ?? 1) >= 2;
  const gateHeld = Boolean(isV2 && day.gate?.held);
  const v2Entries = day.entries ?? [];
  const bankedToday = useMemo(() => {
    if (isV3) {
      const bankedKeys = new Set(
        (day.perTopic ?? []).filter((t) => t.banked).map((t) => t.topicKey)
      );
      return v2Entries.filter((e) => bankedKeys.has(e.topicKey));
    }
    return v2Entries.filter((e) => e.effectiveRating >= 4);
  }, [isV3, day.perTopic, v2Entries]);
  const dayOpenQuestions = useMemo(() => {
    const active = openQuestions.filter((q) => q.status === 'open');
    const createdToday = active.filter((q) => q.createdDate === day.date);
    const carried = active.filter((q) => q.createdDate < day.date);
    return { createdToday, carried, all: [...createdToday, ...carried] };
  }, [openQuestions, day.date]);

  const nextMove = useMemo(
    () =>
      isV2
        ? selectNextMove({ entries: v2Entries, openQuestions: dayOpenQuestions.all })
        : null,
    [isV2, dayOpenQuestions.all, v2Entries]
  );

  const isNextMovePinned = useMemo(() => {
    if (!nextMove) return false;
    const key = normalizeTopicKey(nextMove.topic);
    return (day.focusTopics ?? []).some((f) => f.topicKey === key);
  }, [nextMove, day.focusTopics]);

  const tier = verdictTier(day.score);
  const verdictCopy = VERDICT_COPY[tier];
  const isGreen = verdictCopy.isGreen;
  const stampLabel = gateHeld && !isGreen ? 'Held by the gate' : verdictCopy.stamp;
  const ariaAnnouncement =
    gateHeld && !isGreen
      ? `Held by the gate, score ${day.score} out of 100`
      : buildVerdictAriaAnnouncement(day.score);
  const isOutstanding = tier === 'outstanding';
  const threshold = SCORING_CONFIG.greenThreshold;
  const clampedScore = Math.min(100, Math.max(0, day.score));
  const pointsShort = pointsToGreenThreshold(day.score);

  const shouldPlay = animate && level !== 'off';
  const isFullMotion = shouldPlay && level === 'full';
  const isSubtleMotion = shouldPlay && level === 'subtle';

  const [displayScore, setDisplayScore] = useState(isFullMotion ? 0 : day.score);
  const [crossedThreshold, setCrossedThreshold] = useState(
    !isFullMotion && day.score >= threshold
  );
  const [revealing, setRevealing] = useState(shouldPlay);
  const [announced, setAnnounced] = useState(!shouldPlay);

  const comebackPlan = useMemo(
    () => (!isGreen ? buildComebackPlan(day) : null),
    [day, isGreen]
  );

  const sparkles = useMemo(() => {
    if (!isGreen || !isFullMotion) return [];
    const count = isOutstanding
      ? MOTION_LIMITS.verdictOutstandingSparkles
      : MOTION_LIMITS.verdictEmeraldSparkles;
    return buildSparkles(count);
  }, [isGreen, isFullMotion, isOutstanding]);

  // Gap bracket arc on red days: spans from score angle to 75-notch angle
  const redGapArc = useMemo(() => {
    if (isGreen || pointsShort <= 0) return null;
    const scoreAngle = -120 + (clampedScore / 100) * 240;
    const outerR = RADIUS + 9;
    const scoreTickInner = polarToCartesian(CX, CY, RADIUS + 5, scoreAngle);
    const scoreTickOuter = polarToCartesian(CX, CY, RADIUS + 12, scoreAngle);
    const notchTickInner = polarToCartesian(CX, CY, RADIUS + 5, NOTCH_ANGLE);
    const notchTickOuter = polarToCartesian(CX, CY, RADIUS + 12, NOTCH_ANGLE);
    return {
      path: describeClockwiseArc(CX, CY, outerR, scoreAngle, NOTCH_ANGLE),
      scoreTickInner,
      scoreTickOuter,
      notchTickInner,
      notchTickOuter,
    };
  }, [isGreen, pointsShort, clampedScore]);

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
        if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) {
          return;
        }
        const target = e.target as HTMLElement | null;
        if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
          return;
        }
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
      const v = MOTION_DURATIONS.verdict;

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

      const root = scopeRef.current;
      const hasEl = (sel: string) => Boolean(root?.querySelector(sel));

      // SUBTLE MODE: 500 ms stamp fade + scale only (no particles, vignette, or XP flight)
      if (isSubtleMotion) {
        if (hasEl('.verdict-stamp-el')) {
          tl.fromTo(
            '.verdict-stamp-el',
            { opacity: 0, scale: 0.94 },
            {
              opacity: 1,
              scale: 1,
              duration: v.subtleStampDuration,
              ease: MOTION_EASINGS.gsapOut,
            },
            0
          );
        }
        if (!isGreen && hasEl('.verdict-comeback-row')) {
          tl.fromTo(
            '.verdict-comeback-row',
            { opacity: 0 },
            { opacity: 1, duration: v.subtleStampDuration },
            0.08
          );
        }
        return;
      }

      // FULL MODE: Gauge sweep (0 -> 1.05s) + Green or Red verdict moment (<= 1.4s after gauge)
      const proxy = { val: 0 };
      let pulsedNotch = false;

      if (hasEl('.gauge-arc-fill')) {
        tl.fromTo(
          '.gauge-arc-fill',
          { drawSVG: '0%' },
          {
            drawSVG: `0% ${clampedScore}%`,
            duration: v.gaugeSweep,
            ease: isGreen ? 'power2.out' : 'power3.out',
          },
          0
        );
      }

      tl.to(
        proxy,
        {
          val: day.score,
          duration: v.gaugeSweep,
          ease: isGreen ? 'power2.out' : 'power3.out',
          onUpdate: () => {
            const current = Math.round(proxy.val);
            setDisplayScore(current);
            if (isGreen && !pulsedNotch && current >= threshold) {
              pulsedNotch = true;
              setCrossedThreshold(true);
              if (hasEl('.gauge-notch-glow')) {
                gsap.fromTo(
                  '.gauge-notch-glow',
                  { scale: 0.7, opacity: 0.95, transformOrigin: 'center center' },
                  { scale: 2.3, opacity: 0, duration: v.greenBloom, ease: 'power2.out' }
                );
              }
              if (hasEl('.gauge-emerald-bloom')) {
                gsap.fromTo(
                  '.gauge-emerald-bloom',
                  { scale: 0.65, opacity: 0 },
                  { scale: 1.08, opacity: 0.35, duration: v.greenBloom, ease: 'power2.out' }
                );
              }
            }
          },
        },
        0
      );

      if (isGreen) {
        const afterGauge = v.gaugeSweep;

        // 1. Ensure emerald bloom behind gauge is active
        if (hasEl('.gauge-emerald-bloom')) {
          tl.to(
            '.gauge-emerald-bloom',
            { opacity: 0.24, scale: 1, duration: v.greenBloom },
            afterGauge
          );
        }

        // 2. Two expanding ring pulses from gauge center
        if (hasEl('.verdict-green-ring')) {
          tl.fromTo(
            '.verdict-green-ring',
            { scale: 0.65, opacity: 0.72 },
            {
              scale: 1.62,
              opacity: 0,
              duration: v.ringPulse,
              stagger: v.ringStagger,
              ease: 'power2.out',
            },
            afterGauge
          );
        }

        // 3. Verdict stamp scales in from 1.25 with heavy ease-out + sparkle particle burst
        if (hasEl('.verdict-stamp-el')) {
          tl.fromTo(
            '.verdict-stamp-el',
            { opacity: 0, scale: MOTION_LIMITS.verdictStampScaleFrom },
            {
              opacity: 1,
              scale: 1,
              duration: v.stampIn,
              ease: MOTION_EASINGS.gsapHeavyOut,
            },
            afterGauge + 0.08
          );
        }

        if (hasEl('.verdict-sparkle')) {
          tl.fromTo(
            '.verdict-sparkle',
            { x: 0, y: 0, scale: 0.35, opacity: 0 },
            {
              x: (_i: number, el: Element) => Number((el as HTMLElement).dataset.dx ?? 0),
              y: (_i: number, el: Element) => Number((el as HTMLElement).dataset.dy ?? 0),
              scale: 1,
              opacity: 1,
              duration: v.sparkleDuration * 0.45,
              stagger: { amount: 0.12, from: 'center' },
              ease: 'power2.out',
            },
            afterGauge + 0.08
          );
          tl.to(
            '.verdict-sparkle',
            {
              opacity: 0,
              scale: 0.2,
              duration: v.sparkleDuration * 0.55,
              ease: 'power2.in',
            },
            afterGauge + 0.08 + v.sparkleDuration * 0.45
          );
        }

        // 4. "+N XP" chip flies from verdict toward the sidebar XP bar
        if (xpAwarded > 0 && xpChipRef.current) {
          const targetEl = document.querySelector<HTMLElement>('[data-confetti-origin="badge"]');
          const chipRect = xpChipRef.current.getBoundingClientRect();
          let dx = 0;
          let dy = -34;
          if (targetEl && chipRect.width > 0) {
            const tRect = targetEl.getBoundingClientRect();
            if (tRect.width > 0 && tRect.height > 0) {
              dx = tRect.left + tRect.width / 2 - (chipRect.left + chipRect.width / 2);
              dy = tRect.top + tRect.height / 2 - (chipRect.top + chipRect.height / 2);
            }
          }
          tl.fromTo(
            xpChipRef.current,
            { opacity: 0, x: 0, y: 6, scale: 0.85 },
            { opacity: 1, x: 0, y: 0, scale: 1, duration: 0.18 },
            afterGauge + 0.24
          );
          tl.to(
            xpChipRef.current,
            {
              x: dx,
              y: dy,
              scale: 0.72,
              opacity: 0,
              duration: v.xpFlightDuration,
              ease: 'power2.inOut',
            },
            afterGauge + 0.44
          );
        }

        // Outstanding tier adds one sweeping highlight across the verdict card
        if (isOutstanding && hasEl('.verdict-outstanding-sweep')) {
          tl.fromTo(
            '.verdict-outstanding-sweep',
            { xPercent: -120, opacity: 0.8 },
            {
              xPercent: 140,
              opacity: 0,
              duration: v.outstandingSweepDuration,
              ease: 'power2.inOut',
            },
            afterGauge + 0.25
          );
        }

        // Breakdown cards & next-move / missed-points settle cleanly within <= 2.4s total
        if (hasEl('.reveal-pillar-card')) {
          tl.fromTo(
            '.reveal-pillar-card',
            { opacity: 0, y: 8 },
            { opacity: 1, y: 0, duration: v.pillarDuration, stagger: v.pillarStagger },
            afterGauge + 0.38
          );
        }
        if (hasEl('.reveal-pillar-bar')) {
          tl.fromTo(
            '.reveal-pillar-bar',
            { scaleX: 0 },
            { scaleX: 1, duration: 0.3, stagger: v.pillarStagger, ease: 'power2.out' },
            afterGauge + 0.44
          );
        }
        if (hasEl('.reveal-missed-points')) {
          tl.fromTo(
            '.reveal-missed-points',
            { opacity: 0, y: 8 },
            { opacity: 1, y: 0, duration: v.missedPointsDuration },
            afterGauge + 0.82
          );
        }
      } else {
        // RED MOMENT (close, reset): 200ms tension hold after gauge stops short of 75
        const afterHold = v.gaugeSweep + v.redTensionHold;

        // 1. Gap bracket & "N points to go" appear during tension hold
        if (hasEl('.verdict-red-gap')) {
          tl.fromTo(
            '.verdict-red-gap',
            { opacity: 0 },
            { opacity: 1, duration: v.redTensionHold, ease: 'power2.out' },
            v.gaugeSweep
          );
        }

        // 2. Soft backdrop vignette (~12%), one rose ring pulse, and 6px drop-and-settle stamp (NO shake, NO rotation)
        if (hasEl('.verdict-red-vignette')) {
          tl.fromTo(
            '.verdict-red-vignette',
            { opacity: 0 },
            { opacity: MOTION_LIMITS.verdictRedVignetteOpacity, duration: v.vignetteFadeIn },
            afterHold
          );
        }
        if (hasEl('.verdict-red-ring')) {
          tl.fromTo(
            '.verdict-red-ring',
            { scale: 0.72, opacity: 0.65 },
            { scale: 1.55, opacity: 0, duration: v.ringPulse, ease: 'power2.out' },
            afterHold
          );
        }
        if (hasEl('.verdict-stamp-el')) {
          tl.fromTo(
            '.verdict-stamp-el',
            { opacity: 0, y: -MOTION_LIMITS.verdictRedDropPx },
            {
              opacity: 1,
              y: 0,
              duration: v.stampIn,
              ease: MOTION_EASINGS.gsapHeavyOut,
            },
            afterHold
          );
        }

        // 3. Immediately after, gate banner / comeback plan row appears
        if (hasEl('.verdict-comeback-row')) {
          tl.fromTo(
            '.verdict-comeback-row',
            { opacity: 0, y: 8 },
            { opacity: 1, y: 0, duration: v.comebackIn, ease: MOTION_EASINGS.gsapOut },
            afterHold + 0.28
          );
        }

        // Settle breakdown cards & next move and release backdrop vignette gently
        if (hasEl('.reveal-pillar-card')) {
          tl.fromTo(
            '.reveal-pillar-card',
            { opacity: 0, y: 8 },
            { opacity: 1, y: 0, duration: v.pillarDuration, stagger: v.pillarStagger },
            afterHold + 0.45
          );
        }
        if (hasEl('.reveal-pillar-bar')) {
          tl.fromTo(
            '.reveal-pillar-bar',
            { scaleX: 0 },
            { scaleX: 1, duration: 0.3, stagger: v.pillarStagger, ease: 'power2.out' },
            afterHold + 0.52
          );
        }
        if (hasEl('.reveal-missed-points')) {
          tl.fromTo(
            '.reveal-missed-points',
            { opacity: 0, y: 8 },
            { opacity: 1, y: 0, duration: v.missedPointsDuration },
            afterHold + 0.85
          );
        }
        if (hasEl('.verdict-red-vignette')) {
          tl.to(
            '.verdict-red-vignette',
            { opacity: 0, duration: v.vignetteFadeOut, ease: 'power2.out' },
            afterHold + 0.78
          );
        }
      }
    },
    [day.date, day.score, shouldPlay, isSubtleMotion, isGreen, isOutstanding, xpAwarded]
  );

  const arcTotalLen = (240 / 360) * 2 * Math.PI * RADIUS;
  const staticDashOffset = arcTotalLen * (1 - clampedScore / 100);

  const activeStroke = crossedThreshold ? 'var(--emerald-solid)' : 'var(--crimson-solid)';
  const accentColor = isGreen ? 'var(--emerald-solid)' : 'var(--crimson-solid)';
  const accentText = isGreen ? 'var(--emerald-text)' : 'var(--crimson-text)';

  return (
    <div
      ref={scopeRef}
      role="region"
      data-testid="verdict-card"
      data-verdict-tier={tier}
      data-gate-held={gateHeld ? 'true' : 'false'}
      data-scoring-version={isV3 ? '3' : isV2 ? '2' : '1'}
      data-verdict-animated={shouldPlay ? 'true' : 'false'}
      aria-label={`Career day verdict: ${ariaAnnouncement}`}
      className="relative rounded-[var(--radius-card)]"
      style={
        isGreen
          ? {
              boxShadow:
                '0 0 0 1px var(--emerald-solid), 0 8px 24px color-mix(in srgb, var(--emerald-solid) 14%, transparent)',
            }
          : {
              boxShadow:
                '0 0 0 1px color-mix(in srgb, var(--crimson-solid) 45%, var(--border-subtle))',
            }
      }
    >
      {/* Soft backdrop vignette during full-motion red verdict (~12% peak, fades cleanly to 0) */}
      {!isGreen && isFullMotion && (
        <div
          aria-hidden="true"
          className="verdict-red-vignette pointer-events-none fixed inset-0 z-30 opacity-0"
          style={{
            background:
              'radial-gradient(circle at center, transparent 35%, var(--ink-fill) 100%)',
          }}
        />
      )}

      {/* Screen-reader announcement: announces ONLY the final verdict once ready */}
      <div aria-live="polite" className="visually-hidden" data-testid="verdict-aria-live">
        {announced ? ariaAnnouncement : ''}
      </div>

      <Card className="relative overflow-hidden space-y-5">
        {/* Sweeping highlight across card for Outstanding (90-100) tier */}
        {isOutstanding && isFullMotion && (
          <div
            aria-hidden="true"
            className="verdict-outstanding-sweep pointer-events-none absolute inset-y-0 left-0 z-10 w-1/2 -skew-x-12 opacity-0"
            style={{
              background:
                'linear-gradient(90deg, transparent, color-mix(in srgb, var(--emerald-solid) 20%, transparent), transparent)',
            }}
          />
        )}

        {revealing && (
          <button
            type="button"
            data-testid="skip-score-reveal"
            onClick={handleSkip}
            className="compact-target absolute right-4 top-4 z-20 rounded-[var(--radius-control)] border px-2.5 py-1 text-xs font-medium"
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
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-5">
          {/* SVG Radial Gauge */}
          <div className="relative mx-auto sm:mx-0 flex h-[168px] w-[172px] shrink-0 items-center justify-center">
            {/* Emerald glow bloom behind gauge */}
            {isGreen && (
              <div
                aria-hidden="true"
                className="gauge-emerald-bloom pointer-events-none absolute inset-3 rounded-full blur-xl"
                style={{
                  backgroundColor: 'var(--emerald-solid)',
                  opacity: isFullMotion ? 0 : 0.14,
                }}
              />
            )}

            {/* Two expanding green ring pulses from gauge center */}
            {isGreen && isFullMotion && (
              <>
                <span
                  aria-hidden="true"
                  className="verdict-green-ring pointer-events-none absolute h-24 w-24 rounded-full border-2 opacity-0"
                  style={{ borderColor: 'var(--emerald-solid)' }}
                />
                <span
                  aria-hidden="true"
                  className="verdict-green-ring pointer-events-none absolute h-24 w-24 rounded-full border-2 opacity-0"
                  style={{ borderColor: 'var(--emerald-solid)' }}
                />
              </>
            )}

            {/* Single rose ring pulse on red verdict */}
            {!isGreen && isFullMotion && (
              <span
                aria-hidden="true"
                className="verdict-red-ring pointer-events-none absolute h-24 w-24 rounded-full border-2 opacity-0"
                style={{ borderColor: 'var(--crimson-solid)' }}
              />
            )}

            <svg
              width="172"
              height="168"
              viewBox="0 0 160 156"
              fill="none"
              aria-hidden="true"
              className="relative z-10 overflow-visible"
            >
              {/* Background Track */}
              <path
                d={GAUGE_PATH}
                stroke="var(--track-inactive)"
                strokeWidth="10"
                strokeLinecap="round"
              />

              {/* Active Score Arc (rose below 75, emerald at or above 75) */}
              <path
                className="gauge-arc-fill"
                d={GAUGE_PATH}
                stroke={activeStroke}
                strokeWidth="10"
                strokeLinecap="round"
                style={
                  !isFullMotion
                    ? {
                        strokeDasharray: arcTotalLen,
                        strokeDashoffset: staticDashOffset,
                      }
                    : undefined
                }
              />

              {/* Red day gap bracket between final score and 75 green threshold */}
              {redGapArc && (
                <g className="verdict-red-gap" opacity={isFullMotion ? 0 : 1}>
                  <path
                    d={redGapArc.path}
                    stroke="var(--crimson-text)"
                    strokeWidth="2"
                    strokeDasharray="3 3"
                    strokeLinecap="round"
                  />
                  <line
                    x1={redGapArc.scoreTickInner.x}
                    y1={redGapArc.scoreTickInner.y}
                    x2={redGapArc.scoreTickOuter.x}
                    y2={redGapArc.scoreTickOuter.y}
                    stroke="var(--crimson-text)"
                    strokeWidth="1.75"
                  />
                  <line
                    x1={redGapArc.notchTickInner.x}
                    y1={redGapArc.notchTickInner.y}
                    x2={redGapArc.notchTickOuter.x}
                    y2={redGapArc.notchTickOuter.y}
                    stroke="var(--crimson-text)"
                    strokeWidth="1.75"
                  />
                </g>
              )}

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
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>

            {/* Center Score Number */}
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center pt-1">
              <span
                className="font-mono-num text-3xl font-bold tracking-tight leading-none"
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

          {/* Verdict Stamp + Sparkles + XP Chip + Explanation */}
          <div className="relative flex-1 space-y-2.5 text-center sm:text-left">
            <div className="relative flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <div className="relative inline-flex items-center">
                <StatusChip
                  variant={isGreen ? 'emerald' : 'rose'}
                  data-testid="verdict-stamp"
                  className="verdict-stamp-el py-1 px-3 font-semibold"
                >
                  {isOutstanding ? (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : isGreen ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : null}
                  {stampLabel}
                </StatusChip>

                {/* GSAP sparkle burst (24 for emerald, 36 for outstanding; never canvas-confetti) */}
                {sparkles.length > 0 && (
                  <span
                    aria-hidden="true"
                    data-testid="verdict-sparkles"
                    className="pointer-events-none absolute left-1/2 top-1/2 z-20"
                  >
                    {sparkles.map((s) => (
                      <span
                        key={s.id}
                        data-dx={s.dx}
                        data-dy={s.dy}
                        className="verdict-sparkle absolute -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[1px] opacity-0"
                        style={{
                          width: `${s.size}px`,
                          height: `${s.size}px`,
                          backgroundColor:
                            s.accent === 'amber'
                              ? 'var(--amber-solid)'
                              : s.accent === 'sky'
                                ? 'var(--accent-solid)'
                                : 'var(--emerald-solid)',
                        }}
                      />
                    ))}
                  </span>
                )}
              </div>

              {!isGreen && pointsShort > 0 && (
                <StatusChip
                  variant="rose"
                  data-testid="points-to-go"
                  className="verdict-red-gap font-mono-num py-1"
                >
                  {pointsShort} {pointsShort === 1 ? 'point' : 'points'} to go
                </StatusChip>
              )}

              {isGreen && xpAwarded > 0 && (
                <div
                  ref={xpChipRef}
                  data-testid="verdict-xp-chip"
                  className="inline-flex items-center rounded-[var(--radius-chip)] border px-2.5 py-0.5 font-mono-num text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--emerald-soft)',
                    borderColor: 'var(--emerald-solid)',
                    color: 'var(--emerald-text)',
                  }}
                >
                  +{xpAwarded} XP
                </div>
              )}

              {delta !== null && (
                <StatusChip
                  variant={delta > 0 ? 'emerald' : delta < 0 ? 'rose' : 'neutral'}
                  className="font-mono-num py-1"
                >
                  {delta > 0
                    ? `+${delta} vs previous`
                    : delta < 0
                      ? `${delta} vs previous`
                      : 'Same as previous'}
                </StatusChip>
              )}
            </div>

            <h2 className="verdict-stamp-el text-base font-semibold">
              {stampLabel}
            </h2>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {isV3 && day.quizPercent !== null && day.quizPercent !== undefined
                ? `Self grade ${day.selfGrade ?? day.learningGrade ?? day.score}, AI check ${day.quizPercent}% (${day.weights?.self ?? APP_CONFIG.aiQuiz.weights.self}% / ${day.weights?.quiz ?? APP_CONFIG.aiQuiz.weights.quiz}%).`
                : isV3 && (day.aiStatus === 'unavailable' || day.aiStatus === 'incomplete')
                  ? `${day.aiNote || 'AI check unavailable'} — capped at ${APP_CONFIG.aiQuiz.unavailableCapScore}.`
                  : gateHeld && !isGreen
                    ? `Your learning grade reached ${day.learningGrade ?? day.score}, held at ${APP_CONFIG.understandingLog.gateCapScore} until weak topics are resolved.`
                    : verdictCopy.subtitle}
            </p>
          </div>
        </div>

        {/* Gate-Held Banner (v2 days only) */}
        {gateHeld && day.gate && (
          <div
            data-testid="gate-held-banner"
            className="verdict-comeback-row rounded-[var(--radius-control)] border p-3.5 space-y-1.5"
            style={{
              backgroundColor: 'var(--amber-soft)',
              borderColor: 'color-mix(in srgb, var(--amber-solid) 40%, var(--border-subtle))',
            }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--amber-text)' }}>
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Learning grade {day.learningGrade ?? day.score}, held at {APP_CONFIG.understandingLog.gateCapScore} by the gate
              </span>
            </div>
            <ul className="space-y-1 text-xs" style={{ color: 'var(--text-primary)' }}>
              {day.gate.reasons.map((reason) => (
                <li key={reason}>• {reason}</li>
              ))}
            </ul>
            {day.gate.triggeringTopics.length > 0 && (
              <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Topics involved: {day.gate.triggeringTopics.join(', ')}
              </p>
            )}
          </div>
        )}

        {/* Red Day Comeback Plan Row (v1 days, or v2 non-gate red days) */}
        {!isGreen && comebackPlan && !isV2 && (
          <div
            data-testid="comeback-plan"
            className="verdict-comeback-row rounded-[var(--radius-control)] border p-3.5 space-y-1.5"
            style={{
              backgroundColor: 'var(--crimson-soft)',
              borderColor: 'color-mix(in srgb, var(--crimson-solid) 35%, var(--border-subtle))',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span
                className="font-semibold uppercase tracking-wide text-[11px]"
                style={{ color: 'var(--crimson-text)' }}
              >
                Comeback plan
              </span>
              <span className="font-mono-num text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                {comebackPlan.headline}
              </span>
            </div>
            <p className="flex items-start gap-1.5 text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
              <ArrowRight
                className="h-3.5 w-3.5 shrink-0 mt-0.5"
                style={{ color: 'var(--crimson-text)' }}
                aria-hidden="true"
              />
              <span>{comebackPlan.nextAction}</span>
            </p>
          </div>
        )}

        {/* ==================== V2 / V3 UNDERSTANDING LOG BREAKDOWN ==================== */}
        {isV2 ? (
          <div className="space-y-4 pt-1">
            {isV3 && (
              <QuizBreakdownSection
                day={day}
                quizSession={quizSession}
                onDisputeQuestion={onDisputeQuestion}
              />
            )}

            {/* Per-Entry Table */}
            <div
              data-testid="v2-entry-table"
              className="reveal-pillar-card rounded-[var(--radius-control)] border overflow-hidden"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div
                className="flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2.5 text-xs"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <span className="font-semibold">Topics rated ({v2Entries.length})</span>
                <span className="font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Quality minutes: {day.qualityMinutes ?? 0}m · Learning grade: {day.learningGrade ?? day.score}
                </span>
              </div>

              <div
                className="responsive-entry-table"
                tabIndex={0}
                role="region"
                aria-label="Rated topics breakdown"
              >
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr
                      className="border-b text-[11px]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <th className="px-3.5 py-2 font-medium">Topic</th>
                      <th className="px-3 py-2 font-medium">Picked</th>
                      <th className="px-3 py-2 font-medium">Effective</th>
                      <th className="px-3 py-2 font-medium text-right">Share</th>
                      <th className="px-3 py-2 font-medium text-right">Time</th>
                      <th className="px-3.5 py-2 font-medium text-right">Quality</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                    {v2Entries.map((entry) => {
                      const pickedMeta = APP_CONFIG.understandingLog.ratings[entry.rating];
                      const effMeta = APP_CONFIG.understandingLog.ratings[entry.effectiveRating];
                      const downgraded = entry.effectiveRating !== entry.rating;
                      return (
                        <tr key={entry.id} style={{ borderColor: 'var(--border-subtle)' }}>
                          <td className="px-3.5 py-2.5 align-top" data-primary="true" data-label="Topic">
                            <div className="font-semibold break-words" style={{ overflowWrap: 'anywhere' }}>
                              {entry.topic}
                            </div>
                            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              {entry.skillTag}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 align-top font-mono-num whitespace-nowrap" data-label="Picked">
                            {entry.rating} · {pickedMeta.word}
                          </td>
                          <td className="px-3 py-2.5 align-top" data-label="Effective">
                            <div className="min-w-0">
                              <div
                                className="font-mono-num font-semibold whitespace-nowrap"
                                style={{
                                  color:
                                    entry.effectiveRating >= 4
                                      ? 'var(--emerald-text)'
                                      : entry.effectiveRating <= 2
                                        ? 'var(--crimson-text)'
                                        : 'var(--amber-text)',
                                }}
                              >
                                {entry.effectiveRating} · {effMeta.word}
                              </div>
                              {downgraded && entry.downgradeReason && (
                                <div className="mt-0.5 text-[11px] break-words" style={{ color: 'var(--amber-text)' }}>
                                  {entry.downgradeReason}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 align-top text-right font-mono-num whitespace-nowrap" data-label="Share">
                            {entry.countedSharePercent}%
                          </td>
                          <td className="px-3 py-2.5 align-top text-right font-mono-num whitespace-nowrap" data-label="Time">
                            {entry.minutes}m
                          </td>
                          <td className="px-3.5 py-2.5 align-top text-right font-mono-num font-semibold whitespace-nowrap" data-label="Quality">
                            {entry.qualityMinutes}m
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Banked Today + Open Questions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div
                data-testid="v2-banked-today"
                className="reveal-pillar-card rounded-[var(--radius-control)] border p-3.5 space-y-2"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                    <BookmarkCheck className="h-3.5 w-3.5" style={{ color: 'var(--emerald-text)' }} aria-hidden="true" />
                    Banked today ({bankedToday.length})
                  </span>
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {isV3 ? `AI check ≥ ${APP_CONFIG.aiQuiz.topicBankedMinPercent}%` : 'Effective 4–5'}
                  </span>
                </div>
                {bankedToday.length > 0 ? (
                  <ul className="space-y-1.5 text-xs">
                    {bankedToday.map((entry) => (
                      <li key={entry.id} className="flex items-center justify-between gap-2">
                        <span className="font-medium truncate">{entry.topic}</span>
                        <span className="font-mono-num shrink-0 text-[11px]" style={{ color: 'var(--emerald-text)' }}>
                          {isV3
                            ? `${day.perTopic?.find((t) => t.topicKey === entry.topicKey)?.topicPercent ?? 70}% · re-check in 3d`
                            : `${entry.effectiveRating}/5 · re-check in 3d`}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {isV3
                      ? `No topics reached ${APP_CONFIG.aiQuiz.topicBankedMinPercent}% on the AI check today.`
                      : 'No topics reached effective rating 4 or 5 today.'}
                  </p>
                )}
              </div>

              <div
                data-testid="v2-open-questions"
                className="reveal-pillar-card rounded-[var(--radius-control)] border p-3.5 space-y-2"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                    <HelpCircle className="h-3.5 w-3.5" style={{ color: 'var(--amber-text)' }} aria-hidden="true" />
                    Open questions ({dayOpenQuestions.all.length})
                  </span>
                  {dayOpenQuestions.createdToday.length > 0 && (
                    <span className="font-mono-num text-[11px]" style={{ color: 'var(--amber-text)' }}>
                      +{dayOpenQuestions.createdToday.length} today
                    </span>
                  )}
                </div>
                {dayOpenQuestions.all.length > 0 ? (
                  <ul className="space-y-1.5 text-xs">
                    {dayOpenQuestions.all.slice(0, 4).map((q) => (
                      <li key={q.id} className="space-y-0.5">
                        <div className="font-medium truncate">{q.topic}</div>
                        <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                          {q.text}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    No open questions carried right now.
                  </p>
                )}
              </div>
            </div>

            {/* Next Move Row */}
            {nextMove && (
              <div
                data-testid="v2-next-move"
                className="reveal-missed-points rounded-[var(--radius-control)] border p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--accent-text)' }}>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Next move · {nextMove.topic}</span>
                  </div>
                  <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                    {nextMove.action}
                  </p>
                </div>
                {onPinFocusTopic && (
                  <button
                    type="button"
                    disabled={isNextMovePinned}
                    onClick={() => onPinFocusTopic(nextMove.topic, nextMove.skillTag)}
                    data-testid="pin-next-move-focus"
                    className="inline-flex shrink-0 min-h-[40px] items-center gap-1.5 rounded-[var(--radius-control)] border px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
                    style={{
                      backgroundColor: isNextMovePinned ? 'var(--emerald-soft)' : 'var(--bg-surface)',
                      borderColor: isNextMovePinned ? 'var(--emerald-solid)' : 'var(--border-strong)',
                      color: isNextMovePinned ? 'var(--emerald-text)' : 'var(--text-primary)',
                    }}
                  >
                    <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                    {isNextMovePinned ? 'Pinned for tomorrow' : 'Set as tomorrow’s focus'}
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Legacy v1 Four pillars revealed in a stagger */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
              {pillars.map((p) => {
                const pct = Math.min(100, Math.round((p.value / p.max) * 100));
                return (
                  <div
                    key={p.key}
                    className="reveal-pillar-card rounded-[var(--radius-control)] border p-3.5 space-y-2"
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
                      style={{ backgroundColor: 'var(--track-inactive)' }}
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

            {/* Legacy v1 What would have added points */}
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
          </>
        )}
      </Card>
    </div>
  );
}

export default ScoreRevealGsap;
