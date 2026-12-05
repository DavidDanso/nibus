import { useCallback, useEffect, useState } from 'react';

export interface StoragePersistenceState {
  supported: boolean;
  persisted: boolean | null;
  checking: boolean;
  requestPersistence: () => Promise<boolean>;
}

export function useStoragePersistence(autoRequest: boolean = false): StoragePersistenceState {
  const supported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.storage) &&
    typeof navigator.storage.persisted === 'function' &&
    typeof navigator.storage.persist === 'function';

  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [checking, setChecking] = useState<boolean>(supported);

  const requestPersistence = useCallback(async (): Promise<boolean> => {
    if (!supported) return false;
    try {
      const granted = await navigator.storage.persist();
      setPersisted(granted);
      return granted;
    } catch {
      setPersisted(false);
      return false;
    }
  }, [supported]);

  useEffect(() => {
    if (!supported) {
      setChecking(false);
      return;
    }
    let cancelled = false;

    const check = async () => {
      try {
        const already = await navigator.storage.persisted();
        if (cancelled) return;
        if (already) {
          setPersisted(true);
        } else if (autoRequest) {
          const granted = await navigator.storage.persist();
          if (!cancelled) setPersisted(granted);
        } else {
          setPersisted(false);
        }
      } catch {
        if (!cancelled) setPersisted(false);
      } finally {
        if (!cancelled) setChecking(false);
      }
    };

    void check();
    return () => {
      cancelled = true;
    };
  }, [supported, autoRequest]);

  return { supported, persisted, checking, requestPersistence };
}
