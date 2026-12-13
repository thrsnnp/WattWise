import { useEffect, useState } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid
} from 'recharts';
import {
  ReceiptText, PlugZap, Gauge, ArrowUp, ArrowDown, Check, ScanLine, Wallet, Plug
} from 'lucide-react';
import { supabase } from './lib/supabase';
import { money, pesos, kwh, monthLabel, dateLabel, currentMonth, billRate } from './lib/format';
import { budgetLevel } from './lib/budgetStatus';
import { savedMonthlyKwh } from './lib/applianceMath';
import { SUPPORTED_PROVIDERS } from './lib/providers';
import { tick, axisLine, grid, hoverFill, shortMonth } from './lib/dashboardCharts';
import { Card, StatusPill, BillMeter, ChartTip, DataTable } from './lib/UserUI';

const TOP_APPLIANCES = 5;

function Change({ now, before, format }) {
  const diff = now - before;
  if (Math.abs(diff) < 0.005) return <p className="wwu-change">Same as your previous bill</p>;
  const Icon = diff > 0 ? ArrowUp : ArrowDown;
  return (
    <p className={`wwu-change ${diff > 0 ? 'up' : 'down'}`}>
      <Icon size={15} aria-hidden="true"/>
      {format(Math.abs(diff))} {diff > 0 ? 'more' : 'less'} than your previous bill
    </p>
  );
}

