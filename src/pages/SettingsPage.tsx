import { useLiveQuery } from 'dexie-react-hooks';
import { Monitor, Moon, Sun, Volume2, VolumeX, Lock } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { db } from '../db/database';
import { formatMoney } from '../domain/currencies';
import { useTheme } from '../hooks/useTheme';
import type { ThemePreference } from '../domain/types';

export function SettingsPage() {
  const settings = useLiveQuery(() => db.settings.get('default'));
  const activeGoal = useLiveQuery(() =>
    db.goals.where('status').equals('active').first()
  );

  const { theme, systemScheme, setTheme } = useTheme(settings?.theme ?? 'system');

  if (!settings) return null;

  const themeOptions: Array<{
    value: ThemePreference;
    label: string;
    detail?: string;
    icon: typeof Sun;
  }> = [
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
    {
      value: 'system',
      label: 'System',
      detail: `Currently ${systemScheme}`,
      icon: Monitor,
    },
  ];

  const toggleSound = async () => {
    await db.settings.update('default', { sound: !settings.sound });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Appearance, currency rules, career targets, and local backup preferences.
        </p>
      </div>

      {/* Appearance */}
      <Card className="space-y-4">
        <div>
          <h2 className="text-base font-semibold">Appearance</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Choose light mode, dark mode, or follow your operating system automatically.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5" role="group" aria-label="Theme">
          {themeOptions.map((opt) => {
            const Icon = opt.icon;
            const active = theme === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => void setTheme(opt.value)}
                className="flex items-center gap-3 rounded-lg border px-4 py-3 text-left transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                  borderColor: active ? 'var(--accent-solid)' : 'var(--border-subtle)',
                }}
              >
                <Icon
                  className="h-4 w-4 shrink-0"
                  style={{ color: active ? 'var(--accent-text)' : 'var(--text-muted)' }}
                  aria-hidden="true"
                />
                <div>
                  <div className="text-sm font-medium">{opt.label}</div>
                  {opt.detail && (
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {opt.detail}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div
          className="flex items-center justify-between border-t pt-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5">
            {settings.sound ? (
              <Volume2 className="h-4 w-4" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            )}
            <div>
              <div className="text-sm font-medium">Subtle sound feedback</div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Off by default. Plays quiet tones on saves and milestone completions.
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.sound}
            onClick={() => void toggleSound()}
            className="inline-flex h-7 w-12 items-center rounded-full border p-0.5 transition-colors"
            style={{
              backgroundColor: settings.sound ? 'var(--accent-solid)' : 'var(--bg-subtle)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <span className="visually-hidden">Toggle subtle sound feedback</span>
            <span
              className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                settings.sound ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </Card>

      {/* Current configuration summary (interactive controls wired in M2, M3, M6) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Card className="space-y-3">
          <h2 className="text-base font-semibold">Money configuration</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt style={{ color: 'var(--text-muted)' }}>Active currency</dt>
              <dd className="font-mono-num font-medium">{settings.currency}</dd>
            </div>
            <div className="flex justify-between">
              <dt style={{ color: 'var(--text-muted)' }}>Currency set on</dt>
              <dd className="font-mono-num">{settings.currencyFirstSetAt}</dd>
            </div>
            <div className="flex justify-between">
              <dt style={{ color: 'var(--text-muted)' }}>Daily spending cap</dt>
              <dd className="font-mono-num">
                {settings.dailyCap
                  ? formatMoney(settings.dailyCap, settings.currency)
                  : 'Not set'}
              </dd>
            </div>
          </dl>
          <div
            className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs"
            style={{
              backgroundColor: 'var(--amber-soft)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--amber-text)',
            }}
          >
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Currency lock, cap editing, and custom categories activate in Milestone 2.</span>
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-base font-semibold">Career configuration</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt style={{ color: 'var(--text-muted)' }}>Active goal</dt>
              <dd className="font-medium">{activeGoal?.jobTitle ?? 'None'}</dd>
            </div>
            <div className="flex justify-between">
              <dt style={{ color: 'var(--text-muted)' }}>Rest tokens / week</dt>
              <dd className="font-mono-num">{settings.restTokensPerWeek}</dd>
            </div>
            <div>
              <dt className="mb-1.5" style={{ color: 'var(--text-muted)' }}>
                Skill tags
              </dt>
              <dd className="flex flex-wrap gap-1.5">
                {activeGoal?.skillTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md border px-2 py-0.5 text-xs"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    {tag}
                  </span>
                ))}
              </dd>
            </div>
          </dl>
        </Card>
      </div>
    </div>
  );
}
