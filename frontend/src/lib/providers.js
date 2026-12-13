// Shared electricity-provider list and picker.
// The list comes from the backend registry (/api/providers, /api/regions),
// so adding a provider there makes it appear everywhere in the app.
import { useEffect, useState } from 'react';

let cache = null;

// The utilities WattWise covers: Central Visayas (Region VII) only. Used when
// the backend list can't be loaded, and to leave out records from elsewhere.
export const SUPPORTED_PROVIDERS = {
  VECO: 'Visayan Electric',
  MECO: 'Mactan Electric Company',
  CEBECO_I: 'CEBECO I',
  CEBECO_II: 'CEBECO II',
  CEBECO_III: 'CEBECO III',
  BANELCO: 'BANELCO (Bantayan Island)',
  CELCO: 'CELCO (Camotes)',
  BOHECO_I: 'BOHECO I',
  BOHECO_II: 'BOHECO II',
  BLCI: 'Bohol Light Company'
};

export const isSupported = id => Object.hasOwn(SUPPORTED_PROVIDERS, id);

function fetchCatalog() {
  if (!cache) {
    cache = Promise.all([
      fetch('/api/providers').then(r => {
        if (!r.ok) throw new Error('providers');
        return r.json();
      }),
      fetch('/api/regions').then(r => {
        if (!r.ok) throw new Error('regions');
        return r.json();
      })
    ]).catch(error => {
      cache = null; // allow a retry after a failure
      throw error;
    });
  }
  return cache;
}

export function useProviders() {
  const [state, setState] = useState({ providers: [], regions: [], error: '', loading: true });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    fetchCatalog()
      .then(([providers, regions]) => {
        if (active) setState({ providers, regions, error: '', loading: false });
      })
      .catch(() => {
        if (active) {
          setState(s => ({
            ...s,
            loading: false,
            error: 'Could not load the list of electricity providers. Check that the WattWise backend is running.'
          }));
        }
      });
    return () => { active = false; };
  }, [attempt]);

  return { ...state, retry: () => setAttempt(a => a + 1) };
}

export const visibleRegionId = (regions, usable) =>
  regions.find(r => usable.some(p => p.region === r.id))?.id || '';

export const regionLabel = region =>
  region ? `${region.name} (${region.label})` : '';

// Providers of one region, grouped by province, in registry order.
export function groupByProvince(providers) {
  const groups = [];
  for (const p of providers) {
    let g = groups.find(x => x.province === p.province);
    if (!g) groups.push(g = { province: p.province, providers: [] });
    g.providers.push(p);
  }
  return groups;
}
