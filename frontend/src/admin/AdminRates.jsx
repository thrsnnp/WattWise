import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import RateEditor from './RateEditor';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';

import {
  RefreshCw,
  Download,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

import './AdminActivityLogs.css';
import './AdminProviders.css';
import './AdminRates.css';

const API_URL = (
  import.meta.env.VITE_API_URL ||
  'http://localhost:8000'
).replace(/\/$/, '');

const PAGE_SIZE = 10;

const money = n => n == null
  ? '—'
  : '₱' + Number(n).toLocaleString('en-PH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4
    });

async function getJSON(path, signal) {
  const response = await fetch(
    API_URL + path,
    { signal }
  );

  if (!response.ok) {
    throw new Error(
      `Unable to load rate data (${response.status}).`
    );
  }

  return response.json();
}

export default function AdminRates() {
  const [providers, setProviders] = useState([]);
  const [provider, setProvider] = useState('');
  const [data, setData] = useState(null);
  const [year, setYear] = useState('all');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [providerError, setProviderError] = useState('');
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState(null);
  const [saved, setSaved] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    setProviderError('');

    getJSON('/api/providers', controller.signal)
      .then(rows => {
        if (controller.signal.aborted) return;

        setProviders(rows);

        setProvider(previous =>
          rows.some(p => p.id === previous)
            ? previous
            : (
                rows.find(p =>
                  p.id === 'VECO' && p.available
                ) ||
                rows.find(p => p.available) ||
                rows[0]
              )?.id || ''
        );

        if (!rows.length) {
          setProviderError('No providers available.');
          setLoading(false);
        }
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setProviderError(err.message);
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    if (!provider) return;

    const controller = new AbortController();

    setLoading(true);
    setError('');
    setData(null);
    setYear('all');
    setStatus('all');
    setPage(1);

    supabase.from('electricity_rates')
      .select('provider_id,rate_month,rate,reference_consumption_kwh,source_url,source_verified')
      .eq('provider_id', provider).order('rate_month').abortSignal(controller.signal)
      .then(({data: rows, error}) => {
        if (controller.signal.aborted) return;
        if (error) throw error;
        const history = rows.map(r => ({...r, date:r.rate_month.slice(0,7), rate:r.rate == null ? null : Number(r.rate)}));
        const last = history.filter(r => r.rate !== null).at(-1);
        if (!last) throw new Error('No recorded rates');
        setData({provider, history, latest:{...last, utility:providers.find(p=>p.id===provider)?.name || provider}});
        setLoading(false);
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setError(err.message);
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [provider, retry]);

  const current =
    data?.provider === provider ? data : null;

  const history = current?.history || [];

  const selected = providers.find(
    p => p.id === provider
  );

  const years = [
    ...new Set(
      history.map(r => r.date.slice(0, 4))
    )
  ].reverse();

  const period = history.filter(
    r => year === 'all' ||
      r.date.startsWith(year + '-')
  );

  const valid = period
    .filter(r => r.rate !== null)
    .map(r => r.rate);

  const missing = period.length - valid.length;

  const average = valid.length
    ? valid.reduce((sum, n) => sum + n, 0)
      / valid.length
    : null;

  const highest = valid.length
    ? Math.max(...valid)
    : null;

  const lowest = valid.length
    ? Math.min(...valid)
    : null;

  const filtered = period
    .filter(r =>
      status === 'all' ||
      (status === 'missing' && r.rate === null) ||
      (status === 'recorded' && r.rate !== null)
    )
    .slice()
    .reverse();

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

  function exportCSV() {
    const lines = [
      'provider_id,date,rate,unit,status,source_verified',
      ...filtered.map(r => [
        provider,
        r.date,
        r.rate ?? '',
        'PHP/kWh',
        r.rate === null ? 'Missing' : 'Recorded',
        r.source_verified === true
      ].join(','))
    ];

    const blob = new Blob(
      [lines.join('\r\n')],
      { type: 'text/csv;charset=utf-8' }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');

    link.href = url;
    link.download =
      `${provider}_rates_${year}_${status}.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(
      () => URL.revokeObjectURL(url),
      1000
    );
  }

  const cards = [
    [
      'Latest recorded rate',
      money(current?.latest.rate),
      current?.latest.date + ' · PHP/kWh'
    ],
    [
      'Highest rate',
      money(highest),
      'Selected year range'
    ],
    [
      'Lowest rate',
      money(lowest),
      'Selected year range'
    ],
    [
      'Average rate',
      money(average),
      'Selected year range'
    ]
  ];

  return (
    <div className="ww-logs ww-rates">

      <p>
        Manage published residential electricity rates and historical observations.
      </p>

      <section className="ww-admin-panel ww-rate-controls">

        <label>
          Electricity provider

          <select
            value={provider}
            onChange={e => setProvider(e.target.value)}
          >
            {providers.map(p => (
              <option key={p.id} value={p.id}>
                {p.short_name || p.id} — {p.name}
                {!p.available ? ' (Unavailable)' : ''}
              </option>
            ))}
          </select>
        </label>

        <button
          className="ww-admin-refresh"
          onClick={() => setRetry(v => v + 1)}
        >
          <RefreshCw size={17} />
          Refresh
        </button>
        <button className="ww-admin-refresh ww-rate-add" disabled={!provider || loading || !current} onClick={()=>{setSaved('');setEditor({mode:'add',provider});}}>+ Add Monthly Rate</button>

      </section>

      {saved && <p role="status" className="ww-rate-notice">{saved}</p>}
      {editor && <RateEditor key={editor.provider + (editor.row?.date || 'add')} editor={editor} onClose={()=>setEditor(null)} onSaved={()=>{setEditor(null);setSaved('Rate saved. Forecast inputs refresh on the next request after the backend cache expires. Model retraining is separate.');setRetry(v=>v+1);}} />}
      {providerError && (
        <p role="alert" className="ww-admin-error">
          {providerError}
        </p>
      )}

      {error && (
        <p role="alert" className="ww-admin-error">
          {error}
        </p>
      )}

      {loading && !providerError && (
        <p>Loading electricity rate data...</p>
      )}

      {current && !loading && (
        <>
          <div className="ww-rate-notice">
            Historical observations and administrator-confirmed publications. Check the source and billing month before using a rate.

            {selected?.dataset_note && (
              <p>{selected.dataset_note}</p>
            )}
          </div>

          <div className="ww-logs-cards ww-provider-cards">

            {cards.map(([label, value, detail]) => (
              <article key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
                <p>{detail}</p>
              </article>
            ))}

          </div>

          <div className="ww-provider-summary">

            {[
              ['Calendar months', period.length],
              ['Recorded rates', valid.length],
              ['Missing rates', missing],
              [
                'Latest rate verification',
                current.latest.source_verified
                  ? 'Verified' : 'Pending'
              ]
            ].map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}

          </div>

          <section className="ww-admin-panel">

            <div className="ww-logs-toolbar">

              <div>
                <h2>Historical rate trends</h2>
                <p>
                  PHP/kWh · Gaps represent missing observations
                </p>
              </div>

              <select
                aria-label="Filter by year"
                value={year}
                onChange={e => {
                  setYear(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All years</option>

                {years.map(y => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

            </div>

            <div className="ww-rate-chart">

              {valid.length ? (
                <ResponsiveContainer
                  width="100%"
                  height="100%"
                >
                  <LineChart data={period}>

                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#e2e8f0"
                    />

                    <XAxis
                      dataKey="date"
                      minTickGap={25}
                      tick={{ fontSize: 11 }}
                    />

                    <YAxis
                      domain={['auto', 'auto']}
                      tickFormatter={money}
                      tick={{ fontSize: 11 }}
                    />

                    <Tooltip
                      formatter={v => money(v) + '/kWh'}
                    />

                    <Line
                      name="Recorded rate"
                      dataKey="rate"
                      stroke="#1945bd"
                      strokeWidth={3}
                      dot={{ r: 2 }}
                      connectNulls={false}
                    />

                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="ww-logs-empty">
                  No recorded rates for this year.
                </div>
              )}

            </div>

          </section>

          <section className="ww-admin-panel">

            <div className="ww-logs-toolbar">

              <div>
                <h2>Monthly rate records</h2>
                <p>
                  Newest month first ·
                  {year === 'all' ? ' All years' : ' ' + year}
                </p>
              </div>

              <button
                className="ww-admin-refresh"
                disabled={!filtered.length}
                onClick={exportCSV}
              >
                <Download size={17} />
                Export CSV
              </button>

            </div>

            <div className="ww-logs-filters">

              <select
                aria-label="Filter rate status"
                value={status}
                onChange={e => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All statuses</option>
                <option value="recorded">Recorded</option>
                <option value="missing">Missing</option>
              </select>

              <button
                className="ww-logs-view"
                onClick={() => {
                  setYear('all');
                  setStatus('all');
                  setPage(1);
                }}
              >
                Clear filters
              </button>

            </div>

            <div className="ww-logs-table-wrap">

              <table className="ww-logs-table">

                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Provider</th>
                    <th>Rate (PHP/kWh)</th>
                    <th>Status</th>
                    <th>Verification</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>

                  {visible.map(r => (
                    <tr key={r.date}>
                      <td>{r.date}</td>
                      <td>
                        {selected?.short_name || provider}
                      </td>
                      <td>
                        <strong>{money(r.rate)}</strong>
                      </td>
                      <td>
                        <span className={
                          'ww-logs-badge ' +
                          (r.rate === null
                            ? 'suspended'
                            : 'reactivated')
                        }>
                          {r.rate === null
                            ? 'Missing'
                            : 'Recorded'}
                        </span>
                      </td>
                      <td>{r.source_verified ? 'Confirmed' : 'Pending'}</td>
                      <td><button className="ww-logs-view" onClick={()=>{setSaved('');setEditor({mode:'edit',provider,row:r});}}>{r.rate === null ? 'Fill rate' : 'Edit'}</button></td>
                    </tr>
                  ))}

                  {!visible.length && (
                    <tr>
                      <td colSpan={6}>
                        <div className="ww-logs-empty">
                          No matching rate records.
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
                {Math.min(
                  start + PAGE_SIZE,
                  filtered.length
                )}
                {' of '}{filtered.length} months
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

          </section>

          <section className="ww-admin-panel">

            <h2>Dataset information</h2>

            <div className="ww-logs-detail-grid">

              {[
                ['Provider', current.latest.utility],
                ['Dataset starts', history[0]?.date],
                ['Dataset coverage ends', history.at(-1)?.date],
                ['Latest recorded month', current.latest.date],
                [
                  'Reference consumption',
                  current.latest.reference_consumption_kwh == null
                    ? 'Not specified'
                    : current.latest.reference_consumption_kwh
                      + ' kWh'
                ],
                [
                  'Source verification',
                  current.latest.source_verified
                    ? 'Verified'
                    : 'Pending'
                ]
              ].map(([label, value]) => (
                <div key={label}>
                  <span>{label}</span>
                  <strong>{value ?? 'Not available'}</strong>
                </div>
              ))}

            </div>

            {/^https?:\/\//i.test(
              current.latest.source_url || ''
            ) && (
              <a
                className="ww-rate-source"
                href={current.latest.source_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                View monthly publication source
              </a>
            )}

          </section>

        </>
      )}

    </div>
  );
}
