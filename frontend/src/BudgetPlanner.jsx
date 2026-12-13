import { useEffect, useRef, useState } from 'react';
import {
  ResponsiveContainer, ComposedChart, Bar, Cell, Scatter, XAxis, YAxis, Tooltip, CartesianGrid
} from 'recharts';
import { ShieldCheck, PlugZap, WalletCards } from 'lucide-react';
import { supabase } from './lib/supabase';
import { money, pesos, kwh, monthLabel, dateLabel, currentMonth, billRate } from './lib/format';
import { budgetLevel } from './lib/budgetStatus';
import { savedMonthlyKwh } from './lib/applianceMath';
import { isSupported, SUPPORTED_PROVIDERS } from './lib/providers';
import { useLatestRate } from './lib/useLatestRate';
import { tick, axisLine, grid, hoverFill, shortMonth } from './lib/dashboardCharts';
import { Card, StatusPill, BillMeter, ChartTip, DataTable } from './lib/UserUI';

const WITHIN = '#246BFD';
const OVER = '#C2410C';
const NO_BUDGET = '#B8C6DD';

const isFlexible = a => a.is_essential === false;
const positive = v => v !== '' && Number(v) > 0;

// Short horizontal tick at the budget level, drawn over each bar.
function BudgetTick({ cx, cy }) {
  if (!Number.isFinite(cy)) return null;
  return (
    <line
      x1={cx - 16} x2={cx + 16} y1={cy} y2={cy}
      stroke="#0B1939" strokeWidth={2.5} strokeLinecap="round"
    />
  );
}

function BudgetHistory({ bills, budgets }) {
  const rows = bills.slice(0, 12).reverse().map(b => {
    const target = budgets[String(b.billing_date).slice(0, 7)] ?? null;
    const amount = Number(b.bill_amount);
    return {
      id: b.id, date: b.billing_date, amount, target,
      usage: Number(b.consumption_kwh),
      fill: target === null ? NO_BUDGET : amount > target ? OVER : WITHIN
    };
  });
  const tracked = rows.filter(r => r.target !== null);
  const within = tracked.filter(r => r.amount <= r.target).length;
  return (
    <Card
      title="Bills against your budgets"
      note={!rows.length ? undefined : tracked.length
        ? `${within} of ${tracked.length} ${tracked.length === 1 ? 'bill' : 'bills'} with a budget stayed within it`
        : 'Save a budget for a month to compare it with that month’s bill.'}
    >
      {!rows.length ? (
        <div className="wwu-empty">
          <WalletCards size={26}/>
          <p>Saved bills appear here, next to the budget you set for that month.</p>
        </div>
      ) : (
        <>
          <ul className="wwu-legend">
            <li><i style={{ background: WITHIN }}/> Within budget</li>
            <li><i style={{ background: OVER }}/> Over budget</li>
            <li><i style={{ background: NO_BUDGET }}/> No budget set</li>
            <li><i className="tick"/> Budget</li>
          </ul>
          <div className="wwu-chart">
            <ResponsiveContainer width="100%" height={250}>
              <ComposedChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={grid}/>
                <XAxis
                  dataKey="date" tickLine={false} axisLine={axisLine} tick={tick}
                  minTickGap={8} tickFormatter={shortMonth}
                />
                <YAxis width={62} tickLine={false} axisLine={false} tick={tick} tickFormatter={pesos}/>
                <Tooltip
                  cursor={{ fill: hoverFill }}
                  content={<ChartTip render={r => (
                    <>
                      <strong>{money(r.amount)}</strong>
                      <span>Bill of {dateLabel(r.date)}</span>
                      <span>{r.target === null ? 'No budget set' : `Budget ${money(r.target)}`}</span>
                    </>
                  )}/>}
                />
                <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={34}>
                  {rows.map(r => <Cell key={r.id} fill={r.fill}/>)}
                </Bar>
                <Scatter dataKey="target" shape={<BudgetTick/>} isAnimationActive={false}/>
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <DataTable
            columns={['Bill date', 'Usage', 'Bill', 'Budget', 'Result']}
            rows={[...rows].reverse().map(r => [
              dateLabel(r.date), kwh(r.usage), money(r.amount),
              r.target === null ? 'Not set' : money(r.target),
              r.target === null ? '—' : r.amount > r.target
                ? `${money(r.amount - r.target)} over` : 'Within budget'
            ])}
          />
        </>
      )}
    </Card>
  );
}

