import { test, expect, type Page } from '@playwright/test';

interface Telemetry {
  consoleErrors: string[];
  consoleWarnings: string[];
  pageErrors: string[];
  cspViolations: string[];
}

async function attachTelemetryAndCls(page: Page): Promise<Telemetry> {
  const telemetry: Telemetry = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    cspViolations: [],
  };

  page.on('console', (msg) => {
    const type = msg.type();
    const text = msg.text();
    if (type === 'error') telemetry.consoleErrors.push(text);
    else if (type === 'warning') telemetry.consoleWarnings.push(text);
  });

  page.on('pageerror', (err) => {
    telemetry.pageErrors.push(String(err));
  });

  await page.addInitScript(() => {
    const win = window as unknown as {
      __nimbusCspViolations?: string[];
      __nimbusClsEntries?: Array<{ startTime: number; value: number }>;
    };
    win.__nimbusCspViolations = [];
    win.__nimbusClsEntries = [];

    document.addEventListener('securitypolicyviolation', (e) => {
      win.__nimbusCspViolations?.push(
        `${e.violatedDirective} blocked ${e.blockedURI || 'inline'}`
      );
    });

    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const ls = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
          if (!ls.hadRecentInput && typeof ls.value === 'number') {
            win.__nimbusClsEntries?.push({ startTime: ls.startTime, value: ls.value });
          }
        }
      });
      observer.observe({ type: 'layout-shift', buffered: true });
    } catch {
      // Ignore if PerformanceObserver layout-shift is unavailable
    }
  });

  return telemetry;
}

