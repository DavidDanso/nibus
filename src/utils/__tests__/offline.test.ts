import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { NimbusDatabase, attachDatabaseVersionChangeHandler } from '../../db/database';
import {
  APP_UPDATE_COPY,
  createInitialAppUpdateState,
  onDatabaseVersionChange,
  onDismissUpdateToast,
  onRequestAppReload,
  onServiceWorkerWaiting,
  shouldShowAppUpdateToast,
} from '../app-update';

describe('utils/app-update — non-blocking PWA update toast state logic', () => {
  it('starts hidden and surfaces a calm prompt only when SW is waiting or Dexie emits versionchange', () => {
    const initial = createInitialAppUpdateState();
    expect(shouldShowAppUpdateToast(initial)).toBe(false);
    expect(initial.reloading).toBe(false);

    const swWaiting = onServiceWorkerWaiting(initial);
    expect(shouldShowAppUpdateToast(swWaiting)).toBe(true);
    expect(swWaiting.reason).toBe('sw-waiting');
    expect(swWaiting.reloading).toBe(false);

    // Dismissing hides the toast without triggering any reload
    const dismissed = onDismissUpdateToast(swWaiting);
    expect(shouldShowAppUpdateToast(dismissed)).toBe(false);
    expect(dismissed.updateAvailable).toBe(true);
    expect(dismissed.reloading).toBe(false);

    // Clicking Reload marks reloading = true cleanly
    const reloading = onRequestAppReload(swWaiting);
    expect(reloading.reloading).toBe(true);
    expect(APP_UPDATE_COPY.message).toContain('A new version of Nimbus is ready');
    expect(APP_UPDATE_COPY.reloadLabel).toBe('Reload');
  });

  it('handles Dexie versionchange and preserves sw-waiting priority if both fire', () => {
    const initial = createInitialAppUpdateState();
    const fromDb = onDatabaseVersionChange(initial);
    expect(shouldShowAppUpdateToast(fromDb)).toBe(true);
    expect(fromDb.reason).toBe('db-versionchange');

    // If a SW subsequently finishes installing, upgrade reason to sw-waiting
    const upgradedToSw = onServiceWorkerWaiting(fromDb);
    expect(upgradedToSw.reason).toBe('sw-waiting');

    // If another versionchange fires while sw-waiting is active, keep sw-waiting
    const stillSw = onDatabaseVersionChange(upgradedToSw);
    expect(stillSw.reason).toBe('sw-waiting');
    expect(shouldShowAppUpdateToast(stillSw)).toBe(true);
  });

  it('closes the Dexie connection and fires the reload-toast listener on versionchange', async () => {
    const dbName = `nimbus_versionchange_test_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const testDb = new NimbusDatabase(dbName);
    const onUpgrade = vi.fn();

    attachDatabaseVersionChangeHandler(testDb, onUpgrade);
    await testDb.open();
    expect(testDb.isOpen()).toBe(true);

    // Simulate IndexedDB firing a versionchange event (e.g. newer tab upgrading schema)
    const result = testDb.on('versionchange').fire({
      oldVersion: 4,
      newVersion: 5,
    } as unknown as IDBVersionChangeEvent);

    expect(onUpgrade).toHaveBeenCalledTimes(1);
    expect(testDb.isOpen()).toBe(false);
    // Handler returns false to suppress Dexie's default browser prompt/reload
    expect(result).toBe(false);

    await testDb.delete();
  });
});
