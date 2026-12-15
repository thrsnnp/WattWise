import React, { useEffect, useState } from 'react';
import {
  Zap, TrendingUp, Database,
  CalendarDays, Info, RefreshCw, Activity,
  ChartLine, ChartColumn, ChartBar
} from 'lucide-react';
import {
  ResponsiveContainer, LineChart, Line,
  CartesianGrid, XAxis, YAxis, Tooltip,
  Legend, BarChart, Bar, Cell, LabelList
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

// Rates are recorded to up to four decimal places; show them as recorded.
const exact = n => Number(n).toLocaleString('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4
});

const HISTORY_COLOR = '#246BFD';
const FORECAST_COLOR = '#D4A000';
const FORECAST_FILL = '#FFD84D';

const CHART_TYPES = [
  { id: 'line', label: 'Line', Icon: ChartLine },
  { id: 'bar', label: 'Bar', Icon: ChartColumn },
  { id: 'hbar', label: 'Horizontal Bar', Icon: ChartBar }
];

// One month, with the kind of figure it is. A month without a recorded rate says so.
function TrendTip({ active, payload, label }) {
  if (!active || label == null) return null;
  // A month without a recorded rate has no plotted value, so Recharts sends no payload.
  const row = payload?.[0]?.payload ?? {};
  return (
    <div className="ww-f-tip">
      <strong>{monthLabel(label)}</strong>
      {row.historical != null && (
        <span><i style={{ background: HISTORY_COLOR }}/>Recorded rate: {exact(row.historical)}/kWh</span>
      )}
      {row.projected != null && (
        <span><i style={{ background: FORECAST_FILL }}/>Experimental projection: {exact(row.projected)}/kWh</span>
      )}
      {row.historical == null && row.projected == null && <span>No recorded rate for this month</span>}
    </div>
  );
}

function TrendChart({ type, rows }) {
  // Line and area charts join the projection to the latest recorded month, so the
  // two read as one timeline. Bar charts show each month once.
  const data = type === 'bar'
    ? rows
    : rows.map(r => ({ ...r, projectedLine: r.projected ?? (r.joins ? r.historical : null) }));

  const parts = [
    <CartesianGrid key="grid" strokeDasharray="3 3" vertical={false} stroke="#e2e8f0"/>,
    <XAxis
      key="x"
      dataKey="date"
      tickFormatter={monthLabel}
      tick={{ fontSize: 11 }}
      minTickGap={25}
      height={46}
      label={{ value: 'Month', position: 'insideBottom', offset: 0, fontSize: 12, fill: '#64748b' }}
    />,
    <YAxis
      key="y"
      domain={type === 'line' ? ['auto', 'auto'] : [0, 'auto']}
      tickFormatter={v => '₱' + v}
      tick={{ fontSize: 11 }}
      width={62}
      label={{ value: 'PHP per kWh', angle: -90, position: 'insideLeft', offset: 8, fontSize: 12, fill: '#64748b', style: { textAnchor: 'middle' } }}
    />,
    <Tooltip key="tip" filterNull={false} content={<TrendTip/>} cursor={type === 'bar' ? { fill: '#eff5ff' } : { stroke: '#94a3b8' }}/>,
    <Legend key="legend" verticalAlign="top" height={34} itemSorter={null} formatter={v => <span style={{ color: "#334155" }}>{v}</span>}/>
  ];

  if (type === 'hbar') {
    const rate = v => (v == null ? '' : '₱' + Number(v).toFixed(2));
    return (
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 58, left: 4, bottom: 4 }} barCategoryGap="18%" barGap={-14}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0"/>
        <XAxis
          type="number"
          orientation="top"
          domain={[0, 'auto']}
          tickFormatter={v => '₱' + v}
          tick={{ fontSize: 11 }}
          height={44}
          label={{ value: 'Electricity Rate (PHP/kWh)', position: 'insideTop', offset: 0, fontSize: 12, fill: '#64748b' }}
        />
        <YAxis type="category" dataKey="date" tickFormatter={monthLabel} width={78} tick={{ fontSize: 11.5, fill: '#334155' }} interval={0}/>
        <Tooltip filterNull={false} content={<TrendTip/>} cursor={{ fill: '#eff5ff' }}/>
        <Legend verticalAlign="bottom" wrapperStyle={{ fontSize: 12.5, paddingTop: 6 }} itemSorter={null} formatter={v => <span style={{ color: '#334155' }}>{v}</span>}/>
        <Bar name="Recorded rate" dataKey="historical" fill={HISTORY_COLOR} barSize={14} radius={[0, 5, 5, 0]} isAnimationActive={false}>
          <LabelList dataKey="historical" position="right" formatter={rate} style={{ fontSize: 11.5, fontWeight: 700, fill: '#0B1939' }}/>
        </Bar>
        <Bar name="Experimental projection" dataKey="projected" fill={FORECAST_FILL} stroke={FORECAST_COLOR} barSize={14} radius={[0, 5, 5, 0]} isAnimationActive={false}>
          <LabelList dataKey="projected" position="right" formatter={rate} style={{ fontSize: 11.5, fontWeight: 700, fill: '#856400' }}/>
        </Bar>
      </BarChart>
    );
  }

  if (type === 'bar') {
    return (
      <BarChart data={data} barCategoryGap="12%">
        {parts}
        <Bar name="Recorded rate" dataKey="historical" fill={HISTORY_COLOR} radius={[3, 3, 0, 0]} isAnimationActive={false}/>
        <Bar
          name="Experimental projection"
          dataKey="projected"
          fill={FORECAST_FILL}
          stroke={FORECAST_COLOR}
          radius={[3, 3, 0, 0]}
          isAnimationActive={false}
        />
      </BarChart>
    );
  }

  return (
    <LineChart data={data}>
      {parts}
      <Line
        name="Recorded rate"
        dataKey="historical"
        stroke={HISTORY_COLOR}
        strokeWidth={3}
        dot={false}
        connectNulls={false}
        isAnimationActive={false}
      />
      <Line
        name="Experimental projection"
        dataKey="projectedLine"
        stroke={FORECAST_COLOR}
        strokeWidth={3}
        strokeDasharray="7 5"
        dot={{ r: 4, fill: FORECAST_FILL, stroke: FORECAST_COLOR }}
        connectNulls={false}
        isAnimationActive={false}
      />
    </LineChart>
  );
}