async function assertCleanAndReadCls(
  page: Page,
  telemetry: Telemetry,
  context: string
): Promise<{ cls: number; totalShiftSum: number }> {
  const { csp, entries } = await page.evaluate(() => ({
    csp: (window as unknown as { __nimbusCspViolations?: string[] }).__nimbusCspViolations ?? [],
    entries:
      (window as unknown as { __nimbusClsEntries?: Array<{ startTime: number; value: number }> })
        .__nimbusClsEntries ?? [],
  }));
  telemetry.cspViolations.push(...csp);
  expect(telemetry.cspViolations, `${context}: CSP violations`).toEqual([]);
  expect(telemetry.pageErrors, `${context}: page errors`).toEqual([]);
  expect(telemetry.consoleErrors, `${context}: console errors`).toEqual([]);
  expect(telemetry.consoleWarnings, `${context}: console warnings`).toEqual([]);

  // Standard Core Web Vitals CLS = max session window (1s gap, 5s max window)
  let maxWindow = 0;
  let winSum = 0;
  let winStart = 0;
  let prevTime = 0;
  let totalShiftSum = 0;
  for (const e of entries) {
    totalShiftSum += e.value;
    if (winSum > 0 && e.startTime - prevTime < 1000 && e.startTime - winStart < 5000) {
      winSum += e.value;
    } else {
      winSum = e.value;
      winStart = e.startTime;
    }
    prevTime = e.startTime;
    if (winSum > maxWindow) maxWindow = winSum;
  }

  return {
    cls: Number(maxWindow.toFixed(4)),
    totalShiftSum: Number(totalShiftSum.toFixed(4)),
  };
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

test.describe('Nimbus Stage C Delight Pass E2E', () => {
  test('score reveal Skip, day-close Skip with saved data, theme toggle both ways, and command palette actions', async ({
    page,
  }) => {
    const telemetry = await attachTelemetryAndCls(page);
    await page.setViewportSize({ width: 1280, height: 860 });
    await completeOnboarding(page);

    // 1. Theme toggle works in both directions from the sidebar button (auto-waiting for View Transition)
    await page.getByTestId('sidebar-theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', /^(light|dark)$/);
    const firstTheme = await page.locator('html').getAttribute('data-theme');
    const expectedSecond = firstTheme === 'dark' ? 'light' : 'dark';
    await page.getByTestId('sidebar-theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', expectedSecond);

    // 2. Log income (tests coin Flip + NumberFlow) then Close Day and immediately Skip ritual
    await page.keyboard.press('i');
    const incomeDialog = page.locator('dialog[open]');
    await expect(incomeDialog).toBeVisible();
    await incomeDialog.locator('input[type="number"]').first().fill('120');
    await incomeDialog.getByRole('button', { name: /Save income/i }).click();
    await expect(incomeDialog).toBeHidden();
    await expect(page.getByText(/Logged .*120\.00 income/i)).toBeVisible();

    await page.keyboard.press('c');
    const closeDialog = page.locator('dialog[open]');
    await expect(closeDialog).toBeVisible();
    await closeDialog.getByRole('button', { name: /^Close day$/i }).click();

    // Ritual mounts lazily after save; Skip if visible, or verify "Day sealed" directly
    const skipClose = closeDialog.getByTestId('skip-close-ritual');
    const daySealed = closeDialog.getByText('Day sealed');
    await expect(daySealed).toBeVisible();
    if (await skipClose.isVisible()) {
      await skipClose.click();
    }
    await expect(skipClose).toBeHidden();
    await closeDialog.getByRole('button', { name: 'Done' }).click();
    await expect(closeDialog).toBeHidden();

    // Verify data was already persisted before/despite Skip
    await expect(page.getByText(/Closed · (Profit|No-spend)/i)).toBeVisible();

    // 3. Log a strong Career day (score >= 75) and test Score Reveal Skip
    await page.keyboard.press('l');
    const careerDialog = page.locator('dialog[open]');
    await expect(careerDialog).toBeVisible();
    // Set 240 minutes Build on core skill with specific description, proof URL, and GitHub publish
    const minutesInput = careerDialog.getByRole('spinbutton', { name: 'Minutes' });
    await expect(minutesInput).toBeVisible();
    await minutesInput.fill('240');
    const descInput = careerDialog.locator('input[placeholder*="Built"], input[placeholder*="VPC"], textarea').first();
    await descInput.fill(
      'Built AWS VPC Terraform module with 3 subnets and deployed CI/CD GitHub Actions pipeline'
    );
    const proofInput = careerDialog.locator('textarea[placeholder*="https://"], input[placeholder*="https://"]').first();
    await proofInput.fill('https://github.com/example/nimbus-infra/commit/abc123');
    await careerDialog.getByRole('button', { name: /GitHub \/ portfolio publish/i }).click();
    await careerDialog.getByRole('button', { name: /Repo commit/i }).click();
    await careerDialog.getByRole('button', { name: /Save & reveal score/i }).click();

    await expect(careerDialog).toBeHidden();
    await expect(page).toHaveURL(/\/career$/);

    // Wait for ScoreRevealGsap to load and test Skip control
    const scoreNumber = page.getByTestId('score-reveal-number');
    await expect(scoreNumber).toBeVisible();
    const skipReveal = page.getByTestId('skip-score-reveal');
    if (await skipReveal.isVisible()) {
      await skipReveal.click();
    }
    await expect(skipReveal).toBeHidden();
    const finalScore = Number(await scoreNumber.textContent());
    expect(finalScore).toBeGreaterThanOrEqual(75);

    await page.screenshot({
      path: 'e2e/screenshots/career-score-reveal-1280.png',
      fullPage: true,
    });

    // 4. Command palette actions: navigate to History via palette + change motion level
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Command palette' });
    await expect(palette).toBeVisible();
    await palette.getByPlaceholder(/Jump to page/i).fill('Go to History');
    await expect(palette.locator('[cmdk-item][aria-selected="true"]')).toContainText('Go to History');
    await page.keyboard.press('Enter');
    await expect(palette).toBeHidden();
    await expect(page).toHaveURL(/\/history$/);

    await page.keyboard.press('Control+k');
    await expect(palette).toBeVisible();
    const paletteInput2 = palette.getByPlaceholder(/Jump to page/i);
    await paletteInput2.fill('Motion level: Subtle');
    await expect(palette.locator('[cmdk-item][aria-selected="true"]')).toContainText('Motion level: Subtle');
    await paletteInput2.press('Enter');
    await expect(palette).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'subtle');

    const { cls, totalShiftSum } = await assertCleanAndReadCls(
      page,
      telemetry,
      'delight flows & command palette'
    );
    console.log(`[CLS] delight flows: window=${cls} (totalSum=${totalShiftSum})`);
    expect(cls).toBeLessThan(0.1);
  });

  test('motion level off leaves zero running animations', async ({ page }) => {
    const telemetry = await attachTelemetryAndCls(page);
    await page.setViewportSize({ width: 1280, height: 860 });
    await completeOnboarding(page);

    await page.goto('/settings');
    await page.getByTestId('motion-level-off').click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');

    // Visit Dashboard, Money, Career, History with motion off
    for (const route of ['/', '/money', '/career', '/history'] as const) {
      await page.goto(route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

      // Aurora must not render when motion is off
      await expect(page.locator('[data-aurora-tone]')).toHaveCount(0);

      // No running CSS/WAAPI animations remain
      const runningCount = await page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((a) => a.playState === 'running').length
      );
      expect(runningCount, `${route}: running animations at motion=off`).toBe(0);
    }

    const { cls, totalShiftSum } = await assertCleanAndReadCls(page, telemetry, 'motion level off');
    console.log(`[CLS] motion off: window=${cls} (totalSum=${totalShiftSum})`);
    expect(cls).toBeLessThan(0.1);
  });

  test('prefers-reduced-motion resolves effective level to off and shows static milestone card without confetti', async ({
    page,
  }) => {
    const telemetry = await attachTelemetryAndCls(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 860 });
    await completeOnboarding(page);

    // Effective motion level must resolve to off automatically
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');

    // Settings disables Full and allows at most Subtle
    await page.goto('/settings');
    await expect(page.getByTestId('motion-level-full')).toBeDisabled();
    await expect(page.getByTestId('motion-level-subtle')).toBeEnabled();

    // Earn first_green milestone -> static milestone card renders, no confetti canvas
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Money Today/i })).toBeVisible();
    await page.keyboard.press('l');
    const careerDialog = page.locator('dialog[open]');
    await expect(careerDialog).toBeVisible();
    const minutesInput = careerDialog.getByRole('spinbutton', { name: 'Minutes' });
    await expect(minutesInput).toBeVisible();
    await minutesInput.fill('240');
    const descInput = careerDialog.locator('input[placeholder*="Built"], input[placeholder*="VPC"], textarea').first();
    await descInput.fill(
      'Built Terraform AWS EKS cluster with 2 node groups and automated health checks'
    );
    const proofInput = careerDialog.locator('textarea[placeholder*="https://"], input[placeholder*="https://"]').first();
    await proofInput.fill('https://github.com/example/eks-lab/commit/def456');
    await careerDialog.getByRole('button', { name: /GitHub \/ portfolio publish/i }).click();
    await careerDialog.getByRole('button', { name: /Repo commit/i }).click();
    await careerDialog.getByRole('button', { name: /Save & reveal score/i }).click();

    await expect(page).toHaveURL(/\/career$/);
    await expect(page.getByTestId('milestone-card')).toBeVisible();
    await expect(page.getByText(/Milestone reached: First Emerald Day/i)).toBeVisible();

    // No canvas-confetti canvas created
    await expect(page.locator('body > canvas')).toHaveCount(0);

    const { cls, totalShiftSum } = await assertCleanAndReadCls(page, telemetry, 'prefers-reduced-motion');
    console.log(`[CLS] reduced motion: window=${cls} (totalSum=${totalShiftSum})`);
    expect(cls).toBeLessThan(0.1);
  });
});
