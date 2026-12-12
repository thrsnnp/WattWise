import { readPreferences, savePreferences } from './adminPreferences';
import {
  useState,
  useEffect,
  useCallback,
  useRef
} from 'react';

import {
  Activity,
  Database,
  BrainCircuit,
  CheckCircle,
  RefreshCw
} from 'lucide-react';

import { supabase } from '../lib/supabase';
import './AdminSystem.css';

const API_URL = (
  import.meta.env.VITE_API_URL ||
  'http://localhost:8000'
).replace(/\/$/, '');

const finite = v =>
  typeof v === 'number' && Number.isFinite(v);

async function api(path, signal, body) {
  const response = await fetch(API_URL + path, {
    signal,
    ...(body ? {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    } : {})
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return response.json();
}

const tests = [
  [
    'Backend API',
    'GET /',
    s => api('/', s),
    d => d?.status === 'online'
  ],
  [
    'Health endpoint',
    'GET /api/health',
    s => api('/api/health', s),
    d => d?.status === 'healthy' &&
      finite(d.records)
  ],
  [
    'Provider registry',
    'GET /api/providers',
    s => api('/api/providers', s),
    d => Array.isArray(d) &&
      d.length > 0 &&
      d.every(p => typeof p.id === 'string')
  ],
  [
    'Database connectivity',
    'Supabase electricity_providers',
    async s => {
      const { data, error } = await supabase
        .from('electricity_providers')
        .select('id')
        .abortSignal(s);

      if (error) throw error;
      return data;
    },
    d => Array.isArray(d)
  ],
  [
    'Admin database access',
    'RPC admin_get_overview',
    async s => {
      const { data, error } = await supabase
        .rpc('admin_get_overview')
        .abortSignal(s);

      if (error) throw error;
      return data;
    },
    d => d != null && finite(d.total_users)
  ],
  [
    'Historical rates',
    'GET /api/rates/history',
    s => api(
      '/api/rates/history?provider_id=VECO', s
    ),
    d => Array.isArray(d) &&
      d.some(r => finite(r.rate))
  ],
  [
    'Latest electricity rate',
    'GET /api/rates/latest',
    s => api(
      '/api/rates/latest?provider_id=VECO', s
    ),
    d => finite(d?.rate)
  ],
  [
    'Model evaluation',
    'GET /api/model/metrics',
    s => api(
      '/api/model/metrics?provider_id=VECO', s
    ),
    d => !!d?.selected_model &&
      Object.keys(d.results || {}).length > 0
  ],
  [
    'VECO forecast',
    'GET /api/forecast',
    s => api(
      '/api/forecast?provider_id=VECO&horizon=1', s
    ),
    d => d?.forecasts?.length === 1 &&
      finite(d.forecasts[0].predicted_rate)
  ],
  [
    'CEBECO I forecast',
    'GET /api/forecast',
    s => api(
      '/api/forecast?provider_id=CEBECO_I&horizon=1', s
    ),
    d => d?.forecasts?.length === 1 &&
      finite(d.forecasts[0].predicted_rate)
  ],
  [
    'Bill estimation',
    'POST /api/bill/estimate',
    s => api('/api/bill/estimate', s, {
      consumption: 100,
      rate: 10
    }),
    d => d?.estimated_bill === 1000
  ],
  [
    'Appliance calculator',
    'POST /api/appliances/calculate',
    s => api('/api/appliances/calculate', s, {
      name: 'Diagnostic sample',
      watts: 100,
      hours_per_day: 2,
      days_per_month: 30,
      quantity: 1,
      rate: 10
    }),
    d => d?.monthly_kwh === 6 &&
      d?.monthly_cost === 60
  ],
  [
    'Budget optimizer',
    'POST /api/budget/optimize',
    s => api('/api/budget/optimize', s, {
      monthly_budget: 1000,
      rate: 10,
      current_consumption: 100,
      appliances: []
    }),
    d => d?.within_budget === true &&
      d?.allowed_monthly_kwh === 100
  ],
  [
    'Energy simulation',
    'POST /api/simulation',
    s => api('/api/simulation', s, {
      consumption: 100,
      rate: 10,
      reduction_percent: 10
    }),
    d => d?.new_bill === 900 &&
      d?.monthly_savings === 100
  ]
];

async function check(test, parentSignal) {
  const [name, path, run, validate] = test;
  const start = performance.now();

  try {
    const signal = AbortSignal.any([
      parentSignal,
      AbortSignal.timeout(10000)
    ]);

    const data = await run(signal);

    if (!validate(data)) {
      throw new Error('Unexpected response');
    }

    return {
      name,
      path,
      ok: true,
      ms: Math.round(performance.now() - start),
      data
    };

  } catch (err) {
    return {
      name,
      path,
      ok: false,
      ms: Math.round(performance.now() - start),
      error: err.message
    };
  }
}

export default function AdminSystem({ profile }) {
  const preferences = readPreferences(profile.id);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(true);
  const [auto, setAuto] = useState(preferences.autoRefresh);
  const [last, setLast] = useState(null);

  const active = useRef(null);

  const refresh = useCallback(async () => {
    if (active.current) return;

    const controller = new AbortController();

    active.current = controller;
    setBusy(true);

    try {
      const results = await Promise.all(
        tests.map(t => check(t, controller.signal))
      );

      if (!controller.signal.aborted) {
        setRows(results);
        setLast(new Date());
      }
    } finally {
      if (active.current === controller) {
        active.current = null;

        if (!controller.signal.aborted) {
          setBusy(false);
        }
      }
    }
  }, []);

  useEffect(() => {
    refresh();

    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [refresh]);

  useEffect(() => {
    if (!auto) return;

    const timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, preferences.refreshInterval * 1000);

    return () => clearInterval(timer);
  }, [auto, refresh, preferences.refreshInterval]);

  const get = name =>
    rows.find(r => r.name === name);

  const status = name =>
    !get(name)
      ? 'Checking'
      : get(name).ok
        ? 'Online'
        : 'Unavailable';

  const providers = get('Provider registry')?.data;
  const db = get('Database connectivity')?.data;
  const health = get('Health endpoint')?.data;

  const comparable =
    Array.isArray(providers) &&
    Array.isArray(db);

  const missingDB = comparable
    ? providers.filter(
        p => !db.some(d => d.id === p.id)
      ).map(p => p.id)
    : [];

  const missingAPI = comparable
    ? db.filter(
        d => !providers.some(p => p.id === d.id)
      ).map(d => d.id)
    : [];

  const passed = rows.filter(r => r.ok).length;
  const failed = rows.length - passed;

  const forecastOK =
    get('VECO forecast')?.ok &&
    get('CEBECO I forecast')?.ok;

  const cards = [
    [
      'Backend API',
      status('Backend API'),
      Activity
    ],
    [
      'Database connectivity',
      status('Database connectivity'),
      Database
    ],
    [
      'Forecasting samples',
      rows.length
        ? forecastOK ? 'Passed' : 'Check required'
        : 'Checking',
      BrainCircuit
    ],
    [
      'Diagnostic checks',
      rows.length
        ? `${passed}/${rows.length}`
        : 'Checking',
      CheckCircle
    ]
  ];

  return (
    <div className="ww-system">

      <p>
        Monitor live service connectivity,
        endpoint performance and system diagnostics.
      </p>

      <div className="ww-admin-toolbar ww-system-toolbar">
        <span>
          {last
            ? `Last checked: ${last.toLocaleString('en-PH', {
              timeZone: preferences.timezone
            })}`
            : 'Waiting for first check'}
        </span>

        <label className="ww-system-auto">
          <input
            type="checkbox"
            checked={auto}
            onChange={e => {
              setAuto(e.target.checked);
              savePreferences(profile.id, {
                ...preferences,
                autoRefresh: e.target.checked
              });
            }}
          />
          Auto-refresh ({preferences.refreshInterval}s)
        </label>

        <button
          className="ww-admin-refresh"
          disabled={busy}
          onClick={refresh}
        >
          <RefreshCw size={17} />
          {busy ? 'Checking...' : 'Refresh'}
        </button>
      </div>

      <div className="ww-admin-cards">
        {cards.map(([label, value, Icon]) => (
          <article key={label}>
            <div className="ww-system-label">
              <span>{label}</span>
              <Icon size={21} />
            </div>

            <h2 className={
              ['Online', 'Passed'].includes(value)
                ? 'ww-health-online'
                : ['Unavailable', 'Check required'].includes(value)
                  ? 'ww-health-offline'
                  : ''
            }>
              {value}
            </h2>
          </article>
        ))}
      </div>

      {rows.length > 0 && (
        <div
          className={
            failed
              ? 'ww-system-banner warning'
              : 'ww-system-banner healthy'
          }
          role="status"
        >
          {failed
            ? `${failed} diagnostic check(s) require attention.`
            : 'All configured diagnostic checks passed.'}
        </div>
      )}

      <section className="ww-admin-panel">
        <h2>Provider synchronization</h2>

        <p>
          Compare electricity provider IDs registered
          in the backend and Supabase database.
        </p>

        <div className="ww-admin-activity-grid">
          {[
            ['Backend providers', providers?.length],
            ['Database providers', db?.length],
            [
              'Matching IDs',
              comparable
                ? providers.length - missingDB.length
                : null
            ],
            [
              'Unmatched IDs',
              comparable
                ? missingDB.length + missingAPI.length
                : null
            ]
          ].map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{value ?? '—'}</strong>
            </div>
          ))}
        </div>

        <p>
          {!comparable
            ? 'Synchronization could not yet be verified.'
            : missingDB.length || missingAPI.length
              ? `Missing in database: ${
                  missingDB.join(', ') || 'None'
                }. Missing in backend: ${
                  missingAPI.join(', ') || 'None'
                }.`
              : 'All provider IDs match.'}
        </p>
      </section>

      <section className="ww-admin-panel">
        <h2>Forecasting infrastructure</h2>

        <div className="ww-admin-activity-grid">
          {[
            ['Historical records', health?.records],
            ['Available providers',
              providers?.filter(p => p.available).length],
            ['ML providers', health?.ml_providers],
            [
              'Baseline providers',
              providers?.filter(
                p => p.available && !p.uses_ml
              ).length
            ]
          ].map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{value ?? '—'}</strong>
            </div>
          ))}
        </div>

        <p>
          Architecture: {health?.model || 'Not available'}
        </p>
      </section>

      <section className="ww-admin-panel">
        <h2>Endpoint diagnostics</h2>

        <p>
          Response times are measured from this browser.
          Calculation tests use synthetic inputs only.
        </p>

        <div className="ww-system-table-wrap">
          <table className="ww-system-table">
            <thead>
              <tr>
                <th>Service</th>
                <th>Endpoint</th>
                <th>Status</th>
                <th>Response time</th>
                <th>Details</th>
              </tr>
            </thead>

            <tbody>
              {tests.map(([name, path]) => {
                const result = get(name);

                return (
                  <tr key={name}>
                    <td><strong>{name}</strong></td>
                    <td>{path}</td>

                    <td>
                      <span className={
                        result
                          ? result.ok
                            ? 'ww-system-pass'
                            : 'ww-system-fail'
                          : 'ww-system-pending'
                      }>
                        {result
                          ? result.ok ? 'Passed' : 'Failed'
                          : 'Checking'}
                      </span>
                    </td>

                    <td>
                      {result ? `${result.ms} ms` : '—'}
                    </td>

                    <td>
                      {result
                        ? result.ok
                          ? result.data?.forecasts
                            ? `Returned ${result.data.model}`
                            : 'Expected response received'
                          : result.error
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ww-admin-panel">
        <h2>Monitoring limitations</h2>

        <p>
          These diagnostics measure current service
          availability, not historical uptime or
          server resource usage.
        </p>

        <p>
          Forecast tests verify sample responses,
          not prediction accuracy or availability
          for every provider. Provider synchronization
          compares IDs only. The health endpoint
          does not independently verify every
          model artifact.
        </p>
      </section>

    </div>
  );
}
