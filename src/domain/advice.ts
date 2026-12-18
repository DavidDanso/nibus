import { APP_CONFIG } from '../config/app-config';
import { formatMoney } from './currencies';
import {
  addDays,
  formatDateWithYear,
  getIsoWeekKey,
  getMonthKey,
  getWeekDateRange,
  getYearKey,
} from './dates';
import {
  computeDailyCapStatus,
  computeDayTotals,
  computePeriodAggregates,
} from './money';
import { fromMinorUnits, roundMoney, subMoney, toMinorUnits } from './money-math';
import { computeJourneyProgress } from './career';
import {
  computeCalibrationStats,
  computeWeeklyPipelineProgress,
  getOpenQuestionAgeDays,
  isOpenQuestionStuck,
} from './learning';
import { SCORING_CONFIG } from './scoring';
import type {
  AdviceNote,
  AdviceTone,
  Category,
  CurrencyCode,
  Goal,
  GoalDay,
  MoneyDay,
  OpenQuestion,
  PipelineLog,
  ReRateRecord,
  WeeklyTargets,
} from './types';

export type MoneyRuleId =
  | 'money_wallet_unknown'
  | 'money_over_cap'
  | 'money_loss_day'
  | 'money_want_high'
  | 'money_no_income_day'
  | 'money_savings_low'
  | 'money_no_spend_day'
  | 'money_profit_day'
  | 'money_leaks_week'
  | 'money_week_vs_last_week'
  | 'money_month_biggest_category'
  | 'money_year_summary';

export type CareerRuleId =
  | 'career_at_risk'
  | 'career_gate_held'
  | 'career_ai_overconfident'
  | 'career_ai_topic_weak'
  | 'career_ai_check_unavailable'
  | 'career_two_reds'
  | 'career_first_red_after_streak'
  | 'career_hours_without_understanding'
  | 'career_high_hours_low_output'
  | 'career_ai_strong_check'
  | 'career_open_question_stuck'
  | 'career_overconfident_calibration'
  | 'career_no_pipeline_3_days'
  | 'career_pipeline_behind_week'
  | 'career_green_streak_milestone'
  | 'career_pipeline_week_done'
  | 'career_weakest_pillar'
  | 'career_pace_behind'
  | 'career_pace_on_track'
  | 'career_week_summary'
  | 'career_month_summary'
  | 'career_year_summary';

export type AdviceRuleId = MoneyRuleId | CareerRuleId;

export type VariantChooser = (
  ruleId: AdviceRuleId,
  variantCount: number,
  lastVariantIndex?: number
) => number;

export interface AdviceOptions {
  lastVariantByRule?: Record<string, number>;
  chooseVariant?: VariantChooser;
  seed?: number;
}

export interface RenderedVariant {
  headline: string;
  message: string;
  nextAction: string;
  tone: AdviceTone;
}

export function defaultVariantChooser(
  _ruleId: AdviceRuleId,
  variantCount: number,
  lastVariantIndex?: number,
  seed?: number
): number {
  if (variantCount <= 1) return 0;
  if (lastVariantIndex === undefined || lastVariantIndex < 0 || lastVariantIndex >= variantCount) {
    if (seed !== undefined) {
      return Math.abs(Math.floor(seed)) % variantCount;
    }
    return 0;
  }
  if (seed !== undefined) {
    const candidate = Math.abs(Math.floor(seed)) % variantCount;
    return candidate === lastVariantIndex ? (candidate + 1) % variantCount : candidate;
  }
  return (lastVariantIndex + 1) % variantCount;
}

function selectVariant(
  ruleId: AdviceRuleId,
  variants: readonly RenderedVariant[],
  options?: AdviceOptions
): AdviceNote {
  const lastIndex = options?.lastVariantByRule?.[ruleId];
  const rawIdx = options?.chooseVariant
    ? options.chooseVariant(ruleId, variants.length, lastIndex)
    : defaultVariantChooser(ruleId, variants.length, lastIndex, options?.seed);

  let idx = Math.abs(Math.floor(rawIdx)) % variants.length;
  if (variants.length > 1 && lastIndex !== undefined && idx === lastIndex) {
    idx = (idx + 1) % variants.length;
  }

  const chosen = variants[idx];
  return {
    ruleId,
    variantIndex: idx,
    headline: chosen.headline,
    message: chosen.message,
    nextAction: chosen.nextAction,
    tone: chosen.tone,
  };
}

function pickByPriority<T extends AdviceRuleId>(
  candidates: Map<T, readonly RenderedVariant[]>,
  priorityOrder: readonly T[],
  options?: AdviceOptions
): AdviceNote {
  for (const ruleId of priorityOrder) {
    const variants = candidates.get(ruleId);
    if (variants && variants.length > 0) {
      return selectVariant(ruleId, variants, options);
    }
  }
  const firstEntry = Array.from(candidates.entries())[0];
  return selectVariant(firstEntry[0], firstEntry[1], options);
}

// ============================================================================
// MONEY ADVICE INPUTS & RULES
// ============================================================================

export interface MoneyDayAdviceInput {
  feature: 'money';
  day: MoneyDay;
  dailyCap: number | null;
}

export interface MoneyWeekAdviceInput {
  feature: 'money';
  periodKey: string;
  currency: CurrencyCode;
  days: readonly MoneyDay[];
  previousWeekDays: readonly MoneyDay[];
  categories: readonly Category[];
}

export interface MoneyMonthAdviceInput {
  feature: 'money';
  periodKey: string;
  currency: CurrencyCode;
  days: readonly MoneyDay[];
  categories: readonly Category[];
}

export interface MoneyYearAdviceInput {
  feature: 'money';
  periodKey: string;
  currency: CurrencyCode;
  days: readonly MoneyDay[];
  categories: readonly Category[];
}

function moneyWalletUnknownVariants(unknownStr: string, closingStr: string): RenderedVariant[] {
  return [
    {
      headline: 'Unlogged spending spotted',
      message: `Your wallet check caught ${unknownStr} that was not logged during the day, bringing your reconciled balance to ${closingStr}. That gap usually comes from small cash or mobile money outflows forgotten by evening.`,
      nextAction: 'Log your very next expense within 5 seconds using the E shortcut right as you pay.',
      tone: 'caution',
    },
    {
      headline: 'Balance reconciled with an Unknown entry',
      message: `Nimbus recorded ${unknownStr} under Unknown so your closing balance stays accurate at ${closingStr}. Closing the day still gave you the real number instead of leaving a blind spot.`,
      nextAction: 'Keep Nimbus open in a desktop tab tomorrow and enter each purchase before leaving the counter.',
      tone: 'caution',
    },
    {
      headline: 'Missing cash trail captured',
      message: `There was a ${unknownStr} gap between your expected balance and the ${closingStr} you have on hand. Catching it now keeps your weekly totals honest without manual guesswork.`,
      nextAction: 'Tomorrow, press E right after any transport, food, or airtime payment so nothing slips by evening.',
      tone: 'caution',
    },
    {
      headline: 'Reconciled after a wallet gap',
      message: `A difference of ${unknownStr} was logged as Unknown to match your actual ${closingStr} balance. Logging in real time is much easier than trying to recall receipts at night.`,
      nextAction: 'Build a quick habit tomorrow: pay first, then immediately tap + Expense before moving on.',
      tone: 'caution',
    },
  ];
}

function moneyOverCapVariants(spentStr: string, capStr: string, overStr: string): RenderedVariant[] {
  return [
    {
      headline: 'Above today’s spending cap',
      message: `Need and Want spending reached ${spentStr} today, which is ${overStr} above your ${capStr} daily cap. One high day does not undo your month, and you now have clear visibility into where it went.`,
      nextAction: 'Scan today’s entries once and decide on one discretionary item to pause tomorrow.',
      tone: 'caution',
    },
    {
      headline: 'Daily cap exceeded',
      message: `Today’s spending totaled ${spentStr} against your ${capStr} target, putting you ${overStr} over the limit. Knowing the exact overrun makes it straightforward to rebalance across the week.`,
      nextAction: 'Aim to keep tomorrow’s Need and Want spending below your cap to offset today’s overrun.',
      tone: 'caution',
    },
    {
      headline: 'Heavier spend than planned',
      message: `You logged ${spentStr} in spending today, passing your ${capStr} daily cap by ${overStr}. Calm tracking on heavier days is what prevents quiet drift over a full month.`,
      nextAction: 'Check your daily cap ring at midday tomorrow before making any Want purchase.',
      tone: 'caution',
    },
    {
      headline: 'Cap crossed by a measurable margin',
      message: `Spending finished at ${spentStr} compared with your ${capStr} cap, a difference of ${overStr}. Because the numbers are recorded, tomorrow can start with a clean plan.`,
      nextAction: 'Set aside only your essential Need budget for tomorrow morning and defer non-urgent purchases.',
      tone: 'caution',
    },
  ];
}

function moneyLossDayVariants(incomeStr: string, spentStr: string, lossStr: string): RenderedVariant[] {
  return [
    {
      headline: 'Expenses outpaced income today',
      message: `You brought in ${incomeStr} and spent ${spentStr}, leaving a net result of ${lossStr} for the day. With irregular income, uneven days are normal as long as the weekly trend stays clear.`,
      nextAction: 'Review today’s largest expense category and keep tomorrow focused on essentials.',
      tone: 'caution',
    },
    {
      headline: 'Net deficit recorded cleanly',
      message: `Today closed at ${lossStr} after ${incomeStr} in income and ${spentStr} in Need and Want spending. Having the honest figure logged puts you back in control of the rest of the week.`,
      nextAction: 'Plan one low-spend or no-spend day within the next 3 days to steady your weekly net.',
      tone: 'caution',
    },
    {
      headline: 'Outflows ran ahead of inflows',
      message: `Spending of ${spentStr} exceeded your ${incomeStr} income by ${lossStr} today. Tracking deficits calmly is how you spot timing gaps before they turn into surprises.`,
      nextAction: 'Check your Week view tomorrow morning to see how much room remains in your weekly balance.',
      tone: 'caution',
    },
    {
      headline: 'Deficit day closed and accounted for',
      message: `With ${incomeStr} earned and ${spentStr} spent, today finished at ${lossStr}. The day is closed cleanly, so you can carry forward with real numbers rather than guesses.`,
      nextAction: 'Hold off on any Want category purchases tomorrow until your next income entry arrives.',
      tone: 'caution',
    },
  ];
}

function moneyWantHighVariants(
  wantPct: number,
  wantStr: string,
  spentStr: string,
  thresholdPct: number
): RenderedVariant[] {
  return [
    {
      headline: 'Want spending took a large share',
      message: `Wants accounted for ${wantPct}% of your spending (${wantStr} out of ${spentStr}), above your ${thresholdPct}% guideline. Spotting discretionary share early keeps small treats from crowding out essentials.`,
      nextAction: 'Wait 24 hours before your next Want purchase and check whether it still feels worth the cost.',
      tone: 'caution',
    },
    {
      headline: 'Discretionary spend crossed guideline',
      message: `Out of ${spentStr} spent, ${wantStr} (${wantPct}%) went to Want items rather than core Needs, passing the ${thresholdPct}% mark. That is useful signal rather than a verdict.`,
      nextAction: 'Pick one Want category from today and leave it untouched tomorrow.',
      tone: 'caution',
    },
    {
      headline: 'Want share above target',
      message: `Today’s Want total reached ${wantStr}, or ${wantPct}% of your ${spentStr} spend against a ${thresholdPct}% threshold. Trimming even one recurring Want item protects your runway between inflows.`,
      nextAction: 'Before logging any Want purchase tomorrow, check your running Need vs Want split on the Money page.',
      tone: 'caution',
    },
    {
      headline: 'High discretionary ratio noted',
      message: `Discretionary purchases made up ${wantPct}% of today’s ${spentStr} total (${wantStr}), exceeding ${thresholdPct}%. Clear labels make it much easier to adjust tomorrow without guesswork.`,
      nextAction: 'Keep tomorrow strictly to Need categories to pull your weekly Want share back below 35%.',
      tone: 'caution',
    },
  ];
}

function moneyNoIncomeDayVariants(spentStr: string, entryCount: number): RenderedVariant[] {
  return [
    {
      headline: 'Spending day with zero income',
      message: `You logged ${spentStr} across ${entryCount} ${entryCount === 1 ? 'entry' : 'entries'} with no income recorded today. On irregular income schedules, quiet inflow days happen often, so keeping outflows visible matters most.`,
      nextAction: 'Keep tomorrow lean on Want items so your cash buffer stretches cleanly to your next inflow.',
      tone: 'neutral',
    },
    {
      headline: 'No inflow recorded today',
      message: `Outflows totaled ${spentStr} (${entryCount} ${entryCount === 1 ? 'expense' : 'expenses'}) on a zero-income day. Closing the day keeps your running balance honest between paydays.`,
      nextAction: 'Check your remaining wallet balance tomorrow morning before committing to any optional spend.',
      tone: 'neutral',
    },
    {
      headline: 'Outflow-only day closed',
      message: `With no income arriving today, your ${entryCount} logged ${entryCount === 1 ? 'expense' : 'expenses'} came to ${spentStr}. Tracking non-income days consistently gives you a reliable picture of your true daily burn.`,
      nextAction: 'Aim for a no-spend day tomorrow if your essentials are already covered.',
      tone: 'neutral',
    },
    {
      headline: 'Daily burn logged accurately',
      message: `Today closed with ${spentStr} spent across ${entryCount} ${entryCount === 1 ? 'item' : 'items'} and no new income. Seeing your exact baseline cost on quiet days helps you plan cash runway calmly.`,
      nextAction: 'Log any side income as soon as it lands using the I shortcut to keep your net accurate.',
      tone: 'neutral',
    },
  ];
}

