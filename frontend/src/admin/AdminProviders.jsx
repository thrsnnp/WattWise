import {
  useState,
  useEffect,
  useCallback,
  useRef
} from 'react';

import {
  Building2,
  BrainCircuit,
  Database,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  CheckCircle2,
  X
} from 'lucide-react';

import { supabase } from '../lib/supabase';
import './AdminActivityLogs.css';
import './AdminProviders.css';

const PAGE_SIZE = 10;

const API_URL = (
  import.meta.env.VITE_API_URL ||
  'http://localhost:8000'
).replace(/\/$/, '');

function formatRate(value) {
  if (value === null || value === undefined) {
    return 'Not available';
  }

  const rate = Number(value);

  if (!Number.isFinite(rate)) {
    return 'Not available';
  }

  return '₱' + rate.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4
  });
}

function formatMonth(value) {
  if (!value) return 'Not available';

  const [year, month] = value.split('-').map(Number);

  if (!year || !month) return value;

  return new Date(year, month - 1, 1)
    .toLocaleDateString('en-PH', {
      month: 'short',
      year: 'numeric'
    });
}

export default function AdminProviders() {
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState('all');
  const [method, setMethod] = useState('all');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);

  const dialogRef = useRef(null);

  const loadProviders = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const [db, response] = await Promise.all([
        supabase
          .from('electricity_providers')
          .select('id, name')
          .order('id'),

        fetch(`${API_URL}/api/providers`, {
          signal: AbortSignal.timeout(10000)
        })
      ]);

      if (db.error) throw db.error;

      if (!response.ok) {
        throw new Error('Forecasting backend unavailable.');
      }

      const backend = await response.json();

      if (!Array.isArray(backend)) {
        throw new Error('Unexpected provider API response.');
      }

      const databaseMap = new Map(
        (db.data || []).map(p => [p.id, p])
      );

      const backendMap = new Map(
        backend.map(p => [p.id, p])
      );

      const ids = new Set([
        ...databaseMap.keys(),
        ...backendMap.keys()
      ]);

      const merged = [...ids].map(id => {
        const database = databaseMap.get(id);
        const api = backendMap.get(id);

        return {
          ...(api || {}),
          id,
          name: database?.name || api?.name || id,
          databaseRegistered: Boolean(database),
          backendRegistered: Boolean(api),
          synchronized: Boolean(database && api)
        };
      });

      merged.sort((a, b) => a.id.localeCompare(b.id));

      setProviders(merged);
      setPage(1);

    } catch (err) {
      setProviders([]);
      setError(
        err.message || 'Unable to load electricity providers.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProviders();
  }, [loadProviders]);

  useEffect(() => {
    setPage(1);
  }, [search, region, method, status]);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (selected && dialog && !dialog.open) {
      dialog.showModal();
    } else if (!selected && dialog?.open) {
      dialog.close();
    }
  }, [selected]);

  const registered = providers.filter(
    p => p.databaseRegistered
  ).length;

  const synchronized = providers.filter(
    p => p.synchronized
  ).length;

  const available = providers.filter(
    p => p.available === true
  ).length;

  const mlCount = providers.filter(
    p => p.available === true && p.uses_ml === true
  ).length;

  const baselineCount = providers.filter(
    p => p.available === true && p.uses_ml === false
  ).length;

  const missing = providers.reduce(
    (sum, p) => sum + Number(p.missing_rates || 0),
    0
  );

  const verified = providers.filter(
    p => p.source_verified === true
  ).length;

  const regions = [
    ...new Map(
      providers
        .filter(p => p.region)
        .map(p => [p.region, p.region_name || p.region])
    ).entries()
  ];

  const filtered = providers.filter(p => {
    const query = search.trim().toLowerCase();

    const searchable = [
      p.id,
      p.name,
      p.short_name,
      p.province,
      p.region_name,
      p.service_area
    ].filter(Boolean).join(' ').toLowerCase();

    const matchesMethod =
      method === 'all' ||
      (method === 'ml' && p.uses_ml === true) ||
      (method === 'baseline' && p.uses_ml === false);

    const matchesStatus =
      status === 'all' ||
      (status === 'synced' && p.synchronized) ||
      (status === 'pending' && !p.synchronized) ||
      (status === 'unverified' &&
        p.source_verified === false) ||
      (status === 'missing' && p.missing_rates > 0);

    return (
      (!query || searchable.includes(query)) &&
      (region === 'all' || p.region === region) &&
      matchesMethod &&
      matchesStatus
    );
  });

  const totalPages = Math.max(
    1,
    Math.ceil(filtered.length / PAGE_SIZE)
  );

  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;

  const visible = filtered.slice(
    start,
    start + PAGE_SIZE
  );

  const cards = [
    {
      label: 'Registered providers',
      value: registered,
      icon: Building2
    },
    {
      label: 'Synchronized providers',
      value: synchronized,
      icon: CheckCircle2
    },
    {
      label: 'Forecasting available',
      value: available,
      icon: BrainCircuit
    },
    {
      label: 'Missing monthly rates',
      value: missing,
      icon: Database
    }
  ];

  return (
    <div className="ww-logs ww-providers">

      <p>
        Monitor electricity providers, dataset coverage
        and forecasting availability.
      </p>

      <div className="ww-logs-cards ww-provider-cards">
        {cards.map(({ label, value, icon: Icon }) => (
          <article key={label}>
            <div className="ww-logs-card-label">
              <span>{label}</span>
              <Icon size={21} />
            </div>
            <strong>
              {loading ? '...' : error ? '—' : value}
            </strong>
          </article>
        ))}
      </div>

      {!loading && !error && (
        <div className="ww-provider-summary">
          <div>
            <span>ML forecasting</span>
            <strong>{mlCount}</strong>
          </div>

          <div>
            <span>Baseline forecasting</span>
            <strong>{baselineCount}</strong>
          </div>

          <div>
            <span>Pending synchronization</span>
            <strong>
              {providers.length - synchronized}
            </strong>
          </div>

          <div>
            <span>Source-verified datasets</span>
            <strong>
              {verified} / {providers.length}
            </strong>
          </div>
        </div>
      )}

      <section className="ww-admin-panel">

        <div className="ww-logs-toolbar">
          <div>
            <h2>Electricity provider directory</h2>
            <p>
              Database registration and forecasting status.
            </p>
          </div>

          <button
            className="ww-admin-refresh"
            onClick={loadProviders}
            disabled={loading}
          >
            <RefreshCw size={17} />
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        <div className="ww-logs-filters">

          <div className="ww-logs-search">
            <Search size={19} />
            <input
              aria-label="Search electricity providers"
              placeholder="Search providers..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          <select
            aria-label="Filter by region"
            value={region}
            onChange={e => setRegion(e.target.value)}
          >
            <option value="all">All regions</option>

            {regions.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by forecasting method"
            value={method}
            onChange={e => setMethod(e.target.value)}
          >
            <option value="all">All methods</option>
            <option value="ml">Machine learning</option>
            <option value="baseline">Baseline</option>
          </select>

          <select
            aria-label="Filter by provider status"
            value={status}
            onChange={e => setStatus(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="synced">Synchronized</option>
            <option value="pending">Pending sync</option>
            <option value="unverified">Unverified sources</option>
            <option value="missing">Missing rates</option>
          </select>

          {(search ||
            region !== 'all' ||
            method !== 'all' ||
            status !== 'all') && (
            <button
              className="ww-logs-view"
              onClick={() => {
                setSearch('');
                setRegion('all');
                setMethod('all');
                setStatus('all');
              }}
            >
              Clear
            </button>
          )}

        </div>

        {error ? (
          <p role="alert" className="ww-admin-error">
            {error}
          </p>
        ) : loading ? (
          <div className="ww-logs-empty">
            Loading electricity providers...
          </div>
        ) : (
          <>
            <div className="ww-logs-table-wrap">
              <table className="ww-logs-table ww-provider-table">
                <thead>
                  <tr>
                    <th>Provider</th>
                    <th>Province</th>
                    <th>Latest recorded rate</th>
                    <th>Forecasting</th>
                    <th>Database status</th>
                    <th>Details</th>
                  </tr>
                </thead>

                <tbody>
                  {visible.map(p => (
                    <tr key={p.id}>

                      <td>
                        <strong>{p.short_name || p.id}</strong>
                        <small className="ww-provider-name">
                          {p.name}
                        </small>
                      </td>

                      <td>{p.province || '—'}</td>

                      <td>
                        <strong>
                          {formatRate(p.latest_rate)}
                        </strong>

                        <small className="ww-provider-name">
                          {formatMonth(p.dataset_end)}
                          {' · PHP/kWh'}
                        </small>
                      </td>

                      <td>
                        <span className={
                          'ww-logs-badge ' +
                          (p.available ? 'neutral' : 'suspended')
                        }>
                          {!p.available
                            ? 'Unavailable'
                            : p.uses_ml
                              ? 'Machine learning'
                              : 'Baseline'}
                        </span>
                      </td>

                      <td>
                        <span className={
                          'ww-logs-badge ' +
                          (p.synchronized
                            ? 'reactivated'
                            : 'suspended')
                        }>
                          {p.synchronized
                            ? 'Synchronized'
                            : 'Pending sync'}
                        </span>
                      </td>

                      <td>
                        <button
                          className="ww-logs-view"
                          onClick={() => setSelected(p)}
                        >
                          View
                        </button>
                      </td>

                    </tr>
                  ))}

                  {!visible.length && (
                    <tr>
                      <td colSpan={6}>
                        <div className="ww-logs-empty">
                          No matching providers found.
                        </div>
                      </td>
                    </tr>
                  )}

                </tbody>
              </table>
            </div>

            <div className="ww-logs-pagination">
              <span>
                Showing {filtered.length ? start + 1 : 0}
                {'–'}
                {Math.min(start + PAGE_SIZE, filtered.length)}
                {' of '}{filtered.length} providers
              </span>

              <div>
                <button
                  aria-label="Previous page"
                  disabled={currentPage <= 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  <ChevronLeft size={18} />
                </button>

                <span className="ww-logs-page-number">
                  {currentPage} / {totalPages}
                </span>

                <button
                  aria-label="Next page"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage(currentPage + 1)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          </>
        )}

      </section>

      <section className="ww-admin-panel ww-logs-privacy">
        <ShieldAlert size={23} />
        <div>
          <h2>Dataset reliability</h2>
          <p>
            Latest recorded rates are historical dataset
            observations, not verified current utility tariffs.
            Forecasting availability does not guarantee accuracy.
            Missing observations and source verification
            status are shown in each provider's details.
          </p>
        </div>
      </section>

      <dialog
        ref={dialogRef}
        className="ww-logs-dialog ww-provider-dialog"
        aria-labelledby="ww-provider-dialog-title"
        onCancel={e => {
          e.preventDefault();
          setSelected(null);
        }}
        onClick={e => {
          if (e.target === e.currentTarget) {
            setSelected(null);
          }
        }}
      >
        {selected && (
          <>
            <header className="ww-logs-dialog-header">
              <div>
                <h2 id="ww-provider-dialog-title">
                  Provider details
                </h2>
                <p>{selected.name}</p>
              </div>

              <button
                aria-label="Close provider details"
                onClick={() => setSelected(null)}
              >
                <X size={22} />
              </button>
            </header>

            <div className="ww-logs-dialog-body">

              <h3 className="ww-provider-section-title">
                Provider information
              </h3>

              <div className="ww-logs-detail-grid">
                {[
                  ['Provider ID', selected.id],
                  ['Utility type', selected.type],
                  ['Region', selected.region_name],
                  ['Province', selected.province],
                  [
                    'Database registration',
                    selected.databaseRegistered
                      ? 'Registered' : 'Not registered'
                  ],
                  [
                    'Backend registration',
                    selected.backendRegistered
                      ? 'Registered' : 'Not registered'
                  ]
                ].map(([label, value]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <strong>{value ?? 'Not available'}</strong>
                  </div>
                ))}
              </div>

              <div className="ww-logs-reason">
                <span>Service area</span>
                <p>
                  {selected.service_area || 'Not available'}
                </p>
              </div>

              <h3 className="ww-provider-section-title">
                Dataset and forecasting
              </h3>

              <div className="ww-logs-detail-grid">
                {[
                  [
                    'Latest recorded rate',
                    formatRate(selected.latest_rate) + ' / kWh'
                  ],
                  [
                    'Latest observation',
                    formatMonth(selected.dataset_end)
                  ],
                  [
                    'Dataset starts',
                    formatMonth(selected.dataset_start)
                  ],
                  ['Available records', selected.records],
                  ['Missing monthly rates', selected.missing_rates],
                  [
                    'Forecasting availability',
                    selected.available ? 'Available' : 'Unavailable'
                  ],
                  ['Forecasting method', selected.method],
                  [
                    'Source verification',
                    selected.source_verified === true
                      ? 'Verified'
                      : selected.source_verified === false
                        ? 'Not verified'
                        : 'Unknown'
                  ]
                ].map(([label, value]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <strong>{value ?? 'Not available'}</strong>
                  </div>
                ))}
              </div>

              {selected.dataset_note && (
                <div className="ww-logs-reason">
                  <span>Dataset notes</span>
                  <p>{selected.dataset_note}</p>
                </div>
              )}

              {selected.source_verified !== true && (
                <div className="ww-provider-warning">
                  <ShieldAlert size={20} />
                  <span>
                    This dataset has not been marked as
                    source-verified. Rates should not be
                    presented as confirmed current tariffs.
                  </span>
                </div>
              )}

            </div>

            <footer className="ww-logs-dialog-footer">
              <button
                className="ww-logs-view"
                onClick={() => setSelected(null)}
              >
                Close
              </button>
            </footer>
          </>
        )}
      </dialog>

    </div>
  );
}
