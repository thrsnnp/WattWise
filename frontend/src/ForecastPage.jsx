import React, { useEffect, useState } from 'react';
import {
  Zap, TrendingUp, Database, BrainCircuit,
  CalendarDays, Info, RefreshCw, Activity
} from 'lucide-react';
import {
  ResponsiveContainer, LineChart, Line,
  CartesianGrid, XAxis, YAxis, Tooltip,
  Legend, BarChart, Bar, Cell
} from 'recharts';
import './ForecastPage.css';
import { useProviders } from './lib/providers';
import ProviderPicker from './lib/ProviderPicker';

const money = n => Number(n).toLocaleString('en-PH', {
  style: 'currency',
  currency: 'PHP'
});

const monthLabel = value => new Date(
  value + '-01T00:00:00'
).toLocaleDateString('en-PH', {
  month: 'short',
  year: 'numeric'
});

async function getJSON(path, signal) {
  const response = await fetch(path, { signal });
  if (!response.ok) {
    throw new Error('Unable to load electricity rate data.');
  }
  return response.json();
}

const fixed = (n, d = 4) => (n === null || n === undefined ? '—' : Number(n).toFixed(d));

export default function ForecastPage({ profile }) {
  const {
    providers, regions, error: providerError, retry: retryProviders
  } = useProviders();
  const [provider, setProvider] = useState(
    profile?.provider_id || 'VECO'
  );
  const [data, setData] = useState(null);
  const [range, setRange] = useState('24');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [compare, setCompare] = useState([]);

  useEffect(() => {
    if (profile?.provider_id) {
      setProvider(profile.provider_id);
    }
  }, [profile?.provider_id]);


  useEffect(() => {
    const controller = new AbortController();
    const query = '?provider_id=' + encodeURIComponent(provider);

    setLoading(true);
    setError('');
    setData(null);

    Promise.all([
      getJSON('/api/rates/history' + query, controller.signal),
      getJSON('/api/rates/latest' + query, controller.signal),
      getJSON('/api/forecast' + query, controller.signal),
      getJSON('/api/model/metrics' + query, controller.signal)
    ])
      .then(([history, latest, forecast, metrics]) => {
        if (!controller.signal.aborted) {
          setData({ history, latest, forecast, metrics });
          setLoading(false);
        }
      })
      .catch(e => {
        if (e.name !== 'AbortError') {
          setError(e.message);
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [provider, retry]);

  const currentMonth = new Date().toISOString().slice(0, 7);

  const selected = providers.find(p => p.id === provider);
  const region = selected?.region;

  useEffect(() => {
    if (!region) return;
    const controller = new AbortController();
    getJSON('/api/rates/compare?region=' + encodeURIComponent(region), controller.signal)
      .then(rows => setCompare(rows))
      .catch(() => setCompare([]));
    return () => controller.abort();
  }, [region, retry]);

  const compareData = [...compare]
    .sort((a, b) => b.rate - a.rate)
    .map(r => ({ ...r, label: r.short_name }));
  const regionInfo = regions.find(r => r.id === region);

  const chartData = data ? [
    ...(range === 'all'
      ? data.history
      : data.history.slice(-Number(range))
    ).map(row => ({
      date: row.date,
      historical: row.rate,
      predicted: row.date === data.latest.date
        ? row.rate : null
    })),
    ...data.forecast.forecasts.map(row => ({
      date: row.date,
      historical: null,
      predicted: row.predicted_rate
    }))
  ] : [];

  const comparison = data
    ? Object.entries(data.metrics.results).map(([name, values]) => ({
        name: name === 'Previous Month Baseline'
          ? 'Baseline'
          : name === 'Rate Change Ridge Regression'
          ? 'Rate Change Ridge'
          : name,
        mae: Number(values.mae.toFixed(4)),
        rmse: Number(values.rmse.toFixed(4))
      }))
    : [];

  return (
    <div className="ww-forecast">
      <section className="ww-f-hero">
        <div>
          <span className="ww-f-eyebrow">
            <Activity size={15}/> ENERGY INTELLIGENCE
          </span>
          <h2>Know your rates.<br/>Plan your expenses.</h2>
          <p>
            Explore historical electricity prices and
            experimental rate projections across Central Visayas
            and Siquijor.
          </p>
        </div>
        <div className="ww-f-hero-icon">
          <TrendingUp size={76}/>
        </div>
      </section>

      <section className="ww-f-toolbar">
        <ProviderPicker
          value={provider}
          onChange={setProvider}
          providers={providers}
          regions={regions}
          idPrefix="forecast"
          className="ww-f-picker"
        />
        <button
          className="ww-f-refresh"
          onClick={() => { setRetry(v => v + 1); retryProviders(); }}
        >
          <RefreshCw size={17}/> Refresh
        </button>
      </section>

      {providerError && (
        <div className="ww-f-warning">
          {providerError}
        </div>
      )}

      {loading && (
        <div className="ww-f-loading">
          <RefreshCw size={24}/>
          Loading electricity insights...
        </div>
      )}

      {error && (
        <div className="ww-f-warning">
          <Info size={20}/>
          {error}
        </div>
      )}

      {data && !loading && (
        <>
          <div className="ww-f-section-heading">
            <div>
              <h2>{data.latest.utility}</h2>
              <p>
                Residential electricity rates
                {selected?.service_area && <> · {selected.service_area}</>}
                {selected?.province && <> · {selected.province}{regionInfo ? `, ${regionInfo.name}` : ''}</>}
              </p>
            </div>
            <span className="ww-f-method">
              {data.forecast.forecast_status === 'insufficient'
                ? 'Insufficient history'
                : data.forecast.uses_ml
                ? 'Machine learning'
                : 'Statistical baseline'}
            </span>
          </div>

          {selected?.dataset_note && (
            <div className="ww-f-warning ww-f-note">
              <Info size={20}/>
              <p>{selected.dataset_note}</p>
            </div>
          )}

          <div className="ww-f-stats">
            <article className="ww-f-stat">
              <Zap size={22}/>
              <span>Latest recorded rate</span>
              <strong>{money(data.latest.rate)}</strong>
              <small>
                per kWh / {monthLabel(data.latest.date)}
              </small>
            </article>

            <article className="ww-f-stat ww-f-yellow">
              <TrendingUp size={22}/>
              <span>Next dataset-month estimate</span>
              <strong>
                {money(data.forecast.forecasts[0].predicted_rate)}
              </strong>
              <small>
                {monthLabel(data.forecast.forecasts[0].date)}
                {' / Experimental'}
              </small>
            </article>

            <article className="ww-f-stat">
              <Database size={22}/>
              <span>Historical observations</span>
              <strong>
                {selected?.records ??
                  data.history.filter(r => r.rate !== null).length}
              </strong>
              <small>Monthly electricity rates</small>
            </article>

            <article className="ww-f-stat">
              <BrainCircuit size={22}/>
              <span>Mean absolute error</span>
              <strong>{fixed(data.forecast.mae)}</strong>
              <small>PHP/kWh / One-month evaluation</small>
            </article>
          </div>

          <article className="ww-f-panel">
            <div className="ww-f-section-heading">
              <div>
                <h2>Electricity rate trends</h2>
                <p>Historical observations and projections</p>
              </div>
              <select
                aria-label="Chart date range"
                value={range}
                onChange={e => setRange(e.target.value)}
              >
                <option value="12">12 months</option>
                <option value="24">24 months</option>
                <option value="all">All records</option>
              </select>
            </div>

            <div className="ww-f-chart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e2e8f0"
                  />
                  <XAxis
                    dataKey="date"
                    tickFormatter={monthLabel}
                    tick={{ fontSize: 11 }}
                    minTickGap={25}
                  />
                  <YAxis
                    domain={['auto', 'auto']}
                    tickFormatter={v => 'P' + v}
                    tick={{ fontSize: 11 }}
                  />
                  <Tooltip
                    labelFormatter={monthLabel}
                    formatter={v => money(v) + '/kWh'}
                  />
                  <Legend/>
                  <Line
                    name="Historical rate"
                    dataKey="historical"
                    stroke="#246BFD"
                    strokeWidth={3}
                    dot={false}
                    connectNulls={false}
                  />
                  <Line
                    name="Experimental projection"
                    dataKey="predicted"
                    stroke="#D4A000"
                    strokeWidth={3}
                    strokeDasharray="7 5"
                    dot={{ r: 4 }}
                    connectNulls={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </article>

          <div className="ww-f-section-heading">
            <div>
              <h2>Three-month projections</h2>
              <p>Measured from the last dataset observation</p>
            </div>
          </div>

          <div className="ww-f-projections">
            {data.forecast.forecasts.map(f => (
              <article className="ww-f-projection" key={f.date}>
                <CalendarDays size={21}/>
                <span>{monthLabel(f.date)}</span>
                <strong>{money(f.predicted_rate)}</strong>
                <small>per kWh</small>
                <div className="ww-f-tag">
                  {f.date < currentMonth
                    ? 'Past-period estimate'
                    : f.date === currentMonth
                    ? 'Current-month estimate'
                    : 'Future projection'}
                </div>
              </article>
            ))}
          </div>

          <div className="ww-f-details">
            <article className="ww-f-panel">
              <h2>Forecasting methodology</h2>
              <div className="ww-f-model-icon">
                <BrainCircuit size={28}/>
              </div>
              <h3>{data.forecast.model}</h3>
              <p>
                {data.forecast.forecast_status === 'insufficient'
                  ? 'There is not enough history to evaluate a model for this provider, so the latest recorded rate is repeated. This is a placeholder, not a prediction.'
                  : data.forecast.uses_ml
                  ? 'A trained regression model estimates monthly rate changes using historical electricity prices.'
                  : 'The previous recorded rate is carried forward because this baseline achieved a lower MAE in our experiments.'}
              </p>
              <div className="ww-f-metric">
                <span>MAE</span>
                <b>{fixed(data.forecast.mae)}</b>
              </div>
              <div className="ww-f-metric">
                <span>RMSE</span>
                <b>{fixed(data.forecast.rmse)}</b>
              </div>
              <div className="ww-f-metric">
                <span>Evaluation months</span>
                <b>{data.forecast.evaluation_records}</b>
              </div>
              <div className="ww-f-metric">
                <span>MAE improvement vs baseline</span>
                <b>
                  {fixed(data.forecast.improvement_percent, 2)}%
                </b>
              </div>
            </article>

            <article className="ww-f-panel">
              <h2>Model performance comparison</h2>
              <p>Lower error indicates better performance.</p>
              <div className="ww-f-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={comparison}>
                    <CartesianGrid strokeDasharray="3 3"/>
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10 }}
                      interval={0}
                      height={60}
                      angle={-15}
                      textAnchor="end"
                    />
                    <YAxis tick={{ fontSize: 11 }}/>
                    <Tooltip/>
                    <Legend/>
                    <Bar dataKey="mae" name="MAE"
                      fill="#246BFD" radius={[4,4,0,0]}/>
                    <Bar dataKey="rmse" name="RMSE"
                      fill="#FFD84D" radius={[4,4,0,0]}/>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </article>
          </div>

          {compareData.length > 1 && (
            <article className="ww-f-panel">
              <div className="ww-f-section-heading">
                <div>
                  <h2>Compare providers{regionInfo ? ` in ${regionInfo.name}` : ''}</h2>
                  <p>Latest recorded residential rate for each provider. Months can differ, so check the date.</p>
                </div>
              </div>
              <div className="ww-f-chart" style={{ height: Math.max(220, compareData.length * 34) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={compareData} layout="vertical" margin={{ left: 10, right: 30 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false}/>
                    <XAxis type="number" domain={[0, 'auto']} tickFormatter={v => 'P' + v} tick={{ fontSize: 11 }}/>
                    <YAxis type="category" dataKey="label" width={90} tick={{ fontSize: 12 }}/>
                    <Tooltip
                      formatter={v => money(v) + '/kWh'}
                      labelFormatter={(label, items) => {
                        const row = items?.[0]?.payload;
                        return row ? `${row.name} · ${monthLabel(row.date)}` : label;
                      }}
                    />
                    <Bar dataKey="rate" name="Rate" radius={[0, 5, 5, 0]}>
                      {compareData.map(r => (
                        <Cell key={r.provider_id} fill={r.provider_id === provider ? '#FFD84D' : '#246BFD'}/>
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="ww-f-compare-list">
                {compareData.map(r => (
                  <button
                    key={r.provider_id}
                    type="button"
                    className={r.provider_id === provider ? 'active' : ''}
                    onClick={() => setProvider(r.provider_id)}
                  >
                    <span>{r.short_name}<small>{r.province} · {monthLabel(r.date)}</small></span>
                    <b>{money(r.rate)}</b>
                  </button>
                ))}
              </div>
            </article>
          )}

          <article className="ww-f-panel">
            <h2>Dataset transparency</h2>
            <div className="ww-f-metric">
              <span>Dataset starts</span>
              <b>{data.history[0]?.date}</b>
            </div>
            <div className="ww-f-metric">
              <span>Dataset ends</span>
              <b>{data.latest.date}</b>
            </div>
            <div className="ww-f-metric">
              <span>Missing monthly rates</span>
              <b>
                {data.history.filter(r => r.rate === null).length}
              </b>
            </div>
            <div className="ww-f-metric">
              <span>Reference consumption</span>
              <b>
                {data.latest.reference_consumption_kwh
                  ? data.latest.reference_consumption_kwh + ' kWh'
                  : 'Not specified'}
              </b>
            </div>
            <div className="ww-f-metric">
              <span>Source verification</span>
              <b>Pending</b>
            </div>
            <a
              className="ww-f-source"
              href={data.latest.source_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              View dataset source
            </a>
          </article>

          <div className="ww-f-warning">
            <Info size={22}/>
            <div>
              <strong>About these projections</strong>
              <p>
                {data.forecast.notice}
                {' '}Rates may use different reference consumption
                levels and billing definitions across providers.
                Model selection is provisional and has not been
                independently validated.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