function moneySavingsLowVariants(
  incomeStr: string,
  savingsStr: string,
  savingsPct: number,
  suggestedStr: string
): RenderedVariant[] {
  return [
    {
      headline: 'Room to set aside a small savings transfer',
      message: `You earned ${incomeStr} today and saved ${savingsStr} (${savingsPct}%), below the ${APP_CONFIG.adviceThresholds.savingsMinPercentOfIncome}% savings guideline. Even a modest fixed transfer builds momentum when income is irregular.`,
      nextAction: `Consider moving a fixed ${suggestedStr} into Savings on your next income day.`,
      tone: 'neutral',
    },
    {
      headline: 'Savings trailed today’s income',
      message: `Out of ${incomeStr} earned, ${savingsStr} (${savingsPct}%) went to Savings. Treating savings as a small automatic first line makes it much easier to protect during variable months.`,
      nextAction: `Next time income arrives, log a small fixed ${suggestedStr} Savings entry before spending.`,
      tone: 'neutral',
    },
    {
      headline: 'Pay yourself a small fixed share',
      message: `Today’s income was ${incomeStr} with ${savingsStr} (${savingsPct}%) set aside in Savings. Remember that Savings entries are tracked separately and never count as a loss in Nimbus.`,
      nextAction: `Try transferring ${suggestedStr} to your Savings pocket next time you log income.`,
      tone: 'neutral',
    },
    {
      headline: 'Low savings share on an income day',
      message: `Savings stood at ${savingsStr} (${savingsPct}% of your ${incomeStr} income), under the ${APP_CONFIG.adviceThresholds.savingsMinPercentOfIncome}% target. Small, repeatable amounts add up faster than waiting for a big payday.`,
      nextAction: `Pick one fixed amount like ${suggestedStr} to set aside right after your next inflow.`,
      tone: 'neutral',
    },
  ];
}

function moneyNoSpendDayVariants(incomeStr: string, hasIncome: boolean): RenderedVariant[] {
  return [
    {
      headline: 'Clean no-spend day',
      message: hasIncome
        ? `You spent nothing today while bringing in ${incomeStr}, keeping 100% of today’s inflow intact. Zero-spend days are one of the simplest levers for extending runway.`
        : 'You logged zero spending today and closed the day cleanly at 0 outflows. Quiet no-spend days create steady breathing room across the week.',
      nextAction: 'Carry this momentum into tomorrow by checking what essentials you actually need before buying.',
      tone: 'positive',
    },
    {
      headline: 'Zero outflows recorded',
      message: hasIncome
        ? `Today finished with 0 spending and ${incomeStr} in income. Closing without discretionary leaks directly strengthens your weekly net.`
        : 'Today closed with 0 spent, keeping your entire cash balance untouched. Deliberate no-spend days quickly offset heavier days elsewhere in the week.',
      nextAction: 'Log your next expense right when it happens so your streak stays accurate.',
      tone: 'positive',
    },
    {
      headline: 'Runway protected with a no-spend close',
      message: hasIncome
        ? `No spending left your wallet today alongside ${incomeStr} earned. That kind of clean margin gives you real flexibility.`
        : 'Closing with 0 in Need and Want spending keeps your balance steady and preserves cash for priorities that matter.',
      nextAction: 'Keep closing every evening so your no-spend streak and weekly totals remain complete.',
      tone: 'positive',
    },
    {
      headline: 'Disciplined zero-spend day',
      message: hasIncome
        ? `You kept spending at 0 today while adding ${incomeStr} to your balance. Simple restraint like this compounds over a month.`
        : 'Zero spending today meant 100% of your starting balance stayed with you. You closed the day in seconds and kept the record unbroken.',
      nextAction: 'Review your Week view tomorrow to see how today lifted your weekly net.',
      tone: 'positive',
    },
  ];
}

function moneyProfitDayVariants(
  incomeStr: string,
  spentStr: string,
  netStr: string,
  savingsStr: string,
  hasSavings: boolean
): RenderedVariant[] {
  return [
    {
      headline: 'Positive net day closed',
      message: hasSavings
        ? `You earned ${incomeStr}, kept Need and Want spending at ${spentStr}, and still added ${savingsStr} to Savings for a net result of ${netStr}. Steady margins like this build real stability.`
        : `You brought in ${incomeStr} and kept spending to ${spentStr}, closing with a positive net of ${netStr}. Clear positive days give your week room to absorb unexpected costs.`,
      nextAction: 'Close tomorrow evening on schedule to lock in another verified data point for your week.',
      tone: 'positive',
    },
    {
      headline: 'Day finished in profit',
      message: `Income of ${incomeStr} outpaced your ${spentStr} spending, leaving ${netStr} ahead for the day. Keeping your log up to date shows exactly how much runway you added.`,
      nextAction: 'Consider setting aside a small fixed portion of today’s surplus into Savings.',
      tone: 'positive',
    },
    {
      headline: 'Healthy surplus recorded',
      message: `Today ended ${netStr} ahead (${incomeStr} in, ${spentStr} spent). Knowing your exact surplus removes guesswork from tomorrow’s decisions.`,
      nextAction: 'Keep logging expenses in real time with E tomorrow so your surplus stays visible.',
      tone: 'positive',
    },
    {
      headline: 'Clean profit close',
      message: `With ${incomeStr} earned against ${spentStr} spent, you finished the day at ${netStr}. Consistent logging turns irregular inflows into a clear financial picture.`,
      nextAction: 'Check your Week summary to see how today shifted your overall weekly balance.',
      tone: 'positive',
    },
  ];
}

function moneyLeaksWeekVariants(
  categoryName: string,
  count: number,
  totalStr: string,
  weekKey: string
): RenderedVariant[] {
  return [
    {
      headline: 'Repeated small leak spotted this week',
      message: `During ${weekKey}, ${categoryName} had ${count} small expenses that quietly totaled ${totalStr}. Individual low-ticket purchases feel invisible until they are grouped together.`,
      nextAction: `Set a simple limit on ${categoryName} trips next week or bundle them into one planned purchase.`,
      tone: 'caution',
    },
    {
      headline: `Small ${categoryName} outflows added up`,
      message: `You logged ${count} separate small ${categoryName} entries in ${weekKey}, adding up to ${totalStr}. Catching repeating micro-leaks is one of the fastest ways to free up cash without feeling restricted.`,
      nextAction: `Try skipping at least 1 of those small ${categoryName} purchases next week and watch the difference.`,
      tone: 'caution',
    },
    {
      headline: 'Micro-spending pattern detected',
      message: `${categoryName} appeared ${count} times as small purchases in ${weekKey}, reaching ${totalStr} in total. Seeing the combined figure gives you an easy, low-effort place to tighten up.`,
      nextAction: `Before your next small ${categoryName} buy, pause for 10 seconds and check if it is planned.`,
      tone: 'caution',
    },
    {
      headline: `${categoryName} frequency stood out`,
      message: `Across ${weekKey}, ${count} small ${categoryName} transactions summed to ${totalStr}. Reducing frequency usually works better than cutting the category out completely.`,
      nextAction: `Cap ${categoryName} to fewer separate purchases next week and log each one immediately with E.`,
      tone: 'caution',
    },
  ];
}

function moneyWeekVsLastWeekVariants(
  weekKey: string,
  spentStr: string,
  netStr: string,
  deltaStr: string | null,
  spentMore: boolean,
  daysClosed: number
): RenderedVariant[] {
  if (deltaStr !== null) {
    const direction = spentMore ? 'more' : 'less';
    const tone: AdviceTone = spentMore ? 'neutral' : 'positive';
    return [
      {
        headline: spentMore ? 'Weekly spending rose vs last week' : 'Weekly spending dropped vs last week',
        message: `In ${weekKey}, you spent ${spentStr} across ${daysClosed} closed ${daysClosed === 1 ? 'day' : 'days'} (${deltaStr} ${direction} than last week), finishing at a net of ${netStr}. Comparing week to week highlights trends faster than any single day.`,
        nextAction: spentMore
          ? 'Inspect your top category on the Week view and pick one expense to trim next week.'
          : 'Keep the same pacing into next week and direct part of the saved margin toward Savings.',
        tone,
      },
      {
        headline: 'Week-over-week pace check',
        message: `Your ${weekKey} spending came to ${spentStr} — ${deltaStr} ${direction} than the prior week — with a weekly net of ${netStr}. Consistent weekly tracking makes your true baseline unmistakable.`,
        nextAction: spentMore
          ? 'Schedule 1 intentional no-spend day early next week to pull spending back down.'
          : 'Review what kept spending lower this week and repeat that routine next week.',
        tone,
      },
      {
        headline: spentMore ? 'Higher weekly outflow than prior week' : 'Leaner week than last week',
        message: `Closing ${daysClosed} ${daysClosed === 1 ? 'day' : 'days'} in ${weekKey} showed ${spentStr} spent (${deltaStr} ${direction} than last week) and ${netStr} net. Clear comparisons help you adjust early rather than at month end.`,
        nextAction: spentMore
          ? 'Check your Need vs Want split this week and trim one Want category next week.'
          : 'Maintain your evening close routine next week to keep this steady discipline.',
        tone,
      },
      {
        headline: 'Weekly comparison logged',
        message: `This week (${weekKey}) finished at ${spentStr} spent and ${netStr} net, which is ${deltaStr} ${direction} spent than last week. Every closed week sharpens your awareness of cash flow.`,
        nextAction: spentMore
          ? 'Use your daily spending cap ring next week to catch high-spend days before evening.'
          : 'Keep logging purchases in the moment next week so this leaner trend holds.',
        tone,
      },
    ];
  }

  return [
    {
      headline: 'Weekly money summary recorded',
      message: `For ${weekKey}, you closed ${daysClosed} ${daysClosed === 1 ? 'day' : 'days'} with ${spentStr} spent and a net result of ${netStr}. This gives you a clean baseline for next week’s comparison.`,
      nextAction: 'Keep closing each day next week so Nimbus can compare your week-over-week trend.',
      tone: 'neutral',
    },
    {
      headline: 'Baseline week complete',
      message: `You finished ${weekKey} at ${netStr} net on ${spentStr} in spending across ${daysClosed} closed ${daysClosed === 1 ? 'day' : 'days'}. Having a full week recorded turns vague impressions into real numbers.`,
      nextAction: 'Check your Category Donut on the Money page and note your top spending category.',
      tone: 'neutral',
    },
    {
      headline: `${weekKey} money wrap-up`,
      message: `Spending for ${weekKey} totaled ${spentStr} with ${netStr} net across ${daysClosed} closed ${daysClosed === 1 ? 'day' : 'days'}. Next week’s summary will compare directly against this mark.`,
      nextAction: 'Aim for at least one no-spend day next week to strengthen your weekly net.',
      tone: 'neutral',
    },
    {
      headline: 'First weekly snapshot saved',
      message: `Across ${daysClosed} closed ${daysClosed === 1 ? 'day' : 'days'} in ${weekKey}, Need and Want outflows came to ${spentStr} for a net of ${netStr}. Consistent weekly snapshots build clarity fast.`,
      nextAction: 'Review your daily cap in Settings if you want tighter guardrails next week.',
      tone: 'neutral',
    },
  ];
}

