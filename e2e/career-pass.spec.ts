import { test, expect, type Page } from '@playwright/test';

interface Telemetry {
  consoleErrors: string[];
  consoleWarnings: string[];
  pageErrors: string[];
  cspViolations: string[];
}

async function attachTelemetry(page: Page): Promise<Telemetry> {
  const telemetry: Telemetry = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    cspViolations: [],
  };

  page.on('console', (msg) => {
    const type = msg.type();
    const text = msg.text();
    if (type === 'error') {
      telemetry.consoleErrors.push(text);
    } else if (type === 'warning') {
      if (text.includes('was preloaded using link preload but not used')) {
        return;
      }
      telemetry.consoleWarnings.push(text);
    }
  });

  page.on('pageerror', (err) => {
    telemetry.pageErrors.push(String(err));
  });

  await page.addInitScript(() => {
    (window as unknown as { __nimbusCspViolations?: string[] }).__nimbusCspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { __nimbusCspViolations: string[] }).__nimbusCspViolations.push(
        `${e.violatedDirective} blocked ${e.blockedURI || 'inline'}`
      );
    });
  });

  return telemetry;
}

async function assertCleanTelemetry(
  page: Page,
  telemetry: Telemetry,
  context: string
): Promise<void> {
  const csp = await page.evaluate(
    () => (window as unknown as { __nimbusCspViolations?: string[] }).__nimbusCspViolations ?? []
  );
  telemetry.cspViolations.push(...csp);
  expect(telemetry.cspViolations, `${context}: CSP violations`).toEqual([]);
  expect(telemetry.pageErrors, `${context}: page errors`).toEqual([]);
  expect(telemetry.consoleErrors, `${context}: console errors`).toEqual([]);
  expect(telemetry.consoleWarnings, `${context}: console warnings`).toEqual([]);
}

async function completeOnboarding(page: Page): Promise<void> {
  await page.goto('/onboarding');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('button', { name: /Continue/i }).click();
  await page.getByRole('button', { name: /Continue/i }).click();
  await page.getByRole('button', { name: /Confirm & open Nimbus/i }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: /Money Today/i })).toBeVisible();
}

