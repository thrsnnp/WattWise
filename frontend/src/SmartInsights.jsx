import { useCallback, useMemo, useState } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, Cell, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine
} from 'recharts';
import {
  CircleCheck, CircleAlert, TriangleAlert, Info, ReceiptText, PlugZap, CalendarClock,
  Wallet, RefreshCw
} from 'lucide-react';
import { supabase } from './lib/supabase';
import { money, pesos, kwh, monthLabel, dateLabel } from './lib/format';
import { SUPPORTED_PROVIDERS } from './lib/providers';
import { tick, axisLine, grid, hoverFill, shortMonth } from './lib/dashboardCharts';
import { useLoad } from './lib/useLoad';
import { Card, BillMeter, ChartTip, DataTable } from './lib/UserUI';
import {
  AVERAGE_MONTHS, DEFAULT_MAX_CUT, MIN_REFERENCE, NOTABLE_INCREASE, PERIOD_DAYS,
  daysInMonth, decomposeBill, detectAnomaly, expectedConsumption, explainBreakdown, forecastFor,
  largestSaving, manilaToday, monthsBetween, nextMonth, optimizerAppliances, prepareBills,
  projectBudget, ratesByMonth, toNumber
} from './lib/smartInsights';
import './SmartInsights.css';

const signed = (n, show = money) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${show(Math.abs(n))}`;
const percent = n => `${Math.abs(n).toLocaleString('en-PH', { maximumFractionDigits: 1 })}%`;
const changeText = c => (c === null ? 'Can’t be compared' : Math.abs(c) < 0.05 ? 'No change' : `${c > 0 ? '+' : '−'}${percent(c)}`);
const tone = n => (n > 0 ? 'bad' : n < 0 ? 'good' : '');

// ---------------------------------------------------------------- data

async function rows(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

/** Every household query is limited to the signed-in user; RLS enforces it too. */
function useHousehold(uid, providerId, targetMonth) {
  const who = `${uid}|${providerId}`;
  const bills = useLoad(`${who}|bills`, useCallback(signal => rows(
    supabase.from('electricity_bills')
      .select('id,provider_id,billing_date,billing_period_start,billing_period_end,consumption_kwh,bill_amount')
      .eq('user_id', uid).eq('provider_id', providerId)
      .order('billing_date', { ascending: true }).abortSignal(signal)
  ), [uid, providerId]));

  const appliances = useLoad(`${uid}|appliances`, useCallback(signal => rows(
    supabase.from('appliances')
      .select('id,name,wattage,quantity,hours_per_day,days_per_month,is_essential')
      .eq('user_id', uid).abortSignal(signal)
  ), [uid]));

  // The budget saved on the Budget page (same table and per-user filter). Uses the one
  // saved for the plan month, otherwise the most recent earlier one. Read only.
  const budget = useLoad(`${uid}|budget|${targetMonth}`, useCallback(async signal => {
    const found = await rows(
      supabase.from('energy_budgets').select('budget_month,target_amount')
        .eq('user_id', uid).lte('budget_month', `${targetMonth}-01`)
        .order('budget_month', { ascending: false }).limit(12).abortSignal(signal)
    );
    const saved = found
      .map(r => ({ month: String(r.budget_month).slice(0, 7), amount: toNumber(r.target_amount) }))
      .filter(r => /^\d{4}-\d{2}$/.test(r.month) && r.month <= targetMonth && r.amount > 0)
      .sort((a, b) => b.month.localeCompare(a.month));
    return saved[0] ?? null;
  }, [uid, targetMonth]));

  // Only these columns are readable by households, so they are named explicitly.
  const rates = useLoad(`${providerId}|rates`, useCallback(async signal => ratesByMonth(await rows(
    supabase.from('electricity_rates')
      .select('provider_id,rate_month,rate,reference_consumption_kwh,source_url,source_verified')
      .eq('provider_id', providerId).order('rate_month', { ascending: true }).abortSignal(signal)
  ), providerId), [providerId]));

  const forecast = useLoad(`${providerId}|forecast`, useCallback(async signal => {
    const response = await fetch(
      `/api/forecast?provider_id=${encodeURIComponent(providerId)}&horizon=3`, { signal }
    );
    if (!response.ok) throw new Error(`Forecast request failed (${response.status})`);
    return response.json();
  }, [providerId]));

  return { bills, appliances, budget, rates, forecast };
}

// ---------------------------------------------------------------- small pieces

function Problem({ what, onRetry }) {
  return (
    <div className="wsi-problem" role="alert">
      <TriangleAlert size={18} aria-hidden="true"/>
      <span>{what} could not be loaded. Check your connection, then try again.</span>
      <button type="button" className="wwu-btn" onClick={onRetry}><RefreshCw size={16}/> Try again</button>
    </div>
  );
}

const Loading = ({ what }) => <p className="wwu-note" role="status">Loading {what}…</p>;

function Empty({ icon: Icon, text, label, onClick, children }) {
  return (
    <div className="wwu-empty">
      <Icon size={26} aria-hidden="true"/>
      <p>{text}</p>
      {label && <button type="button" className="wwu-btn" onClick={onClick}>{label}</button>}
      {children}
    </div>
  );
}

const Notice = ({ children }) => (
  <p className="wsi-notice"><Info size={17} aria-hidden="true"/><span>{children}</span></p>
);

const PILLS = {
  good: CircleCheck, warn: TriangleAlert, bad: CircleAlert, info: Info
};

function Pill({ kind, children }) {
  const Icon = PILLS[kind];
  return <span className={`wsi-pill ${kind}`}><Icon size={16} aria-hidden="true"/> {children}</span>;
}

const REASONS = {
  invalid: 'had a missing or invalid date, usage or amount',
  future: 'had a future date',
  period: `covered a period that isn’t about a month (${PERIOD_DAYS.min}–${PERIOD_DAYS.max} days)`,
  copy: 'was an identical copy of another bill in the same month'
};

function Excluded({ excluded }) {
  if (!excluded.length) return null;
  const counts = {};
  for (const e of excluded) if (e.reason !== 'ambiguous') counts[e.reason] = (counts[e.reason] || 0) + 1;
  const unclear = [...new Set(excluded.filter(e => e.reason === 'ambiguous').map(e => e.month))].sort();
  return (
    <details className="wwu-table">
      <summary>{excluded.length} saved {excluded.length === 1 ? 'bill was' : 'bills were'} left out of these comparisons</summary>
      <ul className="wsi-reasons">
        {Object.entries(counts).map(([reason, n]) => <li key={reason}>{n} {REASONS[reason]}.</li>)}
        {unclear.length > 0 && (
          <li>
            {unclear.map(m => monthLabel(m)).join(', ')}: more than one bill with different figures.
            Remove the wrong one in Scan bill to include {unclear.length === 1 ? 'this month' : 'these months'}.
          </li>
        )}
      </ul>
    </details>
  );
}

// ---------------------------------------------------------------- 1. anomaly detection

const STATUS = {
  highBill: ['bad', 'Unusually high bill'],
  highUsage: ['bad', 'Unusually high consumption'],
  notable: ['warn', 'Notable increase'],
  within: ['good', 'Within historical range'],
  steady: ['good', 'No notable increase'],
  insufficient: ['info', 'Insufficient historical data']
};

function explainAnomaly(a) {
  const { bill, usage } = a;
  const compared = (m, name) => {
    if (m.change === null) return `Your previous ${name} was zero, so a percentage change can’t be calculated.`;
    if (Math.abs(m.change) < 0.05) return `Your ${name} is the same as on your previous recorded bill.`;
    return `Your ${name} ${m.change > 0 ? 'increased' : 'decreased'} by ${percent(m.change)} compared with your previous recorded bill.`;
  };
  const lines = [compared(bill, 'electricity bill'), compared(usage, 'electricity consumption')];
  const limit = (m, name, show) => {
    if (m.result === 'high') return `The ${name} is above ${show(m.bounds.upper)}, the upper limit of your usual range.`;
    if (m.result === 'low') return `The ${name} is below your usual range.`;
    return null;
  };
  return [...lines, limit(bill, 'amount', money), limit(usage, 'consumption', kwh)].filter(Boolean).join(' ');
}

function methodText(m) {
  if (m.method === 'iqr') return 'Interquartile range (IQR)';
  return m.zeroSpread ? `${NOTABLE_INCREASE}% change rule (earlier values barely vary)` : `${NOTABLE_INCREASE}% change rule (limited history)`;
}

function TrendChart({ bills, anomaly }) {
  const [unit, setUnit] = useState('amount');
  const measure = unit === 'amount' ? anomaly.bill : anomaly.usage;
  const show = unit === 'amount' ? money : kwh;
  const data = bills.slice(-13);
  const flagged = ['high', 'notable'].includes(measure.result);
  const latestColor = flagged ? '#C2410C' : '#246BFD';
  const upper = measure.bounds?.upper ?? null;
  return (
    <div>
      <div className="wsi-chart-head">
        <h3>Your bill history</h3>
        <div className="wwu-segment" role="group" aria-label="Show history by">
          {[['amount', 'Bill'], ['kwh', 'Consumption']].map(([id, text]) => (
            <button key={id} type="button" aria-pressed={unit === id} onClick={() => setUnit(id)}>{text}</button>
          ))}
        </div>
      </div>
      <ul className="wwu-legend">
        <li><i style={{ background: '#9fb4d6' }}/> Earlier bills</li>
        <li><i style={{ background: latestColor }}/> Latest bill</li>
        {upper !== null && <li><i className="wsi-dash"/> Upper limit, {show(upper)}</li>}
      </ul>
      <div className="wwu-chart">
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={grid}/>
            <XAxis dataKey="month" tickLine={false} axisLine={axisLine} tick={tick} minTickGap={8} tickFormatter={shortMonth}/>
            <YAxis
              width={unit === 'amount' ? 62 : 44} tickLine={false} axisLine={false} tick={tick}
              domain={[0, 'auto']} tickFormatter={v => (unit === 'amount' ? pesos(v) : Math.round(v))}
            />
            <Tooltip
              cursor={{ fill: hoverFill }}
              content={<ChartTip render={b => (
                <><strong>{show(b[unit])}</strong><span>Bill of {dateLabel(b.date)}</span></>
              )}/>}
            />
            {upper !== null && <ReferenceLine y={upper} ifOverflow="extendDomain" stroke="#0B1939" strokeWidth={2} strokeDasharray="6 5"/>}
            <Bar dataKey={unit} radius={[4, 4, 0, 0]} maxBarSize={34}>
              {data.map((b, i) => <Cell key={b.month} fill={i === data.length - 1 ? latestColor : '#9fb4d6'}/>)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <DataTable
        columns={['Bill date', 'Bill', 'Consumption']}
        rows={[...data].reverse().map(b => [dateLabel(b.date), money(b.amount), kwh(b.kwh)])}
      />
    </div>
  );
}

function AnomalySection({ source, prepared, anomaly, go }) {
  let body;
  if (source.loading) body = <Loading what="your bills"/>;
  else if (source.error) body = <Problem what="Your bills" onRetry={source.retry}/>;
  else if (!anomaly.bill) {
    body = (
      <>
        <Pill kind="info">{STATUS.insufficient[1]}</Pill>
        <Empty
          icon={ReceiptText} label="Open Scan bill" onClick={() => go('Scan bill')}
          text={anomaly.latest
            ? `You have one usable bill (${monthLabel(anomaly.latest.month)}). Add at least one more from a different month to compare them.`
            : 'Add at least two monthly bills to see whether your latest one is unusual.'}
        />
        <Excluded excluded={prepared.excluded}/>
      </>
    );
  } else {
    const { bill, usage, latest, previous, gapMonths } = anomaly;
    const sameMethod = methodText(bill) === methodText(usage);
    body = (
      <>
        <div className="wsi-verdict">
          <div className="wsi-pills">
            {anomaly.statuses.map(s => <Pill key={s} kind={STATUS[s][0]}>{STATUS[s][1]}</Pill>)}
          </div>
          <p>{explainAnomaly(anomaly)}</p>
        </div>
        <div className="wwu-grid even">
          <div>
            <table className="wsi-table">
              <thead><tr><th scope="col"><span className="wsi-sr">Figure</span></th><th scope="col">Bill</th><th scope="col">Consumption</th></tr></thead>
              <tbody>
                <tr><th scope="row">Latest, {monthLabel(latest.month, 'short')}</th><td>{money(latest.amount)}</td><td>{kwh(latest.kwh)}</td></tr>
                <tr><th scope="row">Previous, {monthLabel(previous.month, 'short')}</th><td>{money(previous.amount)}</td><td>{kwh(previous.kwh)}</td></tr>
                <tr><th scope="row">Change</th>
                  <td className={tone(bill.change)}>{changeText(bill.change)}</td>
                  <td className={tone(usage.change)}>{changeText(usage.change)}</td></tr>
                <tr><th scope="row">Average of earlier bills</th><td>{money(bill.average)}</td><td>{kwh(usage.average)}</td></tr>
                {(bill.bounds || usage.bounds) && (
                  <tr><th scope="row">Upper limit</th>
                    <td>{bill.bounds ? money(bill.bounds.upper) : '—'}</td>
                    <td>{usage.bounds ? kwh(usage.bounds.upper) : '—'}</td></tr>
                )}
                <tr><th scope="row">Earlier bills compared</th><td>{bill.count}</td><td>{usage.count}</td></tr>
                <tr><th scope="row">Method</th>
                  {sameMethod ? <td colSpan={2}>{methodText(bill)}</td> : <><td>{methodText(bill)}</td><td>{methodText(usage)}</td></>}</tr>
              </tbody>
            </table>
            {gapMonths > 1 && <Notice>Your two most recent usable bills are {gapMonths} months apart, so part of the change may be seasonal.</Notice>}
            {prepared.usesInvoiceMonths && <Notice>Some bills have no billing period saved, so they are compared by invoice month.</Notice>}
          </div>
          <TrendChart bills={prepared.bills} anomaly={anomaly}/>
        </div>
        <details className="wwu-table">
          <summary>How this is worked out</summary>
          <p className="wwu-note wsi-how">
            With at least {MIN_REFERENCE} earlier monthly bills, WattWise uses the interquartile range: the upper limit is
            Q3 + 1.5 × (Q3 − Q1), and your latest bill is not part of that range. With fewer, it uses a simple rule that
            points out increases of {NOTABLE_INCREASE}% or more; that rule is not a statistical finding. Neither one can tell
            you the cause, such as a faulty appliance or a billing mistake.
          </p>
        </details>
        <Excluded excluded={prepared.excluded}/>
      </>
    );
  }
  return (
    <Card title="Bill anomaly detection" note="Is your latest bill out of line with your own history?">{body}</Card>
  );
}

// ---------------------------------------------------------------- 2. bill breakdown

function SignedBars({ parts, total }) {
  const max = Math.max(...parts.map(p => Math.abs(p.value)), Math.abs(total.value)) || 1;
  const bar = (p, className = '') => (
    <li key={p.label} className={className}>
      <div className="wwu-row">
        <span>{p.label}</span>
        <strong className={tone(p.value)}>{signed(p.value)}</strong>
      </div>
      <div className="wsi-signed" aria-hidden="true">
        <i className={tone(p.value)} style={{ '--size': `${50 * Math.abs(p.value) / max}%` }}/>
      </div>
      {p.note && <p className="wwu-note">{p.note}</p>}
    </li>
  );
  return (
    <div>
      <div className="wsi-axis" aria-hidden="true"><span>Lowered your bill</span><span>Raised your bill</span></div>
      <ul className="wsi-contrib">{parts.map(p => bar(p))}{bar(total, 'total')}</ul>
    </div>
  );
}

function BreakdownSection({ source, ratesSource, prepared, utility, go }) {
  const { bills } = prepared;
  const [choice, setChoice] = useState('');
  const rates = ratesSource.data || {};
  // Each bill with the one before it, newest first.
  const pairs = bills.slice(1).map((current, i) => ({ previous: bills[i], current })).reverse();
  const pair = pairs.find(p => p.current.month === choice) || pairs[0];
  const label = p => `${monthLabel(p.previous.month, 'short')} to ${monthLabel(p.current.month, 'short')}`;

  let body;
  if (source.loading) body = <Loading what="your bills"/>;
  else if (source.error) body = <Problem what="Your bills" onRetry={source.retry}/>;
  else if (!pair) {
    body = (
      <Empty
        icon={ReceiptText} label="Open Scan bill" onClick={() => go('Scan bill')}
        text="Two monthly bills are needed to see what changed between them."
      />
    );
  } else if (ratesSource.loading) body = <Loading what="published rates"/>;
  else if (ratesSource.error) body = <Problem what="Published electricity rates" onRetry={ratesSource.retry}/>;
  else {
    const { previous, current } = pair;
    const r1 = rates[previous.month];
    const r2 = rates[current.month];
    const b = decomposeBill(previous, current, r1?.rate, r2?.rate);
    const missing = [!r1 && previous.month, !r2 && current.month].filter(Boolean);
    const alternative = !b && pairs.find(p => rates[p.previous.month] && rates[p.current.month]);
    const gap = monthsBetween(previous.month, current.month);
    const reference = r2?.referenceKwh ?? r1?.referenceKwh;
    const period = bill => (bill.period ? `${dateLabel(bill.period.start)} to ${dateLabel(bill.period.end)}` : 'Not saved');
    const cell = r => (r ? `${money(r.rate)}/kWh` : 'No published rate');

    body = (
      <>
        {b ? (
          <p className="wsi-lead">{explainBreakdown(b, money)}</p>
        ) : (
          <div className="wsi-problem" role="status">
            <Info size={18} aria-hidden="true"/>
            <span>
              There is no published {utility} rate for {missing.map(m => monthLabel(m)).join(' or ')} yet, so this
              change can’t be split. WattWise doesn’t fill the gap with a forecast.
            </span>
            {alternative && (
              <button type="button" className="wwu-btn" onClick={() => setChoice(alternative.current.month)}>
                Show {label(alternative)}
              </button>
            )}
          </div>
        )}
        <div className={b ? 'wwu-grid even' : ''}>
          <table className="wsi-table">
            <thead><tr><th scope="col"><span className="wsi-sr">Figure</span></th><th scope="col">{monthLabel(previous.month, 'short')}</th><th scope="col">{monthLabel(current.month, 'short')}</th></tr></thead>
            <tbody>
              <tr><th scope="row">Billing period</th><td>{period(previous)}</td><td>{period(current)}</td></tr>
              <tr><th scope="row">Consumption</th><td>{kwh(previous.kwh)}</td><td>{kwh(current.kwh)}</td></tr>
              <tr><th scope="row">Published rate</th><td>{cell(r1)}</td><td>{cell(r2)}</td></tr>
              {b && <tr><th scope="row">Estimated cost</th><td>{money(b.previousCost)}</td><td>{money(b.currentCost)}</td></tr>}
              <tr><th scope="row">Actual bill</th><td>{money(previous.amount)}</td><td>{money(current.amount)}</td></tr>
            </tbody>
          </table>
          {b && (
            <SignedBars
              parts={[
                { label: 'Change in consumption', value: b.consumptionEffect },
                { label: 'Change in electricity rate', value: b.rateEffect },
                {
                  label: 'Not explained by these two', value: b.unexplained,
                  note: b.unexplained !== 0
                    ? 'May reflect other charges, discounts, adjustments, or a household rate that differs from the published one.'
                    : undefined
                }
              ]}
              total={{
                label: 'Actual bill change', value: b.actualChange,
                note: `Estimated change from consumption and rate: ${signed(b.estimatedChange)}`
              }}
            />
          )}
        </div>
        <Notice>
          Rates are matched to each bill’s invoice month, because the exact tariff period isn’t recorded.
          {b && (r1.verified && r2.verified
            ? ' The source of both rates has been verified.'
            : ' The source of these rates has not been fully verified yet.')}
          {reference && [previous.kwh, current.kwh].some(v => v !== reference) &&
            ` The published rate is for a ${kwh(reference)} household, so treat this as an estimate.`}
          {gap > 1 && ` These two bills are ${gap} months apart.`}
        </Notice>
      </>
    );
  }
  return (
    <Card
      title="Bill increase breakdown"
      note="How much of the change came from consumption, and how much from the rate?"
      action={pairs.length > 1 && !ratesSource.loading && !ratesSource.error && (
        <select className="wsi-pick" aria-label="Bills to compare" value={pair.current.month} onChange={e => setChoice(e.target.value)}>
          {pairs.slice(0, 12).map(p => <option key={p.current.month} value={p.current.month}>{label(p)}</option>)}
        </select>
      )}
    >{body}</Card>
  );
}

// ---------------------------------------------------------------- 3. budget early warning

const LEVEL = {
  under: ['good', 'Within budget'],
  near: ['warn', 'Approaching budget limit'],
  over: ['bad', 'Projected over budget']
};

const CUTS = [[0.1, '10%'], [0.25, '25%'], [0.5, '50%']];

const ALLOWANCES = [0, 5, 10, 15, 20];
const TOLERANCES = [0, 5, 10];
const BUDGET_ACTION = {
  increase: ['bad', c => `Increase budget by ${money(c)}`],
  decrease: ['good', c => `Decrease budget by ${money(c)}`],
  maintain: ['info', () => 'Maintain budget']
};
const USE_ACTION = { decrease: ['good', 'Decrease use'], maintain: ['info', 'Maintain use'], increase: ['bad', 'Increase use'] };
const hoursText = h => `${Number(Number(h).toFixed(2))} ${Number(h) === 1 ? 'hour' : 'hours'}`;

function Segment({ id, label, options, value, onChange, format }) {
  return (
    <div className="wsi-cut">
      <span id={id}>{label}</span>
      <div className="wwu-segment" role="group" aria-labelledby={id}>
        {options.map(([v, text]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{format ? format(text) : text}</button>
        ))}
      </div>
    </div>
  );
}

const Method = ({ children }) => <span className="wsi-method">{children}</span>;

/**
 * Next bill plan: the budget recommendation and one recommendation per saved
 * appliance, from POST /api/budget/recommend. Rules and arithmetic only.
 */
function NextBillPlan({ source, projection, budgetMonth, consumption, rate, month, go }) {
  const [maxCut, setMaxCut] = useState(DEFAULT_MAX_CUT);
  const [allowance, setAllowance] = useState(10);
  const [tolerance, setTolerance] = useState(5);
  const items = source.data;
  const { appliances, skipped } = useMemo(() => optimizerAppliances(items, month, maxCut), [items, month, maxCut]);
  const flexible = appliances.filter(a => !a.is_essential);
  const request = source.loading || source.error ? null : JSON.stringify({
    current_budget: projection.budget,
    predicted_consumption_kwh: consumption,
    rate,
    allowance_percent: allowance,
    tolerance_percent: tolerance,
    appliances
  });

  // Calculates only; nothing is saved.
  const report = useLoad(request, useCallback(async signal => {
    const response = await fetch('/api/budget/recommend', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: request, signal
    });
    if (!response.ok) throw new Error(`Recommendation request failed (${response.status})`);
    return response.json();
  }, [request]));

  if (source.loading) return <div className="wsi-recs"><Loading what="your appliances"/></div>;
  if (source.error) return <div className="wsi-recs"><Problem what="Your appliances" onRetry={source.retry}/></div>;
  if (report.loading && !report.data) return <div className="wsi-recs"><Loading what="your next bill plan"/></div>;
  if (report.error) return <div className="wsi-recs"><Problem what="Your next bill plan" onRetry={report.retry}/></div>;
  const r = report.data;
  if (!r) return null;
  const b = r.budget;
  const t = r.totals;
  const [budgetTone, budgetLabel] = BUDGET_ACTION[b.action];
  const decreases = r.appliances.filter(a => a.action === 'decrease');

  return (
    <div className="wsi-recs wsi-plan">
      <div className="wsi-chart-head">
        <h3>Next bill plan</h3>
        <Method>Recommendations follow written rules, not machine learning</Method>
      </div>

      <section aria-labelledby="wsi-plan-budget">
        <div className="wsi-chart-head">
          <h4 id="wsi-plan-budget">Smart budget recommendation</h4>
          <div className="wsi-plan-controls">
            <Segment id="wsi-allow" label="Safety allowance" options={ALLOWANCES.map(v => [v, `${v}%`])} value={allowance} onChange={setAllowance}/>
            <Segment id="wsi-tol" label="Tolerance" options={TOLERANCES.map(v => [v, `${v}%`])} value={tolerance} onChange={setTolerance}/>
          </div>
        </div>
        <div className="wsi-plan-budget">
          <div>
            <span>Current budget</span><strong>{money(b.current_budget)}</strong>
            <small>{budgetMonth === month ? `Saved for ${monthLabel(month)}` : `Your ${monthLabel(budgetMonth)} budget`} ·{' '}
              <button type="button" className="wwu-link" onClick={() => go('Budget')}>Change on Budget page</button></small>
          </div>
          <div><span>Predicted bill</span><strong className={r.predicted_bill > b.current_budget ? 'bad' : ''}>{money(r.predicted_bill)}</strong></div>
          <div><span>Recommended budget</span><strong>{money(b.recommended_budget)}</strong></div>
        </div>
        <Pill kind={budgetTone}>{budgetLabel(b.change)}</Pill>
        <p className="wsi-plan-reason">{b.reason}</p>
        <p className="wwu-note">
          Recommended budget = predicted bill × (1 + {b.allowance_percent}% safety allowance) = {money(b.recommended_budget)}.
          A budget from {money(b.recommended_budget)} up to {money(b.tolerance_limit)} ({b.tolerance_percent}% tolerance) is kept;
          below it, increase; above it, decrease. This is about the money you set aside for electricity, not how much you use.
        </p>
      </section>

      <section aria-labelledby="wsi-plan-use">
        <div className="wsi-chart-head">
          <h4 id="wsi-plan-use">Appliance recommendations</h4>
          {flexible.length > 0 && r.appliance_status === 'ok' && (
            <Segment id="wsi-cut" label="Largest cut per appliance" options={CUTS} value={maxCut} onChange={setMaxCut}/>
          )}
        </div>
        {r.appliance_status === 'no_appliances' ? (
          <Empty icon={PlugZap} text="Save your appliances to see how each one affects your next bill. No suggestions are made without them." label="Add appliances" onClick={() => go('Appliances')}/>
        ) : (
          <>
            {r.appliance_status === 'inconsistent' && (
              <p className="wwu-callout bad" role="alert">
                {r.inventory_warning} Savings aren’t shown until this is fixed.{' '}
                <button type="button" className="wwu-link" onClick={() => go('Appliances')}>Review my appliances</button>
              </p>
            )}
            <ul className="wsi-plan-list">
              {r.appliances.map(a => {
                const [kind, label] = USE_ACTION[a.action];
                return (
                  <li key={a.index}>
                    <div className="wsi-plan-row">
                      <span className="wsi-plan-name">
                        {a.name}{a.quantity > 1 ? ` × ${a.quantity}` : ''}
                        <em>{hoursText(a.hours_per_day)} a day · {kwh(a.monthly_kwh)} · {money(a.monthly_cost)} a month</em>
                      </span>
                      <Pill kind={kind}>{label}</Pill>
                    </div>
                    {a.action === 'decrease' && (
                      <p className="wsi-plan-change good">
                        {hoursText(a.change_hours_per_day)} less a day · {kwh(-a.kwh_change)} less · save about {money(-a.cost_change)}
                      </p>
                    )}
                    <p className="wsi-plan-why">{a.reason}</p>
                  </li>
                );
              })}
            </ul>
            <p className="wwu-note">{r.increase_note}</p>
          </>
        )}
      </section>

      <section aria-labelledby="wsi-plan-sum">
        <h4 id="wsi-plan-sum">Next-bill summary</h4>
        {t.optimized_bill === null ? (
          <p className="wwu-note">Savings can’t be estimated yet. The budget recommendation above still applies.</p>
        ) : (
          <>
            <dl className="wwu-pair three">
              <div><dt>Predicted bill</dt><dd>{money(r.predicted_bill)}</dd></div>
              <div><dt>Potential savings</dt><dd className={t.potential_savings > 0 ? 'good' : ''}>{money(t.potential_savings)}</dd></div>
              <div><dt>Additional cost</dt><dd className={t.additional_cost > 0 ? 'bad' : ''}>{money(t.additional_cost)}</dd></div>
              <div><dt>Consumption after changes</dt><dd>{kwh(t.optimized_consumption_kwh)}</dd></div>
              <div><dt>Bill after changes</dt><dd>{money(t.optimized_bill)}</dd></div>
              <div>
                <dt>{t.budget_gap >= 0 ? 'Below your budget by' : 'Above your budget by'}</dt>
                <dd className={t.budget_gap >= 0 ? 'good' : 'bad'}>{money(Math.abs(t.budget_gap))}</dd>
              </div>
            </dl>
            <p className={`wwu-callout ${t.meets_budget ? 'good' : 'bad'}`}>
              {r.predicted_bill <= b.current_budget
                ? `Your current budget already covers the predicted bill, so you can keep using your appliances as usual.${
                  b.action === 'decrease' ? ` You could also set aside ${money(b.change)} less.`
                    : b.action === 'increase' ? ` To keep a ${b.allowance_percent}% safety allowance, set aside ${money(b.change)} more.` : ''}`
                : t.meets_budget
                  ? `Using ${decreases.length === 1 ? 'the appliance' : 'the appliances'} above a little less could keep the bill within your current budget, so it wouldn’t need to change. Or keep your usage and raise the budget to ${money(b.recommended_budget)}.`
                  : `The suggested cuts leave the bill ${money(-t.budget_gap)} over your current budget. Raise the budget to ${money(b.recommended_budget)}, or allow bigger cuts.`}
            </p>
          </>
        )}
        <p className="wwu-note">
          How this is worked out: the rate is WattWise’s rate forecast; the bill is your expected consumption × that rate;
          the budget and appliance suggestions follow the rules above. Appliances you haven’t saved are assumed to stay the same.
          Savings are potential, not guaranteed, and your saved appliances aren’t changed.
          {flexible.length > 0 && r.appliance_status === 'ok' && ` At this cut limit, your non-essential appliances could save at most ${money(largestSaving(flexible, rate))}.`}
          {skipped > 0 && ` ${skipped} ${skipped === 1 ? 'appliance was' : 'appliances were'} left out because of missing or invalid details.`}
        </p>
      </section>
    </div>
  );
}

function forecastMessage(forecast, month, utility) {
  if (forecast.status === 'outdated') {
    return `The published rate data for ${utility} only supports forecasts up to ${monthLabel(forecast.last)}, so there is no forecast for ${monthLabel(month)}.`;
  }
  return `There is no rate forecast for ${monthLabel(month)} from ${utility}.`;
}

function BudgetSection({ data, projection, plan, month, utility, go }) {
  const { bills, forecast, budget, appliances } = data;
  const { expected, usage, setUsage, whatIf, setWhatIf, picked, rate } = plan;
  const response = forecast.data;
  const latestRate = toNumber(response?.latest_rate);

  const inputs = (
    <>
      {bills.error && <Problem what="Your bills" onRetry={bills.retry}/>}
      {bills.loading ? <Loading what="your bills"/> : !expected && (
        <label>Expected consumption (kWh a month)
          <input
            type="number" min="0" step="any" inputMode="decimal" placeholder="e.g. 160"
            value={usage} onChange={e => setUsage(e.target.value)}
          />
          <span className="wwu-note">You have no usable bills yet, so enter your own estimate. It isn’t saved.</span>
        </label>
      )}
      {budget.error && <Problem what="Your budget" onRetry={budget.retry}/>}
      {budget.loading ? <Loading what="your budget"/> : !budget.error && budget.data === null && (
        <div className="wsi-missing" role="status">
          <p>
            You haven’t saved a monthly budget yet. Set one on the Budget page and it will be used here automatically.
          </p>
          <button type="button" className="wwu-btn" onClick={() => go('Budget')}><Wallet size={16} aria-hidden="true"/> Set a budget</button>
        </div>
      )}
    </>
  );

  const rateState = forecast.loading ? <Loading what="the rate forecast"/>
    : forecast.error ? <Problem what="The rate forecast" onRetry={forecast.retry}/>
      : picked.status !== 'ok' && (
        <div className="wsi-problem" role="status">
          <TriangleAlert size={18} aria-hidden="true"/>
          <span>{forecastMessage(picked, month, utility)}</span>
          {latestRate > 0 && (
            <button type="button" className="wwu-btn" aria-pressed={whatIf} onClick={() => setWhatIf(v => !v)}>
              {whatIf ? 'Hide latest-rate scenario' : 'Try the latest recorded rate instead'}
            </button>
          )}
        </div>
      );

  const scenario = picked.status !== 'ok' && whatIf;
  const over = projection?.level === 'over';

  return (
    <Card
      title="Predictive budget early warning"
      note={`What ${monthLabel(month)} could cost, before the bill arrives`}
      action={<button type="button" className="wwu-btn" onClick={() => go('Budget')}>Open Budget</button>}
    >
      <div className="wsi-inputs">{inputs}{rateState}</div>

      {projection && (
        <>
          {scenario && (
            <Notice>
              Scenario only: this uses the latest recorded rate ({monthLabel(response.dataset_end)}). It is not a forecast
              for {monthLabel(month)}.
            </Notice>
          )}
          <div className="wwu-grid even wsi-budget">
            <div className="wsi-projection">
              <span>{scenario ? 'Cost at the latest recorded rate' : 'Projected electricity cost'}</span>
              <strong>{money(projection.cost)}</strong>
              {projection.level ? (
                <>
                  <Pill kind={LEVEL[projection.level][0]}>{LEVEL[projection.level][1]}</Pill>
                  <BillMeter amount={projection.cost} target={projection.budget} level={projection.level} label="Projected cost against your budget"/>
                  <p>
                    {over
                      ? `Based on your recent consumption and the ${scenario ? 'latest recorded' : 'forecasted'} electricity rate, your estimated electricity expense may exceed your monthly budget by ${money(projection.excess)}.`
                      : projection.difference === 0
                        ? 'Your estimated electricity expense is right at your monthly budget.'
                        : `Your estimated electricity expense leaves ${money(projection.difference)} of your monthly budget.`}
                  </p>
                </>
              ) : <p>Set a budget on the Budget page to see whether this fits.</p>}
            </div>
            <dl className="wsi-facts">
              <div><dt>Month</dt><dd>{monthLabel(month)}</dd></div>
              <div>
                <dt>Expected consumption</dt>
                <dd>{kwh(plan.consumption)}<small>{expected
                  ? `Average of ${expected.months.map(m => monthLabel(m, 'short')).join(', ')}` : 'Your own estimate'}</small></dd>
              </div>
              <div>
                <dt>{scenario ? 'Latest recorded rate' : 'Forecasted rate'}</dt>
                <dd>{money(rate)}/kWh<small>{scenario ? 'Not a forecast' : response.model}</small></dd>
              </div>
              {projection.level && (
                <>
                  <div><dt>Monthly budget</dt><dd>{money(projection.budget)}<small>{budget.data.month === month
                    ? `Saved for ${monthLabel(month)} on the Budget page` : `Your ${monthLabel(budget.data.month)} budget from the Budget page`}</small></dd></div>
                  <div><dt>Budget used</dt><dd>{percent(projection.utilization)}</dd></div>
                  <div><dt>{over ? 'Projected excess' : 'Remaining'}</dt><dd className={over ? 'bad' : 'good'}>{money(over ? projection.excess : projection.difference)}</dd></div>
                  <div><dt>Reduction needed</dt><dd>{over ? kwh(projection.reductionKwh) : 'None'}</dd></div>
                </>
              )}
            </dl>
          </div>
          {expected?.limited && (
            <Notice>Limited history: this average uses only {expected.months.length} of the {AVERAGE_MONTHS} monthly bills it normally needs.</Notice>
          )}
          {expected && monthsBetween(expected.months.at(-1), month) > 3 && (
            <Notice>Your latest usable bill is from {monthLabel(expected.months.at(-1))}. Add newer bills for a better estimate.</Notice>
          )}
          {!scenario && (
            <Notice>
              {response.uses_ml
                ? 'The rate comes from WattWise’s machine-learning forecast.'
                : 'The rate carries forward the latest recorded rate, the forecasting method currently selected for this provider.'}
              {' '}Rate data runs to {monthLabel(response.dataset_end)}
              {picked.horizon > 1 && `, so this looks ${picked.horizon} months ahead, which has not been tested independently`}.
              {' '}This is a projection, not your actual bill; taxes and other charges may differ.
            </Notice>
          )}
          {projection.budget > 0 && plan.consumption > 0 && (
            <NextBillPlan
              source={appliances} projection={projection} budgetMonth={budget.data?.month} consumption={plan.consumption}
              rate={rate} month={month} go={go}
            />
          )}
        </>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- page

export default function SmartInsights({ session, profile, go }) {
  const uid = session.user.id;
  const providerId = profile.provider_id;
  const utility = SUPPORTED_PROVIDERS[providerId] || providerId;
  const [today] = useState(() => manilaToday());
  const month = nextMonth(today);
  const data = useHousehold(uid, providerId, month);

  const prepared = useMemo(() => prepareBills(data.bills.data, { today }), [data.bills.data, today]);
  const anomaly = useMemo(() => detectAnomaly(prepared.bills), [prepared]);

  // Temporary planning value. Never saved.
  const [usage, setUsage] = useState('');
  const [whatIf, setWhatIf] = useState(false);

  const expected = expectedConsumption(prepared.bills);
  const consumption = data.bills.loading ? null : expected ? expected.kwh : toNumber(usage);
  const picked = forecastFor(data.forecast.data, month);
  const rate = picked.status === 'ok' ? picked.rate : whatIf ? toNumber(data.forecast.data?.latest_rate) : null;
  const projection = data.budget.loading ? null
    : projectBudget({ consumption, rate, budget: data.budget.data?.amount ?? null });
  const scenario = picked.status !== 'ok' && whatIf;

  const { latest, usage: used } = anomaly;
  const billsPending = data.bills.loading ? 'Loading…' : data.bills.error ? 'Unavailable' : null;
  const level = projection?.level;

  return (
    <div className="wwu wsi" key={`${uid}|${providerId}`}>
      <section className="wwu-stats wsi-summary" aria-label="Summary">
        <div>
          <span><ReceiptText size={18} aria-hidden="true"/> Latest electricity bill</span>
          <strong>{billsPending ?? (latest ? money(latest.amount) : '—')}</strong>
          <p className="wwu-change">{latest ? dateLabel(latest.date) : !billsPending && 'No usable bill yet'}</p>
        </div>
        <div>
          <span><PlugZap size={18} aria-hidden="true"/> Consumption change</span>
          <strong className={tone(used?.change)}>{billsPending ?? (used ? changeText(used.change) : '—')}</strong>
          <p className="wwu-change">{used ? `From ${kwh(used.previous)} to ${kwh(used.current)}` : !billsPending && 'Needs two monthly bills'}</p>
        </div>
        <div>
          <span><CalendarClock size={18} aria-hidden="true"/> {monthLabel(month)} projection</span>
          <strong>{projection ? money(projection.cost) : data.forecast.loading ? 'Loading…' : '—'}</strong>
          <p className="wwu-change">
            {projection ? (scenario ? 'At the latest recorded rate' : 'At the forecasted rate')
              : data.forecast.loading ? '' : rate === null ? 'No forecast for this month' : 'Needs your consumption'}
          </p>
        </div>
        <div>
          <span><Wallet size={18} aria-hidden="true"/> Budget warning</span>
          <strong className={`wsi-level ${level || ''}`}>{level ? LEVEL[level][1] : '—'}</strong>
          <p className="wwu-change">
            {level ? `${percent(projection.utilization)} of ${money(projection.budget)}`
              : data.budget.loading ? '' : data.budget.data === null ? 'No saved budget' : 'Needs a projection'}
          </p>
        </div>
      </section>

      <AnomalySection source={data.bills} prepared={prepared} anomaly={anomaly} go={go}/>
      <BreakdownSection source={data.bills} ratesSource={data.rates} prepared={prepared} utility={utility} go={go}/>
      <BudgetSection
        data={data} projection={projection} month={month} utility={utility} go={go}
        plan={{ expected, consumption, usage, setUsage, whatIf, setWhatIf, picked, rate }}
      />
      <p className="wwu-note">
        Figures are calculated from your saved records in {utility} each time you open this page
        ({monthLabel(month)} has {daysInMonth(month)} days). Nothing here changes your records.
      </p>
    </div>
  );
}
