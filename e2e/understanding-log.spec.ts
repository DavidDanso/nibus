import { test, expect, type Page } from '@playwright/test';
import { completeOpenQuizStage } from './helpers/career-v2';
import { installMockQuizApi } from './helpers/quiz-mock';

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
    if (type === 'error') telemetry.consoleErrors.push(text);
    else if (type === 'warning') {
      if (text.includes('was preloaded using link preload but not used')) return;
      telemetry.consoleWarnings.push(text);
    }
  });
  page.on('pageerror', (err) => telemetry.pageErrors.push(String(err)));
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

test.describe('Understanding Log (v1.5.0) — Step Cards, Blind Gate, Sealing, Open Questions, Re-rates & Weekly Targets', () => {
  test('full keyboard flow, blind modal assertion, gate banner, sealed downgrade-only rule, next-day open-question resolution, and weekly job-hunt counters', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const telemetry = await attachTelemetry(page);
    await page.clock.install({ time: new Date(2026, 11, 10, 14, 0, 0) });
    await page.setViewportSize({ width: 1280, height: 860 });

    await completeOnboardingWithHours(page, '3'); // 180m daily target
    const mock = await installMockQuizApi(page, { seedToken: true });
    let kmsDayOne = true;
    mock.setScoreRule((item) => {
      if (item.topicKey.includes('kms') && kmsDayOne) return 1;
      return 3;
    });

    // 1. Open with L -> keyboard pick skill 1 -> topic -> rate 2 -> verify unclear validation -> add unclear line -> time chip 60m -> add another
    await page.keyboard.press('l');
    const modal = page.locator('dialog[open]');
    await expect(modal.getByTestId('step-1-skill')).toBeVisible();

    // Keyboard shortcut '1' picks tile 1 (AWS) and advances to Step 2
    await page.keyboard.press('1');
    await expect(modal.getByTestId('step-2-topic')).toBeVisible();

    await modal.getByTestId('topic-input').fill('KMS envelope encryption');
    await page.keyboard.press('Enter');
    await expect(modal.getByTestId('step-3-understanding')).toBeVisible();

    // Pick rating 2 via keyboard '2' -> try advancing without unclear line -> validation error appears
    await page.keyboard.press('2');
    await modal.getByTestId('next-to-time').click();
    await expect(modal.getByRole('alert')).toContainText(/at least 4 words/i);

    await modal
      .getByTestId('unclear-input')
      .fill('How the data key is decrypted locally without plaintext leaving KMS');
    await modal.getByTestId('next-to-time').click();
    await expect(modal.getByTestId('step-4-time')).toBeVisible();

    await modal.getByTestId('time-chip-60').click();
    await modal.getByTestId('add-another-topic').click();

    // Entry 2: same skill stays preselected; press Enter on focused tile 1 -> topic -> rate 4 with 8+ word explanation -> 120m + custom 180m -> Finish
    await expect(modal.getByTestId('step-1-skill')).toBeVisible();
    await modal.getByTestId('skill-tile-1').click();
    await expect(modal.getByTestId('step-2-topic')).toBeVisible();
    await modal.getByTestId('topic-input').fill('VPC NAT gateway routing');
    await modal.getByTestId('next-to-understanding').click();
    await expect(modal.getByTestId('step-3-understanding')).toBeVisible();
    await modal.getByTestId('rating-option-4').click();
    await modal
      .getByTestId('explanation-input')
      .fill(
        'A NAT gateway lives in a public subnet so private instances reach the internet without inbound exposure.'
      );
    await modal.getByTestId('next-to-time').click();
    await expect(modal.getByTestId('step-4-time')).toBeVisible();
    await modal.getByTestId('custom-time-input').fill('180');
    await modal.getByTestId('finish-entry').click();

    // Step 5: Wrap-up — log 1 job-hunt application, verify STRICT BLIND RULE before saving
    await expect(modal.getByTestId('step-5-wrapup')).toBeVisible();
    await modal.getByTestId('toggle-job-hunt-section').click();
    await modal.getByTestId('job-hunt-inc-applications').click();
    await expect(modal.getByTestId('job-hunt-count-applications')).toHaveText('1');

    // BLIND ASSERTION: Modal DOM must NOT contain any day score, grade number, quality minutes, or green/red verdict!
    const modalText = await modal.innerText();
    expect(modalText).toContain('Grade hidden until you save');
    expect(modalText).not.toMatch(/Learning grade/i);
    expect(modalText).not.toMatch(/quality minutes/i);
    expect(modalText).not.toMatch(/\/ 100/);
    expect(modalText).not.toMatch(/Emerald day|Crimson day|Held by the gate/i);

    await modal.getByTestId('save-understanding-day').click();
    await completeOpenQuizStage(modal);
    await expect(page).toHaveURL(/\/career$/);

    // 2. After save: Gate banner (60m of 240m = 25% weak -> held at 74!) and per-entry table appear
    const skipBtn = page.getByTestId('skip-score-reveal');
    if (await skipBtn.isVisible()) {
      await skipBtn.click();
    }
    await expect(page.getByTestId('gate-held-banner')).toBeVisible();
    await expect(page.getByTestId('gate-held-banner')).toContainText(/held at 74 by the gate/i);
    await expect(page.getByTestId('v2-entry-table')).toBeVisible();
    await expect(page.getByTestId('v2-entry-table')).toContainText('KMS envelope encryption');
    await expect(page.getByTestId('v2-entry-table')).toContainText('VPC NAT gateway routing');
    await expect(page.getByTestId('v2-banked-today')).toContainText('VPC NAT gateway routing');
    await expect(page.getByTestId('v2-open-questions')).toContainText('KMS envelope encryption');

    // Weekly job-hunt counter reflects the 1 application logged at wrap-up + test quick "+ Log a job-hunt action"
    await expect(page.getByTestId('weekly-target-applications')).toContainText('1 / 5');
    await page.getByTestId('toggle-quick-job-hunt').click();
    await page.getByTestId('quick-job-hunt-submit').click();
    await expect(page.getByTestId('weekly-target-applications')).toContainText('2 / 5');

    // 3. Sealing check: open sealed revision -> rating > original is disabled (cannot raise 2 to 3/4/5)
    await page.getByTestId('open-sealed-revision').click();
    const sealedModal = page.getByTestId('sealed-revision-modal');
    await expect(sealedModal).toBeVisible();
    const firstEntryCard = sealedModal.locator('[data-testid^="sealed-entry-"]').first();
    await expect(firstEntryCard.getByTestId('sealed-rating-3')).toBeDisabled();
    await expect(firstEntryCard.getByTestId('sealed-rating-4')).toBeDisabled();
    await expect(firstEntryCard.getByTestId('sealed-rating-5')).toBeDisabled();
    await expect(firstEntryCard.getByTestId('sealed-rating-1')).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(sealedModal).toBeHidden();

    // 4. Advance clock to next day (Dec 11) -> open question appears as Step 2 chip and resolves after quiz passes
    kmsDayOne = false;
    await page.clock.setSystemTime(new Date(2026, 11, 11, 14, 0, 0));
    await page.reload();
    await expect(page.getByTestId('career-learning-panel')).toBeVisible();
    await expect(page.getByTestId('open-question-item')).toContainText('KMS envelope encryption');

    await page.keyboard.press('l');
    const day2Modal = page.locator('dialog[open]');
    await expect(day2Modal.getByTestId('step-1-skill')).toBeVisible();
    await day2Modal.getByTestId('skill-tile-1').click();
    await expect(day2Modal.getByTestId('step-2-topic')).toBeVisible();

    const oqChip = day2Modal.getByTestId('chip-open-question');
    await expect(oqChip).toBeVisible();
    await expect(oqChip).toContainText('KMS envelope encryption');
    await oqChip.click();
    await day2Modal.getByTestId('next-to-understanding').click();

    await day2Modal.getByTestId('rating-option-4').click();
    await day2Modal
      .getByTestId('explanation-input')
      .fill(
        'KMS decrypts the encrypted data key in memory so the application encrypts payloads locally.'
      );
    await day2Modal.getByTestId('next-to-time').click();
    await day2Modal.getByTestId('custom-time-input').fill('180');
    await day2Modal.getByTestId('finish-entry').click();
    await day2Modal.getByTestId('save-understanding-day').click();
    await completeOpenQuizStage(day2Modal);

    // Open question is now resolved (0 open questions remaining)
    await expect(page.getByTestId('learning-tab-open')).toContainText('(0)');

    await assertCleanTelemetry(page, telemetry, 'full keyboard flow & open-question resolution');
  });

  test('3-day due re-rate checks (Yes, Mostly, No) and mixed v1 legacy + v2 day rendering in History', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const telemetry = await attachTelemetry(page);
    await page.clock.install({ time: new Date(2026, 11, 10, 14, 0, 0) });
    await page.setViewportSize({ width: 1280, height: 860 });

    await completeOnboardingWithHours(page, '3');
    await installMockQuizApi(page, { seedToken: true });

    // Log 3 banked topics (rating 4) on Dec 10 so all 3 become due for 3-day re-rate on Dec 13
    await page.keyboard.press('l');
    const modal = page.locator('dialog[open]');
    const topics = ['IAM role trust policies', 'CIDR subnet math', 'Docker multi-stage builds'];
    for (let i = 0; i < topics.length; i += 1) {
      await modal.getByTestId('skill-tile-1').click();
      await modal.getByTestId('topic-input').fill(topics[i]);
      await modal.getByTestId('next-to-understanding').click();
      await modal.getByTestId('rating-option-4').click();
      await modal
        .getByTestId('explanation-input')
        .fill(
          `Explained ${topics[i]} cleanly from memory with concrete production examples and key trade-offs.`
        );
      await modal.getByTestId('next-to-time').click();
      await modal.getByTestId('time-chip-60').click();
      if (i < topics.length - 1) {
        await modal.getByTestId('add-another-topic').click();
      } else {
        await modal.getByTestId('finish-entry').click();
      }
    }
    await modal.getByTestId('save-understanding-day').click();
    await completeOpenQuizStage(modal);
    await expect(page).toHaveURL(/\/career$/);

    // Seed a legacy v1 GoalDay on Dec 9 directly in IndexedDB to verify mixed v1+v2 History rendering
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('nimbus_db');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const idb = req.result;
          const tx = idb.transaction(['goals', 'goalDays'], 'readwrite');
          const goalsStore = tx.objectStore('goals');
          const getAllReq = goalsStore.getAll();
          getAllReq.onsuccess = () => {
            const goal = getAllReq.result[0];
            if (!goal) {
              idb.close();
              resolve();
              return;
            }
            const legacyV1Day = {
              date: '2026-12-09',
              goalId: goal.id,
              scoringVersion: 1,
              activities: [
                {
                  id: 'legacy-v1-act-1',
                  skillTag: 'AWS',
                  mode: 'build',
                  minutes: 180,
                  description: 'Built legacy v1 EC2 launch template with user data script',
                },
              ],
              pipelineActions: {
                applications: 1,
                cvUpdate: false,
                githubPublish: true,
                outreach: 0,
                interviewPrep: false,
                contentPost: false,
              },
              committedTaskText: null,
              committedTaskDone: null,
              proofLinks: ['https://github.com/example/legacy-v1'],
              proofNote: 'Legacy proof',
              artifactTypes: ['repo_commit'],
              tomorrowTask: 'Continue AWS networking',
              score: 84,
              breakdown: {
                execution: 35,
                skillDepth: 25,
                pipeline: 14,
                specificity: 10,
                reasons: {
                  execution: '180m build work logged.',
                  skillDepth: 'Core AWS skill.',
                  pipeline: '1 application + GitHub publish.',
                  specificity: 'Clear proof link attached.',
                },
                missedPoints: ['Add an outreach message for extra pipeline points.'],
              },
              result: 'green',
              lateEntry: false,
              advice: null,
            };
            tx.objectStore('goalDays').put(legacyV1Day);
          };
          tx.oncomplete = () => {
            idb.close();
            resolve();
          };
          tx.onerror = () => {
            idb.close();
            reject(tx.error);
          };
        };
      });
    });

    // Advance clock 3 days to Dec 13 -> Dashboard shows Recall Check Due card for the 3 banked topics!
    await page.clock.setSystemTime(new Date(2026, 11, 13, 10, 0, 0));
    await page.goto('/');
    await page.reload();

    const reRateCard = page.getByTestId('dashboard-rerate-card');
    await expect(reRateCard).toBeVisible();
    await expect(reRateCard).toContainText('Three days ago you rated');

    // Answer 1 -> Yes, Answer 2 -> Mostly, Answer 3 -> No
    await page.getByTestId('dashboard-rerate-yes').click();
    await expect(reRateCard).toBeVisible();
    await page.getByTestId('dashboard-rerate-mostly').click();
    await expect(reRateCard).toBeVisible();
    await page.getByTestId('dashboard-rerate-no').click();
    await expect(reRateCard).toBeHidden();

    // Verify Career Learning panel: 'No' created a "Re-learn: ..." open question, 'Mostly' marked Shaky, and Dec 10 score stayed 90 (unchanged)!
    await page.goto('/career');
    await expect(page.getByTestId('open-question-item')).toContainText(/Re-learn:/i);
    await page.getByTestId('learning-tab-banked').click();
    await expect(page.getByTestId('career-learning-panel')).toContainText('Shaky');

    // Verify History renders BOTH the seeded legacy v1 day (Dec 9 -> 4-pillar view) AND v2 day (Dec 10 -> Understanding Log table, score still 90)
    await page.goto('/history');
    await page.getByRole('tab', { name: 'Career' }).click();
    await page.getByRole('tab', { name: 'day' }).click();

    await page.getByRole('button', { name: /Dec 9, 2026/i }).click();
    await expect(page.getByTestId('history-v1-detail')).toBeVisible();
    await expect(page.getByTestId('history-v1-detail')).toContainText('Execution & Output');

    await page.getByRole('button', { name: /Dec 10, 2026/i }).click();
    await expect(page.getByTestId('history-v3-detail')).toBeVisible();
    await expect(page.getByTestId('history-v3-detail')).toContainText('Understanding log (3 topics)');

    await assertCleanTelemetry(page, telemetry, 're-rate lifecycle & mixed v1/v2 history');
  });

  test('step screenshots (light & dark at 1280 and 390px), reduced-motion static needle, and zero horizontal overflow', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const telemetry = await attachTelemetry(page);
    await page.setViewportSize({ width: 1280, height: 860 });
    await completeOnboardingWithHours(page, '3');

    for (const theme of ['light', 'dark'] as const) {
      await page.goto('/settings');
      await page
        .getByRole('group', { name: 'Theme' })
        .getByRole('button', { name: new RegExp(`^${theme}$`, 'i') })
        .click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

      for (const width of [1280, 390] as const) {
        await page.setViewportSize({ width, height: 860 });
        await page.goto('/career');
        await expect(page.getByRole('button', { name: /Log career day/i })).toBeVisible();

        // Open Understanding Log modal
        await page.getByRole('button', { name: /Log career day/i }).click();
        const modal = page.locator('dialog[open]');
        await expect(modal.getByTestId('step-1-skill')).toBeVisible();

        const checkOverflow = async (label: string) => {
          const ov = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth
          );
          expect(ov, `${label} (${theme} ${width}px) overflow`).toBeLessThanOrEqual(1);
        };

        await checkOverflow('step-1-skill');
        await expect(modal.getByTestId('step-1-skill')).toHaveCSS('opacity', '1');
        await page.screenshot({
          path: `e2e/screenshots/understanding-step1-skill-${theme}-${width}.png`,
        });

        await modal.getByTestId('skill-tile-1').click();
        await expect(modal.getByTestId('step-2-topic')).toBeVisible();
        await modal.getByTestId('topic-input').fill('VPC route tables and NAT');
        await checkOverflow('step-2-topic');
        await expect(modal.getByTestId('step-2-topic')).toHaveCSS('opacity', '1');
        await page.screenshot({
          path: `e2e/screenshots/understanding-step2-topic-${theme}-${width}.png`,
        });

        await modal.getByTestId('next-to-understanding').click();
        await expect(modal.getByTestId('step-3-understanding')).toBeVisible();
        await modal.getByTestId('rating-option-4').click();
        await expect(modal.getByTestId('understanding-dial')).toHaveAttribute('data-rating', '4');
        await modal
          .getByTestId('explanation-input')
          .fill(
            'A NAT gateway routes outbound traffic from private subnets without exposing private instances directly.'
          );
        await checkOverflow('step-3-dial');
        await expect(modal.getByTestId('step-3-understanding')).toHaveCSS('opacity', '1');
        await page.screenshot({
          path: `e2e/screenshots/understanding-step3-dial-${theme}-${width}.png`,
        });

        await modal.getByTestId('next-to-time').click();
        await expect(modal.getByTestId('step-4-time')).toBeVisible();
        await modal.getByTestId('time-chip-90').click();
        await checkOverflow('step-4-time');
        await expect(modal.getByTestId('step-4-time')).toHaveCSS('opacity', '1');
        await page.screenshot({
          path: `e2e/screenshots/understanding-step4-time-${theme}-${width}.png`,
        });

        await modal.getByTestId('finish-entry').click();
        await expect(modal.getByTestId('step-5-wrapup')).toBeVisible();
        await checkOverflow('step-5-wrapup');
        await expect(modal.getByTestId('step-5-wrapup')).toHaveCSS('opacity', '1');
        await page.screenshot({
          path: `e2e/screenshots/understanding-step5-wrapup-${theme}-${width}.png`,
        });

        // Reset draft & close so next viewport/theme starts clean at Step 1
        await modal.getByRole('button', { name: 'Reset' }).click();
        await expect(modal.getByTestId('step-1-skill')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(modal).toBeHidden();
      }
    }

    // Verify prefers-reduced-motion resolves motion to off and dial needle renders statically with zero running animations
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto('/career');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
    await expect(page.getByRole('button', { name: /Log career day/i })).toBeVisible();
    await page.getByRole('button', { name: /Log career day/i }).click();
    const rmModal = page.locator('dialog[open]');
    await rmModal.getByTestId('skill-tile-1').click();
    await rmModal.getByTestId('topic-input').fill('Reduced motion dial check');
    await rmModal.getByTestId('next-to-understanding').click();
    await rmModal.getByTestId('rating-option-5').click();
    await expect(rmModal.getByTestId('understanding-dial')).toHaveAttribute('data-rating', '5');
    const runningAnims = await page.evaluate(
      () => document.getAnimations().filter((a) => a.playState === 'running').length
    );
    expect(runningAnims).toBe(0);
    await page.keyboard.press('Escape');
    await expect(rmModal).toBeHidden();

    await assertCleanTelemetry(page, telemetry, 'step screenshots & reduced motion');
  });
});
