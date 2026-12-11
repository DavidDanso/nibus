import { useSyncExternalStore } from 'react';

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

/**
 * Registers the production precaching Service Worker (`/sw.js`) strictly after page load
 * on idle so it adds zero latency to first paint, while ensuring all routes, modals, charts,
 * and fonts work seamlessly offline.
 */
export function registerOfflineServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (!import.meta.env.PROD) return;

  const register = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((registration) => {
        // Check cleanly for updates when the user returns online after being offline
        window.addEventListener('online', () => {
          void registration.update().catch(() => {});
        });
      })
      .catch(() => {
        // Ignore registration failure in restricted environments (e.g., private mode / custom origins)
      });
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
