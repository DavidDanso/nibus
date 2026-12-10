import { pickSkillTilePalette } from '../../domain/scoring-v2';

type SkillIconKind =
  | 'cloud'
  | 'terminal'
  | 'nodes'
  | 'layers'
  | 'box'
  | 'loop'
  | 'code'
  | 'shield'
  | 'pulse'
  | 'generic';

function resolveSkillIconKind(skillTag: string): SkillIconKind {
  const lower = skillTag.toLowerCase();
  if (lower.includes('aws') || lower.includes('azure') || lower.includes('gcp') || lower.includes('cloud ') && !lower.includes('security')) {
    if (lower.includes('security')) return 'shield';
    return 'cloud';
  }
  if (lower.includes('security') || lower.includes('iam') || lower.includes('sec')) {
    return 'shield';
  }
  if (lower.includes('linux') || lower.includes('bash') || lower.includes('shell') || lower.includes('cli')) {
    return 'terminal';
  }
  if (lower.includes('network') || lower.includes('vpc') || lower.includes('dns') || lower.includes('tcp')) {
    return 'nodes';
  }
  if (lower.includes('terraform') || lower.includes('iac') || lower.includes('ansible') || lower.includes('cloudformation')) {
    return 'layers';
  }
  if (lower.includes('docker') || lower.includes('container') || lower.includes('kubernetes') || lower.includes('k8s')) {
    return 'box';
  }
  if (lower.includes('ci/cd') || lower.includes('cicd') || lower.includes('pipeline') || lower.includes('github actions') || lower.includes('jenkins')) {
    return 'loop';
  }
  if (lower.includes('script') || lower.includes('python') || lower.includes('code') || lower.includes('go') || lower.includes('typescript')) {
    return 'code';
  }
  if (lower.includes('monitor') || lower.includes('observ') || lower.includes('prometheus') || lower.includes('grafana') || lower.includes('logging')) {
    return 'pulse';
  }
  return 'generic';
}

const PALETTE_STYLE: Record<
  ReturnType<typeof pickSkillTilePalette>,
  { bg: string; fg: string }
> = {
  sky: { bg: 'var(--tile-sky-bg)', fg: 'var(--tile-sky-label)' },
  aqua: { bg: 'var(--tile-aqua-bg)', fg: 'var(--tile-aqua-label)' },
  periwinkle: { bg: 'var(--tile-periwinkle-bg)', fg: 'var(--tile-periwinkle-label)' },
  mist: { bg: 'var(--tile-mist-bg)', fg: 'var(--tile-mist-label)' },
  sand: { bg: 'var(--tile-sand-bg)', fg: 'var(--tile-sand-label)' },
  blush: { bg: 'var(--tile-blush-bg)', fg: 'var(--tile-blush-label)' },
};

interface SkillIconBadgeProps {
  skillTag: string;
  size?: 'sm' | 'md' | 'lg';
}

export function SkillIconBadge({ skillTag, size = 'md' }: SkillIconBadgeProps) {
  const kind = resolveSkillIconKind(skillTag);
  const palette = pickSkillTilePalette(skillTag);
  const colors = PALETTE_STYLE[palette];
  const dimClass =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-11 w-11' : 'h-10 w-10';
  const iconSize = size === 'sm' ? 16 : size === 'lg' ? 21 : 20;

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full ${dimClass}`}
      style={{ backgroundColor: colors.bg, color: colors.fg }}
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {kind === 'cloud' && (
          <path d="M17.5 19H7a4.5 4.5 0 0 1-.4-8.98A6 6 0 0 1 18.2 9.1 3.75 3.75 0 0 1 17.5 19Z" />
        )}
        {kind === 'terminal' && (
          <>
            <rect x="3" y="4" width="18" height="16" rx="2.5" />
            <polyline points="7 10 10.5 12.5 7 15" />
            <line x1="13" y1="15" x2="17" y2="15" />
          </>
        )}
        {kind === 'nodes' && (
          <>
            <circle cx="6" cy="12" r="2.2" />
            <circle cx="18" cy="6.5" r="2.2" />
            <circle cx="18" cy="17.5" r="2.2" />
            <line x1="8.1" y1="11" x2="15.9" y2="7.5" />
            <line x1="8.1" y1="13" x2="15.9" y2="16.5" />
          </>
        )}
        {kind === 'layers' && (
          <>
            <polygon points="12 3 21 7.8 12 12.6 3 7.8 12 3" />
            <polyline points="3 12.5 12 17.3 21 12.5" />
            <polyline points="3 17 12 21.3 21 17" />
          </>
        )}
        {kind === 'box' && (
          <>
            <path d="M21 8.5 12 3.5 3 8.5v7l9 5 9-5v-7Z" />
            <polyline points="3 8.5 12 13.5 21 8.5" />
            <line x1="12" y1="13.5" x2="12" y2="20.5" />
          </>
        )}
        {kind === 'loop' && (
          <>
            <path d="M17 3.5 20.5 7 17 10.5" />
            <path d="M4 11V9a2 2 0 0 1 2-2h14.5" />
            <path d="M7 20.5 3.5 17 7 13.5" />
            <path d="M20 13v2a2 2 0 0 1-2 2H3.5" />
          </>
        )}
        {kind === 'code' && (
          <>
            <polyline points="8.5 7 3.5 12 8.5 17" />
            <polyline points="15.5 7 20.5 12 15.5 17" />
            <line x1="13.5" y1="5.5" x2="10.5" y2="18.5" />
          </>
        )}
        {kind === 'shield' && (
          <>
            <path d="M12 3 5 6v5.5c0 4.6 3 8.2 7 9.5 4-1.3 7-4.9 7-9.5V6l-7-3Z" />
            <polyline points="9.2 12 11.2 14 15 10" />
          </>
        )}
        {kind === 'pulse' && (
          <polyline points="3 12.5 7 12.5 9.8 6 14.2 18 17 12.5 21 12.5" />
        )}
        {kind === 'generic' && (
          <>
            <path d="M5 4.5h14v15l-7-4-7 4v-15Z" />
            <line x1="9" y1="9" x2="15" y2="9" />
          </>
        )}
      </svg>
    </span>
  );
}
