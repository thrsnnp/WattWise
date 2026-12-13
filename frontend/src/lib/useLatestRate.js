import { useEffect, useState } from 'react';

// Latest recorded rate for a provider, or null while loading or unavailable.
// There is no fallback rate: callers show a message instead of a guess.
export function useLatestRate(providerId) {
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!providerId) return;
    const controller = new AbortController();
    fetch('/api/rates/latest?provider_id=' + encodeURIComponent(providerId), {
      signal: controller.signal
    })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        const ok = d && Number(d.rate) > 0;
        setResult({ providerId, info: ok ? { ...d, rate: Number(d.rate) } : null });
      })
      .catch(e => {
        if (e.name !== 'AbortError') setResult({ providerId, info: null });
      });
    return () => controller.abort();
  }, [providerId]);

  const current = result?.providerId === providerId ? result : null;
  return { latest: current?.info ?? null, loading: !current };
}
