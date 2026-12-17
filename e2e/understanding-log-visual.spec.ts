import { test, expect, type Page } from '@playwright/test';

async function completeOnboardingWithHours(page: Page, dailyHours = '3'): Promise<void> {
  await page.goto('/onboarding');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('button', { name: /Continue/i }).click();
  await page.getByRole('button', { name: /Continue/i }).click();
  const hoursInput = page.locator('#onb-hours');
  if (await hoursInput.isVisible()) {
    await hoursInput.fill(dailyHours);
  }
  await page.getByRole('button', { name: /Confirm & open Nimbus/i }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: /Money Today/i })).toBeVisible();
}

test.describe('Understanding Log visual freeze baselines (steps 1 to 4)', () => {
  for (const theme of ['light', 'dark'] as const) {
    for (const width of [1280, 390] as const) {
      test(`steps 1-4 visual baseline (${theme}, ${width}px)`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.clock.install({ time: new Date(2026, 11, 10, 14, 0, 0) });
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        await page.setViewportSize({ width: 1280, height: 860 });

        await completeOnboardingWithHours(page, '3');

        // Explicitly apply theme in Settings so data-theme matches light/dark
        await page.goto('/settings');
        await page
          .getByRole('group', { name: 'Theme' })
          .getByRole('button', { name: new RegExp(`^${theme}$`, 'i') })
          .click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

        await page.setViewportSize({ width, height: 860 });
        await page.goto('/career');
        await expect(page.getByRole('button', { name: /Log career day/i })).toBeVisible();

        await page.getByRole('button', { name: /Log career day/i }).click();
        const modal = page.locator('dialog[open]');
        await expect(modal.getByTestId('step-1-skill')).toBeVisible();

        const masks = [
          modal.locator('#career-log-date'),
          modal.locator('[data-testid="modal-meta-row"] > div:last-child'),
        ];

        const snapshotOpts = {
          mask: masks,
          animations: 'disabled' as const,
          maxDiffPixelRatio: 0.002,
        };

        // Step 1: Skill
        await expect(modal.getByTestId('step-1-skill')).toHaveCSS('opacity', '1');
        await expect(modal).toHaveScreenshot(
          `ul-freeze-step1-skill-${theme}-${width}.png`,
          snapshotOpts
        );

        // Step 2: Topic
        await modal.getByTestId('skill-tile-1').click();
        await expect(modal.getByTestId('step-2-topic')).toBeVisible();
        await modal.getByTestId('topic-input').fill('VPC route tables and NAT');
        await expect(modal.getByTestId('step-2-topic')).toHaveCSS('opacity', '1');
        await expect(modal).toHaveScreenshot(
          `ul-freeze-step2-topic-${theme}-${width}.png`,
          snapshotOpts
        );

        // Step 3: Understanding
        await modal.getByTestId('next-to-understanding').click();
        await expect(modal.getByTestId('step-3-understanding')).toBeVisible();
        await modal.getByTestId('rating-option-4').click();
        await expect(modal.getByTestId('understanding-dial')).toHaveAttribute('data-rating', '4');
        await modal
          .getByTestId('explanation-input')
          .fill(
            'A NAT gateway routes outbound traffic from private subnets without exposing private instances directly.'
          );
        await expect(modal.getByTestId('step-3-understanding')).toHaveCSS('opacity', '1');
        await expect(modal).toHaveScreenshot(
          `ul-freeze-step3-understanding-${theme}-${width}.png`,
          snapshotOpts
        );

        // Step 4: Time
        await modal.getByTestId('next-to-time').click();
        await expect(modal.getByTestId('step-4-time')).toBeVisible();
        await modal.getByTestId('time-chip-90').click();
        await expect(modal.getByTestId('step-4-time')).toHaveCSS('opacity', '1');
        await expect(modal).toHaveScreenshot(
          `ul-freeze-step4-time-${theme}-${width}.png`,
          snapshotOpts
        );
      });
    }
  }
});
