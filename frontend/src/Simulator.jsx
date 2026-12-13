import { useEffect, useMemo, useState } from 'react';
import { Plus, X, RotateCcw, Trash2, PlugZap, Zap } from 'lucide-react';
import { supabase } from './lib/supabase';
import { money, kwh, monthLabel, dateLabel, billRate } from './lib/format';
import { monthlyKwh } from './lib/applianceMath';
import { SUPPORTED_PROVIDERS } from './lib/providers';
import { useLatestRate } from './lib/useLatestRate';
import { ICONS } from './lib/applianceIcons';
import { CATALOG } from './lib/applianceCatalog';
import AppliancePicker from './lib/AppliancePicker';
import Stepper from './lib/Stepper';
import { Card } from './lib/UserUI';
import './ApplianceCalculator.css';

// What-if only: nothing on this page is written to the user's saved records.

const categoryOf = name => CATALOG.find(c => c.name === name)?.category;
const signed = n => `${n > 0 ? '+' : '−'}${money(Math.abs(n))}`;
let seq = 0;

function Results({ before, after, beforeKwh, afterKwh, changes, emptyText, footnote }) {
  if (before === null) {
    return (
      <Card title="Your result" className="wwu-results">
        <p className="wwu-note">{emptyText}</p>
      </Card>
    );
  }
  const saving = before - after;
  const max = Math.max(before, after) || 1;
  const flat = Math.abs(saving) < 0.005;
  const bars = [
    ['Now', before, beforeKwh, 'now'],
    ['After changes', after, afterKwh, 'after']
  ];
  return (
    <Card title="Your result" className="wwu-results">
      <p className={`wwu-verdict ${flat ? '' : saving > 0 ? 'good' : 'bad'}`} aria-live="polite">
        {flat
          ? 'No change yet'
          : <><strong>{money(Math.abs(saving))}</strong> {saving > 0 ? 'less' : 'more'} a month</>}
      </p>
      <div className="wwu-compare">
        {bars.map(([label, cost, use, kind]) => (
          <div key={kind}>
            <div className="wwu-row"><span>{label}</span><strong>{money(cost)}</strong></div>
            <div className="wwu-bar tall" aria-hidden="true">
              <i className={kind} style={{ width: `${100 * cost / max}%` }}/>
            </div>
            <p className="wwu-note">{kwh(use)} a month</p>
          </div>
        ))}
      </div>
      {!flat && (
        <p className="wwu-year">
          Over a year, that’s <strong>{money(Math.abs(saving) * 12)}</strong> {saving > 0 ? 'saved' : 'extra'}.
        </p>
      )}
      {changes?.length > 0 && (
        <>
          <h3>What made the difference</h3>
          <ul className="wwu-diffs">
            {changes.slice(0, 6).map(c => (
              <li key={c.id}>
                <span>{c.name}</span>
                <strong className={c.diff > 0 ? 'bad' : 'good'}>{signed(c.diff)}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="wwu-note">{footnote}</p>
    </Card>
  );
}

function ScenarioRow({ item, rate, onChange, onRemove }) {
  const Icon = ICONS[categoryOf(item.name)] || Zap;
  const diff = monthlyKwh(item.next) - item.baseKwh;
  const now = item.extra
    ? `Trying out, ${item.next.watts} W`
    : `Now ${item.base.hours} h a day${item.base.quantity > 1 ? `, ${item.base.quantity} units` : ''}, ${item.base.watts} W`;
  return (
    <li className={item.on ? '' : 'off'}>
      <div className="wwu-scene-head">
        <span className="wwu-scene-icon"><Icon size={18} aria-hidden="true"/></span>
        <div>
          <strong>{item.name}</strong>
          <p>{now}</p>
        </div>
        {rate && Math.abs(diff) > 1e-6 && (
          <span className={`wwu-diff ${diff > 0 ? 'bad' : 'good'}`}>{signed(diff * rate)}</span>
        )}
        {item.extra ? (
          <button type="button" className="wwu-remove" aria-label={`Remove ${item.name}`} onClick={onRemove}>
            <Trash2 size={17}/>
          </button>
        ) : (
          <span className="wwu-switch">
            <input
              type="checkbox" role="switch" checked={item.on} aria-label={`Use ${item.name}`}
              onChange={e => onChange({ on: e.target.checked })}
            />
            <i/>
          </span>
        )}
      </div>
      {item.on && (
        <div className="wwu-scene-controls">
          <label>
            <span className="wwu-row"><span>Hours a day</span><strong>{item.hours} h</strong></span>
            <input
              type="range" min="0" max="24" step="0.25" value={item.hours}
              aria-label={`${item.name}, hours a day`} aria-valuetext={`${item.hours} hours a day`}
              onChange={e => onChange({ hours: Number(e.target.value) })}
            />
          </label>
          <Stepper
            label="Quantity" value={item.quantity} min={1} max={100} step={1} integer
            onChange={v => onChange({ quantity: v })}
          />
        </div>
      )}
    </li>
  );
}

export default function Simulator({ session, profile, go, rate: startRate, kwh: startKwh }) {
  const uid = session.user.id;
  const [mode, setMode] = useState('appliances');
  const [bills, setBills] = useState([]);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');

  // null = not touched yet, so the best available value is shown.
  const [rateInput, setRateInput] = useState(startRate || null);
  const [kwhInput, setKwhInput] = useState(startKwh || null);
  const [billId, setBillId] = useState('');
  const [reduction, setReduction] = useState(10);
  const [rateChange, setRateChange] = useState(0);

  const [edits, setEdits] = useState({});   // saved appliance id -> { hours, quantity, on }
  const [extras, setExtras] = useState([]); // appliances being tried out
  const [picking, setPicking] = useState(false);

  const { latest, loading: rateLoading } = useLatestRate(profile.provider_id);
  const utility = SUPPORTED_PROVIDERS[profile.provider_id] || profile.provider_id;

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from('electricity_bills').select('*').eq('user_id', uid)
        .eq('provider_id', profile.provider_id).order('billing_date', { ascending: false }),
      supabase.from('appliances').select('*').eq('user_id', uid)
    ]).then(([b, a]) => {
      if (!active) return;
      const bad = b.error || a.error;
      if (bad) setError(bad.message);
      setBills(b.data || []);
      setSaved(a.data || []);
    }).catch(e => {
      if (active) { setError(e.message); setSaved([]); }
    });
    return () => { active = false; };
  }, [uid, profile.provider_id]);

  const rateText = rateInput ?? String(latest?.rate ?? (rateLoading ? '' : billRate(bills[0]) ?? ''));
  const kwhText = kwhInput ?? String(bills[0]?.consumption_kwh ?? '');
  const rate = rateText !== '' && Number(rateText) > 0 ? Number(rateText) : null;
  const newRate = rate && rate * (1 + rateChange / 100);

  // ---- by appliance ----
  const scene = useMemo(() => {
    const owned = (saved || []).map(a => {
      const base = {
        watts: Number(a.wattage), hours: Number(a.hours_per_day),
        quantity: Number(a.quantity), days: Number(a.days_per_month)
      };
      const now = { hours: base.hours, quantity: base.quantity, on: true, ...edits[a.id] };
      return {
        id: a.id, name: a.name, base, baseKwh: monthlyKwh(base), ...now,
        next: { ...base, hours: now.on ? now.hours : 0, quantity: now.quantity }
      };
    });
    const tried = extras.map(x => ({
      ...x, extra: true, on: true, baseKwh: 0,
      next: { watts: x.watts, hours: x.hours, quantity: x.quantity, days: 30 }
    }));
    return [...tried, ...owned];
  }, [saved, edits, extras]);

  const baseTotal = scene.reduce((s, r) => s + r.baseKwh, 0);
  const nextTotal = scene.reduce((s, r) => s + monthlyKwh(r.next), 0);
  // Appliance changes at today's rate, then the rate change on what's left,
  // so the parts add up to the total difference.
  const changes = !rate ? [] : [
    ...scene.map(r => ({ id: r.id, name: r.name, diff: (monthlyKwh(r.next) - r.baseKwh) * rate })),
    { id: 'rate', name: `Rate ${rateChange > 0 ? 'increase' : 'decrease'} of ${Math.abs(rateChange)}%`, diff: nextTotal * (newRate - rate) }
  ]
    .filter(c => Math.abs(c.diff) >= 0.005)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

  const countByName = {};
  for (const x of extras) {
    countByName[x.name] = (countByName[x.name] || 0) + Number(x.quantity || 0);
  }

  // ---- whole bill ----
  const use = kwhText !== '' && Number(kwhText) >= 0 ? Number(kwhText) : null;
  const newUse = use === null ? null : use * (1 - reduction / 100);

  const byAppliance = mode === 'appliances';
  const usable = rate && (byAppliance ? scene.length > 0 : use !== null);
  const before = usable ? (byAppliance ? baseTotal : use) * rate : null;
  const after = usable ? (byAppliance ? nextTotal : newUse) * newRate : null;

  const touched = rateChange !== 0 || (byAppliance
    ? extras.length > 0 || Object.keys(edits).length > 0
    : reduction !== 10);

  function reset() {
    setRateChange(0);
    if (byAppliance) { setEdits({}); setExtras([]); }
    else setReduction(10);
  }

  function chooseBill(id) {
    const bill = bills.find(b => String(b.id) === id);
    setBillId(id);
    if (bill) {
      setRateInput(String(billRate(bill) ?? ''));
      setKwhInput(String(bill.consumption_kwh));
    }
  }

  function changeItem(item, patch) {
    if (item.extra) {
      setExtras(list => list.map(x => (x.id === item.id ? { ...x, ...patch } : x)));
    } else {
      setEdits(all => ({ ...all, [item.id]: { ...all[item.id], ...patch } }));
    }
  }

  const appliances = (
    <Card
      title="Your appliances"
      note={saved?.length ? 'Change the hours or quantity, or switch one off.' : undefined}
      action={
        <button type="button" className="wwu-btn" aria-expanded={picking} onClick={() => setPicking(p => !p)}>
          {picking ? <><X size={16}/> Close list</> : <><Plus size={16}/> Try another appliance</>}
        </button>
      }
    >
      {picking && (
        <div className="ac wwu-picker">
          <AppliancePicker
            title="Pick one to try"
            countByName={countByName}
            onAdd={item => setExtras(list => [{ ...item, id: `try-${++seq}`, quantity: 1 }, ...list])}
          />
        </div>
      )}
      {saved === null && <p className="wwu-note" role="status">Loading your appliances…</p>}
      {saved !== null && !scene.length && !picking && (
        <div className="wwu-empty">
          <PlugZap size={26}/>
          <p>
            You have no saved appliances. Try one from the list, or save the
            ones you own to start from your real usage.
          </p>
          <button type="button" className="wwu-btn" onClick={() => go('Appliances')}>Save my appliances</button>
        </div>
      )}
      {scene.length > 0 && (
        <ul className="wwu-scene">
          {scene.map(item => (
            <ScenarioRow
              key={item.id} item={item} rate={rate}
              onChange={patch => changeItem(item, patch)}
              onRemove={() => setExtras(list => list.filter(x => x.id !== item.id))}
            />
          ))}
        </ul>
      )}
    </Card>
  );

  const wholeBill = (
    <Card title="Your usage">
      {bills.length > 0 && (
        <label>Start from a saved bill
          <select value={billId} onChange={e => chooseBill(e.target.value)}>
            <option value="">Type my own numbers</option>
            {bills.map(b => (
              <option key={b.id} value={b.id}>{dateLabel(b.billing_date)}, {money(b.bill_amount)}</option>
            ))}
          </select>
        </label>
      )}
      <label>Usage (kWh a month)
        <input
          type="number" min="0" step="any" inputMode="decimal" value={kwhText}
          onChange={e => { setBillId(''); setKwhInput(e.target.value); }}
        />
      </label>
      <label>
        <span className="wwu-row"><span>Use less electricity</span><strong>{reduction}% less</strong></span>
        <input
          type="range" min="0" max="100" value={reduction}
          aria-label="Use less electricity" aria-valuetext={`${reduction} percent less`}
          onChange={e => setReduction(+e.target.value)}
        />
      </label>
    </Card>
  );

  return (
    <div className="wwu">
      <div className="wwu-toolbar">
        <div className="wwu-segment" role="group" aria-label="What to simulate">
          <button type="button" aria-pressed={byAppliance} onClick={() => setMode('appliances')}>By appliance</button>
          <button type="button" aria-pressed={!byAppliance} onClick={() => setMode('bill')}>Whole bill</button>
        </div>
        <p className="wwu-note">Try anything. Your saved records won’t change.</p>
      </div>
      {error && <p role="alert" className="wwu-callout bad">Could not load your saved records: {error}</p>}

      <div className="wwu-grid sim">
        <div className="wwu-stack">
          {byAppliance ? appliances : wholeBill}

          <Card title="Electricity rate">
            <label>Rate (₱ per kWh)
              <input
                type="number" min="0.01" step="any" inputMode="decimal" value={rateText}
                onChange={e => { setBillId(''); setRateInput(e.target.value); }}
              />
            </label>
            {!rate && !rateLoading && (
              <p className="wwu-callout bad" role="alert">Enter a rate above ₱0. You can find it on your bill.</p>
            )}
            {latest && (rateText === String(latest.rate) ? (
              <p className="wwu-note">
                Latest recorded {utility} rate, {monthLabel(latest.date)}. Not an official current rate.
              </p>
            ) : (
              <button type="button" className="wwu-link" onClick={() => { setBillId(''); setRateInput(String(latest.rate)); }}>
                Use {utility}’s {monthLabel(latest.date, 'short')} rate ({money(latest.rate)})
              </button>
            ))}
            <label>
              <span className="wwu-row">
                <span>If the rate changes</span>
                <strong>
                  {rateChange > 0 && '+'}{rateChange}%
                  {rateChange !== 0 && newRate ? ` (${money(newRate)})` : ''}
                </strong>
              </span>
              <input
                type="range" min="-20" max="20" value={rateChange}
                aria-label="If the rate changes" aria-valuetext={`${rateChange} percent`}
                onChange={e => setRateChange(+e.target.value)}
              />
            </label>
          </Card>

          {/* Small screens: keeps the result in view while changing things above it.
              The full result card already announces changes to screen readers. */}
          {before !== null && (
            <div className="wwu-peek" aria-hidden="true">
              <span>{money(before)} now</span>
              <strong>{Math.abs(before - after) < 0.005
                ? 'No change yet'
                : `${money(Math.abs(before - after))} ${before > after ? 'less' : 'more'} a month`}</strong>
            </div>
          )}
        </div>

        <div className="wwu-sticky">
          <Results
            before={before} after={after}
            beforeKwh={byAppliance ? baseTotal : use}
            afterKwh={byAppliance ? nextTotal : newUse}
            changes={byAppliance ? changes : null}
            emptyText={!rate
              ? 'Enter an electricity rate to see your result.'
              : byAppliance
                ? 'Add an appliance to see its effect on your bill.'
                : 'Enter your monthly usage to see your result.'}
            footnote={byAppliance
              ? 'Covers only the appliances listed here, so it can be lower than your actual bill.'
              : 'Assumes one rate for all usage. Fixed charges can make your actual bill differ.'}
          />
          {touched && (
            <button type="button" className="wwu-btn" onClick={reset}><RotateCcw size={16}/> Start over</button>
          )}
        </div>
      </div>
    </div>
  );
}
