import { useState, useEffect, useRef } from 'react';

import {
  BrainCircuit,
  Activity,
  Database,
  Calendar,
  RefreshCw,
  Search,
  ChevronLeft,
  ChevronRight,
  Play,
  X
} from 'lucide-react';

import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend
} from 'recharts';

import './AdminActivityLogs.css';
import './AdminProviders.css';
import './AdminRates.css';
import './AdminModels.css';
import { supabase } from '../lib/supabase';

const API_URL = (
  import.meta.env.VITE_API_URL ||
  'http://localhost:8000'
).replace(/\/$/, '');

const PAGE_SIZE = 10;

const number = (value, digits = 4) =>
  value == null || !Number.isFinite(Number(value))
    ? 'Not available'
    : Number(value).toFixed(digits);

async function getJSON(path, signal) {
  const response = await fetch(API_URL + path, {
    signal
  });

  if (!response.ok) {
    throw new Error(`Request failed (${response.status})`);
  }

  return response.json();
}

export default function AdminModels() {
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState('all');
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState(null);
  const [horizon, setHorizon] = useState(3);
  const [forecast, setForecast] = useState(null);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState('');

  const [training, setTraining] = useState(null);
  const [trainingReport, setTrainingReport] = useState([]);
  const trainingLock = useRef(false);
  async function retrain(ids) {
    if (trainingLock.current || !ids.length) return;
    if (!window.confirm(`Retrain ${ids.length} provider(s) using current database rates? Successful results become active.`)) return;
    trainingLock.current = true;
    setTrainingReport([]);
    setSelected(null);
    try {
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        setTraining({id, done: i, total: ids.length});
        try {
          const {data, error} = await supabase.auth.getSession();
          if (error || !data.session?.access_token) throw new Error('Sign in again.');
          const response = await fetch(API_URL + '/api/admin/models/retrain?provider_id=' + encodeURIComponent(id), {
            method: 'POST', headers: {Authorization: 'Bearer ' + data.session.access_token}
          });
          const result = await response.json();
          if (!response.ok || result.success !== true) throw new Error(typeof result.detail === 'string' ? result.detail : result.status || 'Activation not confirmed');
          setTrainingReport(r => [...r, {id, ok:true, message:`Version ${result.version}: ${result.selected_model}`}]);
        } catch (err) {
          setTrainingReport(r => [...r, {id, ok:false, message:err.message + ' — check active version before retrying.'}]);
          break;
        }
      }
    } finally {
      trainingLock.current = false;
      setTraining(null);
      setRetry(v => v + 1);
    }
  }
  const dialogRef = useRef(null);
  const testRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError('');

      try {
        const providers = await getJSON(
          '/api/providers',
          controller.signal
        );

        const rows = await Promise.all(
          providers.map(async p => {
            try {
              const metrics = await getJSON(
                '/api/model/metrics?provider_id=' +
                encodeURIComponent(p.id),
                controller.signal
              );

              return {
                ...p,
                metrics,
                metricsError: null
              };
            } catch (err) {
              return {
                ...p,
                metrics: null,
                metricsError: err.message
              };
            }
          })
        );

        if (controller.signal.aborted) return;

        rows.sort((a, b) =>
          a.id.localeCompare(b.id)
        );

        setModels(rows);
        setPage(1);

      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err.message);
          setModels([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    load();

    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    setPage(1);
  }, [search, method]);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (selected && dialog && !dialog.open) {
      dialog.showModal();
    } else if (!selected && dialog?.open) {
      dialog.close();
    }
  }, [selected]);

  useEffect(() => {
    return () => testRef.current?.abort();
  }, []);

  const available = models.filter(
    p => p.available === true
  );

  const ml = available.filter(
    p => p.uses_ml === true
  ).length;

  const baseline = available.filter(
    p => p.uses_ml === false
  ).length;

  const unavailable = models.length - available.length;

  const failed = models.filter(
    p => !p.metrics
  ).length;

  const distribution = [
    { name: 'Machine learning', value: ml },
    { name: 'Baseline', value: baseline },
    { name: 'Unavailable', value: unavailable }
  ].filter(p => p.value > 0);

  const colors = {
    'Machine learning': '#1945bd',
    'Baseline': '#b9cdfb',
    'Unavailable': '#e2e8f0'
  };

  const filtered = models.filter(p => {
    const text = [
      p.id,
      p.name,
      p.short_name,
      p.metrics?.selected_model
    ].filter(Boolean).join(' ').toLowerCase();

    return text.includes(search.toLowerCase().trim()) &&
      (
        method === 'all' ||
        (method === 'ml' && p.uses_ml === true) ||
        (
          method === 'baseline' &&
          p.available === true &&
          p.uses_ml === false
        ) ||
        (method === 'unavailable' && !p.available)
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

  const metrics = selected?.metrics;

  const comparison = Object.entries(
    metrics?.results || {}
  ).map(([name, result]) => ({
    name,
    mae: result.mae,
    rmse: result.rmse
  }));

  function openDetails(p) {
    testRef.current?.abort();
    setSelected(p);
    setForecast(null);
    setTestError('');
    setTesting(false);
    setHorizon(3);
  }

  function closeDetails() {
    testRef.current?.abort();
    setSelected(null);
    setForecast(null);
    setTesting(false);
    setTestError('');
  }

  async function runForecast() {
    if (!selected?.available) return;

    testRef.current?.abort();

    const controller = new AbortController();
    testRef.current = controller;

    setTesting(true);
    setForecast(null);
    setTestError('');

    try {
      const result = await getJSON(
        '/api/forecast?provider_id=' +
        encodeURIComponent(selected.id) +
        '&horizon=' + horizon,
        controller.signal
      );

      if (!controller.signal.aborted) {
        setForecast(result);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setTestError(err.message);
      }
    } finally {
      if (!controller.signal.aborted) {
        setTesting(false);
      }
    }
  }

  const cards = [
    ['Forecasting providers', available.length, BrainCircuit],
    ['ML forecasting', ml, Activity],
    ['Baseline forecasting', baseline, Database],
    ['Forecast horizon', '1–3 months', Calendar]
  ];

  return (
    <div className="ww-logs ww-models">

      <p>
        Monitor forecasting models, evaluation metrics
        and prediction reliability.
      </p>

      <section className="ww-admin-panel ww-training-panel">
        <div className="ww-logs-toolbar"><div><h2>Model retraining</h2><p>Evaluate current rates and activate the lowest-MAE method.</p></div>
          <button className="ww-admin-refresh" disabled={!!training || loading || !available.length} onClick={() => retrain(available.map(p => p.id))}><RefreshCw size={17}/>Retrain All</button>
        </div>
        {training && <div role="status">Training {training.id} ({training.done + 1}/{training.total})<progress max={training.total} value={training.done}/><p>Keep this page open until training finishes.</p></div>}
        {trainingReport.length > 0 && <div aria-live="polite">{trainingReport.map(r => <p key={r.id}>{r.ok ? 'Saved' : 'Not confirmed'} — {r.id}: {r.message}</p>)}</div>}
      </section>
      <div className="ww-logs-cards ww-provider-cards">
        {cards.map(([label, value, Icon]) => (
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

      {error && (
        <p className="ww-admin-error" role="alert">
          {error}
        </p>
      )}

      {!loading && !error && failed > 0 && (
        <div className="ww-rate-notice">
          Metrics could not be loaded for {failed}
          {' provider(s).'} Missing metrics are not
          treated as zero.
        </div>
      )}

      {!loading && !error && (
        <section className="ww-admin-panel">
          <h2>Forecasting method distribution</h2>
          <p>
            Selected forecasting methods across
            registered backend providers.
          </p>

          <div className="ww-model-distribution">

            <div className="ww-model-pie">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={distribution}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={65}
                    outerRadius={95}
                    paddingAngle={2}
                  >
                    {distribution.map(item => (
                      <Cell
                        key={item.name}
                        fill={colors[item.name]}
                      />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>

              <div className="ww-model-pie-center">
                <strong>{models.length}</strong>
                <span>Providers</span>
              </div>
            </div>

            <div className="ww-model-legend">
              {distribution.map(item => (
                <div key={item.name}>
                  <i style={{
                    background: colors[item.name]
                  }} />
                  <span>{item.name}</span>
                  <strong>{item.value}</strong>
                  <small>
                    {number(
                      item.value / models.length * 100,
                      1
                    )}%
                  </small>
                </div>
              ))}
            </div>

          </div>
        </section>
      )}

      <section className="ww-admin-panel">

        <div className="ww-logs-toolbar">
          <div>
            <h2>Model performance directory</h2>
            <p>
              Evaluation results for each electricity provider.
            </p>
          </div>

          <button
            className="ww-admin-refresh"
            disabled={loading}
            onClick={() => setRetry(v => v + 1)}
          >
            <RefreshCw size={17} />
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        <div className="ww-logs-filters">

          <div className="ww-logs-search">
            <Search size={18} />
            <input
              aria-label="Search models"
              placeholder="Search provider or model..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          <select
            aria-label="Forecasting method"
            value={method}
            onChange={e => setMethod(e.target.value)}
          >
            <option value="all">All methods</option>
            <option value="ml">Machine learning</option>
            <option value="baseline">Baseline</option>
            <option value="unavailable">Unavailable</option>
          </select>

          <button
            className="ww-logs-view"
            onClick={() => {
              setSearch('');
              setMethod('all');
              setPage(1);
            }}
          >
            Clear
          </button>

        </div>

        {loading ? (
          <div className="ww-logs-empty">
            Loading model evaluation results...
          </div>
        ) : (
          <>
            <div className="ww-logs-table-wrap">
              <table className="ww-logs-table ww-model-table">

                <thead>
                  <tr>
                    <th>Provider</th>
                    <th>Selected model</th>
                    <th>MAE</th>
                    <th>RMSE</th>
                    <th>MAE improvement</th>
                    <th>Version / evaluation</th>
                    <th>Details</th>
                  </tr>
                </thead>

                <tbody>
                  {visible.map(p => {
                    const m = p.metrics;
                    const result =
                      m?.results?.[m.selected_model];

                    return (
                      <tr key={p.id}>
                        <td>
                          <strong>
                            {p.short_name || p.id}
                          </strong>
                        </td>

                        <td>
                          <span className="ww-logs-badge neutral">
                            {m?.selected_model ||
                              'Metrics unavailable'}
                          </span>
                        </td>

                        <td>{number(result?.mae)}</td>
                        <td>{number(result?.rmse)}</td>

                        <td>
                          {m?.improvement_percent == null
                            ? '—'
                            : number(
                                m.improvement_percent, 2
                              ) + '%'}
                        </td>

                        <td>{m?.model_version ? `v${m.model_version}` : 'Original'}<small className="ww-training-status">{(m?.evaluation_stale ?? p.evaluation_stale) === true ? 'Retraining needed' : (m?.evaluation_stale ?? p.evaluation_stale) === false ? 'Current dataset' : 'Status unknown'}</small></td>
                        <td>
                          <button disabled={!!training || !p.available} className="ww-logs-view" onClick={() => retrain([p.id])}>Retrain</button>{' '}
                          <button
                            className="ww-logs-view"
                            onClick={() => openDetails(p)}
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })}

                  {!visible.length && (
                    <tr>
                      <td colSpan={7}>
                        <div className="ww-logs-empty">
                          No matching models found.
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

      <section className="ww-admin-panel">
        <h2>Understanding model performance</h2>

        <div className="ww-model-explanation">

          <article>
            <strong>MAE</strong>
            <p>
              Mean Absolute Error measures the average
              absolute prediction error in PHP/kWh.
            </p>
          </article>

          <article>
            <strong>RMSE</strong>
            <p>
              Root Mean Squared Error gives greater
              weight to larger prediction errors.
            </p>
          </article>

          <article>
            <strong>Baseline comparison</strong>
            <p>
              Compares the selected forecasting method
              against the previous month's recorded rate.
              Lower error is preferable.
            </p>
          </article>

        </div>

        <div className="ww-rate-notice">
          Evaluation metrics are not accuracy percentages.
          One-month evaluation results do not establish
          accuracy for longer forecast horizons.
        </div>

      </section>

      <dialog
        ref={dialogRef}
        className="ww-logs-dialog ww-model-dialog"
        aria-labelledby="ww-model-dialog-title"
        onCancel={e => {
          e.preventDefault();
          closeDetails();
        }}
        onClick={e => {
          if (e.target === e.currentTarget) {
            closeDetails();
          }
        }}
      >
        {selected && (
          <>
            <header className="ww-logs-dialog-header">
              <div>
                <h2 id="ww-model-dialog-title">
                  Model performance details
                </h2>
                <p>{selected.name}</p>
              </div>

              <button
                aria-label="Close model details"
                onClick={closeDetails}
              >
                <X size={22} />
              </button>
            </header>

            <div className="ww-logs-dialog-body">

              {!metrics ? (
                <div className="ww-rate-notice">
                  Model metrics unavailable.
                  {' '}{selected.metricsError}
                </div>
              ) : (
                <>
                  <h3 className="ww-provider-section-title">
                    Model information
                  </h3>

                  <div className="ww-logs-detail-grid">
                    {[
                      ['Provider ID', selected.id],
                      ['Active version', metrics.model_version ?? 'Original'],
                      ['Evaluation stale', metrics.evaluation_stale == null ? 'Unknown' : metrics.evaluation_stale ? 'Yes' : 'No'],
                      ['Selected model', metrics.selected_model],
                      ['Reported best ML model', metrics.best_ml_model],
                      ['Historical records', metrics.records],
                      ['Usable samples', metrics.usable_samples],
                      ['Evaluation records', metrics.evaluation_records],
                      ['Evaluation method', metrics.evaluation_method],
                      [
                        'Evaluation horizon',
                        metrics.evaluation_horizon_months + ' month(s)'
                      ],
                      [
                        'Dataset coverage',
                        metrics.dataset_start + ' to ' +
                        metrics.dataset_end
                      ],
                      [
                        'MAE improvement',
                        metrics.improvement_percent == null
                          ? 'Not available'
                          : number(metrics.improvement_percent, 2) + '%'
                      ],
                      [
                        'Source verification',
                        metrics.source_verified === true
                          ? 'Verified' : 'Not verified'
                      ],
                      [
                        'Independent test',
                        metrics.independent_test === true
                          ? 'Reported available'
                          : 'Not independently tested'
                      ],
                      [
                        'Last trained',
                        metrics.trained_at
                          ? new Date(metrics.trained_at)
                              .toLocaleString('en-PH')
                          : 'Not available'
                      ],
                      ['Source file', metrics.source_file]
                    ].map(([label, value]) => (
                      <div key={label}>
                        <span>{label}</span>
                        <strong>{value ?? 'Not available'}</strong>
                      </div>
                    ))}
                  </div>

                  <div className="ww-logs-reason">
                    <span>Model selection result</span>
                    <p>
                      {metrics.uses_ml
                        ? 'The backend selected an ML-based forecasting model.'
                        : 'The backend retained the previous month baseline.'}
                      {' '}
                      {metrics.beats_baseline === true
                        ? 'An improvement over baseline is reported.'
                        : 'No improvement over baseline is reported.'}
                    </p>
                  </div>

                  <h3 className="ww-provider-section-title">
                    Model error comparison
                  </h3>

                  <div className="ww-model-comparison">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={comparison}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="name"
                          hide
                        />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend />
                        <Bar
                          dataKey="mae"
                          name="MAE"
                          fill="#1945bd"
                          radius={[4, 4, 0, 0]}
                        />
                        <Bar
                          dataKey="rmse"
                          name="RMSE"
                          fill="#a9bff1"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="ww-logs-table-wrap">
                    <table className="ww-logs-table">
                      <thead>
                        <tr>
                          <th>Model</th>
                          <th>MAE</th>
                          <th>RMSE</th>
                        </tr>
                      </thead>

                      <tbody>
                        {comparison.map(r => (
                          <tr key={r.name}>
                            <td>
                              {r.name}
                              {r.name === metrics.selected_model && (
                                <small className="ww-model-selected">
                                  Selected model
                                </small>
                              )}
                            </td>
                            <td>{number(r.mae)}</td>
                            <td>{number(r.rmse)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <h3 className="ww-provider-section-title">
                Forecast functionality test
              </h3>

              <p className="ww-model-test-description">
                Generate a prediction using the currently
                selected backend model. This checks forecast
                availability, not prediction accuracy.
              </p>

              <div className="ww-model-test-controls">
                <select
                  aria-label="Forecast horizon"
                  value={horizon}
                  disabled={testing}
                  onChange={e => {
                    setHorizon(Number(e.target.value));
                    setForecast(null);
                  }}
                >
                  <option value={1}>1 month</option>
                  <option value={2}>2 months</option>
                  <option value={3}>3 months</option>
                </select>

                <button
                  className="ww-admin-refresh"
                  disabled={testing || !selected.available}
                  onClick={runForecast}
                >
                  <Play size={16} />
                  {testing ? 'Testing...' : 'Run forecast'}
                </button>
              </div>

              {testError && (
                <p role="alert" className="ww-admin-error">
                  {testError}
                </p>
              )}

              {forecast && (
                <div className="ww-model-forecast-result">

                  <strong>
                    Forecast response received
                  </strong>

                  <p>Model: {forecast.model}</p>

                  <div className="ww-logs-table-wrap">
                    <table className="ww-logs-table">
                      <thead>
                        <tr>
                          <th>Month</th>
                          <th>Predicted rate</th>
                          <th>Prediction type</th>
                        </tr>
                      </thead>

                      <tbody>
                        {(forecast.forecasts || []).map(r => (
                          <tr key={r.date}>
                            <td>{r.date}</td>
                            <td>
                              ₱{number(r.predicted_rate, 2)}/kWh
                            </td>
                            <td>
                              {r.recursive
                                ? 'Recursive'
                                : 'One month ahead'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="ww-rate-notice">
                    {forecast.notice ||
                      'Experimental forecast, not a confirmed tariff.'}
                  </div>

                </div>
              )}

            </div>

            <footer className="ww-logs-dialog-footer">
              <button
                className="ww-logs-view"
                onClick={closeDetails}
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
