interface JourneyProgressRingProps {
  greensCount: number;
  greensNeeded: number;
  size?: number;
}

export function JourneyProgressRing({
  greensCount,
  greensNeeded,
  size = 60,
}: JourneyProgressRingProps) {
  const strokeWidth = 5.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = greensNeeded > 0 ? Math.min(1, greensCount / greensNeeded) : 0;
  const percent = Math.round(ratio * 100);
  const offset = circumference * (1 - ratio);

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`Career Journey ${greensCount} of ${greensNeeded} greens (${percent}%)`}
        className="-rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--track-inactive)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--emerald-solid)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 320ms ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span
          className="font-mono-num text-xs font-semibold"
          style={{ color: 'var(--emerald-text)' }}
        >
          {percent}%
        </span>
      </div>
    </div>
  );
}
