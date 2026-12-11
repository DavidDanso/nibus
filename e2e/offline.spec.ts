import { expect, test, type Page } from '@playwright/test';
import { fillAndSaveUnderstandingLog } from './helpers/career-v2';

interface Telemetry {
  consoleErrors: string[];
  consoleWarnings: string[];
  pageErrors: string[];
}

async function attachTelemetry(page: Page): Promise<Telemetry> {
  const telemetry: Telemetry = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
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
    const win = window as unknown as { __nimbusCspViolations?: string[] };
    win.__nimbusCspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      win.__nimbusCspViolations?.push(
        `${e.violatedDirective} blocked ${e.blockedURI || 'inline'}`
      );
    });
  });

  return telemetry;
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

test.describe('Offline-first PWA & zero-network logging', () => {
  test('activates Service Worker, works 100% offline across reloads, routes, Money & Career logging, and Command Palette', async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    const telemetry = await attachTelemetry(page);
    await page.setViewportSize({ width: 1280, height: 820 });
    await completeOnboarding(page);

    // Wait for the build-generated /sw.js to register, activate, and take control
    const swReady = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active);
    });
    expect(swReady).toBe(true);

    // Reload once online so this client is controlled by the active Service Worker
    await page.reload();
    await expect(page.getByRole('heading', { name: /Money Today/i })).toBeVisible();
    const isControlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    expect(isControlled).toBe(true);

    // Online: offline indicator must stay completely hidden
    await expect(page.getByTestId('offline-indicator')).toHaveCount(0);

    // ==================== CUT INTERNET COMPLETELY ====================
    await context.setOffline(true);
    await expect(page.getByTestId('offline-indicator')).toBeVisible();

    // 1. Hard reload while completely offline -> app shell & fonts load cleanly from SW cache
    await page.reload();
    await expect(page.getByRole('heading', { name: /Money Today/i })).toBeVisible();
    await expect(page.getByTestId('offline-indicator')).toBeVisible();

    // 2. Navigate across every lazy route offline with zero chunk-load errors
    for (const route of [
      { path: '/money', heading: 'Money' },
      { path: '/career', heading: /Cloud Engineer|AWS/i },
      { path: '/history', heading: 'History' },
      { path: '/settings', heading: 'Settings' },
    ] as const) {
      await page.goto(route.path);
      await expect(page.getByRole('heading', { level: 1, name: route.heading })).toBeVisible();
    }

    // 3. Open Command Palette (Ctrl+K) completely offline
    await page.keyboard.press('Control+k');
    const palette = page.locator('[cmdk-root]');
    await expect(palette).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(palette).toBeHidden();

    // 4. Log a Money expense (E) and close the day (C) completely offline
    await page.goto('/money');
    await expect(page.getByRole('heading', { level: 1, name: 'Money' })).toBeVisible();
    await page.keyboard.press('e');
    const expDialog = page.locator('dialog[open]');
    await expect(expDialog).toBeVisible();
    await expDialog.getByPlaceholder('0.00').fill('25');
    await expDialog.getByRole('button', { name: /Save expense/i }).click();
    await expect(expDialog).toBeHidden();
    await expect(page.getByText('25.00').first()).toBeVisible();

    await page.keyboard.press('c');
    const closeDialog = page.locator('dialog[open]');
    await expect(closeDialog).toBeVisible();
    await closeDialog.getByRole('button', { name: /Close Day/i }).click();
    await expect(closeDialog.getByRole('button', { name: /^Done$/i })).toBeVisible();
    await closeDialog.getByRole('button', { name: /^Done$/i }).click();
    await expect(closeDialog).toBeHidden();
    await expect(page.getByTestId('money-day-locked')).toBeVisible();

    // 5. Log a Career Understanding Log day (L) completely offline
    await page.goto('/career');
    await expect(page.getByRole('button', { name: /Log career day/i })).toBeVisible();
    await page.keyboard.press('l');
    const careerDialog = page.locator('dialog[open]');
    await expect(careerDialog).toBeVisible();
    await fillAndSaveUnderstandingLog(page, careerDialog, [
      {
        skillIndex: 1,
        topic: 'Offline IAM policy evaluation',
        rating: 5,
        minutes: '240',
        explanation:
          'Explicit deny always overrides allow across identity-based, resource-based, and SCP policies.',
        proof: 'https://github.com/example/iam-eval',
      },
    ]);
    await expect(careerDialog).toBeHidden();
    const skipReveal = page.getByTestId('skip-score-reveal');
    if (await skipReveal.isVisible().catch(() => false)) {
      await skipReveal.click().catch(() => {});
    }
    await expect(page.getByTestId('verdict-card')).toBeVisible();

    // 6. Reload both /career and /money while STILL offline -> all logged data persists
    await page.reload();
    await expect(page.getByTestId('verdict-card')).toBeVisible();
    await page.goto('/money');
    await expect(page.getByTestId('money-day-locked')).toBeVisible();
    await expect(page.getByText('25.00').first()).toBeVisible();

    // 7. Come back online -> offline pill disappears cleanly
    await context.setOffline(false);
    await expect(page.getByTestId('offline-indicator')).toHaveCount(0);

    const cspViolations = await page.evaluate(
      () =>
        (window as unknown as { __nimbusCspViolations?: string[] }).__nimbusCspViolations ?? []
    );
    expect(cspViolations, 'offline E2E CSP violations').toEqual([]);
    expect(telemetry.pageErrors, 'offline E2E page errors').toEqual([]);
    expect(telemetry.consoleErrors, 'offline E2E console errors').toEqual([]);
    expect(telemetry.consoleWarnings, 'offline E2E console warnings').toEqual([]);
  });
});