test.describe('Career Feature Pass — cutoff timer, unlogged UI & verdict moments', () => {
  test('fake clock: 20:59 open -> 21:00 unlogged toast once + grey Journey box -> reload banner -> late-entry recovery', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const telemetry = await attachTelemetry(page);
    // Start 60 seconds before default 21:00 local cutoff on Dec 6, 2026
    await page.clock.install({ time: new Date(2026, 11, 6, 20, 59, 0) });
    await page.setViewportSize({ width: 1280, height: 860 });

    await completeOnboarding(page);

    // At 20:59, Dashboard shows today as Open
    await expect(page.getByTestId('today-career-status')).toHaveAttribute('data-status', 'open');
    await expect(page.getByTestId('today-career-status')).toContainText('Open');

    // Navigate to Career -> Journey bar day row shows today as open
    await page.goto('/career');
    await expect(page.getByTestId('journey-day-2026-12-06')).toHaveAttribute('data-status', 'open');
    await expect(page.getByTestId('journey-summary-counts')).toContainText('0 red');

    // Fast-forward past 21:00:00 -> fires the armed boundary timeout cleanly, then resume real-time RAF ticks
    await page.clock.fastForward('01:05');
    await page.clock.resume();

    // Calm cutoff toast appears once with Log day action
    const cutoffToast = page.getByTestId('cutoff-toast');
    await expect(cutoffToast).toBeVisible();
    await expect(cutoffToast).toContainText(
      'Today is now unlogged. Log it before midnight to recover it.'
    );
    await expect(cutoffToast.getByRole('button', { name: /Log day \(L\)/i })).toBeVisible();

    // Journey bar day box flips to grey unlogged (never counted as red!)
    await expect(page.getByTestId('journey-day-2026-12-06')).toHaveAttribute(
      'data-status',
      'unlogged'
    );
    await expect(page.getByTestId('journey-summary-counts')).toContainText('1 unlogged');
    await expect(page.getByTestId('journey-summary-counts')).toContainText('0 red');

    // Dismiss toast and verify focus/visibility re-sync does NOT show toast a second time for same date
    await cutoffToast.getByRole('button', { name: 'Dismiss' }).click();
    await expect(cutoffToast).toBeHidden();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.getByTestId('cutoff-toast')).toHaveCount(0);

    // Reload after cutoff and open Dashboard -> banner replaces "still open" with exact cutoff message
    await page.goto('/');
    await page.reload();
    const banner = page.getByTestId('career-cutoff-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(
      'Today is now unlogged. Log it before midnight to recover it.'
    );
    await expect(page.getByTestId('today-career-status')).toHaveAttribute(
      'data-status',
      'unlogged'
    );

    // Logging today after cutoff converts it to green and marks it as Late entry
    await page.keyboard.press('l');
    const careerDialog = page.locator('dialog[open]');
    await expect(careerDialog).toBeVisible();
    await careerDialog.getByRole('spinbutton', { name: 'Minutes' }).fill('240');
    const descInput = careerDialog
      .locator('input[placeholder*="Built"], input[placeholder*="VPC"], textarea')
      .first();
    await descInput.fill(
      'Built AWS VPC Terraform module with 3 subnets and verified automated plan checks'
    );
    const proofInput = careerDialog
      .locator('textarea[placeholder*="https://"], input[placeholder*="https://"]')
      .first();
    await proofInput.fill('https://github.com/example/nimbus-infra/commit/late123');
    await careerDialog.getByRole('button', { name: /GitHub \/ portfolio publish/i }).click();
    await careerDialog.getByRole('button', { name: /Repo commit/i }).click();
    await careerDialog.getByRole('button', { name: /Save & reveal score/i }).click();

    await expect(careerDialog).toBeHidden();
    await expect(page).toHaveURL(/\/career$/);
    await expect(page.getByTestId('journey-day-2026-12-06')).toHaveAttribute(
      'data-status',
      'green'
    );
    await expect(page.getByText('Late entry').first()).toBeVisible();

    // Check History Career tab shows zero overflow & updated Settings cutoff control persists
    await page.goto('/settings');
    const cutoffSelect = page.getByTestId('career-cutoff-select');
    await expect(cutoffSelect).toHaveValue('21:00');
    await cutoffSelect.selectOption('19:30');
    await page.reload();
    await expect(page.getByTestId('career-cutoff-select')).toHaveValue('19:30');

    await assertCleanTelemetry(page, telemetry, 'fake clock cutoff & late recovery');
  });

  test('verdict moments: green (>=75) and red (<75) tiers, Skip, comeback plan, non-replay on revisit, motion off & reduced motion', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const telemetry = await attachTelemetry(page);
    // Create goal on Dec 1 at 14:00, then advance to Dec 5 at 14:00 so Dec 1-4 are genuine unlogged past days inside the 7-day window
    await page.clock.install({ time: new Date(2026, 11, 1, 14, 0, 0) });
    await page.setViewportSize({ width: 1280, height: 860 });
    await completeOnboarding(page);

    await page.clock.setSystemTime(new Date(2026, 11, 5, 14, 0, 0));
    await page.reload();
    await expect(page.getByRole('heading', { name: /Money Today/i })).toBeVisible();

    // 1. Save a GREEN (>=75) day -> green verdict moment plays with tier emerald/outstanding and Skip works
    await page.keyboard.press('l');
    const greenDialog = page.locator('dialog[open]');
    await expect(greenDialog).toBeVisible();
    await greenDialog.getByRole('spinbutton', { name: 'Minutes' }).fill('240');
    await greenDialog
      .locator('input[placeholder*="Built"], input[placeholder*="VPC"], textarea')
      .first()
      .fill('Built reusable Terraform ECS module with private subnets and deployed staging with 0 drift');
    await greenDialog
      .locator('textarea[placeholder*="https://"], input[placeholder*="https://"]')
      .first()
      .fill('https://github.com/example/ecs-module/commit/aaa111');
    await greenDialog.getByRole('button', { name: /GitHub \/ portfolio publish/i }).click();
    await greenDialog.getByRole('button', { name: /Repo commit/i }).click();
    await greenDialog.getByRole('button', { name: /Save & reveal score/i }).click();

    await expect(greenDialog).toBeHidden();
    await expect(page).toHaveURL(/\/career$/);

    const greenVerdict = page.getByTestId('verdict-card');
    await expect(greenVerdict).toBeVisible();
    await expect(greenVerdict).toHaveAttribute('data-verdict-tier', /^(emerald|outstanding)$/);
    await expect(greenVerdict).toHaveAttribute('data-verdict-animated', 'true');
    const skipBtn1 = page.getByTestId('skip-score-reveal');
    if (await skipBtn1.isVisible()) {
      await skipBtn1.click();
    }
    await expect(skipBtn1).toBeHidden();
    const greenScore = Number(await page.getByTestId('score-reveal-number').textContent());
    expect(greenScore).toBeGreaterThanOrEqual(75);
    await expect(page.getByTestId('comeback-plan')).toHaveCount(0);

    // 2. Revisiting/reloading the logged day renders static verdict card (does NOT replay)
    await page.reload();
    const staticGreen = page.getByTestId('verdict-card');
    await expect(staticGreen).toBeVisible();
    await expect(staticGreen).toHaveAttribute('data-verdict-animated', 'false');
    await expect(page.getByTestId('skip-score-reveal')).toHaveCount(0);

    // 3. Navigate to yesterday (unlogged inside 7-day window) and save a RED (<75) day
    await page.getByRole('button', { name: 'Previous day' }).click();
    await expect(page.getByTestId('career-unlogged-state')).toBeVisible();
    await page.getByRole('button', { name: /Log this day/i }).click();

    const redDialog = page.locator('dialog[open]');
    await expect(redDialog).toBeVisible();
    await redDialog.getByRole('spinbutton', { name: 'Minutes' }).fill('60');
    await redDialog
      .locator('input[placeholder*="Built"], input[placeholder*="VPC"], textarea')
      .first()
      .fill('Read documentation');
    await redDialog.getByRole('button', { name: /Save & reveal score/i }).click();

    await expect(redDialog).toBeHidden();
    const redVerdict = page.getByTestId('verdict-card');
    await expect(redVerdict).toBeVisible();
    await expect(redVerdict).toHaveAttribute('data-verdict-tier', /^(close|reset)$/);
    await expect(redVerdict).toHaveAttribute('data-verdict-animated', 'true');
    const skipBtn2 = page.getByTestId('skip-score-reveal');
    if (await skipBtn2.isVisible()) {
      await skipBtn2.click();
    }
    await expect(skipBtn2).toBeHidden();
    await expect(page.getByTestId('points-to-go')).toContainText(/points? to go/i);
    await expect(page.getByTestId('comeback-plan')).toBeVisible();
    await expect(page.getByTestId('comeback-plan')).toContainText('Comeback plan');

    // 4. Switch to Motion = Off, log 2 days ago -> static verdict card with zero animations
    await page.goto('/settings');
    await page.getByTestId('motion-level-off').click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');

    await page.goto('/career');
    await page.getByRole('button', { name: 'Previous day' }).click();
    await page.getByRole('button', { name: 'Previous day' }).click();
    await page.getByRole('button', { name: /Log this day/i }).click();
    const offDialog = page.locator('dialog[open]');
    await expect(offDialog).toBeVisible();
    await offDialog.getByRole('spinbutton', { name: 'Minutes' }).fill('60');
    await offDialog
      .locator('input[placeholder*="Built"], input[placeholder*="VPC"], textarea')
      .first()
      .fill('Reviewed notes');
    await offDialog.getByRole('button', { name: /Save & reveal score/i }).click();
    await expect(offDialog).toBeHidden();

    const offVerdict = page.getByTestId('verdict-card');
    await expect(offVerdict).toBeVisible();
    await expect(offVerdict).toHaveAttribute('data-verdict-animated', 'false');
    await expect(page.getByTestId('skip-score-reveal')).toHaveCount(0);
    await expect(page.getByTestId('comeback-plan')).toBeVisible();

    // 5. Reduced-motion emulation resolves to off cleanly
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/settings');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');

    // 6. Zero horizontal overflow on /career and /history (Career tab) across 1280, 820, 390 in light & dark
    for (const theme of ['light', 'dark'] as const) {
      await page.goto('/settings');
      await page
        .getByRole('group', { name: 'Theme' })
        .getByRole('button', { name: new RegExp(`^${theme}$`, 'i') })
        .click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

      for (const width of [1280, 820, 390] as const) {
        await page.setViewportSize({ width, height: 860 });
        await page.goto('/career');
        await expect(page.getByTestId('journey-day-row')).toBeVisible();
        const careerOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(careerOverflow, `/career ${theme} ${width}px overflow`).toBeLessThanOrEqual(1);

        await page.goto('/history');
        await page.getByRole('tab', { name: 'Career' }).click();
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const historyOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(historyOverflow, `/history career ${theme} ${width}px overflow`).toBeLessThanOrEqual(1);
      }
    }

    await assertCleanTelemetry(page, telemetry, 'verdict moments & responsive layout');
  });
});