// Shown until the three things the dashboard needs are in place.
function GettingStarted({ bills, budget, appliances, go }) {
  const steps = [
    [ScanLine, 'Add your latest bill', 'Scan it or type it in.', bills.length > 0, 'Scan bill'],
    [Wallet, 'Set a monthly budget', 'See whether your bill stays within it.', budget !== null, 'Budget'],
    [Plug, 'List your appliances', 'Find out what uses the most electricity.', appliances.length > 0, 'Appliances']
  ];
  const left = steps.filter(s => !s[3]).length;
  if (!left) return null;
  return (
    <Card title="Finish setting up" note={`${left} ${left === 1 ? 'step' : 'steps'} left to get the full picture.`}>
      <ul className="wwu-steps">
        {steps.map(([Icon, title, text, done, page]) => (
          <li key={page} className={done ? 'done' : ''}>
            <span className="wwu-step-icon">{done ? <Check size={18}/> : <Icon size={18}/>}</span>
            <div><strong>{title}</strong><p>{done ? 'Done' : text}</p></div>
            {!done && (
              <button type="button" className="wwu-btn" aria-label={title} onClick={() => go(page)}>Start</button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function BudgetVerdict({ bill, budget, rate, go }) {
  const amount = Number(bill.bill_amount);
  const gap = amount - budget;
  const level = budgetLevel(amount, budget);
  return (
    <div className="wwu-hero-budget">
      <div className="wwu-row">
        <strong>{gap > 0 ? `${money(gap)} over` : gap < 0 ? `${money(-gap)} to spare` : 'Right on budget'}</strong>
        <StatusPill level={level}/>
      </div>
      <BillMeter
        amount={amount} target={budget} level={level}
        label="Latest bill against this month's budget"
      />
      <p>
        {gap > 0 && rate
          ? `Using about ${kwh(gap / rate)} less in a month would bring this bill within budget.`
          : `Your latest bill compared with your ${monthLabel(currentMonth())} budget.`}
      </p>
      <button type="button" className="wwu-btn" onClick={() => go('Budget')}>
        {gap > 0 ? 'Find ways to save' : 'Review my budget'}
      </button>
    </div>
  );
}

function History({ bills, go }) {
  const [unit, setUnit] = useState('kWh');
  const rows = bills.slice(0, 12).reverse().map(b => ({
    date: b.billing_date,
    kWh: Number(b.consumption_kwh),
    cost: Number(b.bill_amount)
  }));
  const average = rows.reduce((s, r) => s + r[unit], 0) / (rows.length || 1);
  const show = v => (unit === 'kWh' ? kwh(v) : money(v));

  return (
    <Card
      title="Your bills over time"
      note={rows.length > 1 ? `Average: ${show(average)} per bill` : undefined}
      action={rows.length > 1 && (
        <div className="wwu-segment" role="group" aria-label="Show bills by">
          {[['kWh', 'Usage'], ['cost', 'Cost']].map(([id, text]) => (
            <button key={id} type="button" aria-pressed={unit === id} onClick={() => setUnit(id)}>{text}</button>
          ))}
        </div>
      )}
    >
      {rows.length < 2 ? (
        <div className="wwu-empty">
          <ReceiptText size={26}/>
          <p>You have one bill so far. Add another to see how your usage changes.</p>
          <button type="button" className="wwu-btn" onClick={() => go('Scan bill')}>Add a bill</button>
        </div>
      ) : (
        <>
          <div className="wwu-chart">
            <ResponsiveContainer width="100%" height={270}>
              <BarChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={grid}/>
                <XAxis
                  dataKey="date" tickLine={false} axisLine={axisLine} tick={tick}
                  minTickGap={8} tickFormatter={shortMonth}
                />
                <YAxis
                  width={unit === 'kWh' ? 44 : 62} tickLine={false} axisLine={false} tick={tick}
                  tickFormatter={v => (unit === 'kWh' ? v : pesos(v))}
                />
                <Tooltip
                  cursor={{ fill: hoverFill }}
                  content={<ChartTip render={r => (
                    <><strong>{show(r[unit])}</strong><span>Bill of {dateLabel(r.date)}</span></>
                  )}/>}
                />
                <Bar dataKey={unit} fill="#246BFD" radius={[4, 4, 0, 0]} maxBarSize={34}/>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <DataTable
            columns={['Bill date', 'Usage', 'Cost']}
            rows={[...rows].reverse().map(r => [dateLabel(r.date), kwh(r.kWh), money(r.cost)])}
          />
        </>
      )}
    </Card>
  );
}

function ApplianceUse({ appliances, go }) {
  const usage = appliances
    .map(a => ({ key: a.id, name: a.name, quantity: Number(a.quantity), kwh: savedMonthlyKwh(a) }))
    .sort((a, b) => b.kwh - a.kwh);
  const total = usage.reduce((s, a) => s + a.kwh, 0);
  const rows = usage.slice(0, TOP_APPLIANCES);
  const rest = usage.slice(TOP_APPLIANCES);
  if (rest.length) {
    rows.push({
      key: 'rest', name: `${rest.length} other ${rest.length === 1 ? 'appliance' : 'appliances'}`,
      quantity: 1, kwh: rest.reduce((s, a) => s + a.kwh, 0)
    });
  }
  // Bars show each appliance's share of the total.
  const share = r => (total ? 100 * r.kwh / total : 0);
  return (
    <Card
      title="What uses the most"
      note={`About ${kwh(total)} a month from your saved appliances`}
      action={<button type="button" className="wwu-link" onClick={() => go('Appliances')}>Manage</button>}
    >
      <ul className="wwu-bars">
        {rows.map(r => (
          <li key={r.key}>
            <div className="wwu-row">
              <span>{r.name}{r.quantity > 1 && ` ×${r.quantity}`}</span>
              <span><strong>{kwh(r.kwh)}</strong> {Math.round(share(r))}%</span>
            </div>
            <div className="wwu-bar" aria-hidden="true">
              <i style={{ width: `${share(r)}%` }} className={r.key === 'rest' ? 'rest' : ''}/>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function RateOutlook({ forecast, providerId, go }) {
  const f = forecast && forecast.provider_id === providerId ? forecast : null;
  const next = f?.forecasts?.[0];
  const basis = !f ? '' : f.forecast_status === 'insufficient'
    ? 'There isn’t enough rate history for your provider to test a model, so this repeats its latest recorded rate.'
    : f.uses_ml
      ? 'This is a machine-learning estimate of the monthly rate change.'
      : 'This repeats the latest recorded rate, which has been more accurate than the machine-learning model for your provider.';
  return (
    <Card
      title="Rate outlook"
      action={<button type="button" className="wwu-link" onClick={() => go('Forecast')}>See forecast</button>}
    >
      {!next ? <p className="wwu-note">Loading the forecast for your provider…</p> : (
        <>
          <dl className="wwu-pair">
            <div><dt>{monthLabel(f.dataset_end)}, recorded</dt><dd>{money(f.latest_rate)}</dd></div>
            <div><dt>{monthLabel(next.date)}, estimated</dt><dd>{money(next.predicted_rate)}</dd></div>
          </dl>
          <p className="wwu-note">Price per kWh. {basis} Experimental, not an official rate.</p>
        </>
      )}
    </Card>
  );
}

export default function PersonalOverview({ session, profile, go, forecast }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const uid = session.user.id;
  const month = currentMonth();

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from('electricity_bills').select('*').eq('user_id', uid)
        .eq('provider_id', profile.provider_id).order('billing_date', { ascending: false }),
      supabase.from('appliances').select('*').eq('user_id', uid),
      supabase.from('energy_budgets').select('target_amount').eq('user_id', uid)
        .eq('budget_month', month).order('created_at', { ascending: false }).limit(1)
    ]).then(rows => {
      if (!active) return;
      const bad = rows.find(r => r.error);
      if (bad) throw bad.error;
      const target = Number(rows[2].data[0]?.target_amount);
      setData({
        bills: rows[0].data,
        appliances: rows[1].data,
        budget: target > 0 ? target : null
      });
    }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [uid, profile.provider_id, month]);

  if (error) return <p className="notice" role="alert">Could not load your dashboard: {error}</p>;
  if (!data) return <p className="wwu-loading" role="status">Loading your energy records…</p>;

  const { bills, appliances, budget } = data;
  const [bill, previous] = bills;
  const rate = billRate(bill);
  const previousRate = billRate(previous);
  const firstName = profile.full_name?.trim().split(/\s+/)[0];
  const compared = bill && budget !== null;
  const recent = bills.slice(0, 12);
  const averageBill = recent.reduce((s, b) => s + Number(b.bill_amount), 0) / (recent.length || 1);

  return (
    <div className="wwu">
      <section className={`wwu-hero ${compared ? 'split' : ''}`}>
        <div>
          <h2>{firstName ? `Hello, ${firstName}` : 'Hello'}</h2>
          {bill ? (
            <>
              <p className="wwu-hero-amount">{money(bill.bill_amount)}</p>
              <p className="wwu-hero-text">
                Your latest {SUPPORTED_PROVIDERS[profile.provider_id] || profile.provider_id} bill,{' '}
                dated {dateLabel(bill.billing_date)}
              </p>
              {previous && <Change now={+bill.bill_amount} before={+previous.bill_amount} format={money}/>}
            </>
          ) : (
            <p className="wwu-hero-text">
              Add your {SUPPORTED_PROVIDERS[profile.provider_id] || profile.provider_id} bill to see your
              costs, usage and budget here.
            </p>
          )}
        </div>
        {compared && <BudgetVerdict bill={bill} budget={budget} rate={rate} go={go}/>}
      </section>

      <GettingStarted bills={bills} budget={budget} appliances={appliances} go={go}/>

      {bill && (
        <section className="wwu-stats" aria-label="Latest bill details">
          <div>
            <span><PlugZap size={18} aria-hidden="true"/> Electricity used</span>
            <strong>{kwh(bill.consumption_kwh)}</strong>
            {previous && <Change now={+bill.consumption_kwh} before={+previous.consumption_kwh} format={kwh}/>}
          </div>
          <div>
            <span><ReceiptText size={18} aria-hidden="true"/> Your average bill</span>
            <strong>{money(averageBill)}</strong>
            <p className="wwu-change">
              {recent.length > 1 ? `Across your last ${recent.length} bills` : 'From the one bill you’ve saved'}
            </p>
          </div>
          <div>
            <span><Gauge size={18} aria-hidden="true"/> You paid per kWh</span>
            <strong>{rate ? money(rate) : '—'}</strong>
            {rate && previousRate && <Change now={rate} before={previousRate} format={money}/>}
          </div>
        </section>
      )}

      {/* Missing parts are already offered under "Finish setting up". */}
      <div className={appliances.length ? 'wwu-grid' : 'wwu-stack'}>
        <div className="wwu-stack">
          {bill && <History bills={bills} go={go}/>}
          <RateOutlook forecast={forecast} providerId={profile.provider_id} go={go}/>
        </div>
        {appliances.length > 0 && <ApplianceUse appliances={appliances} go={go}/>}
      </div>
    </div>
  );
}
