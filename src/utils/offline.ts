import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { subscribeDatabaseVersionChange } from '../db/database';
import {
  APP_UPDATE_COPY,
  createInitialAppUpdateState,
  onDatabaseVersionChange,
  onDismissUpdateToast,
  onRequestAppReload,
  onServiceWorkerWaiting,
  shouldShowAppUpdateToast,
  type AppUpdateToastState,
} from './app-update';

function subscribeOnlineStatus(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getOnlineSnapshot(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine;
}

/**
 * Reactive online/offline status hook backed by `navigator.onLine` + window events.
 * Zero polling, zero re-renders unless connectivity actually changes.
 */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribeOnlineStatus, getOnlineSnapshot, () => true);
}

// Shared reactive store for SW waiting + Dexie versionchange update prompts
let currentUpdateState: AppUpdateToastState = createInitialAppUpdateState();
let pendingUpdateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;
const updateStateListeners = new Set<() => void>();
let dbSubscriptionInitialized = false;

function emitUpdateState(next: AppUpdateToastState): void {
  currentUpdateState = next;
  for (const listener of updateStateListeners) {
    listener();
  }
}

function ensureDatabaseVersionChangeSubscribed(): void {
  if (dbSubscriptionInitialized) return;
  dbSubscriptionInitialized = true;
  subscribeDatabaseVersionChange(() => {
    emitUpdateState(onDatabaseVersionChange(currentUpdateState));
  });
}

function subscribeAppUpdateStore(listener: () => void): () => void {
  ensureDatabaseVersionChangeSubscribed();
  updateStateListeners.add(listener);
  return () => {
    updateStateListeners.delete(listener);
  };
}

/**
 * Registers the Workbox production precaching Service Worker (`/sw.js`) strictly after page load
 * on idle so it adds zero latency to first paint. Uses `registerType: 'prompt'` so updates
 * never force-reload mid-session — instead, a waiting SW triggers the calm Reload toast.
 */
export function registerOfflineServiceWorker(): void {
  ensureDatabaseVersionChangeSubscribed();
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (!import.meta.env.PROD) return;

  const register = () => {
    try {
      const updateSW = registerSW({
        immediate: false,
        onNeedRefresh() {
          pendingUpdateSW = updateSW;
          emitUpdateState(onServiceWorkerWaiting(currentUpdateState));
        },
        onRegisteredSW(_swUrl, registration) {
          if (!registration) return;
          // Check cleanly for updates when the user returns online after being offline
          window.addEventListener('online', () => {
            void registration.update().catch(() => {});
          });
        },
      });
      pendingUpdateSW = updateSW;
    } catch {
      // Ignore registration failure in restricted environments (e.g., private mode)
    }
  };

  const scheduleRegister = () => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(register, { timeout: 2500 });
    } else {
      globalThis.setTimeout(register, 400);
    }
  };

  if (document.readyState === 'complete') {
    scheduleRegister();
  } else {
    window.addEventListener('load', scheduleRegister, { once: true });
  }
}

export function useAppUpdateToast() {
  const [state, setState] = useState<AppUpdateToastState>(() => currentUpdateState);

  useEffect(() => {
    setState(currentUpdateState);
    return subscribeAppUpdateStore(() => {
      setState(currentUpdateState);
    });
  }, []);

  const dismiss = useCallback(() => {
    emitUpdateState(onDismissUpdateToast(currentUpdateState));
  }, []);

  const reload = useCallback(() => {
    const reason = currentUpdateState.reason;
    emitUpdateState(onRequestAppReload(currentUpdateState));
    if (reason === 'sw-waiting' && pendingUpdateSW) {
      void pendingUpdateSW(true);
    } else if (typeof window !== 'undefined') {
      window.location.reload();
    }
  }, []);

  return {
    visible: shouldShowAppUpdateToast(state),
    reloading: state.reloading,
    reason: state.reason,
    message: APP_UPDATE_COPY.message,
    reloadLabel: APP_UPDATE_COPY.reloadLabel,
    dismissLabel: APP_UPDATE_COPY.dismissLabel,
    reload,
    dismiss,
  };
}
