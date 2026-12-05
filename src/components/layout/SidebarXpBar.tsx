import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Award, CheckCircle2, Lock } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { db } from '../../db/database';
import { formatDateWithYear } from '../../domain/dates';
import { BADGE_DEFINITIONS, getLevelForXp } from '../../domain/progression';

export function SidebarXpBar({ collapsed }: { collapsed: boolean }) {
  const settings = useLiveQuery(() => db.settings.get('default'));
  const badges = useLiveQuery(() => db.badges.toArray()) ?? [];
  const [badgesOpen, setBadgesOpen] = useState(false);

  const xp = settings?.xp ?? 0;
  const levelInfo = getLevelForXp(xp);
  const earnedMap = new Map(badges.map((b) => [b.id, b.earnedAt]));

  return (
    <>
      <button
        type="button"
        onClick={() => setBadgesOpen(true)}
        aria-label={`Level ${levelInfo.level} ${levelInfo.name}, ${levelInfo.xp} XP, ${badges.length} of 6 badges earned. Open badges.`}
        className={`w-full rounded-lg border text-left transition-colors hover:opacity-95 ${
          collapsed ? 'p-2 flex flex-col items-center gap-1' : 'px-2.5 py-2 space-y-1.5'
        }`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {collapsed ? (
          <>
            <Award className="h-4 w-4" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
            <span className="font-mono-num text-[10px] font-semibold">
              L{levelInfo.level}
            </span>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold truncate">{levelInfo.name}</span>
              <span className="font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {levelInfo.nextLevelMinXp !== null
                  ? `${levelInfo.xp}/${levelInfo.nextLevelMinXp} XP`
                  : `${levelInfo.xp} XP`}
              </span>
            </div>
            <div
              className="h-1.5 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${levelInfo.progressPercent}%`,
                  backgroundColor: 'var(--accent-solid)',
                }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <span className="inline-flex items-center gap-1">
                <Award className="h-3 w-3" style={{ color: 'var(--emerald-text)' }} aria-hidden="true" />
                Badges
              </span>
              <span className="font-mono-num">
                {badges.length} / {BADGE_DEFINITIONS.length}
              </span>
            </div>
          </>
        )}
      </button>

      <Dialog
        open={badgesOpen}
        onClose={() => setBadgesOpen(false)}
        title="Levels & Badges"
        subtitle={`Level ${levelInfo.level}: ${levelInfo.name} · ${levelInfo.xp} XP`}
        maxWidthClass="max-w-[480px]"
      >
        <div className="space-y-4">
          <div
            className="rounded-lg border p-3.5 space-y-2"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">
                {levelInfo.name} (Level {levelInfo.level} of 5)
              </span>
              <span className="font-mono-num" style={{ color: 'var(--text-muted)' }}>
                {levelInfo.nextLevelMinXp !== null
                  ? `${levelInfo.xp} / ${levelInfo.nextLevelMinXp} XP`
                  : `${levelInfo.xp} XP (Max level)`}
              </span>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              <div
                className="h-full rounded-full"
                style={{
                  width: `${levelInfo.progressPercent}%`,
                  backgroundColor: 'var(--accent-solid)',
                }}
              />
            </div>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Foundation → Builder → Operator → Engineer → Architect. Earned from closed Money days and logged Career days.
            </p>
          </div>

          <ul className="space-y-2">
            {BADGE_DEFINITIONS.map((def) => {
              const earnedAt = earnedMap.get(def.id);
              const earned = Boolean(earnedAt);
              return (
                <li
                  key={def.id}
                  className="flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5"
                  style={{
                    backgroundColor: earned ? 'var(--emerald-soft)' : 'var(--bg-canvas)',
                    borderColor: earned ? 'var(--emerald-solid)' : 'var(--border-subtle)',
                    opacity: earned ? 1 : 0.72,
                  }}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {earned ? (
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 mt-0.5"
                        style={{ color: 'var(--emerald-text)' }}
                        aria-hidden="true"
                      />
                    ) : (
                      <Lock
                        className="h-4 w-4 shrink-0 mt-0.5"
                        style={{ color: 'var(--text-muted)' }}
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold">{def.name}</div>
                      <div className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                        {def.howTo}
                      </div>
                    </div>
                  </div>
                  {earned && earnedAt && (
                    <span
                      className="font-mono-num shrink-0 text-[11px] font-medium"
                      style={{ color: 'var(--emerald-text)' }}
                    >
                      {formatDateWithYear(earnedAt.slice(0, 10))}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </Dialog>
    </>
  );
}
