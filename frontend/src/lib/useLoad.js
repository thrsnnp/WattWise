import { useCallback, useEffect, useState } from 'react';

/**
 * Loads one thing for one key (for example "user|provider|bills").
 * A result is only returned while its key is still the current one, so a slow
 * answer for an earlier user or provider is never shown. Pass key = null to wait.
 * `load` receives an AbortSignal and must be stable (useCallback).
 */
export function useLoad(key, load) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const tag = key === null ? null : `${key}#${attempt}`;

  useEffect(() => {
    if (tag === null) return;
    const controller = new AbortController();
    load(controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult({ tag, data }); })
      .catch(error => { if (!controller.signal.aborted) setResult({ tag, error }); });
    return () => controller.abort();
  }, [tag, load]);

  const retry = useCallback(() => setAttempt(a => a + 1), []);
  const current = tag !== null && result?.tag === tag ? result : null;
  return {
    data: current?.data,
    error: current?.error,
    loading: tag !== null && !current,
    retry
  };
}