function moneyMonthBiggestCategoryVariants(
  periodKey: string,
  topCatName: string | null,
  topCatStr: string,
  topCatPct: number,
  spentStr: string,
  netStr: string,
  daysClosed: number
): RenderedVariant[] {
  if (topCatName) {
    return [
      {
        headline: `${topCatName} led your ${periodKey} spending`,
        message: `${topCatName} was your biggest category in ${periodKey} at ${topCatStr} (${topCatPct}% of ${spentStr} total spend), with a monthly net of ${netStr} across ${daysClosed} closed days.`,
        nextAction: `Review your ${topCatName} entries and decide on one practical adjustment for next month.`,
        tone: 'neutral',
      },
      {
        headline: `Monthly top category: ${topCatName}`,
        message: `Out of ${spentStr} spent in ${periodKey}, ${topCatName} accounted for ${topCatStr} (${topCatPct}%). Your month finished at ${netStr} net with ${daysClosed} days closed.`,
        nextAction: `Keep an eye on ${topCatName} frequency during the first week of next month.`,
        tone: 'neutral',
      },
      {
        headline: `${periodKey} spending concentration`,
        message: `Your largest outflow in ${periodKey} was ${topCatName} at ${topCatStr}, representing ${topCatPct}% of total spending (${spentStr}) and leaving a ${netStr} net result.`,
        nextAction: `Check whether ${topCatName} had repeated small purchases you can consolidate next month.`,
        tone: 'neutral',
      },
      {
        headline: `Month closed with ${topCatName} on top`,
        message: `Across ${daysClosed} closed days in ${periodKey}, ${topCatName} took ${topCatPct}% of your budget (${topCatStr} of ${spentStr}) while net cash flow settled at ${netStr}.`,
        nextAction: `Set a realistic daily spending cap for next month based on this ${spentStr} monthly pace.`,
        tone: 'neutral',
      },
    ];
  }

  return [
    {
      headline: `${periodKey} closed with zero category spend`,
      message: `Across ${daysClosed} closed ${daysClosed === 1 ? 'day' : 'days'} in ${periodKey}, spending remained at ${spentStr} with a monthly net of ${netStr}. Keeping records closed preserves clean continuity.`,
      nextAction: 'Continue logging income and expenses as they happen next month.',
      tone: 'positive',
    },
    {
      headline: `Lean month recorded for ${periodKey}`,
      message: `You closed ${daysClosed} ${daysClosed === 1 ? 'day' : 'days'} in ${periodKey} with ${spentStr} spent and ${netStr} net. Zero discretionary drift keeps your buffer intact.`,
      nextAction: 'Keep your Wallet Check active once or twice a week next month to confirm accuracy.',
      tone: 'positive',
    },
    {
      headline: `${periodKey} money wrap-up`,
      message: `Monthly spending stayed at ${spentStr} across ${daysClosed} closed ${daysClosed === 1 ? 'day' : 'days'}, finishing ${periodKey} at ${netStr} net.`,
      nextAction: 'Review your savings rate next month whenever new income arrives.',
      tone: 'positive',
    },
    {
      headline: `Quiet outflow month in ${periodKey}`,
      message: `With ${daysClosed} closed ${daysClosed === 1 ? 'day' : 'days'} and ${spentStr} in outflows, ${periodKey} closed at ${netStr} net.`,
      nextAction: 'Export a quick JSON backup in Settings if you have not backed up recently.',
      tone: 'positive',
    },
  ];
}

function moneyYearSummaryVariants(
  yearKey: string,
  netStr: string,
  spentStr: string,
  bestMonthLabel: string,
  bestMonthNetStr: string,
  topCatName: string,
  topCatStr: string,
  daysClosed: number
): RenderedVariant[] {
  return [
    {
      headline: `${yearKey} annual money summary`,
      message: `Across ${daysClosed} closed days in ${yearKey}, you finished at ${netStr} net on ${spentStr} spent. Your strongest month was ${bestMonthLabel} (${bestMonthNetStr}) and your largest category was ${topCatName} (${topCatStr}).`,
      nextAction: `Use ${bestMonthLabel}’s habits as your benchmark and export an annual JSON backup in Settings.`,
      tone: 'neutral',
    },
    {
      headline: `Full-year cash flow review (${yearKey})`,
      message: `${yearKey} closed with ${netStr} net across ${daysClosed} logged days, with ${topCatName} leading total spend at ${topCatStr} and ${bestMonthLabel} standing out at ${bestMonthNetStr}.`,
      nextAction: `Review your ${topCatName} total and set a clear daily spending cap for the new year.`,
      tone: 'neutral',
    },
    {
      headline: `How ${yearKey} added up`,
      message: `You tracked ${daysClosed} closed days in ${yearKey}, totaling ${spentStr} in spending and ${netStr} net. ${bestMonthLabel} was your best month (${bestMonthNetStr}), while ${topCatName} accounted for ${topCatStr}.`,
      nextAction: 'Look back at what drove your best month and plan one repeatable savings habit next year.',
      tone: 'neutral',
    },
    {
      headline: `${yearKey} money milestone`,
      message: `Your recorded year finished at ${netStr} net (${spentStr} spent across ${daysClosed} closed days), led by ${bestMonthLabel} at ${bestMonthNetStr} and ${topCatName} at ${topCatStr}.`,
      nextAction: 'Archive a JSON backup from Settings so your full-year record stays safely stored.',
      tone: 'neutral',
    },
  ];
}

// ============================================================================
// CAREER ADVICE INPUTS & RULES
// ============================================================================

export interface CareerDayAdviceInput {
  feature: 'career';
  day: GoalDay;
  goal: Goal;
  allGoalDays: readonly GoalDay[];
  restTokensPerWeek: number;
  openQuestions?: readonly OpenQuestion[];
  reRates?: readonly ReRateRecord[];
  pipelineLogs?: readonly PipelineLog[];
  weeklyTargets?: WeeklyTargets;
}

export interface CareerPeriodAdviceInput {
  feature: 'career';
  periodKey: string;
  goal: Goal;
  days: readonly GoalDay[];
}

interface PillarSummary {
  name: string;
  value: number;
  max: number;
  ratio: number;
}

function findWeakestPillarForDay(day: GoalDay): PillarSummary {
  const pillars: PillarSummary[] = [
    {
      name: 'Execution & Output',
      value: day.breakdown.execution,
      max: SCORING_CONFIG.pillarMax.execution,
      ratio: day.breakdown.execution / SCORING_CONFIG.pillarMax.execution,
    },
    {
      name: 'Skill Depth',
      value: day.breakdown.skillDepth,
      max: SCORING_CONFIG.pillarMax.skillDepth,
      ratio: day.breakdown.skillDepth / SCORING_CONFIG.pillarMax.skillDepth,
    },
    {
      name: 'Hiring Pipeline',
      value: day.breakdown.pipeline,
      max: SCORING_CONFIG.pillarMax.pipeline,
      ratio: day.breakdown.pipeline / SCORING_CONFIG.pillarMax.pipeline,
    },
    {
      name: 'Specificity & Clarity',
      value: day.breakdown.specificity,
      max: SCORING_CONFIG.pillarMax.specificity,
      ratio: day.breakdown.specificity / SCORING_CONFIG.pillarMax.specificity,
    },
  ];
  return pillars.sort((a, b) => a.ratio - b.ratio)[0];
}

function findWeakestPillarForPeriod(days: readonly GoalDay[]): {
  name: string;
  avgValue: number;
  max: number;
  avgPercent: number;
} {
  const scored = days.filter((d) => d.result !== 'rest');
  if (scored.length === 0) {
    return { name: 'Execution & Output', avgValue: 0, max: 40, avgPercent: 0 };
  }
  const avgExec = scored.reduce((s, d) => s + d.breakdown.execution, 0) / scored.length;
  const avgDepth = scored.reduce((s, d) => s + d.breakdown.skillDepth, 0) / scored.length;
  const avgPipe = scored.reduce((s, d) => s + d.breakdown.pipeline, 0) / scored.length;
  const avgSpec = scored.reduce((s, d) => s + d.breakdown.specificity, 0) / scored.length;

  const list = [
    { name: 'Execution & Output', avgValue: Math.round(avgExec), max: SCORING_CONFIG.pillarMax.execution, ratio: avgExec / SCORING_CONFIG.pillarMax.execution },
    { name: 'Skill Depth', avgValue: Math.round(avgDepth), max: SCORING_CONFIG.pillarMax.skillDepth, ratio: avgDepth / SCORING_CONFIG.pillarMax.skillDepth },
    { name: 'Hiring Pipeline', avgValue: Math.round(avgPipe), max: SCORING_CONFIG.pillarMax.pipeline, ratio: avgPipe / SCORING_CONFIG.pillarMax.pipeline },
    { name: 'Specificity & Clarity', avgValue: Math.round(avgSpec), max: SCORING_CONFIG.pillarMax.specificity, ratio: avgSpec / SCORING_CONFIG.pillarMax.specificity },
  ].sort((a, b) => a.ratio - b.ratio);

  return {
    name: list[0].name,
    avgValue: list[0].avgValue,
    max: list[0].max,
    avgPercent: Math.round(list[0].ratio * 100),
  };
}

function getConsecutiveGreenStreakEndingAt(
  allGoalDays: readonly GoalDay[],
  date: string,
  goalId: string
): number {
  const byDate = new Map(
    allGoalDays.filter((d) => d.goalId === goalId).map((d) => [d.date, d])
  );
  let cursor = date;
  let streak = 0;
  while (byDate.has(cursor)) {
    const entry = byDate.get(cursor)!;
    if (entry.result === 'green') {
      streak += 1;
      cursor = addDays(cursor, -1);
    } else if (entry.result === 'rest') {
      cursor = addDays(cursor, -1);
    } else {
      break;
    }
  }
  return streak;
}

function getPreviousWorkDay(
  allGoalDays: readonly GoalDay[],
  beforeDate: string,
  goalId: string
): GoalDay | null {
  const byDate = new Map(
    allGoalDays.filter((d) => d.goalId === goalId).map((d) => [d.date, d])
  );
  // Walk backwards day-by-day, bridging ONLY rest-token days.
  // An unlogged calendar gap breaks adjacency so streak/two-red rules never cite across missing days.
  let cursor = addDays(beforeDate, -1);
  while (byDate.has(cursor)) {
    const entry = byDate.get(cursor)!;
    if (entry.result !== 'rest') {
      return entry;
    }
    cursor = addDays(cursor, -1);
  }
  return null;
}

function countConsecutiveDaysWithoutPipeline(
  allGoalDays: readonly GoalDay[],
  targetDay: GoalDay,
  goalId: string
): number {
  const byDate = new Map(
    allGoalDays.filter((d) => d.goalId === goalId).map((d) => [d.date, d])
  );
  byDate.set(targetDay.date, targetDay);

  let cursor = targetDay.date;
  let count = 0;
  while (byDate.has(cursor)) {
    const entry = byDate.get(cursor)!;
    if (entry.result === 'rest') {
      cursor = addDays(cursor, -1);
      continue;
    }
    if (entry.breakdown.pipeline === 0) {
      count += 1;
      cursor = addDays(cursor, -1);
    } else {
      break;
    }
  }
  return count;
}

function careerAtRiskVariants(
  greensRemaining: number,
  daysLeft: number,
  deadlineStr: string
): RenderedVariant[] {
  return [
    {
      headline: 'Schedule needs a calm adjustment',
      message: `You need ${greensRemaining} more emerald days with ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} remaining before ${deadlineStr}. Resetting the timeline keeps your target realistic and your daily momentum steady.`,
      nextAction: 'Use the Goal at Risk card on the Career page to extend your deadline or adjust your daily target.',
      tone: 'caution',
    },
    {
      headline: 'Timeline tighter than greens remaining',
      message: `There are ${greensRemaining} greens left on your Journey bar and ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} until ${deadlineStr}. Adjusting your plan openly is far better than burning out or abandoning the goal.`,
      nextAction: 'Extend your deadline by 2 to 3 weeks in the Goal at Risk card so every green counts.',
      tone: 'caution',
    },
    {
      headline: 'Recalibrate your goal deadline',
      message: `At ${greensRemaining} greens needed across ${daysLeft} remaining ${daysLeft === 1 ? 'day' : 'days'} (deadline ${deadlineStr}), the calendar math no longer fits without an update. Your earned greens remain safely locked in.`,
      nextAction: 'Pick a realistic new deadline on the Career page and focus on earning 1 green tomorrow.',
      tone: 'caution',
    },
    {
      headline: 'Goal at risk of running out of calendar days',
      message: `Your Journey bar still requires ${greensRemaining} greens, while only ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} remain before ${deadlineStr}. Extending the runway preserves your history and removes unnecessary pressure.`,
      nextAction: 'Open the Goal at Risk card now and choose either a deadline extension or a revised target.',
      tone: 'caution',
    },
  ];
}

function careerTwoRedsVariants(score: number, prevScore: number): RenderedVariant[] {
  return [
    {
      headline: 'Two crimson days in a row — shrink tomorrow’s start',
      message: `Today scored ${score} following ${prevScore} on your previous work day. Back-to-back low days usually mean the starting task felt too big, not that your progress is gone.`,
      nextAction: 'Set tomorrow’s committed task to one small 30-minute Build deliverable you can finish early.',
      tone: 'caution',
    },
    {
      headline: 'Reset momentum with a smaller first step',
      message: `After consecutive scores of ${prevScore} and ${score}, your existing greens are still intact on the Journey bar. Lowering friction on the first block is the quickest way back to 75+.`,
      nextAction: 'Choose one concrete, bite-sized lab or commit for tomorrow morning and complete it first.',
      tone: 'caution',
    },
    {
      headline: 'Calm reset after two sub-75 days',
      message: `Your last two logged work days landed at ${prevScore} and ${score}. When two days run light in a row, narrowing scope beats trying to make up everything at once.`,
      nextAction: 'Write one clear, smaller first task for tomorrow and attach a proof link as soon as it ships.',
      tone: 'caution',
    },
    {
      headline: 'Two light days — make tomorrow easy to start',
      message: `Scores of ${prevScore} and ${score} leave you ready for a focused comeback tomorrow. Every previous green segment stays right where it is.`,
      nextAction: 'Commit to one 45-minute Build block on a single core skill first thing tomorrow.',
      tone: 'caution',
    },
  ];
}

