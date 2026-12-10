import { expect, type Locator, type Page } from '@playwright/test';

export interface LogV2EntryInput {
  skillIndex?: number; // 1-based tile index (default 1)
  topic: string;
  rating: 1 | 2 | 3 | 4 | 5;
  minutes: string; // e.g. '180' or '1h 30'
  explanation?: string;
  proof?: string;
  unclear?: string;
}

/**
 * Walks through the Understanding Log Step Cards modal to save one or more entries.
 */
export async function fillAndSaveUnderstandingLog(
  page: Page,
  dialog: Locator,
  entries: LogV2EntryInput[]
): Promise<void> {
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const isLast = i === entries.length - 1;

    // Step 1: Skill tile
    await expect(dialog.getByTestId('step-1-skill')).toBeVisible();
    await dialog.getByTestId(`skill-tile-${entry.skillIndex ?? 1}`).click();

    // Step 2: Topic
    await expect(dialog.getByTestId('step-2-topic')).toBeVisible();
    await dialog.getByTestId('topic-input').fill(entry.topic);
    await dialog.getByTestId('next-to-understanding').click();

    // Step 3: Understanding dial + follow-up
    await expect(dialog.getByTestId('step-3-understanding')).toBeVisible();
    await dialog.getByTestId(`rating-option-${entry.rating}`).click();
    if (entry.rating <= 2) {
      if (entry.unclear) {
        await dialog.getByTestId('unclear-input').fill(entry.unclear);
      } else {
        await dialog.getByTestId('chip-cant-tell-yet').click();
      }
    } else if (entry.rating >= 4) {
      if (entry.explanation) {
        await dialog.getByTestId('explanation-input').fill(entry.explanation);
      }
      if (entry.rating === 5 && entry.proof) {
        await dialog.getByTestId('proof-input').fill(entry.proof);
      }
    }
    await dialog.getByTestId('next-to-time').click();

    // Step 4: Time
    await expect(dialog.getByTestId('step-4-time')).toBeVisible();
    await dialog.getByTestId('custom-time-input').fill(entry.minutes);
    if (isLast) {
      await dialog.getByTestId('finish-entry').click();
    } else {
      await dialog.getByTestId('add-another-topic').click();
    }
  }

  // Step 5: Wrap-up & Save day
  await expect(dialog.getByTestId('step-5-wrapup')).toBeVisible();
  await dialog.getByTestId('save-understanding-day').click();
  await expect(dialog).toBeHidden();
  void page;
}