function SavingsPlan({ result }) {
  return (
    <Card title="Your savings plan">
      <p role="status" className={`wwu-callout ${result.feasible ? 'good' : 'bad'}`}>
        {result.within_budget
          ? 'You’re already within budget, so no cuts are needed.'
          : result.feasible
            ? 'These changes bring you within budget.'
            : 'This isn’t enough to reach your budget yet. Allow bigger cuts, choose more appliances to use less, or raise the budget.'}
      </p>
      {result.recommendations?.length > 0 && (
        <ul className="wwu-diffs">
          {result.recommendations.map((r, i) => (
            <li key={i}>
              <span>{r.name}: {Number(Number(r.reduce_hours_per_day).toFixed(2))} hours less a day</span>
              <strong className="good">Save {money(r.savings)}</strong>
            </li>
          ))}
        </ul>
      )}
      <dl className="wwu-pair three">
        <div><dt>Bill after changes</dt><dd>{money(result.optimized_bill)}</dd></div>
        <div><dt>You save</dt><dd>{money(result.achievable_savings)}</dd></div>
        <div><dt>Cut needed for budget</dt><dd>{kwh(result.required_reduction_kwh)}</dd></div>
      </dl>
      <p className="wwu-note">
        {result.inventory_warning?.startsWith('Inventory exceeds')
          ? 'Your saved appliances add up to more than the monthly usage you entered, so no cuts could be suggested. Check the usage above, or your appliance hours.'
          : 'Assumes the rate stays the same and everything not listed is used as usual. Actual wattage can differ from the label.'}
      </p>
    </Card>
  );
}