function careerFirstRedAfterStreakVariants(score: number, priorStreak: number): RenderedVariant[] {
  return [
    {
      headline: 'A steady streak paused — easy to resume',
      message: `Today landed at ${score} right after a ${priorStreak}-day emerald run. A single crimson day never removes a green segment, and your ${priorStreak} strong days still moved you forward.`,
      nextAction: 'Start tomorrow with a focused 90-minute Build block on your top skill to bounce right back.',
      tone: 'neutral',
    },
    {
      headline: 'One off-pace day after a strong run',
      message: `Coming off ${priorStreak} consecutive emerald days, today finished at ${score}. Consistency is built across weeks, not perfection on every single day.`,
      nextAction: 'Check the missed-points list above and pick the easiest 10+ points to reclaim tomorrow.',
      tone: 'neutral',
    },
    {
      headline: 'Keep perspective after a solid streak',
      message: `You stacked ${priorStreak} green days in a row before today’s ${score}. One lighter day is normal, and you are one good session away from earning the Comeback badge.`,
      nextAction: 'Lock in a clear committed task for tomorrow and gather a proof URL as you work.',
      tone: 'neutral',
    },
    {
      headline: 'Forward-looking reset',
      message: `Today scored ${score} after ${priorStreak} straight greens. All ${priorStreak} of those segments stay filled on your Journey bar, and tomorrow is a fresh 0–100 slate.`,
      nextAction: 'Aim for one deep block and one hiring pipeline action tomorrow to cross 75 cleanly.',
      tone: 'neutral',
    },
  ];
}

function careerHighHoursLowOutputVariants(
  totalHours: string,
  executionScore: number,
  score: number
): RenderedVariant[] {
  return [
    {
      headline: 'Strong hours, light tangible output',
      message: `You put in ${totalHours}h today, yet Execution & Output finished at ${executionScore}/${SCORING_CONFIG.pillarMax.execution} (total ${score}). Converting part of that effort into a shipped artifact will lift your score immediately.`,
      nextAction: 'Finish tomorrow’s committed task early and log a repo commit, deployed resource, or lab link.',
      tone: 'caution',
    },
    {
      headline: 'Turn study time into shipped proof',
      message: `Today included ${totalHours}h of work, but your score settled at ${score} because tangible output stayed low (${executionScore}/${SCORING_CONFIG.pillarMax.execution}). Shipping something verifiable rewards your time far better than passive review.`,
      nextAction: 'Reserve your first 90 minutes tomorrow for hands-on Build work with a concrete proof link.',
      tone: 'caution',
    },
    {
      headline: 'Effort is there — capture the deliverable',
      message: `Logging ${totalHours}h shows steady commitment, though Execution & Output only reached ${executionScore}/${SCORING_CONFIG.pillarMax.execution} for a ${score} total. Completing your committed task adds up to 12 points right away.`,
      nextAction: 'Define one small tangible artifact to publish tomorrow and select its artifact chip when logging.',
      tone: 'caution',
    },
    {
      headline: 'Shift from hours to visible output',
      message: `You invested ${totalHours}h today and scored ${score}, with Execution & Output at ${executionScore}/${SCORING_CONFIG.pillarMax.execution}. Even one completed lab or commit with a proof URL shifts the score meaningfully.`,
      nextAction: 'Swap 1 hour of Study for Build or Practice tomorrow and link the output you produce.',
      tone: 'caution',
    },
  ];
}

function careerNoPipeline3DaysVariants(daysWithoutPipeline: number, score: number): RenderedVariant[] {
  return [
    {
      headline: 'Hiring pipeline has been quiet',
      message: `You have logged ${daysWithoutPipeline} consecutive work days without a hiring pipeline action (today’s score: ${score}). Technical building matters, and consistent applications or outreach turn skill into interviews.`,
      nextAction: 'Send 1 targeted job application or outreach message tomorrow, worth 4 to 8 pipeline points.',
      tone: 'caution',
    },
    {
      headline: 'Add a quick pipeline touchpoint tomorrow',
      message: `It has been ${daysWithoutPipeline} work days since your last pipeline action, leaving up to 20 points on the table (today scored ${score}). Small daily visibility compounds alongside technical work.`,
      nextAction: 'Publish a GitHub commit or submit 1 tailored application tomorrow before closing your log.',
      tone: 'caution',
    },
    {
      headline: 'Keep the job search moving alongside building',
      message: `Across your last ${daysWithoutPipeline} logged days, Hiring Pipeline stayed at 0/20 (today’s total: ${score}). Pairing building with outreach keeps your search active every week.`,
      nextAction: 'Block 20 minutes tomorrow to tailor your CV or message 1 Cloud Engineer on LinkedIn.',
      tone: 'caution',
    },
    {
      headline: `${daysWithoutPipeline} days with zero pipeline momentum`,
      message: `Today finished at ${score}, marking ${daysWithoutPipeline} straight work days with 0 pipeline points. Even one focused action tomorrow restarts your hiring momentum.`,
      nextAction: 'Complete one pipeline action tomorrow, such as 1 application, 1 GitHub publish, or 1 outreach message, to add 4 to 8 points.',
      tone: 'caution',
    },
  ];
}

function careerGreenStreakMilestoneVariants(streak: number, score: number): RenderedVariant[] {
  return [
    {
      headline: `${streak}-day emerald streak reached`,
      message: `Today’s ${score} marks ${streak} consecutive emerald days on your Journey bar. Consistent execution at this level compounds quietly into real job readiness.`,
      nextAction: 'Write one clear, achievable committed task for tomorrow to protect your pace.',
      tone: 'positive',
    },
    {
      headline: `Milestone: ${streak} greens in a row`,
      message: `Scoring ${score} today locks in a ${streak}-day emerald run. Showing up with tangible output day after day is what separates steady progress from occasional bursts.`,
      nextAction: 'Keep your core Build block first on tomorrow’s schedule so day ' + (streak + 1) + ' starts cleanly.',
      tone: 'positive',
    },
    {
      headline: `${streak} consecutive emerald days`,
      message: `You reached ${streak} straight days at 75 or above, finishing today at ${score}/100. That steady rhythm keeps your target deadline firmly within reach.`,
      nextAction: 'Take a quick look at your Journey bar projection and queue tomorrow’s top task.',
      tone: 'positive',
    },
    {
      headline: `Strong consistency: ${streak}-day green run`,
      message: `Today’s ${score}/100 extends your emerald streak to ${streak} days in a row. Repeatable daily habits are doing the heavy lifting now.`,
      nextAction: 'Use a rest token later this week if you need recovery without breaking your streak.',
      tone: 'positive',
    },
  ];
}

export function formatMissedPointAsSentence(missedPoint: string): string {
  const trimmed = missedPoint.trim();
  const match = /^\+(\d+)\s*pts?:\s*(.+?)\.?$/i.exec(trimmed);
  if (!match) {
    return trimmed.endsWith('.') ? trimmed : `${trimmed}.`;
  }
  const points = Number(match[1]);
  const body = match[2].trim();
  const unit = points === 1 ? 'point' : 'points';
  return `${body}, which is worth up to ${points} ${unit}.`;
}

function careerWeakestPillarVariants(
  score: number,
  pillar: PillarSummary,
  fixTip: string,
  isGreen: boolean
): RenderedVariant[] {
  const tone: AdviceTone = isGreen ? 'positive' : 'neutral';
  const nextSentence = formatMissedPointAsSentence(fixTip);
  return [
    {
      headline: `Focus point: ${pillar.name}`,
      message: `Today finished at ${score}/100, with ${pillar.name} as your lowest pillar at ${pillar.value}/${pillar.max}. Tightening that single area offers the clearest lift for tomorrow.`,
      nextAction: nextSentence,
      tone,
    },
    {
      headline: `Easiest gain sits in ${pillar.name}`,
      message: `Your score came to ${score}/100, and ${pillar.name} contributed ${pillar.value} of ${pillar.max} available points. Addressing one pillar at a time keeps daily improvement simple.`,
      nextAction: nextSentence,
      tone,
    },
    {
      headline: `${pillar.name} has the most upside`,
      message: `Out of today’s ${score}/100 total, ${pillar.name} landed at ${pillar.value}/${pillar.max}. Putting small, deliberate attention there tomorrow will pay off quickly.`,
      nextAction: nextSentence,
      tone,
    },
    {
      headline: `Clear next lever: ${pillar.name}`,
      message: `Today recorded ${score}/100 with ${pillar.name} at ${pillar.value}/${pillar.max}. Transparent scoring makes it easy to see exactly where tomorrow’s extra points live.`,
      nextAction: nextSentence,
      tone,
    },
  ];
}

function careerPaceBehindVariants(
  greensCount: number,
  greensNeeded: number,
  greensRemaining: number,
  daysLeft: number
): RenderedVariant[] {
  return [
    {
      headline: 'Slightly behind projected pace',
      message: `You have earned ${greensCount} of ${greensNeeded} greens, leaving ${greensRemaining} greens across ${daysLeft} remaining days. The goal is still reachable with a steady run of green days.`,
      nextAction: 'Plan 3 consecutive Build-heavy days this week to pull your projected finish ahead of the deadline.',
      tone: 'neutral',
    },
    {
      headline: 'Pace needs a small lift',
      message: `At ${greensCount}/${greensNeeded} greens, you need ${greensRemaining} more in ${daysLeft} days to hit your deadline on time. Steady 75+ days will close the gap cleanly.`,
      nextAction: 'Start tomorrow with a 90-minute deep block on one core skill and a proof link.',
      tone: 'neutral',
    },
    {
      headline: 'Catch-up room still available',
      message: `With ${greensRemaining} greens left in ${daysLeft} days (${greensCount}/${greensNeeded} earned so far), tightening consistency this week will put you back on track.`,
      nextAction: 'Write one crisp committed task for tomorrow so you lock in the 12 Output points early.',
      tone: 'neutral',
    },
    {
      headline: 'Behind pace, still within reach',
      message: `Your Journey bar stands at ${greensCount}/${greensNeeded}, meaning ${greensRemaining} greens are needed across the next ${daysLeft} days. Focused daily execution can bring the projection back inside your deadline.`,
      nextAction: 'Pair tomorrow’s Build work with one pipeline action to comfortably clear 75.',
      tone: 'neutral',
    },
  ];
}

function careerPaceOnTrackVariants(
  greensCount: number,
  greensNeeded: number,
  projectedDateStr: string
): RenderedVariant[] {
  return [
    {
      headline: 'Right on pace for your goal',
      message: `You are at ${greensCount} of ${greensNeeded} emerald days and on track to finish around ${projectedDateStr}. Steady daily output is carrying you toward your target role.`,
      nextAction: 'Keep your next committed task specific and clear so tomorrow stays effortless to start.',
      tone: 'positive',
    },
    {
      headline: 'Goal timeline looking healthy',
      message: `With ${greensCount}/${greensNeeded} greens completed, your current pace projects completion around ${projectedDateStr}. Consistency is working in your favor.`,
      nextAction: 'Maintain your deep-work block tomorrow and keep logging tangible proof links.',
      tone: 'positive',
    },
    {
      headline: 'Steady progress on the Journey bar',
      message: `You have filled ${greensCount} of ${greensNeeded} segments, keeping you on track for ${projectedDateStr}. Calm, repeatable days build durable momentum.`,
      nextAction: 'Review your skill balance this week to make sure core role tags stay well covered.',
      tone: 'positive',
    },
    {
      headline: 'Projected ahead of deadline',
      message: `At ${greensCount}/${greensNeeded} emerald days, your pace points to finishing around ${projectedDateStr}. Stay focused on shipping real work rather than chasing perfection.`,
      nextAction: 'Set tomorrow’s one big task now so you can begin immediately at your desk.',
      tone: 'positive',
    },
  ];
}

function careerPeriodSummaryVariants(
  periodLabel: string,
  periodKind: 'week' | 'month' | 'year',
  greens: number,
  reds: number,
  avgScore: number,
  weakest: { name: string; avgValue: number; max: number; avgPercent: number }
): RenderedVariant[] {
  const kindTitle =
    periodKind === 'week' ? 'Weekly' : periodKind === 'month' ? 'Monthly' : 'Annual';
  const nextHorizon =
    periodKind === 'week' ? 'next week' : periodKind === 'month' ? 'next month' : 'the year ahead';

  return [
    {
      headline: `${kindTitle} career review (${periodLabel})`,
      message: `In ${periodLabel}, you logged ${greens} emerald and ${reds} crimson days with an average score of ${avgScore}/100. Your lowest pillar across the period was ${weakest.name} (${weakest.avgValue}/${weakest.max}, ${weakest.avgPercent}%).`,
      nextAction: `Make ${weakest.name} your primary focus point during ${nextHorizon}.`,
      tone: avgScore >= SCORING_CONFIG.greenThreshold ? 'positive' : 'neutral',
    },
    {
      headline: `${periodLabel} score and pillar summary`,
      message: `Across ${periodLabel}, your score averaged ${avgScore}/100 (${greens} greens, ${reds} reds). Lifting ${weakest.name} from its ${weakest.avgValue}/${weakest.max} average offers the highest return.`,
      nextAction: `Plan one concrete habit for ${nextHorizon} that directly raises ${weakest.name}.`,
      tone: avgScore >= SCORING_CONFIG.greenThreshold ? 'positive' : 'neutral',
    },
    {
      headline: `How ${periodLabel} stacked up`,
      message: `You earned ${greens} greens against ${reds} reds in ${periodLabel}, averaging ${avgScore}/100 overall. ${weakest.name} trailed the other pillars at ${weakest.avgValue}/${weakest.max} (${weakest.avgPercent}%).`,
      nextAction: `Review your ${periodLabel} logs in History and target ${weakest.name} first in ${nextHorizon}.`,
      tone: avgScore >= SCORING_CONFIG.greenThreshold ? 'positive' : 'neutral',
    },
    {
      headline: `${kindTitle} pace checkpoint`,
      message: `${periodLabel} finished at ${greens} green and ${reds} red days with a ${avgScore}/100 mean score. Bringing ${weakest.name} up from ${weakest.avgValue}/${weakest.max} will strengthen your next stretch.`,
      nextAction: `Keep one clear daily goal in ${nextHorizon} aimed at improving ${weakest.name}.`,
      tone: avgScore >= SCORING_CONFIG.greenThreshold ? 'positive' : 'neutral',
    },
  ];
}

