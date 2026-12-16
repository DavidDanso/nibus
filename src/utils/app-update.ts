/**
 * Pure state machine for the calm, non-blocking app-update toast.
 *
 * Triggered either by:
 *  - A new Workbox Service Worker waiting to activate (`sw-waiting`)
 *  - A Dexie `versionchange` event from another tab upgrading IndexedDB (`db-versionchange`)
 *
 * Never triggers an automatic reload — the user explicitly clicks Reload when ready.
 */

export type AppUpdateReason = 'sw-waiting' | 'db-versionchange';

export interface AppUpdateToastState {
  /** Whether a newer version or schema upgrade is waiting. */
  updateAvailable: boolean;
  /** Source of the update prompt (SW waiting takes priority if both occur). */
  reason: AppUpdateReason | null;
  /** True once the user dismissed the toast for the current update signal. */
  dismissed: boolean;
  /** True while the user-initiated reload is in flight. */
  reloading: boolean;
}

export const APP_UPDATE_COPY = {
  message: 'A new version of Nimbus is ready.',
  reloadLabel: 'Reload',
  dismissLabel: 'Later',
} as const;

export function createInitialAppUpdateState(): AppUpdateToastState {
  return {
    updateAvailable: false,
    reason: null,
    dismissed: false,
    reloading: false,
  };
}

export function onServiceWorkerWaiting(
  state: AppUpdateToastState
): AppUpdateToastState {
  if (state.reloading) return state;
  return {
    updateAvailable: true,
    reason: 'sw-waiting',
    dismissed: false,
    reloading: false,
  };
}

export function onDatabaseVersionChange(
  state: AppUpdateToastState
): AppUpdateToastState {
  if (state.reloading) return state;
  return {
    updateAvailable: true,
    // Keep sw-waiting if a SW is already waiting so clicking Reload activates it cleanly
    reason: state.reason === 'sw-waiting' ? 'sw-waiting' : 'db-versionchange',
    dismissed: false,
    reloading: false,
  };
}

export function onDismissUpdateToast(
  state: AppUpdateToastState
): AppUpdateToastState {
  if (!state.updateAvailable) return state;
  return {
    ...state,
    dismissed: true,
  };
}

export function onRequestAppReload(
  state: AppUpdateToastState
): AppUpdateToastState {
  if (!state.updateAvailable) return state;
  return {
    ...state,
    reloading: true,
  };
}

export function shouldShowAppUpdateToast(state: AppUpdateToastState): boolean {
  return state.updateAvailable && !state.dismissed;
}