export default function ForecastPage({ profile }) {
  const {
    providers, regions, error: providerError, retry: retryProviders
  } = useProviders();
  const [provider, setProvider] = useState(
    profile?.provider_id || 'VECO'
  );
  const [data, setData] = useState(null);
  const [range, setRange] = useState('24');
  const [chartType, setChartType] = useState('line');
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
      getJSON('/api/forecast' + query, controller.signal)
    ])
      .then(([history, latest, forecast]) => {
        if (!controller.signal.aborted) {
          setData({ history, latest, forecast });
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
      historical: row.rate, // null for a month without a published rate, never 0
      projected: null,
      joins: row.date === data.latest.date
    })),
    ...data.forecast.forecasts.map(row => ({
      date: row.date,
      historical: null,
      projected: row.predicted_rate
    }))
  ] : [];

  const insufficient = data?.forecast.forecast_status === 'insufficient';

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
            experimental rate projections across Central Visayas.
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
          </div>

          {selected?.dataset_note && (
            <div className="ww-f-warning ww-f-note">
              <Info size={20}/>
              <p>{selected.dataset_note}</p>
            </div>
          )}

          <div className="ww-f-stats ww-f-stats-three">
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
              <span>Predicted rate</span>
              <strong>
                {money(data.forecast.forecasts[0].predicted_rate)}
              </strong>
              <small>
                per kWh / {monthLabel(data.forecast.forecasts[0].date)}
                {' / Experimental estimate'}
              </small>
            </article>

            <article className="ww-f-stat">
              <Database size={22}/>
              <span>Monthly rates on record</span>
              <strong>
                {selected?.records ??
                  data.history.filter(r => r.rate !== null).length}
              </strong>
              <small>
                {monthLabel(data.history[0]?.date ?? data.latest.date)} to {monthLabel(data.latest.date)}
              </small>
            </article>
          </div>

          <article className="ww-f-panel">
            <div className="ww-f-section-heading">
              <div>
                <h2>Electricity rate trends</h2>
                <p>Recorded monthly rates, then experimental projections</p>
              </div>
              <div className="ww-f-chart-controls">
                <div className="ww-f-chart-types" role="group" aria-label="Chart type">
                  {CHART_TYPES.map(({ id, label, Icon }) => (
                    <button
                      type="button"
                      key={id}
                      aria-pressed={chartType === id}
                      title={`${label} chart`}
                      onClick={() => setChartType(id)}
                    >
                      <Icon size={17} aria-hidden="true"/>
                      <span>{label}</span>
                    </button>
                  ))}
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
            </div>

            <div className={chartType === 'hbar' ? 'ww-f-hbar-scroll' : undefined}>
              <div
                className={'ww-f-chart ww-f-trend' + (chartType === 'hbar' ? ' ww-f-hbar' : '')}
                style={chartType === 'hbar' ? { height: chartData.length * 28 + 110 } : undefined}
                role="img"
                aria-label={`${CHART_TYPES.find(t => t.id === chartType).label} chart of ${selected?.name ?? 'this provider'}'s recorded monthly rates and experimental projections, in PHP per kWh`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <TrendChart type={chartType} rows={chartData}/>
                </ResponsiveContainer>
              </div>
            </div>
            {chartData.some(r => r.historical == null && r.projected == null) && (
              <p className="ww-f-gap-note">Gaps are months without a published rate. They are not zero.</p>
            )}
          </article>

          <div className="ww-f-section-heading">
            <div>
              <h2>Three-month projections</h2>
              <p>Estimates for the three months after the latest recorded rate</p>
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
            <h2>About the rate data</h2>
            <div className="ww-f-metric">
              <span>First recorded month</span>
              <b>{monthLabel(data.history[0]?.date ?? data.latest.date)}</b>
            </div>
            <div className="ww-f-metric">
              <span>Latest recorded month</span>
              <b>{monthLabel(data.latest.date)}</b>
            </div>
            <div className="ww-f-metric">
              <span>Months without a published rate</span>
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
                {insufficient
                  ? 'There is not enough rate history for this provider to make a projection, so the latest recorded rate is repeated as a placeholder. '
                  : `Projections are experimental estimates based on recorded rates up to ${monthLabel(data.latest.date)}. `}
                They are not official or guaranteed rates, and your
                provider's billed rate may be different. Check your
                latest bill or your provider's announcements for the
                actual rate. Providers may use different reference
                consumption levels and billing definitions.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