// ============================================================================
// PUBLIC PURE API: adviceForDay / adviceForWeek / adviceForMonth / adviceForYear
// ============================================================================

export type DayAdviceInput = MoneyDayAdviceInput | CareerDayAdviceInput;
export type WeekAdviceInput = MoneyWeekAdviceInput | CareerPeriodAdviceInput;
export type MonthAdviceInput = MoneyMonthAdviceInput | CareerPeriodAdviceInput;
export type YearAdviceInput = MoneyYearAdviceInput | CareerPeriodAdviceInput;

export function adviceForDay(
  input: DayAdviceInput,
  options?: AdviceOptions
): AdviceNote {
  if (input.feature === 'money') {
    return computeMoneyDayAdvice(input, options);
  }
  return computeCareerDayAdvice(input, options);
}

function computeMoneyDayAdvice(
  input: MoneyDayAdviceInput,
  options?: AdviceOptions
): AdviceNote {
  const { day, dailyCap } = input;
  const totals = computeDayTotals(day);
  const currency = day.currency;
  const thresholds = APP_CONFIG.adviceThresholds;

  const candidates = new Map<MoneyRuleId, readonly RenderedVariant[]>();

  // 1. Unknown amount after Wallet Check
  const unknownAmt = day.unknownAmount ?? 0;
  if (unknownAmt > 0) {
    const closingVal = day.closingBalance ?? 0;
    candidates.set(
      'money_wallet_unknown',
      moneyWalletUnknownVariants(
        formatMoney(unknownAmt, currency),
        formatMoney(closingVal, currency)
      )
    );
  }

  // 2. Over daily spending cap
  const capStatus = computeDailyCapStatus(totals.spent, dailyCap);
  if (capStatus && capStatus.remaining < 0) {
    candidates.set(
      'money_over_cap',
      moneyOverCapVariants(
        formatMoney(capStatus.spent, currency),
        formatMoney(capStatus.cap, currency),
        formatMoney(Math.abs(capStatus.remaining), currency)
      )
    );
  }

  // 3. Loss day (income > 0 && net < 0)
  if (totals.income > 0 && totals.net < 0) {
    candidates.set(
      'money_loss_day',
      moneyLossDayVariants(
        formatMoney(totals.income, currency),
        formatMoney(totals.spent, currency),
        formatMoney(totals.net, currency)
      )
    );
  }

  // 4. Want spending above 35%
  const spentMinor = toMinorUnits(totals.spent);
  const wantMinor = toMinorUnits(totals.wantSpent);
  const wantPct = spentMinor > 0 ? Math.round((wantMinor / spentMinor) * 100) : 0;
  if (spentMinor > 0 && wantPct > thresholds.wantSharePercent) {
    candidates.set(
      'money_want_high',
      moneyWantHighVariants(
        wantPct,
        formatMoney(totals.wantSpent, currency),
        formatMoney(totals.spent, currency),
        thresholds.wantSharePercent
      )
    );
  }

  // 5. No-income day (income === 0 && spent > 0)
  if (totals.income === 0 && totals.spent > 0) {
    candidates.set(
      'money_no_income_day',
      moneyNoIncomeDayVariants(
        formatMoney(totals.spent, currency),
        day.expenses.filter((e) => e.type !== 'savings').length
      )
    );
  }

  // 6. Savings under 10% of income (when income > 0)
  const incomeMinor = toMinorUnits(totals.income);
  const savingsMinor = toMinorUnits(totals.savings);
  if (incomeMinor > 0) {
    const savingsPct = Math.round((savingsMinor / incomeMinor) * 100);
    if (savingsPct < thresholds.savingsMinPercentOfIncome) {
      const targetMinor = Math.max(
        APP_CONFIG.moneyMinorUnitFactor,
        Math.round((incomeMinor * thresholds.savingsMinPercentOfIncome) / 100)
      );
      const suggested = roundMoney(fromMinorUnits(targetMinor));
      candidates.set(
        'money_savings_low',
        moneySavingsLowVariants(
          formatMoney(totals.income, currency),
          formatMoney(totals.savings, currency),
          savingsPct,
          formatMoney(suggested, currency)
        )
      );
    }
  }

  // 7. No-spend day
  if (day.isNoSpend || totals.spent === 0) {
    candidates.set(
      'money_no_spend_day',
      moneyNoSpendDayVariants(
        formatMoney(totals.income, currency),
        totals.income > 0
      )
    );
  }

  // 8. Profit day (fallback when net >= 0)
  candidates.set(
    'money_profit_day',
    moneyProfitDayVariants(
      formatMoney(totals.income, currency),
      formatMoney(totals.spent, currency),
      `+${formatMoney(Math.max(0, totals.net), currency)}`,
      formatMoney(totals.savings, currency),
      totals.savings > 0
    )
  );

  return pickByPriority(candidates, APP_CONFIG.advicePriority.moneyDay, options);
}

function careerGateHeldVariants(
  learningGrade: number,
  topicName: string,
  weakTopicCount: number
): RenderedVariant[] {
  return [
    {
      headline: `Held at 74 by "${topicName}"`,
      message: `Your learning grade reached ${learningGrade}, and the understanding gate held today at 74 because "${topicName}" (${weakTopicCount} weak ${weakTopicCount === 1 ? 'topic' : 'topics'}) stayed at rating 2 or lower.`,
      nextAction: `Make "${topicName}" your first focus topic tomorrow and revisit the unclear part until you can explain it with notes.`,
      tone: 'caution',
    },
    {
      headline: 'Understanding gate protected your green bar',
      message: `Even with a ${learningGrade} learning grade, today stopped at 74 so "${topicName}" does not get buried under study hours. Clearing ${weakTopicCount} unclear ${weakTopicCount === 1 ? 'topic' : 'topics'} turns effort into durable skill.`,
      nextAction: `Open your Learning panel tomorrow and work through "${topicName}" before starting a brand-new subject.`,
      tone: 'caution',
    },
    {
      headline: `Clear "${topicName}" to unlock green`,
      message: `You built a ${learningGrade} learning grade today, held at 74 while "${topicName}" remains unclear. Closing that single gap moves the topic off your open questions list.`,
      nextAction: `Start tomorrow with a 30-minute deep check on "${topicName}" and explain the core mechanism in one sentence.`,
      tone: 'caution',
    },
    {
      headline: 'Grade paused at 74 on an unclear topic',
      message: `Your raw learning grade was ${learningGrade}, capped at 74 by the understanding gate on "${topicName}" (${weakTopicCount} weak ${weakTopicCount === 1 ? 'entry' : 'entries'}).`,
      nextAction: `Keep "${topicName}" as tomorrow's top focus topic and work one concrete example until it clicks.`,
      tone: 'caution',
    },
  ];
}

function careerHoursWithoutUnderstandingVariants(
  totalHours: string,
  avgRating: string,
  score: number
): RenderedVariant[] {
  return [
    {
      headline: 'Long study block, low clarity today',
      message: `You put in ${totalHours}h today with an average understanding rating of ${avgRating}/5 and a score of ${score}/100. Slowing down on one topic beats covering more pages while foggy.`,
      nextAction: 'Tomorrow, cut your topic list in half and stay on one concept until you can explain it cleanly.',
      tone: 'caution',
    },
    {
      headline: 'Hours outpaced comprehension today',
      message: `${totalHours}h logged averaged ${avgRating}/5 in effective understanding (score ${score}/100). Heavy study time at low clarity usually signals moving too fast through dense material.`,
      nextAction: 'Pause after every 25 minutes tomorrow and summarize what you just studied without looking at the screen.',
      tone: 'caution',
    },
    {
      headline: 'Shift from volume to clarity tomorrow',
      message: `Across ${totalHours}h of study, average effective understanding finished at ${avgRating}/5 for ${score}/100. Narrowing scope lets one idea settle firmly.`,
      nextAction: 'Pick your lowest-rated topic from today and walk through one small hands-on example tomorrow.',
      tone: 'caution',
    },
    {
      headline: 'Time invested needs tighter recall checks',
      message: `Today recorded ${totalHours}h at an average rating of ${avgRating}/5 (final score ${score}/100). Checking recall early prevents spending hours on material that stays foggy.`,
      nextAction: 'Write one clear question at the start of tomorrow’s session and stop once you can answer it from memory.',
      tone: 'caution',
    },
  ];
}

function careerOpenQuestionStuckVariants(
  topicName: string,
  daysOpen: number,
  openCount: number
): RenderedVariant[] {
  return [
    {
      headline: `Stuck open question: "${topicName}"`,
      message: `"${topicName}" has stayed on your open questions list for ${daysOpen} days (${openCount} open in total). Leaving a tricky concept parked makes later topics heavier to learn.`,
      nextAction: `Use the Get unstuck prompt on "${topicName}" in the Learning panel and spend 25 minutes testing your understanding.`,
      tone: 'caution',
    },
    {
      headline: `Time to clear "${topicName}"`,
      message: `Your open question on "${topicName}" has been open for ${daysOpen} days across ${openCount} open ${openCount === 1 ? 'question' : 'questions'}. Breaking it into a smaller example usually clears the block quickly.`,
      nextAction: `Copy the Get unstuck prompt for "${topicName}" tomorrow and work through the 5 short recall questions.`,
      tone: 'caution',
    },
    {
      headline: `"${topicName}" has waited ${daysOpen} days`,
      message: `${openCount} open ${openCount === 1 ? 'question remains' : 'questions remain'} unresolved, led by "${topicName}" at ${daysOpen} days old. Resolving it clears friction for the rest of the week.`,
      nextAction: `Pin "${topicName}" as tomorrow’s first focus topic and aim to explain it cleanly using your notes.`,
      tone: 'caution',
    },
    {
      headline: 'Unblock your oldest open question',
      message: `"${topicName}" has been open for ${daysOpen} days (${openCount} total open). A short targeted walkthrough will close it faster than rereading whole chapters.`,
      nextAction: `Open the Learning panel, tap Get unstuck on "${topicName}", and test your answer in a short study block.`,
      tone: 'caution',
    },
  ];
}

function careerOverconfidentCalibrationVariants(
  avgGap: string,
  checkedCount: number
): RenderedVariant[] {
  return [
    {
      headline: 'Recall checks show a rating gap',
      message: `Across your last ${checkedCount} recall checks, initial ratings averaged ${avgGap} points higher than what held up days later. That is useful signal for calibrating your 4 and 5 ratings.`,
      nextAction: 'Before picking 4 or 5 tomorrow, close your notes and explain the concept aloud in one complete sentence.',
      tone: 'caution',
    },
    {
      headline: 'Tighten your 4 and 5 bar slightly',
      message: `Your last ${checkedCount} re-rate checks averaged a ${avgGap}-point gap between first rating and later recall. Waiting until an idea survives a closed-book check makes green days rock solid.`,
      nextAction: 'Test yourself after a 10-minute break before finalizing a 4 or 5 rating tomorrow.',
      tone: 'caution',
    },
    {
      headline: 'Calibration check from recent re-rates',
      message: `Over ${checkedCount} recall checks, self-ratings ran ${avgGap} points above delayed recall. Noticing this early keeps your banked topics genuinely reliable for interviews.`,
      nextAction: 'Keep notes closed while writing tomorrow’s one-sentence explanation so rating 4 truly means from memory.',
      tone: 'caution',
    },
    {
      headline: 'Delayed recall trailed initial ratings',
      message: `Recent re-rates (${checkedCount} checks) show an average calibration gap of ${avgGap} points. Adding a quick proof step or memory test closes that gap quickly.`,
      nextAction: 'Pick one banked topic marked Shaky in your Learning panel and run a quick 15-minute recall check.',
      tone: 'caution',
    },
  ];
}

function careerPipelineBehindWeekVariants(
  doneCount: number,
  targetTotal: number,
  daysLeft: number
): RenderedVariant[] {
  return [
    {
      headline: 'Weekly job-hunt target is behind pace',
      message: `You have logged ${doneCount} of ${targetTotal} weekly job-hunt actions with ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left in the week. Study builds skill while steady outreach opens doors.`,
      nextAction: 'Use the quick + Log a job-hunt action control on Career to complete 1 application or outreach message today.',
      tone: 'neutral',
    },
    {
      headline: 'Leave room for job-hunt actions this week',
      message: `Weekly job-hunt progress is at ${doneCount}/${targetTotal} with ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} remaining before Sunday night. Even two focused actions before the week closes keep momentum steady.`,
      nextAction: 'Send 1 targeted application or publish 1 small lab update to GitHub before the week wraps up.',
      tone: 'neutral',
    },
    {
      headline: 'Job-hunt target needs a light push',
      message: `At ${doneCount} out of ${targetTotal} actions and ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left this week, your weekly job-hunt bar is below halfway.`,
      nextAction: 'Block 20 minutes tomorrow for one concrete job-hunt step without letting it interrupt deep study.',
      tone: 'neutral',
    },
    {
      headline: 'Balance study with weekly pipeline steps',
      message: `You are at ${doneCount}/${targetTotal} weekly job-hunt actions with ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left in this ISO week. Small weekly batches keep your search moving calmly.`,
      nextAction: 'Pick the easiest unfinished row in your Weekly job-hunt card and log 1 action tomorrow.',
      tone: 'neutral',
    },
  ];
}

