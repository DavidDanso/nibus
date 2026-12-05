import { useEffect, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Lock, Monitor, Moon, Plus, Sun, Trash2, Volume2, VolumeX, X, FlaskConical } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { CategoryIcon } from '../components/money/CategoryIcon';
import { APP_CONFIG } from '../config/app-config';
import { CLOUD_ENGINEER_SKILLS, db } from '../db/database';
import { updateGoalSkillTags } from '../db/career-actions';
import { loadDemoData, removeDemoData } from '../db/demo-actions';
import {
  SUPPORTED_CURRENCIES,
  formatMoney,
  getCurrencyLockStatus,
} from '../domain/currencies';
import { formatDateWithYear, getLocalToday } from '../domain/dates';
import { roundMoney } from '../domain/money-math';
import { useTheme } from '../hooks/useTheme';
import type { CurrencyCode, ExpenseType, ThemePreference } from '../domain/types';

const CUSTOM_COLORS = ['#0F766E', '#2563EB', '#7C3AED', '#DB2777', '#D97706', '#059669'];

export function SettingsPage() {
  const settings = useLiveQuery(() => db.settings.get('default'));
  const activeGoal = useLiveQuery(() =>
    db.goals.where('status').equals('active').first()
  );
  const categories = useLiveQuery(() =>
    db.categories.filter((c) => !c.isSystem).toArray()
  );
  const demoCounts = useLiveQuery(async () => {
    if (!import.meta.env.DEV) return null;
    const [money, career, advice] = await Promise.all([
      db.moneyDays.filter((d) => d.demo === true).count(),
      db.goalDays.filter((d) => d.demo === true).count(),
      db.periodAdvice.filter((p) => p.demo === true).count(),
    ]);
    return { money, career, advice };
  });

  const { theme, systemScheme, setTheme } = useTheme(settings?.theme ?? 'system');

  const [demoBusy, setDemoBusy] = useState(false);
  const [demoMessage, setDemoMessage] = useState<string | null>(null);

  const [capInput, setCapInput] = useState('');
  const [capSaved, setCapSaved] = useState(false);

  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<ExpenseType>('want');
  const [newCatColor, setNewCatColor] = useState(CUSTOM_COLORS[0]);
  const [catError, setCatError] = useState<string | null>(null);

  const [newSkill, setNewSkill] = useState('');
  const [skillError, setSkillError] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      setCapInput(settings.dailyCap !== null ? String(settings.dailyCap) : '');
    }
  }, [settings?.dailyCap]);

  if (!settings) return null;

  const today = getLocalToday();
  const lockStatus = getCurrencyLockStatus(
    settings.currencyFirstSetAt,
    settings.currencyLastChangedAt,
    today
  );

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

  const handleCurrencyChange = async (nextCurrency: CurrencyCode) => {
    if (lockStatus.isLocked || nextCurrency === settings.currency) return;
    await db.settings.update('default', {
      currency: nextCurrency,
      currencyLastChangedAt: today,
    });
  };

  const handleSaveCap = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = capInput.trim();
    const nextCap = trimmed === '' ? null : roundMoney(Number(trimmed));
    if (nextCap !== null && (!Number.isFinite(nextCap) || nextCap <= 0)) return;
    await db.settings.update('default', { dailyCap: nextCap });
    setCapSaved(true);
    window.setTimeout(() => setCapSaved(false), 2000);
  };

  const handleAddCategory = async (e: FormEvent) => {
    e.preventDefault();
    setCatError(null);
    const trimmed = newCatName.trim();
    if (!trimmed) {
      setCatError('Enter a category name.');
      return;
    }
    if (categories?.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      setCatError('A category with that name already exists.');
      return;
    }
    await db.categories.add({
      id: `custom-${crypto.randomUUID().slice(0, 8)}`,
      name: trimmed,
      icon: 'Tag',
      color: newCatColor,
      defaultType: newCatType,
      isCustom: true,
    });
    setNewCatName('');
  };

  const handleDeleteCustomCategory = async (id: string) => {
    await db.categories.delete(id);
  };

  const handleRestTokensChange = async (count: number) => {
    await db.settings.update('default', { restTokensPerWeek: count });
  };

  const handleAddSkill = async (skillValue?: string) => {
    if (!activeGoal) return;
    setSkillError(null);
    const trimmed = (skillValue ?? newSkill).trim();
    if (!trimmed) return;
    if (activeGoal.skillTags.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      setSkillError('That skill tag is already in your goal.');
      return;
    }
    if (activeGoal.skillTags.length >= APP_CONFIG.defaults.maxSkillTags) {
      setSkillError(`You can have at most ${APP_CONFIG.defaults.maxSkillTags} core skill tags.`);
      return;
    }
    await updateGoalSkillTags(activeGoal.id, [...activeGoal.skillTags, trimmed]);
    if (!skillValue) setNewSkill('');
  };

  const handleRemoveSkill = async (skill: string) => {
    if (!activeGoal) return;
    setSkillError(null);
    if (activeGoal.skillTags.length <= APP_CONFIG.defaults.minSkillTags) {
      setSkillError(`Keep at least ${APP_CONFIG.defaults.minSkillTags} core skill tags.`);
      return;
    }
    await updateGoalSkillTags(
      activeGoal.id,
      activeGoal.skillTags.filter((s) => s !== skill)
    );
  };

  const toggleSound = async () => {
    await db.settings.update('default', { sound: !settings.sound });
  };

  const handleLoadDemo = async () => {
    setDemoBusy(true);
    setDemoMessage(null);
    try {
      const res = await loadDemoData();
      setDemoMessage(
        `Loaded ${res.moneyAdded} money days, ${res.careerAdded} career days, and ${res.periodAdviceAdded} period coach notes (all tagged demo: true).`
      );
    } catch (err) {
      setDemoMessage(err instanceof Error ? err.message : 'Could not load demo data.');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleRemoveDemo = async () => {
    setDemoBusy(true);
    setDemoMessage(null);
    try {
      const res = await removeDemoData();
      setDemoMessage(
        `Removed ${res.moneyRemoved} demo money days, ${res.careerRemoved} demo career days, and ${res.periodAdviceRemoved} demo period notes. Regenerated ${res.realNotesRegenerated} real day coach notes so zero demo numbers remain.`
      );
    } finally {
      setDemoBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Appearance, currency lock, spending cap, categories, rest tokens, and career skill tags.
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

      {/* Money Settings: Currency Lock + Daily Cap */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="space-y-4">
          <div>
            <h2 className="text-base font-semibold">Currency</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Initial currency is locked for {APP_CONFIG.currencyLockDays.initial} days, then{' '}
              {APP_CONFIG.currencyLockDays.subsequent} days after each change.
            </p>
          </div>

          <div>
            <label htmlFor="currency-select" className="block text-xs font-medium mb-1.5">
              Primary currency
            </label>
            <select
              id="currency-select"
              value={settings.currency}
              disabled={lockStatus.isLocked}
              onChange={(e) => void handleCurrencyChange(e.target.value as CurrencyCode)}
              className="font-mono-num w-full rounded-lg border px-3 py-2 text-sm disabled:opacity-60 disabled:cursor-not-allowed"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-strong)',
              }}
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol}) — {c.name}
                </option>
              ))}
            </select>
          </div>

          {lockStatus.isLocked ? (
            <div
              className="flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs"
              style={{
                backgroundColor: 'var(--amber-soft)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--amber-text)',
              }}
            >
              <Lock className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold">
                  Unlocks in {lockStatus.daysRemaining}{' '}
                  {lockStatus.daysRemaining === 1 ? 'day' : 'days'}
                </div>
                <div className="mt-0.5 opacity-90">
                  Available on {formatDateWithYear(lockStatus.unlockDate)}.
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs" style={{ color: 'var(--emerald-text)' }}>
              Currency change is currently unlocked. Changing it will start a{' '}
              {APP_CONFIG.currencyLockDays.subsequent}-day lock.
            </p>
          )}
        </Card>

        <Card className="space-y-4">
          <div>
            <h2 className="text-base font-semibold">Daily spending cap</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Optional target for Need + Want spending. Powers the daily cap ring.
            </p>
          </div>

          <form onSubmit={handleSaveCap} className="space-y-3">
            <div>
              <label htmlFor="settings-cap" className="block text-xs font-medium mb-1.5">
                Daily cap ({settings.currency})
              </label>
              <input
                id="settings-cap"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder="Leave blank to disable"
                value={capInput}
                onChange={(e) => setCapInput(e.target.value)}
                className="font-mono-num w-full rounded-lg border px-3 py-2 text-sm"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-strong)',
                }}
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Current:{' '}
                <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                  {settings.dailyCap
                    ? formatMoney(settings.dailyCap, settings.currency)
                    : 'Not set'}
                </strong>
              </span>
              <div className="flex items-center gap-2">
                {settings.dailyCap !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setCapInput('');
                      void db.settings.update('default', { dailyCap: null });
                    }}
                    className="rounded-lg border px-3 py-1.5 text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    Clear
                  </button>
                )}
                <button
                  type="submit"
                  className="rounded-lg px-3.5 py-1.5 text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--accent-solid)',
                    color: 'var(--accent-solid-fg)',
                  }}
                >
                  {capSaved ? 'Saved' : 'Save cap'}
                </button>
              </div>
            </div>
          </form>
        </Card>
      </div>

      {/* Career Settings: Rest Tokens + Skill Tags Editor */}
      <Card className="space-y-5">
        <div>
          <h2 className="text-base font-semibold">Career tracker</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Configure weekly rest tokens and manage core skill tags for{' '}
            <strong>{activeGoal?.jobTitle ?? 'your career goal'}</strong>.
          </p>
        </div>

        {/* Rest tokens per week */}
        <div className="space-y-2">
          <div className="text-xs font-medium">Rest tokens per week (ISO week)</div>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Rest days skip a day cleanly without marking it green or red and without breaking your streak. Choose 0 for strict mode.
          </p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Rest tokens per week">
            {[
              { value: 0, label: '0 (Strict mode)' },
              { value: 1, label: '1 / week (Default)' },
              { value: 2, label: '2 / week' },
              { value: 3, label: '3 / week' },
            ].map((opt) => {
              const active = settings.restTokensPerWeek === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => void handleRestTokensChange(opt.value)}
                  className="rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                    borderColor: active ? 'var(--accent-solid)' : 'var(--border-subtle)',
                    color: active ? 'var(--accent-text)' : 'var(--text-primary)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active goal skill tags editor */}
        {activeGoal && (
          <div
            className="space-y-3 border-t pt-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-baseline justify-between">
              <div>
                <div className="text-xs font-medium">
                  Core skill tags ({APP_CONFIG.defaults.minSkillTags}–{APP_CONFIG.defaults.maxSkillTags})
                </div>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  &ldquo;Job search &amp; networking&rdquo; is always treated as on-target.
                </p>
              </div>
              <span className="font-mono-num text-xs" style={{ color: 'var(--text-muted)' }}>
                {activeGoal.skillTags.length} / {APP_CONFIG.defaults.maxSkillTags}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {activeGoal.skillTags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent-solid)',
                    color: 'var(--accent-text)',
                  }}
                >
                  {tag}
                  <button
                    type="button"
                    aria-label={`Remove skill ${tag}`}
                    onClick={() => void handleRemoveSkill(tag)}
                    className="rounded hover:opacity-75"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                aria-label="Add a new skill tag"
                value={newSkill}
                onChange={(e) => setNewSkill(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddSkill();
                  }
                }}
                placeholder="Add skill tag (e.g. Kubernetes, Monitoring)"
                className="flex-1 min-w-[200px] rounded-lg border px-3 py-1.5 text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-strong)',
                }}
              />
              <button
                type="button"
                onClick={() => void handleAddSkill()}
                className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium"
                style={{
                  backgroundColor: 'var(--accent-solid)',
                  color: 'var(--accent-solid-fg)',
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add skill
              </button>
            </div>

            {CLOUD_ENGINEER_SKILLS.some((s) => !activeGoal.skillTags.includes(s)) && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Suggestions:
                </span>
                {CLOUD_ENGINEER_SKILLS.filter((s) => !activeGoal.skillTags.includes(s)).map(
                  (tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => void handleAddSkill(tag)}
                      className="rounded-md border px-2 py-0.5 text-[11px]"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      + {tag}
                    </button>
                  )
                )}
              </div>
            )}

            {skillError && (
              <p role="alert" className="text-xs font-medium" style={{ color: 'var(--crimson-text)' }}>
                {skillError}
              </p>
            )}
          </div>
        )}
      </Card>

      {/* Custom Categories Manager */}
      <Card className="space-y-4">
        <div>
          <h2 className="text-base font-semibold">Expense categories</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            12 built-in categories plus any custom categories you add.
          </p>
        </div>

        <form onSubmit={handleAddCategory} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-5">
            <label htmlFor="new-cat-name" className="block text-xs font-medium mb-1">
              Custom category name
            </label>
            <input
              id="new-cat-name"
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="e.g. Subscriptions, Gym, Laundry"
              className="w-full rounded-lg border px-3 py-2 text-sm"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-strong)',
              }}
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="new-cat-type" className="block text-xs font-medium mb-1">
              Default tag
            </label>
            <select
              id="new-cat-type"
              value={newCatType}
              onChange={(e) => setNewCatType(e.target.value as ExpenseType)}
              className="w-full rounded-lg border px-3 py-2 text-sm"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-strong)',
              }}
            >
              <option value="need">Need</option>
              <option value="want">Want</option>
              <option value="savings">Savings</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <span className="block text-xs font-medium mb-1.5">Color</span>
            <div className="flex items-center gap-1.5">
              {CUSTOM_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Select color ${color}`}
                  aria-pressed={newCatColor === color}
                  onClick={() => setNewCatColor(color)}
                  className="h-6 w-6 rounded-full border-2"
                  style={{
                    backgroundColor: color,
                    borderColor: newCatColor === color ? 'var(--text-primary)' : 'transparent',
                  }}
                />
              ))}
            </div>
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1 rounded-lg px-3 py-2 text-xs font-medium"
              style={{
                backgroundColor: 'var(--accent-solid)',
                color: 'var(--accent-solid-fg)',
              }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add
            </button>
          </div>
        </form>

        {catError && (
          <p role="alert" className="text-xs font-medium" style={{ color: 'var(--crimson-text)' }}>
            {catError}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          {categories?.map((cat) => (
            <span
              key={cat.id}
              className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <CategoryIcon icon={cat.icon} color={cat.color} />
              <span>{cat.name}</span>
              <span className="text-[10px] uppercase" style={{ color: 'var(--text-muted)' }}>
                {cat.defaultType}
              </span>
              {cat.isCustom && (
                <button
                  type="button"
                  aria-label={`Remove ${cat.name}`}
                  onClick={() => void handleDeleteCustomCategory(cat.id)}
                  className="ml-0.5 rounded hover:opacity-75"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </span>
          ))}
        </div>
      </Card>

      {/* Dev-Only Demo Data Loader (absent from production builds) */}
      {import.meta.env.DEV && (
        <Card className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FlaskConical
                className="h-4 w-4"
                style={{ color: 'var(--amber-text)' }}
                aria-hidden="true"
              />
              <h2 className="text-base font-semibold">Developer demo data</h2>
            </div>
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor: 'var(--amber-soft)',
                color: 'var(--amber-text)',
              }}
            >
              DEV ONLY
            </span>
          </div>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Generates 45 days of tagged demo history ending yesterday (mixed profit/loss, no-spend, wallet-check shortfall, repeated small Food leaks, 3 &amp; 7 green streaks, red after streak, two reds in a row, rest day, and 3-day no-pipeline run). Real records are never overwritten or deleted.
          </p>
          {demoCounts && (
            <div className="font-mono-num text-xs" style={{ color: 'var(--text-muted)' }}>
              Tagged demo records in IndexedDB: {demoCounts.money} money · {demoCounts.career} career · {demoCounts.advice} period notes
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={demoBusy}
              onClick={() => void handleLoadDemo()}
              className="rounded-lg px-3.5 py-2 text-xs font-medium disabled:opacity-60"
              style={{
                backgroundColor: 'var(--accent-solid)',
                color: 'var(--accent-solid-fg)',
              }}
            >
              {demoBusy ? 'Working…' : 'Load demo data'}
            </button>
            <button
              type="button"
              disabled={demoBusy || ((demoCounts?.money ?? 0) === 0 && (demoCounts?.career ?? 0) === 0 && (demoCounts?.advice ?? 0) === 0)}
              onClick={() => void handleRemoveDemo()}
              className="rounded-lg border px-3.5 py-2 text-xs font-medium disabled:opacity-45"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-strong)',
              }}
            >
              Remove demo data
            </button>
          </div>
          {demoMessage && (
            <p role="status" className="text-xs font-medium" style={{ color: 'var(--accent-text)' }}>
              {demoMessage}
            </p>
          )}
        </Card>
      )}
    </div>
  );
}