export default function BudgetPlanner({
  session, profile, go, rate, setRate, kwh: usage, setKwh, budget, setBudget
}) {
  const uid = session.user.id;
  const [items, setItems] = useState([]);
  const [bills, setBills] = useState([]);
  const [budgets, setBudgets] = useState({});
  const [billId, setBillId] = useState('');
  const [caps, setCaps] = useState({});
  const [month, setMonth] = useState(currentMonth);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [result, setResult] = useState(null);
  const planRef = useRef(null);
  const { latest } = useLatestRate(profile.provider_id);
  // Values handed over by the bill scanner must not be replaced by a prefill.
  const hadValues = useRef(rate !== '' || usage !== '');

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from('appliances').select('*').eq('user_id', uid),
      supabase.from('electricity_bills').select('*').eq('user_id', uid)
        .order('billing_date', { ascending: false }),
      supabase.from('energy_budgets').select('budget_month,target_amount').eq('user_id', uid)
    ]).then(([a, b, c]) => {
      if (!active) return;
      const bad = a.error || b.error || c.error;
      if (bad) throw bad;
      const known = (b.data || []).filter(x => isSupported(x.provider_id));
      setItems(a.data || []);
      setBills(known);
      setBudgets(Object.fromEntries((c.data || [])
        .filter(x => Number(x.target_amount) > 0)
        .map(x => [String(x.budget_month).slice(0, 7), Number(x.target_amount)])));
      const newest = known.find(x => x.provider_id === profile.provider_id);
      if (newest && !hadValues.current) {
        setBillId(String(newest.id));
        setRate(String(billRate(newest) ?? ''));
        setKwh(String(newest.consumption_kwh));
      }
      setReady(true);
    }).catch(e => { if (active) setMessage({ bad: true, text: e.message }); });
    return () => { active = false; };
  }, [uid, profile.provider_id, setRate, setKwh]);

  useEffect(() => {
    let active = true;
    supabase.from('energy_budgets').select('target_amount').eq('user_id', uid)
      .eq('budget_month', month).limit(1).then(({ data, error }) => {
        if (!active) return;
        if (error) setMessage({ bad: true, text: error.message });
        else setBudget(data?.length ? String(data[0].target_amount) : '');
      });
    return () => { active = false; };
  }, [uid, month, setBudget]);

  useEffect(() => {
    if (result) planRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [result]);

  async function run(task) {
    setBusy(true);
    setMessage(null);
    try { await task(); }
    catch (e) { setMessage({ bad: true, text: e.message }); }
    finally { setBusy(false); }
  }

  async function saveBudget() {
    if (!positive(budget)) throw new Error('Enter a budget above ₱0 first.');
    const forMonth = q => q.eq('user_id', uid).eq('budget_month', month);
    const { data, error } = await forMonth(supabase.from('energy_budgets').select('id'));
    if (error) throw error;
    const values = { target_amount: Number(budget) };
    const saved = data.length
      ? await forMonth(supabase.from('energy_budgets').update(values))
      : await supabase.from('energy_budgets').insert({ ...values, user_id: uid, budget_month: month });
    if (saved.error) throw saved.error;
    setBudgets(b => ({ ...b, [month.slice(0, 7)]: Number(budget) }));
    setMessage({ text: `Budget saved for ${monthLabel(month)}.` });
  }

  // Same setting as the Essential switch on the Appliances page.
  async function setEssential(appliance, value) {
    const { error } = await supabase.from('appliances')
      .update({ is_essential: value }).eq('id', appliance.id).eq('user_id', uid);
    if (error) throw error;
    setItems(list => list.map(a => (a.id === appliance.id ? { ...a, is_essential: value } : a)));
    setCaps(all => ({ ...all, [appliance.id]: 0 }));
    setResult(null);
  }

  async function makePlan() {
    setResult(null);
    const response = await fetch('/api/budget/optimize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        monthly_budget: +budget,
        rate: +rate,
        current_consumption: +usage,
        appliances: items.map(a => ({
          name: a.name,
          watts: +a.wattage,
          quantity: +a.quantity,
          hours_per_day: +a.hours_per_day,
          days_per_month: +a.days_per_month,
          is_essential: !isFlexible(a),
          max_reduction_hours: +(caps[a.id] || 0)
        }))
      })
    });
    if (!response.ok) {
      throw new Error('Your plan could not be made. Check the numbers above and that the WattWise backend is running.');
    }
    setResult(await response.json());
  }

  // Any change to the inputs makes an earlier plan out of date.
  function edit(setter, value, fromBill = false) {
    setter(value);
    setResult(null);
    if (!fromBill) setBillId('');
  }

  const hasEstimate = positive(rate) && usage !== '' && Number(usage) >= 0;
  const estimate = hasEstimate ? Number(rate) * Number(usage) : null;
  const target = positive(budget) ? Number(budget) : null;
  const level = estimate !== null && target !== null ? budgetLevel(estimate, target) : null;
  const gap = level ? estimate - target : null;
  const allowed = level ? target / Number(rate) : null;

  const flexible = items.filter(isFlexible);
  const essential = items.filter(a => !isFlexible(a));
  const applianceKwh = items.reduce((s, a) => s + savedMonthlyKwh(a), 0);
  const savingFor = a =>
    savedMonthlyKwh({ ...a, hours_per_day: caps[a.id] || 0 }) * (Number(rate) || 0);
  const possible = flexible.reduce((s, a) => s + savingFor(a), 0);

  return (
    <div className="wwu">
      <section className={`wwu-hero ${level ? 'split' : ''}`}>
        <div>
          <h2>{monthLabel(month)}</h2>
          <p className="wwu-hero-amount">{estimate === null ? '—' : money(estimate)}</p>
          <p className="wwu-hero-text">
            {estimate === null
              ? 'Enter your usage and rate below to estimate your bill.'
              : `Estimated bill for ${kwh(usage)} at ${money(rate)} per kWh`}
          </p>
        </div>
        {level && (
          <div className="wwu-hero-budget">
            <div className="wwu-row">
              <strong>{gap > 0 ? `${money(gap)} over` : gap < 0 ? `${money(-gap)} to spare` : 'Right on budget'}</strong>
              <StatusPill level={level}/>
            </div>
            <BillMeter amount={estimate} target={target} level={level} label="Estimated bill against your budget"/>
            <p>Your budget covers about {kwh(allowed, 0)} a month, or {kwh(allowed / 30)} a day.</p>
          </div>
        )}
      </section>

      <form onSubmit={e => { e.preventDefault(); run(makePlan); }}>
        <fieldset className="wwu-grid even" disabled={busy || !ready}>
          <Card title="Your budget">
            <div className="wwu-fields">
              <label>Month
                <input
                  type="month" required value={month.slice(0, 7)}
                  onChange={e => { if (e.target.value) edit(setMonth, e.target.value + '-01', true); }}
                />
              </label>
              <label>Budget (₱)
                <input
                  type="number" required min=".01" step="any" inputMode="decimal"
                  placeholder="e.g. 3000" value={budget}
                  onChange={e => edit(setBudget, e.target.value, true)}
                />
              </label>
            </div>
            <button type="button" className="wwu-btn" onClick={() => run(saveBudget)}>Save budget</button>
            {message && (
              <p role={message.bad ? 'alert' : 'status'} className={`wwu-callout ${message.bad ? 'bad' : 'good'}`}>
                {message.text}
              </p>
            )}

            <h3>Expected usage</h3>
            {bills.length > 0 && (
              <label>Start from a saved bill
                <select
                  value={billId}
                  onChange={e => {
                    const bill = bills.find(b => String(b.id) === e.target.value);
                    setBillId(e.target.value);
                    if (bill) {
                      edit(setRate, String(billRate(bill) ?? ''), true);
                      edit(setKwh, String(bill.consumption_kwh), true);
                    }
                  }}
                >
                  <option value="">Type my own numbers</option>
                  {bills.map(b => (
                    <option key={b.id} value={b.id}>
                      {dateLabel(b.billing_date)}, {SUPPORTED_PROVIDERS[b.provider_id]}, {money(b.bill_amount)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="wwu-fields">
              <label>Usage (kWh a month)
                <input
                  type="number" required min="0" step="any" inputMode="decimal" value={usage}
                  onChange={e => edit(setKwh, e.target.value)}
                />
              </label>
              <label>Rate (₱ per kWh)
                <input
                  type="number" required min=".01" step="any" inputMode="decimal" value={rate}
                  onChange={e => edit(setRate, e.target.value)}
                />
              </label>
            </div>
            <div className="wwu-shortcuts">
              {applianceKwh > 0 && (
                <button type="button" className="wwu-link" onClick={() => edit(setKwh, String(Number(applianceKwh.toFixed(2))))}>
                  Use my appliances’ total ({kwh(applianceKwh)})
                </button>
              )}
              {latest && (
                <button type="button" className="wwu-link" onClick={() => edit(setRate, String(latest.rate))}>
                  Use the {monthLabel(latest.date, 'short')} rate ({money(latest.rate)})
                </button>
              )}
            </div>
          </Card>

          <Card
            title="Where you could cut back"
            note={flexible.length ? 'Choose how many hours a day you’d be willing to give up.' : undefined}
          >
            {flexible.length ? (
              <ul className="wwu-caps">
                {flexible.map(a => {
                  const hours = Number(a.hours_per_day);
                  const cut = Number(caps[a.id] || 0);
                  return (
                    <li key={a.id}>
                      <label>
                        <span className="wwu-row">
                          <span>{a.name}</span>
                          <strong>{cut ? `up to ${cut} h less` : 'no change'}</strong>
                        </span>
                        <input
                          type="range" min="0" max={hours} step={hours >= 2 ? 0.5 : 0.05} value={cut}
                          aria-label={`${a.name}, hours a day you could cut`}
                          aria-valuetext={`Up to ${cut} hours less a day`}
                          onChange={e => {
                            setCaps({ ...caps, [a.id]: e.target.value });
                            setResult(null);
                          }}
                        />
                      </label>
                      <div className="wwu-row wwu-note">
                        <span>Now {hours} h a day</span>
                        {cut > 0 && positive(rate) && <span>Saves up to {money(savingFor(a))} a month</span>}
                      </div>
                      <button
                        type="button" className="wwu-link" aria-label={`Mark ${a.name} as essential`}
                        onClick={() => run(() => setEssential(a, true))}
                      >Mark as essential</button>
                    </li>
                  );
                })}
              </ul>
            ) : !items.length && (
              <div className="wwu-empty">
                <PlugZap size={26}/>
                <p>Save your appliances first, then come back to see where you could cut back.</p>
                <button type="button" className="wwu-btn" onClick={() => go('Appliances')}>Add appliances</button>
              </div>
            )}
            {essential.length > 0 && (
              <div className="wwu-essentials">
                <h3><ShieldCheck size={18} aria-hidden="true"/> Essential, won’t be cut</h3>
                <p className="wwu-note">Could you use any of these less? Choose it to set how much.</p>
                <ul>
                  {essential.map(a => (
                    <li key={a.id}>
                      <span>{a.name}<em>{Number(a.hours_per_day)} h a day</em></span>
                      <button
                        type="button" className="wwu-btn" aria-label={`Use ${a.name} less`}
                        onClick={() => run(() => setEssential(a, false))}
                      >Use less</button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="wwu-submit">
              <button className="wwu-btn primary">{busy ? 'Working…' : 'Make my savings plan'}</button>
              {possible > 0 && <span className="wwu-note">Up to {money(possible)} a month possible</span>}
            </div>
          </Card>
        </fieldset>
      </form>

      {result && <div ref={planRef}><SavingsPlan result={result}/></div>}

      <BudgetHistory bills={bills} budgets={budgets}/>
    </div>
  );
}