function careerPipelineWeekDoneVariants(
  doneCount: number,
  targetTotal: number,
  weekKey: string
): RenderedVariant[] {
  return [
    {
      headline: `Weekly job-hunt target complete (${weekKey})`,
      message: `You hit ${doneCount}/${targetTotal} job-hunt actions for ${weekKey}. With your weekly pipeline target met, the rest of the week can go straight into deep understanding.`,
      nextAction: 'Use the freed time to clear any open questions or push a core topic to rating 5 hands-on.',
      tone: 'positive',
    },
    {
      headline: 'Job-hunt quota cleared for the week',
      message: `${doneCount} of ${targetTotal} weekly job-hunt actions are complete in ${weekKey}. Consistent weekly shipping compounds quietly over a 90-day search.`,
      nextAction: 'Focus your next session completely on hands-on skill depth and recall checks.',
      tone: 'positive',
    },
    {
      headline: 'Weekly pipeline goal reached',
      message: `Your ${weekKey} job-hunt log reached ${doneCount}/${targetTotal} actions. Steady weekly execution removes the urge to rush applications later.`,
      nextAction: 'Review your Learning panel tomorrow and bank one more high-value skill topic.',
      tone: 'positive',
    },
    {
      headline: `All ${targetTotal} weekly job-hunt actions logged`,
      message: `You completed ${doneCount}/${targetTotal} planned job-hunt actions for ${weekKey}, keeping both learning and visibility moving together.`,
      nextAction: 'Keep your next study block focused on one concrete build or open question.',
      tone: 'positive',
    },
  ];
}

function careerPeriodSummaryV2Variants(
  periodKey: string,
  periodLabel: 'week' | 'month' | 'year',
  greens: number,
  reds: number,
  gateHolds: number,
  avgRating: string,
  weakestSkill: { name: string; avgRating: string }
): RenderedVariant[] {
  return [
    {
      headline: `${periodKey} ${periodLabel} understanding summary`,
      message: `In ${periodKey}, you logged ${greens} emerald and ${reds} crimson days (${gateHolds} held by the gate) with an average understanding rating of ${avgRating}/5. Your lowest-rated skill was ${weakestSkill.name} at ${weakestSkill.avgRating}/5.`,
      nextAction: `Schedule your first focus topic next ${periodLabel} on ${weakestSkill.name} and clear its open questions.`,
      tone: greens >= reds ? 'positive' : 'neutral',
    },
    {
      headline: `Career ${periodLabel} review (${periodKey})`,
      message: `${periodKey} finished with ${greens} greens, ${reds} reds, ${gateHolds} gate ${gateHolds === 1 ? 'hold' : 'holds'}, and a ${avgRating}/5 average effective rating. ${weakestSkill.name} averaged ${weakestSkill.avgRating}/5.`,
      nextAction: `Give ${weakestSkill.name} an extra hands-on session early next ${periodLabel} to lift recall.`,
      tone: greens >= reds ? 'positive' : 'neutral',
    },
    {
      headline: `Understanding pace for ${periodKey}`,
      message: `Across ${periodKey}, average effective understanding held at ${avgRating}/5 (${greens} green, ${reds} red, ${gateHolds} gate-held). ${weakestSkill.name} showed the most room to strengthen (${weakestSkill.avgRating}/5).`,
      nextAction: `Pin one ${weakestSkill.name} topic as a focus topic next ${periodLabel} and verify it from memory.`,
      tone: greens >= reds ? 'positive' : 'neutral',
    },
    {
      headline: `${periodKey} learning wrap-up`,
      message: `You closed ${periodKey} at ${greens} green and ${reds} red days with ${gateHolds} gate ${gateHolds === 1 ? 'hold' : 'holds'} and a ${avgRating}/5 average rating, with ${weakestSkill.name} trailing at ${weakestSkill.avgRating}/5.`,
      nextAction: `Review any open questions under ${weakestSkill.name} before moving on to new topics.`,
      tone: greens >= reds ? 'positive' : 'neutral',
    },
  ];
}

function careerAiOverconfidentVariants(
  topic: string,
  selfRating: number,
  topicPercent: number,
  finalScore: number
): RenderedVariant[] {
  return [
    {
      headline: 'Self-rating ran ahead of the AI check',
      message: `You rated "${topic}" ${selfRating}/5, while the closed-book AI check landed at ${topicPercent}% (overall score ${finalScore}/100). Catching that gap now saves surprises in real interviews.`,
      nextAction: `Re-read the missed rubric points for "${topic}" and explain the scenario out loud tomorrow without notes.`,
      tone: 'caution',
    },
    {
      headline: 'Calibration gap spotted on a high-rated topic',
      message: `"${topic}" was rated ${selfRating}/5 before the check, yet the closed-book answers reached ${topicPercent}% for a ${finalScore}/100 day. Familiar concepts often feel solid until tested under pressure.`,
      nextAction: `Pin "${topic}" as a focus topic tomorrow and walk through one outage scenario from scratch.`,
      tone: 'caution',
    },
    {
      headline: 'Closed-book recall trailed confidence',
      message: `On "${topic}", a ${selfRating}/5 self-rating met a ${topicPercent}% AI check result (day score ${finalScore}/100). That contrast pinpoints exactly where active recall will pay off fastest.`,
      nextAction: `Spend 25 minutes tomorrow rebuilding "${topic}" from a blank page and checking the open question.`,
      tone: 'caution',
    },
    {
      headline: 'Rating and quiz diverged on a core topic',
      message: `You marked "${topic}" as ${selfRating}/5, while the AI check scored it at ${topicPercent}% (final grade ${finalScore}/100). Honest closed-book checks turn rough edges into durable knowledge.`,
      nextAction: `Review the model answers for "${topic}" and test yourself on the weakest step tomorrow.`,
      tone: 'caution',
    },
  ];
}

function careerAiTopicWeakVariants(
  topic: string,
  topicPercent: number,
  quizPercent: number
): RenderedVariant[] {
  return [
    {
      headline: 'One topic needs another closed-book pass',
      message: `"${topic}" finished at ${topicPercent}% on today’s AI check (overall check ${quizPercent}%), below the 50% topic floor. Focused review on that single topic will lift your next check quickly.`,
      nextAction: `Open the new Open Question for "${topic}" tomorrow and practice the missed trade-offs.`,
      tone: 'caution',
    },
    {
      headline: 'Weak topic isolated by today’s check',
      message: `The AI check surfaced "${topic}" at ${topicPercent}% against your ${quizPercent}% quiz average. Isolating one weak area early keeps your weekly study time well spent.`,
      nextAction: `Dedicate your first 30-minute block tomorrow to "${topic}" before adding new material.`,
      tone: 'caution',
    },
    {
      headline: 'Target topic below 50% on AI check',
      message: `"${topic}" scored ${topicPercent}% today while your overall AI check stood at ${quizPercent}%. Closing that specific gap removes the main drag on your score.`,
      nextAction: `Trace a step-by-step scenario for "${topic}" tomorrow and compare it against today’s model answers.`,
      tone: 'caution',
    },
    {
      headline: 'Clear study target for tomorrow',
      message: `Today’s AI check recorded ${topicPercent}% on "${topic}" (overall ${quizPercent}%). Knowing the exact topic that slipped gives tomorrow’s session a clear starting line.`,
      nextAction: `Pin "${topic}" as tomorrow’s focus topic and revisit it until you can explain every rubric point cleanly.`,
      tone: 'caution',
    },
  ];
}

function careerAiCheckUnavailableVariants(
  selfGrade: number,
  cappedScore: number,
  isIncomplete: boolean
): RenderedVariant[] {
  const statusLabel = isIncomplete ? 'not completed before midnight' : 'unavailable';
  return [
    {
      headline: isIncomplete ? 'AI check left incomplete before midnight' : 'AI check was unavailable today',
      message: `Your self-assessment reached ${selfGrade}/100, and because the AI check was ${statusLabel}, today settled at the ${cappedScore}/100 cap. Your study entries remain saved and sealed.`,
      nextAction: 'Check your AI quiz connection in Settings and complete tomorrow’s check right after wrap-up.',
      tone: 'neutral',
    },
    {
      headline: 'Day capped at 74 without an AI grade',
      message: `With a ${selfGrade}/100 self grade and an AI check ${statusLabel}, the day finalized at ${cappedScore}/100. Every logged topic still counts in your learning history.`,
      nextAction: 'Test the AI quiz connection in Settings before your next study session so tomorrow can reach green.',
      tone: 'neutral',
    },
    {
      headline: 'Fallback grade applied at midnight',
      message: `Today’s ${selfGrade}/100 self-assessment was capped at ${cappedScore}/100 because the AI check was ${statusLabel}. Consistent logging still preserved your study trail.`,
      nextAction: 'Start tomorrow’s AI check while online right after finishing your last topic.',
      tone: 'neutral',
    },
    {
      headline: 'Self grade recorded with fallback cap',
      message: `Because the AI check was ${statusLabel}, your ${selfGrade}/100 self grade finalized at ${cappedScore}/100. Once connected, graded checks unlock full green days.`,
      nextAction: 'Verify your connection status on the Settings page so your next session grades smoothly.',
      tone: 'neutral',
    },
  ];
}

function careerAiStrongCheckVariants(
  quizPercent: number,
  selfGrade: number,
  finalScore: number,
  bankedCount: number
): RenderedVariant[] {
  return [
    {
      headline: 'Strong closed-book AI check',
      message: `You scored ${quizPercent}% on the AI check alongside a ${selfGrade}/100 self grade for a ${finalScore}/100 day, banking ${bankedCount} ${bankedCount === 1 ? 'topic' : 'topics'}. Closed-book recall is holding under pressure.`,
      nextAction: 'Keep testing tricky scenarios tomorrow and watch for your 3-day recall checks.',
      tone: 'positive',
    },
    {
      headline: 'High-accuracy quiz performance',
      message: `Today’s AI check finished at ${quizPercent}% (self grade ${selfGrade}, final ${finalScore}/100) with ${bankedCount} ${bankedCount === 1 ? 'topic' : 'topics'} banked. That shows real operational understanding beyond notes.`,
      nextAction: 'Carry this depth into tomorrow’s top focus topic or a hands-on architecture lab.',
      tone: 'positive',
    },
    {
      headline: 'Solid understanding verified without notes',
      message: `A ${quizPercent}% AI check combined with your ${selfGrade}/100 self grade lifted today to ${finalScore}/100 and banked ${bankedCount} ${bankedCount === 1 ? 'topic' : 'topics'}. Your study method is working.`,
      nextAction: 'Pick one open question or slightly harder scenario tomorrow to keep stretching your skills.',
      tone: 'positive',
    },
    {
      headline: 'Closed-book mastery confirmed',
      message: `Your answers cleared ${quizPercent}% on the AI check (final grade ${finalScore}/100 from self grade ${selfGrade}), banking ${bankedCount} ${bankedCount === 1 ? 'topic' : 'topics'}. Consistent recall like this compounds fast.`,
      nextAction: 'Use tomorrow’s session to connect these banked topics to a live build or deployment task.',
      tone: 'positive',
    },
  ];
}

function computeCareerDayAdvice(
  input: CareerDayAdviceInput,
  options?: AdviceOptions
): AdviceNote {
  const { day, goal, allGoalDays, restTokensPerWeek } = input;
  const thresholds = APP_CONFIG.adviceThresholds;
  const mergedDays = [
    ...allGoalDays.filter((d) => d.date !== day.date),
    day,
  ];
  const progress = computeJourneyProgress(goal, mergedDays, day.date, restTokensPerWeek);
  const candidates = new Map<CareerRuleId, readonly RenderedVariant[]>();

  // 1. At risk against projection
  if (progress.isAtRisk) {
    candidates.set(
      'career_at_risk',
      careerAtRiskVariants(
        progress.greensRemaining,
        progress.remainingLoggableDays,
        formatDateWithYear(goal.deadline)
      )
    );
  }

  if (day.result !== 'rest' && day.result !== 'pendingQuiz') {
    const prevWorkDay = getPreviousWorkDay(allGoalDays, day.date, goal.id);

    // 2. Two reds in a row
    if (day.result === 'red' && prevWorkDay && prevWorkDay.result === 'red') {
      candidates.set(
        'career_two_reds',
        careerTwoRedsVariants(day.score, prevWorkDay.score)
      );
    }

    // 3. First red after a green streak
    if (day.result === 'red' && prevWorkDay && prevWorkDay.result === 'green') {
      const priorStreak = getConsecutiveGreenStreakEndingAt(
        allGoalDays,
        prevWorkDay.date,
        goal.id
      );
      if (priorStreak >= thresholds.minStreakBeforeFirstRed) {
        candidates.set(
          'career_first_red_after_streak',
          careerFirstRedAfterStreakVariants(day.score, priorStreak)
        );
      }
    }

    const isV2OrV3 = (day.scoringVersion ?? 1) >= 2;
    const isV3 = day.scoringVersion === 3;

    if (isV3) {
      const aiCfg = APP_CONFIG.aiQuiz;
      if (day.aiStatus === 'unavailable' || day.aiStatus === 'incomplete') {
        candidates.set(
          'career_ai_check_unavailable',
          careerAiCheckUnavailableVariants(
            day.selfGrade ?? day.learningGrade ?? day.score,
            day.score,
            day.aiStatus === 'incomplete'
          )
        );
      } else if (day.aiStatus === 'graded') {
        const gradedTopics = (day.perTopic ?? []).filter(
          (t) => t.topicPercent !== null && t.countedQuestions > 0
        );
        const overconfidentTopic = gradedTopics
          .filter(
            (t) =>
              t.selfRating >= aiCfg.overconfidentMinSelfRating &&
              (t.topicPercent ?? 100) < aiCfg.overconfidentMaxTopicPercent
          )
          .sort((a, b) => (a.topicPercent ?? 100) - (b.topicPercent ?? 100))[0];

        if (overconfidentTopic && overconfidentTopic.topicPercent !== null) {
          candidates.set(
            'career_ai_overconfident',
            careerAiOverconfidentVariants(
              overconfidentTopic.topic,
              overconfidentTopic.selfRating,
              overconfidentTopic.topicPercent,
              day.score
            )
          );
        }

        const weakAiTopic = gradedTopics
          .filter((t) => (t.topicPercent ?? 100) < aiCfg.topicGateMinPercent)
          .sort((a, b) => (a.topicPercent ?? 100) - (b.topicPercent ?? 100))[0];

        if (weakAiTopic && weakAiTopic.topicPercent !== null) {
          candidates.set(
            'career_ai_topic_weak',
            careerAiTopicWeakVariants(
              weakAiTopic.topic,
              weakAiTopic.topicPercent,
              day.quizPercent ?? 0
            )
          );
        }

        if ((day.quizPercent ?? 0) >= aiCfg.strongCheckMinPercent) {
          const bankedCount = gradedTopics.filter((t) => t.banked).length;
          candidates.set(
            'career_ai_strong_check',
            careerAiStrongCheckVariants(
              day.quizPercent ?? 85,
              day.selfGrade ?? day.learningGrade ?? day.score,
              day.score,
              bankedCount
            )
          );
        }
      }
    }

    if (isV2OrV3) {
      // V2 rule: Understanding gate held today at 74
      if (day.gate?.held) {
        const triggerTopic =
          day.gate.triggeringTopics[0] ??
          day.entries?.find((e) => e.effectiveRating <= 2)?.topic ??
          'an unclear topic';
        const weakCount = Math.max(
          1,
          day.gate.triggeringTopics.length ||
            (day.entries?.filter((e) => e.effectiveRating <= 2).length ?? 1)
        );
        candidates.set(
          'career_gate_held',
          careerGateHeldVariants(
            day.learningGrade ?? day.score,
            triggerTopic,
            weakCount
          )
        );
      }

      // V2 rule: Hours without understanding (>= 75% target minutes while avg effective rating < 3)
      const v2Entries = day.entries ?? [];
      const v2TotalMinutes = v2Entries.reduce((s, e) => s + e.minutes, 0);
      const v2TargetMinutes = goal.dailyTargetHours * 60;
      const v2AvgRating =
        v2Entries.length > 0
          ? v2Entries.reduce((s, e) => s + e.effectiveRating, 0) / v2Entries.length
          : 0;
      if (
        v2Entries.length > 0 &&
        v2TotalMinutes >= v2TargetMinutes * thresholds.careerHighHoursRatio &&
        v2AvgRating < 3
      ) {
        const totalHours = (v2TotalMinutes / 60).toFixed(1).replace(/\.0$/, '');
        candidates.set(
          'career_hours_without_understanding',
          careerHoursWithoutUnderstandingVariants(
            totalHours,
            v2AvgRating.toFixed(1),
            day.score
          )
        );
      }

      // V2 rule: Stuck open question (>= 3 days open)
      const openQs = (input.openQuestions ?? []).filter(
        (q) => q.goalId === goal.id && q.status === 'open'
      );
      const stuckQs = openQs
        .filter((q) => isOpenQuestionStuck(q, day.date))
        .sort((a, b) => (a.createdDate < b.createdDate ? -1 : 1));
      if (stuckQs.length > 0) {
        const oldest = stuckQs[0];
        candidates.set(
          'career_open_question_stuck',
          careerOpenQuestionStuckVariants(
            oldest.topic,
            getOpenQuestionAgeDays(oldest, day.date),
            openQs.length
          )
        );
      }

      // V2/V3 rule: Overconfident calibration (avg gap >= 0.5 across quiz checks & re-rates)
      if ((input.reRates && input.reRates.length > 0) || isV3) {
        const cal = computeCalibrationStats(
          (input.reRates ?? []).filter((r) => r.goalId === goal.id),
          mergedDays.filter((d) => d.goalId === goal.id)
        );
        if (cal.isOverconfident && cal.averageGap !== null) {
          candidates.set(
            'career_overconfident_calibration',
            careerOverconfidentCalibrationVariants(
              cal.averageGap.toFixed(1),
              cal.checkedCount
            )
          );
        }
      }

      // V2 rules: Weekly job-hunt progress (Thursday+ behind <50%, or week done >=100%)
      if (input.pipelineLogs !== undefined || input.weeklyTargets !== undefined) {
        const weeklyPipe = computeWeeklyPipelineProgress({
          anchorDate: day.date,
          pipelineLogs: input.pipelineLogs ?? [],
          goalDays: mergedDays,
          weeklyTargets: input.weeklyTargets,
        });
        if (weeklyPipe.isWeekDone) {
          candidates.set(
            'career_pipeline_week_done',
            careerPipelineWeekDoneVariants(
              weeklyPipe.totalCount,
              weeklyPipe.totalTarget,
              weeklyPipe.weekKey
            )
          );
        } else if (weeklyPipe.isBehindFromThursday) {
          candidates.set(
            'career_pipeline_behind_week',
            careerPipelineBehindWeekVariants(
              weeklyPipe.totalCount,
              weeklyPipe.totalTarget,
              weeklyPipe.daysLeftInWeek
            )
          );
        }
      }
    } else {
      // Legacy V1 rule 4: High hours but low output
      const totalMinutes = day.activities.reduce((s, a) => s + a.minutes, 0);
      const targetMinutes = goal.dailyTargetHours * SCORING_CONFIG.execution.minutesPerHour;
      const outputPoints = Math.max(
        day.committedTaskDone === 'yes'
          ? SCORING_CONFIG.execution.committedTaskPoints.yes
          : day.committedTaskDone === 'partly'
            ? SCORING_CONFIG.execution.committedTaskPoints.partly
            : 0,
        day.artifactTypes.length > 0 &&
          (day.proofLinks.length > 0 || day.proofNote.trim().length > 0)
          ? SCORING_CONFIG.execution.artifactWithProofMinOutput
          : 0
      );
      if (
        totalMinutes >= targetMinutes * thresholds.careerHighHoursRatio &&
        outputPoints <= thresholds.careerLowOutputMax
      ) {
        const totalHours = (totalMinutes / 60).toFixed(1).replace(/\.0$/, '');
        candidates.set(
          'career_high_hours_low_output',
          careerHighHoursLowOutputVariants(
            totalHours,
            day.breakdown.execution,
            day.score
          )
        );
      }

      // Legacy V1 rule 5: No pipeline action for 3+ consecutive work days
      const noPipeCount = countConsecutiveDaysWithoutPipeline(
        allGoalDays,
        day,
        goal.id
      );
      if (noPipeCount >= thresholds.noPipelineActionDays) {
        candidates.set(
          'career_no_pipeline_3_days',
          careerNoPipeline3DaysVariants(noPipeCount, day.score)
        );
      }
    }

    // 6. Green streak milestone (3, 7, 14) — applies to both v1 & v2
    if (day.result === 'green') {
      const greenStreak = getConsecutiveGreenStreakEndingAt(
        mergedDays,
        day.date,
        goal.id
      );
      if (thresholds.greenStreakMilestones.includes(greenStreak)) {
        candidates.set(
          'career_green_streak_milestone',
          careerGreenStreakMilestoneVariants(greenStreak, day.score)
        );
      }
    }

    // Legacy V1 rule 7: Weakest pillar with specific fix from missedPoints (v1 days only)
    if (!isV2OrV3 && day.breakdown.missedPoints.length > 0) {
      const weakest = findWeakestPillarForDay(day);
      const fixTip = day.breakdown.missedPoints[0];
      candidates.set(
        'career_weakest_pillar',
        careerWeakestPillarVariants(
          day.score,
          weakest,
          fixTip,
          day.result === 'green'
        )
      );
    }
  }

  // 8 & 9. Projection pace status (behind vs on track)
  const isBehind =
    !progress.isCompleted &&
    !progress.isAtRisk &&
    (!progress.projectedFinishDate || progress.projectedFinishDate > goal.deadline);

  if (isBehind) {
    candidates.set(
      'career_pace_behind',
      careerPaceBehindVariants(
        progress.greensCount,
        progress.greensNeeded,
        progress.greensRemaining,
        progress.remainingLoggableDays
      )
    );
  } else {
    candidates.set(
      'career_pace_on_track',
      careerPaceOnTrackVariants(
        progress.greensCount,
        progress.greensNeeded,
        progress.projectedFinishDate
          ? formatDateWithYear(progress.projectedFinishDate)
          : formatDateWithYear(goal.deadline)
      )
    );
  }

  return pickByPriority(candidates, APP_CONFIG.advicePriority.careerDay, options);
}

export function adviceForWeek(
  input: WeekAdviceInput,
  options?: AdviceOptions
): AdviceNote {
  if (input.feature === 'career') {
    return computeCareerPeriodAdvice('week', input, options);
  }

  const summary = computePeriodAggregates(input.days, input.categories);
  const prevSummary = computePeriodAggregates(input.previousWeekDays, input.categories);
  const currAgg =
    summary.byCurrency.find((c) => c.currency === input.currency) ??
    summary.byCurrency[0];
  const prevAgg = prevSummary.byCurrency.find(
    (c) => c.currency === (currAgg?.currency ?? input.currency)
  );
  const currency = currAgg?.currency ?? input.currency;

  const candidates = new Map<MoneyRuleId, readonly RenderedVariant[]>();

  if (currAgg && currAgg.moneyLeaks.length > 0) {
    const topLeak = currAgg.moneyLeaks[0];
    candidates.set(
      'money_leaks_week',
      moneyLeaksWeekVariants(
        topLeak.name,
        topLeak.count,
        formatMoney(topLeak.totalAmount, currency),
        input.periodKey
      )
    );
  }

  const spent = currAgg?.spent ?? 0;
  const net = currAgg?.net ?? 0;
  let deltaStr: string | null = null;
  let spentMore = false;
  if (prevAgg && prevSummary.daysClosed > 0) {
    const delta = subMoney(spent, prevAgg.spent);
    spentMore = delta > 0;
    deltaStr = formatMoney(Math.abs(delta), currency);
  }

  candidates.set(
    'money_week_vs_last_week',
    moneyWeekVsLastWeekVariants(
      input.periodKey,
      formatMoney(spent, currency),
      `${net > 0 ? '+' : ''}${formatMoney(net, currency)}`,
      deltaStr,
      spentMore,
      summary.daysClosed
    )
  );

  return pickByPriority(candidates, APP_CONFIG.advicePriority.moneyWeek, options);
}

export function adviceForMonth(
  input: MonthAdviceInput,
  options?: AdviceOptions
): AdviceNote {
  if (input.feature === 'career') {
    return computeCareerPeriodAdvice('month', input, options);
  }

  const summary = computePeriodAggregates(input.days, input.categories);
  const currAgg =
    summary.byCurrency.find((c) => c.currency === input.currency) ??
    summary.byCurrency[0];
  const currency = currAgg?.currency ?? input.currency;

  const topCat = currAgg?.topCategory ?? null;
  const spent = currAgg?.spent ?? 0;
  const net = currAgg?.net ?? 0;

  return selectVariant(
    'money_month_biggest_category',
    moneyMonthBiggestCategoryVariants(
      input.periodKey,
      topCat?.name ?? null,
      formatMoney(topCat?.amount ?? 0, currency),
      topCat?.sharePercent ?? 0,
      formatMoney(spent, currency),
      `${net > 0 ? '+' : ''}${formatMoney(net, currency)}`,
      summary.daysClosed
    ),
    options
  );
}

export function adviceForYear(
  input: YearAdviceInput,
  options?: AdviceOptions
): AdviceNote {
  if (input.feature === 'career') {
    return computeCareerPeriodAdvice('year', input, options);
  }

  const summary = computePeriodAggregates(input.days, input.categories);
  const currAgg =
    summary.byCurrency.find((c) => c.currency === input.currency) ??
    summary.byCurrency[0];
  const currency = currAgg?.currency ?? input.currency;

  // Find best month by net within this year
  const monthBuckets = new Map<string, MoneyDay[]>();
  for (const d of input.days) {
    const mk = getMonthKey(d.date);
    const list = monthBuckets.get(mk) ?? [];
    list.push(d);
    monthBuckets.set(mk, list);
  }

  let bestMonthKey = `${input.periodKey}-01`;
  let bestMonthNet = Number.NEGATIVE_INFINITY;
  for (const [mk, mDays] of monthBuckets.entries()) {
    const mAgg = computePeriodAggregates(mDays, input.categories).byCurrency.find(
      (c) => c.currency === currency
    );
    const mNet = mAgg?.net ?? 0;
    if (mNet > bestMonthNet) {
      bestMonthNet = mNet;
      bestMonthKey = mk;
    }
  }
  if (!Number.isFinite(bestMonthNet)) bestMonthNet = 0;

  const net = currAgg?.net ?? 0;
  const spent = currAgg?.spent ?? 0;
  const topCat = currAgg?.topCategory;

  return selectVariant(
    'money_year_summary',
    moneyYearSummaryVariants(
      input.periodKey,
      `${net > 0 ? '+' : ''}${formatMoney(net, currency)}`,
      formatMoney(spent, currency),
      bestMonthKey,
      `${bestMonthNet > 0 ? '+' : ''}${formatMoney(bestMonthNet, currency)}`,
      topCat?.name ?? 'General',
      formatMoney(topCat?.amount ?? 0, currency),
      summary.daysClosed
    ),
    options
  );
}

function computeCareerPeriodAdvice(
  kind: 'week' | 'month' | 'year',
  input: CareerPeriodAdviceInput,
  options?: AdviceOptions
): AdviceNote {
  const goalDays = input.days.filter((d) => d.goalId === input.goal.id);
  const greens = goalDays.filter((d) => d.result === 'green').length;
  const reds = goalDays.filter((d) => d.result === 'red').length;
  const scored = goalDays.filter((d) => d.result === 'green' || d.result === 'red');
  const avgScore =
    scored.length > 0
      ? Math.round(scored.reduce((sum, d) => sum + d.score, 0) / scored.length)
      : 0;

  const ruleId: CareerRuleId =
    kind === 'week'
      ? 'career_week_summary'
      : kind === 'month'
        ? 'career_month_summary'
        : 'career_year_summary';

  const v2Days = scored.filter((d) => (d.scoringVersion ?? 1) >= 2 && d.entries && d.entries.length > 0);
  if (v2Days.length > 0) {
    const gateHolds = v2Days.filter((d) => d.gate?.held).length;
    const allV2Entries = v2Days.flatMap((d) => d.entries ?? []);
    const avgRatingNum =
      allV2Entries.length > 0
        ? allV2Entries.reduce((s, e) => s + e.effectiveRating, 0) / allV2Entries.length
        : 0;
    const skillBuckets = new Map<string, { sum: number; count: number }>();
    for (const e of allV2Entries) {
      const curr = skillBuckets.get(e.skillTag) ?? { sum: 0, count: 0 };
      curr.sum += e.effectiveRating;
      curr.count += 1;
      skillBuckets.set(e.skillTag, curr);
    }
    const weakestSkillEntry = Array.from(skillBuckets.entries())
      .map(([name, b]) => ({ name, avg: b.sum / b.count }))
      .sort((a, b) => a.avg - b.avg)[0] ?? { name: input.goal.skillTags[0] ?? 'Core Skills', avg: avgRatingNum };

    return selectVariant(
      ruleId,
      careerPeriodSummaryV2Variants(
        input.periodKey,
        kind,
        greens,
        reds,
        gateHolds,
        avgRatingNum.toFixed(1),
        { name: weakestSkillEntry.name, avgRating: weakestSkillEntry.avg.toFixed(1) }
      ),
      options
    );
  }

  const weakest = findWeakestPillarForPeriod(goalDays);
  return selectVariant(
    ruleId,
    careerPeriodSummaryVariants(
      input.periodKey,
      kind,
      greens,
      reds,
      avgScore,
      weakest
    ),
    options
  );
}

// ============================================================================
// PURE PERIOD CATCH-UP & IDEMPOTENCY SELECTOR
// ============================================================================

export interface PendingPeriodDescriptor {
  id: string; // `${feature}:${type}:${periodKey}`
  feature: 'money' | 'career';
  type: 'week' | 'month' | 'year';
  periodKey: string;
}

export function isPeriodLastDay(
  date: string,
  type: 'week' | 'month' | 'year'
): boolean {
  if (type === 'week') {
    return getWeekDateRange(date).end === date;
  }
  if (type === 'month') {
    return addDays(date, 1).slice(0, 7) !== date.slice(0, 7);
  }
  return date.endsWith('-12-31');
}

function getMonthEndDate(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr); // 1..12
  const lastDay = new Date(year, month, 0).getDate();
  return `${yearStr}-${monthStr}-${String(lastDay).padStart(2, '0')}`;
}

/**
 * Pure selector for ended periods needing advice generation on app open.
 * - Includes only ended periods (`endDate < today`) containing at least one closed/logged date.
 * - Excludes periods already present in `existingIds` (strict idempotency).
 * - Applies chronological ordering and caps at the most recent 8 weeks, 3 months, and 1 year.
 */
export function selectMissingEndedPeriods(params: {
  feature: 'money' | 'career';
  activeDates: readonly string[];
  existingIds: ReadonlySet<string>;
  today: string;
}): PendingPeriodDescriptor[] {
  const { feature, activeDates, existingIds, today } = params;
  const caps = APP_CONFIG.adviceCatchUpCaps;

  const endedWeeks = new Map<string, string>(); // weekKey -> endDate
  const endedMonths = new Map<string, string>(); // monthKey -> endDate
  const endedYears = new Map<string, string>(); // yearKey -> endDate

  for (const date of activeDates) {
    const wk = getIsoWeekKey(date);
    const wkEnd = getWeekDateRange(date).end;
    if (wkEnd < today) {
      endedWeeks.set(wk, wkEnd);
    }

    const mk = getMonthKey(date);
    const mEnd = getMonthEndDate(mk);
    if (mEnd < today) {
      endedMonths.set(mk, mEnd);
    }

    const yk = getYearKey(date);
    const yEnd = `${yk}-12-31`;
    if (yEnd < today) {
      endedYears.set(yk, yEnd);
    }
  }

  // Sort chronologically (oldest -> newest) and cap to the most recent N ended periods
  const pickRecentEnded = (
    map: Map<string, string>,
    type: 'week' | 'month' | 'year',
    cap: number
  ): PendingPeriodDescriptor[] => {
    const chronological = Array.from(map.entries())
      .sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0))
      .slice(-cap);

    const pending: PendingPeriodDescriptor[] = [];
    for (const [periodKey] of chronological) {
      const id = `${feature}:${type}:${periodKey}`;
      if (!existingIds.has(id)) {
        pending.push({ id, feature, type, periodKey });
      }
    }
    return pending;
  };

  return [
    ...pickRecentEnded(endedWeeks, 'week', caps.maxWeeks),
    ...pickRecentEnded(endedMonths, 'month', caps.maxMonths),
    ...pickRecentEnded(endedYears, 'year', caps.maxYears),
  ];
}

// ============================================================================
// METADATA & INTROSPECTION FOR TESTING
// ============================================================================

export const ALL_ADVICE_RULE_IDS: readonly AdviceRuleId[] = [
  'money_wallet_unknown',
  'money_over_cap',
  'money_loss_day',
  'money_want_high',
  'money_no_income_day',
  'money_savings_low',
  'money_no_spend_day',
  'money_profit_day',
  'money_leaks_week',
  'money_week_vs_last_week',
  'money_month_biggest_category',
  'money_year_summary',
  'career_at_risk',
  'career_gate_held',
  'career_ai_overconfident',
  'career_ai_topic_weak',
  'career_ai_check_unavailable',
  'career_two_reds',
  'career_first_red_after_streak',
  'career_hours_without_understanding',
  'career_high_hours_low_output',
  'career_ai_strong_check',
  'career_open_question_stuck',
  'career_overconfident_calibration',
  'career_no_pipeline_3_days',
  'career_pipeline_behind_week',
  'career_green_streak_milestone',
  'career_pipeline_week_done',
  'career_weakest_pillar',
  'career_pace_behind',
  'career_pace_on_track',
  'career_week_summary',
  'career_month_summary',
  'career_year_summary',
];

export function getAllVariantsForRuleSample(ruleId: AdviceRuleId): readonly RenderedVariant[] {
  switch (ruleId) {
    case 'money_wallet_unknown':
      return moneyWalletUnknownVariants('GH₵15.00', 'GH₵210.00');
    case 'money_over_cap':
      return moneyOverCapVariants('GH₵110.00', 'GH₵80.00', 'GH₵30.00');
    case 'money_loss_day':
      return moneyLossDayVariants('GH₵50.00', 'GH₵95.00', '−GH₵45.00');
    case 'money_want_high':
      return moneyWantHighVariants(52, 'GH₵65.00', 'GH₵125.00', 35);
    case 'money_no_income_day':
      return moneyNoIncomeDayVariants('GH₵42.00', 3);
    case 'money_savings_low':
      return moneySavingsLowVariants('GH₵200.00', 'GH₵0.00', 0, 'GH₵20.00');
    case 'money_no_spend_day':
      return moneyNoSpendDayVariants('GH₵0.00', false);
    case 'money_profit_day':
      return moneyProfitDayVariants('GH₵220.00', 'GH₵60.00', '+GH₵160.00', 'GH₵30.00', true);
    case 'money_leaks_week':
      return moneyLeaksWeekVariants('Food', 4, 'GH₵85.00', '2026-W48');
    case 'money_week_vs_last_week':
      return moneyWeekVsLastWeekVariants('2026-W48', 'GH₵310.00', '+GH₵140.00', 'GH₵45.00', false, 6);
    case 'money_month_biggest_category':
      return moneyMonthBiggestCategoryVariants('2026-11', 'Food', 'GH₵620.00', 44, 'GH₵1,410.00', '+GH₵390.00', 26);
    case 'money_year_summary':
      return moneyYearSummaryVariants('2026', '+GH₵2,450.00', 'GH₵11,200.00', '2026-10', '+GH₵780.00', 'Food', 'GH₵4,200.00', 180);
    case 'career_at_risk':
      return careerAtRiskVariants(12, 8, 'Dec 20, 2026');
    case 'career_gate_held':
      return careerGateHeldVariants(90, 'VPC Peering', 2);
    case 'career_ai_overconfident':
      return careerAiOverconfidentVariants('IAM Trust Policies', 5, 33, 56);
    case 'career_ai_topic_weak':
      return careerAiTopicWeakVariants('VPC Route Tables', 33, 61);
    case 'career_ai_check_unavailable':
      return careerAiCheckUnavailableVariants(88, 74, false);
    case 'career_ai_strong_check':
      return careerAiStrongCheckVariants(92, 85, 89, 2);
    case 'career_two_reds':
      return careerTwoRedsVariants(54, 48);
    case 'career_first_red_after_streak':
      return careerFirstRedAfterStreakVariants(62, 5);
    case 'career_hours_without_understanding':
      return careerHoursWithoutUnderstandingVariants('3.5', '2.1', 48);
    case 'career_high_hours_low_output':
      return careerHighHoursLowOutputVariants('3.5', 22, 68);
    case 'career_open_question_stuck':
      return careerOpenQuestionStuckVariants('IAM Role Trust Policies', 4, 2);
    case 'career_overconfident_calibration':
      return careerOverconfidentCalibrationVariants('0.8', 6);
    case 'career_no_pipeline_3_days':
      return careerNoPipeline3DaysVariants(3, 71);
    case 'career_pipeline_behind_week':
      return careerPipelineBehindWeekVariants(4, 14, 3);
    case 'career_green_streak_milestone':
      return careerGreenStreakMilestoneVariants(7, 86);
    case 'career_pipeline_week_done':
      return careerPipelineWeekDoneVariants(14, 14, '2026-W50');
    case 'career_weakest_pillar':
      return careerWeakestPillarVariants(
        78,
        { name: 'Hiring Pipeline', value: 5, max: 20, ratio: 0.25 },
        '+8 pts: Log a pipeline action (application sent, GitHub publish, or outreach).',
        true
      );
    case 'career_pace_behind':
      return careerPaceBehindVariants(10, 40, 30, 34);
    case 'career_pace_on_track':
      return careerPaceOnTrackVariants(18, 30, 'Feb 12, 2027');
    case 'career_week_summary':
      return careerPeriodSummaryVariants('2026-W48', 'week', 5, 1, 81, {
        name: 'Hiring Pipeline',
        avgValue: 6,
        max: 20,
        avgPercent: 30,
      });
    case 'career_month_summary':
      return careerPeriodSummaryVariants('2026-11', 'month', 18, 5, 78, {
        name: 'Hiring Pipeline',
        avgValue: 7,
        max: 20,
        avgPercent: 35,
      });
    case 'career_year_summary':
      return careerPeriodSummaryVariants('2026', 'year', 62, 14, 80, {
        name: 'Specificity & Clarity',
        avgValue: 11,
        max: 15,
        avgPercent: 73,
      });
  }
}
