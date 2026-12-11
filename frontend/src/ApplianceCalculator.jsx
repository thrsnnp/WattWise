import { useEffect, useMemo, useState } from 'react';
import {
  Search, Plus, Minus, Trash2, CookingPot, Fan, Lightbulb, Tv,
  WashingMachine, Monitor, House, Zap, Gauge, Wallet, RefreshCw,
  TriangleAlert, PlusCircle, Save, CalendarDays
} from 'lucide-react';
import { supabase } from './lib/supabase';
import { CATEGORIES, CATALOG } from './lib/applianceCatalog';
import { useProviders } from './lib/providers';
import ProviderPicker from './lib/ProviderPicker';
import { LIMITS, clamp, summarize, isValidRate, daysOf } from './lib/applianceMath';
import './ApplianceCalculator.css';

const money = n => Number(n).toLocaleString('en-PH', {
  style: 'currency',
  currency: 'PHP'
});
const kwhText = n => Number(n).toLocaleString('en-PH', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
}) + ' kWh';
const monthLabel = ym => new Date(ym + '-01T00:00:00')
  .toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });

const ICONS = {
  kitchen: CookingPot,
  cooling: Fan,
  lighting: Lightbulb,
  entertainment: Tv,
  laundry: WashingMachine,
  office: Monitor,
  other: House,
  custom: PlusCircle
};

let seq = 0;
const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? `a${Date.now()}-${++seq}`;

const storageKey = uid => `wattwise:appliance-calculator:${uid}`;

function loadSaved(uid) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(uid)) || '[]');
    return Array.isArray(saved) ? saved.filter(a => a && a.id && a.name) : [];
  } catch {
    return [];
  }
}

async function getJSON(path, signal) {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json();
}

function Stepper({ label, value, onChange, min, max, step, integer, unit }) {
  const n = Number(value);
  const set = v => {
    const rounded = integer ? Math.round(v) : Math.round(v * 100) / 100;
    onChange(clamp(rounded, min, max));
  };
  return (
    <div className="ac-stepper">
      <span className="ac-stepper-label">{label}</span>
      <div className="ac-stepper-controls">
        <button
          type="button"
          aria-label={`Decrease ${label.toLowerCase()}`}
          disabled={n <= min}
          onClick={() => set(n - step)}
        >
          <Minus size={15}/>
        </button>
        <input
          type="number"
          inputMode="decimal"
          aria-label={label}
          min={min}
          max={max}
          step={integer ? 1 : 'any'}
          value={value}
          onChange={e => onChange(e.target.value)}
          onBlur={() => set(Number.isFinite(n) ? n : min)}
        />
        <button
          type="button"
          aria-label={`Increase ${label.toLowerCase()}`}
          disabled={n >= max}
          onClick={() => set(n + step)}
        >
          <Plus size={15}/>
        </button>
      </div>
      {unit && <small>{unit}</small>}
    </div>
  );
}

export default function ApplianceCalculator({ session, profile, onSaved }) {
  const uid = session.user.id;

  // ---- provider + rate (from the existing FastAPI rate endpoints) ----
  const {
    providers, regions, error: providerError, retry: retryProviders
  } = useProviders();
  const [choice, setChoice] = useState(profile?.provider_id || '');
  const usable = providers.filter(p => p.available !== false);
  // Until the list loads, use the profile's provider; afterwards make sure the
  // choice is a provider the backend actually serves.
  const provider = !usable.length
    ? choice
    : usable.some(p => p.id === choice) ? choice : usable[0].id;
  const [retry, setRetry] = useState(0);
  // The latest rate response, tagged with the request it answers, so a stale
  // response for a previously selected provider is never shown.
  const [rateResult, setRateResult] = useState(null);
  const requestKey = provider + '#' + retry;

  useEffect(() => {
    if (!provider) return;
    const controller = new AbortController();
    const key = provider + '#' + retry;
    getJSON(
      '/api/rates/latest?provider_id=' + encodeURIComponent(provider),
      controller.signal
    )
      .then(info => {
        const rate = Number(info?.rate);
        if (!isValidRate(rate)) throw new Error('invalid rate');
        setRateResult({ key, info: { ...info, rate } });
      })
      .catch(e => {
        if (e.name === 'AbortError') return;
        setRateResult({
          key,
          error:
            `The electricity rate for ${provider.replace('_', ' ')} could not be loaded. ` +
            'The bill estimate is hidden until a rate is available. ' +
            'Check that the WattWise backend is running, then try again.'
        });
      });
    return () => controller.abort();
  }, [provider, retry]);

  const current = rateResult?.key === requestKey ? rateResult : null;
  const rateState = !current ? 'loading' : current.error ? 'error' : 'ready';
  const rateInfo = current?.info ?? null;
  const rateError = current?.error ?? '';
  const rate = rateState === 'ready' ? rateInfo.rate : null;

  // ---- catalog browsing ----
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CATALOG.filter(item =>
      (category === 'all' || item.category === category) &&
      (!q || item.name.toLowerCase().includes(q) ||
        item.categoryName.toLowerCase().includes(q))
    );
  }, [query, category]);

  // ---- added appliances (kept in this browser per user) ----
  const [added, setAdded] = useState(() => loadSaved(uid));

  useEffect(() => {
    try {
      localStorage.setItem(storageKey(uid), JSON.stringify(added));
    } catch {
      // storage full or blocked: the calculator still works for this visit
    }
  }, [uid, added]);

  const countByName = useMemo(() => {
    const m = {};
    for (const a of added) m[a.name] = (m[a.name] || 0) + Number(a.quantity || 0);
    return m;
  }, [added]);

  function addFromCatalog(item) {
    setAdded(list => [...list, {
      id: newId(),
      name: item.name,
      category: item.category,
      watts: item.watts,
      range: item.range,
      hours: item.hours,
      quantity: 1,
      days: 30,
      essential: true
    }]);
  }

  function update(id, patch) {
    setAdded(list => list.map(a => (a.id === id ? { ...a, ...patch } : a)));
  }

  function remove(id) {
    setAdded(list => list.filter(a => a.id !== id));
  }

  // ---- custom appliance ----
  const blankCustom = { name: '', watts: '', hours: 4 };
  const [custom, setCustom] = useState(blankCustom);
  const [customOpen, setCustomOpen] = useState(false);
  const [customError, setCustomError] = useState('');

  function addCustom(e) {
    e.preventDefault();
    const name = custom.name.trim();
    const watts = Number(custom.watts);
    const hours = Number(custom.hours);
    if (!name) return setCustomError('Enter the appliance name.');
    if (!(watts >= LIMITS.watts.min && watts <= LIMITS.watts.max)) {
      return setCustomError(`Wattage must be between ${LIMITS.watts.min} and ${LIMITS.watts.max.toLocaleString()} W.`);
    }
    if (!(hours >= 0 && hours <= 24)) {
      return setCustomError('Hours per day must be between 0 and 24.');
    }
    setAdded(list => [...list, {
      id: newId(), name, category: 'custom', watts, hours, quantity: 1,
      days: 30, essential: true
    }]);
    setCustom(blankCustom);
    setCustomError('');
    setCustomOpen(false);
  }

  // ---- results ----
  const summary = useMemo(() => summarize(added, rate), [added, rate]);
  const top = summary.rows.filter(r => r.monthlyKwh > 0).slice(0, 3);

  // ---- save to the existing Supabase appliance inventory ----
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');
  // Fingerprint of the list as last saved, so the same list isn't saved twice.
  const [savedSig, setSavedSig] = useState('');
  const listSig = JSON.stringify(added.map(a =>
    [a.name, a.watts, a.hours, a.quantity, daysOf(a), a.essential !== false]
  ));
  const alreadySaved = added.length > 0 && savedSig === listSig;

  async function saveToInventory() {
    setSaving(true);
    setSaveMsg('');
    try {
      const rows = added
        .filter(a => Number(a.watts) > 0)
        .map(a => ({
          user_id: uid,
          name: a.name.slice(0, 100),
          wattage: clamp(Number(a.watts), LIMITS.watts.min, LIMITS.watts.max),
          quantity: clamp(Math.round(Number(a.quantity)), 1, 100),
          hours_per_day: clamp(Number(a.hours), 0, 24),
          days_per_month: clamp(Math.round(daysOf(a)), 1, 31),
          is_essential: a.essential !== false
        }));
      if (!rows.length) throw new Error('Add at least one appliance with a wattage first.');
      const { error } = await supabase.from('appliances').insert(rows);
      if (error) throw error;
      setSavedSig(listSig);
      setSaveMsg(`Saved ${rows.length} appliance${rows.length > 1 ? 's' : ''} to your inventory below.`);
      onSaved?.();
    } catch (e) {
      setSaveMsg(e.message);
    } finally {
      setSaving(false);
    }
  }

  const providerName = id =>
    providers.find(p => p.id === id)?.name || id.replace('_', ' ');

  return (
    <div className="ac">
      {/* Provider and rate */}
      <section className="ac-card ac-rate">
        <div className="ac-rate-select">
          <ProviderPicker
            value={provider}
            onChange={setChoice}
            providers={providers}
            regions={regions}
            idPrefix="ac-provider"
            compact
          />
        </div>

        <div className="ac-rate-value" aria-live="polite">
          {rateState === 'loading' && <span className="ac-muted">Loading rate…</span>}
          {rateState === 'ready' && (
            <>
              <strong>{money(rateInfo.rate)}<small>/kWh</small></strong>
              <span className="ac-muted">
                <CalendarDays size={14}/> Latest recorded rate · {monthLabel(rateInfo.date)}
              </span>
            </>
          )}
          {rateState === 'error' && <span className="ac-error-text">Rate unavailable</span>}
        </div>

        {(providerError || rateState === 'error') && (
          <div className="ac-alert" role="alert">
            <TriangleAlert size={18}/>
            <span>{providerError || rateError}</span>
            <button type="button" onClick={() => { setRetry(r => r + 1); retryProviders(); }}>
              <RefreshCw size={15}/> Try again
            </button>
          </div>
        )}
        {rateState === 'ready' && (
          <p className="ac-footnote">
            From WattWise's {providerName(provider)} rate dataset. This is the latest
            recorded observation, not a verified current rate.
          </p>
        )}
      </section>

      <div className="ac-grid">
        {/* Catalog */}
        <section className="ac-card ac-catalog" aria-labelledby="ac-catalog-title">
          <div className="ac-card-head">
            <h2 id="ac-catalog-title">Select appliances</h2>
            <button
              type="button"
              className="ac-link"
              onClick={() => setCustomOpen(o => !o)}
              aria-expanded={customOpen}
            >
              <PlusCircle size={16}/> Custom appliance
            </button>
          </div>

          {customOpen && (
            <form className="ac-custom" onSubmit={addCustom}>
              <label>
                Name
                <input
                  value={custom.name}
                  maxLength={100}
                  placeholder="e.g. Bread maker"
                  onChange={e => setCustom({ ...custom, name: e.target.value })}
                />
              </label>
              <label>
                Wattage (W)
                <input
                  type="number"
                  min={LIMITS.watts.min}
                  max={LIMITS.watts.max}
                  step="any"
                  value={custom.watts}
                  placeholder="e.g. 600"
                  onChange={e => setCustom({ ...custom, watts: e.target.value })}
                />
              </label>
              <label>
                Hours per day
                <input
                  type="number"
                  min="0"
                  max="24"
                  step="any"
                  value={custom.hours}
                  onChange={e => setCustom({ ...custom, hours: e.target.value })}
                />
              </label>
              <button className="ac-btn-primary" type="submit">
                <Plus size={16}/> Add
              </button>
              {customError && <p className="ac-error-text" role="alert">{customError}</p>}
            </form>
          )}

          <div className="ac-search">
            <Search size={17}/>
            <input
              type="search"
              placeholder="Search appliances"
              aria-label="Search appliances"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </div>

          <div className="ac-chips" role="tablist" aria-label="Appliance categories">
            {[{ id: 'all', name: 'All' }, ...CATEGORIES].map(c => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={category === c.id}
                className={category === c.id ? 'active' : ''}
                onClick={() => setCategory(c.id)}
              >
                {c.name}
              </button>
            ))}
          </div>

          <ul className="ac-list">
            {visible.map(item => {
              const Icon = ICONS[item.category];
              const count = countByName[item.name];
              return (
                <li key={item.category + item.name}>
                  <span className="ac-icon"><Icon size={18}/></span>
                  <span className="ac-item-text">
                    <strong>{item.name}</strong>
                    <small>
                      {item.range[0] === item.range[1]
                        ? `${item.range[0]} W`
                        : `${item.range[0]}–${item.range[1]} W`}
                      {category === 'all' && ` · ${item.categoryName}`}
                    </small>
                  </span>
                  {count > 0 && <span className="ac-count">×{count}</span>}
                  <button
                    type="button"
                    className="ac-add"
                    aria-label={`Add ${item.name}`}
                    onClick={() => addFromCatalog(item)}
                  >
                    <Plus size={18}/>
                  </button>
                </li>
              );
            })}
            {!visible.length && (
              <li className="ac-empty">
                No appliance matches “{query}”.{' '}
                <button
                  type="button"
                  className="ac-link"
                  onClick={() => {
                    setCustom({ ...blankCustom, name: query.trim() });
                    setCustomOpen(true);
                  }}
                >
                  Add it as a custom appliance
                </button>
              </li>
            )}
          </ul>
        </section>

        {/* Added appliances */}
        <section className="ac-card ac-added" aria-labelledby="ac-added-title">
          <div className="ac-card-head">
            <h2 id="ac-added-title">
              Added appliances <span className="ac-pill">{added.length}</span>
            </h2>
            {added.length > 0 && (
              <button
                type="button"
                className="ac-link ac-danger"
                onClick={() => {
                  if (window.confirm('Remove all added appliances?')) setAdded([]);
                }}
              >
                Clear all
              </button>
            )}
          </div>

          {!added.length && (
            <div className="ac-placeholder">
              <Zap size={28}/>
              <p>Add appliances from the list to see how much electricity they use.</p>
            </div>
          )}

          <ul className="ac-rows">
            {added.map(a => {
              const Icon = ICONS[a.category] || Zap;
              const row = summary.rows.find(r => r.id === a.id);
              const watts = Number(a.watts);
              const wattsBad = a.watts === '' || !(watts >= LIMITS.watts.min && watts <= LIMITS.watts.max);
              return (
                <li key={a.id} className="ac-row">
                  <div className="ac-row-head">
                    <span className="ac-icon"><Icon size={18}/></span>
                    <strong>{a.name}</strong>
                    <label
                      className={`ac-essential ${a.essential !== false ? 'on' : ''}`}
                      title="Essential appliances are protected from reductions in Budget"
                    >
                      <input
                        type="checkbox"
                        checked={a.essential !== false}
                        onChange={e => update(a.id, { essential: e.target.checked })}
                      />
                      Essential
                    </label>
                    <button
                      type="button"
                      className="ac-remove"
                      aria-label={`Remove ${a.name}`}
                      onClick={() => remove(a.id)}
                    >
                      <Trash2 size={16}/>
                    </button>
                  </div>

                  <div className="ac-row-controls">
                    <label className="ac-watts">
                      <span className="ac-stepper-label">Wattage</span>
                      <span className="ac-watts-input">
                        <input
                          type="number"
                          inputMode="decimal"
                          min={LIMITS.watts.min}
                          max={LIMITS.watts.max}
                          step="any"
                          value={a.watts}
                          aria-invalid={wattsBad}
                          onChange={e => update(a.id, { watts: e.target.value })}
                        />
                        <em>W</em>
                      </span>
                      {a.range && <small>Typical {a.range[0]}–{a.range[1]} W</small>}
                    </label>
                    <Stepper
                      label="Hours per day"
                      value={a.hours}
                      min={LIMITS.hours.min}
                      max={LIMITS.hours.max}
                      step={LIMITS.hours.step}
                      onChange={v => update(a.id, { hours: v })}
                    />
                    <Stepper
                      label="Quantity"
                      value={a.quantity}
                      min={LIMITS.quantity.min}
                      max={LIMITS.quantity.max}
                      step={LIMITS.quantity.step}
                      integer
                      onChange={v => update(a.id, { quantity: v })}
                    />
                    <Stepper
                      label="Days per month"
                      value={a.days ?? 30}
                      min={LIMITS.days.min}
                      max={LIMITS.days.max}
                      step={LIMITS.days.step}
                      integer
                      onChange={v => update(a.id, { days: v })}
                    />
                  </div>

                  {wattsBad && (
                    <p className="ac-error-text" role="alert">
                      Enter a wattage between {LIMITS.watts.min} and {LIMITS.watts.max.toLocaleString()} W.
                    </p>
                  )}

                  {row && (
                    <div className="ac-row-result">
                      <span>{kwhText(row.dailyKwh)}/day</span>
                      <span>{kwhText(row.monthlyKwh)}/month</span>
                      <strong>{row.monthlyCost === null ? '—' : money(row.monthlyCost)}/month</strong>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {added.length > 0 && (
            <div className="ac-save">
              <button
                type="button"
                className="ac-btn-outline"
                disabled={saving || alreadySaved}
                onClick={saveToInventory}
              >
                <Save size={16}/>{' '}
                {saving ? 'Saving…' : alreadySaved ? 'Saved to my appliances' : 'Save to my appliances'}
              </button>
              <small>
                Adds them to your saved appliances below, used by Overview and
                Budget. Essential appliances are never suggested for cuts.
              </small>
              {saveMsg && <p role="status">{saveMsg}</p>}
            </div>
          )}
        </section>
      </div>

      {/* Results */}
      <section className="ac-card ac-results" aria-labelledby="ac-results-title">
        <h2 id="ac-results-title">Your estimated consumption</h2>

        <div className="ac-metrics">
          <div className="ac-metric">
            <span className="ac-metric-icon"><Gauge size={20}/></span>
            <small>Daily consumption</small>
            <strong>{kwhText(summary.totalDaily)}</strong>
          </div>
          <div className="ac-metric">
            <span className="ac-metric-icon"><Zap size={20}/></span>
            <small>Monthly consumption</small>
            <strong>{kwhText(summary.totalMonthly)}</strong>
            <em>Each appliance × its days per month</em>
          </div>
          <div className="ac-metric ac-metric-bill">
            <span className="ac-metric-icon"><Wallet size={20}/></span>
            <small>Estimated monthly bill</small>
            <strong>{summary.monthlyBill === null ? '—' : money(summary.monthlyBill)}</strong>
            <em>
              {rateState === 'ready'
                ? `at ${money(rateInfo.rate)}/kWh · ${providerName(provider)}`
                : rateState === 'loading' ? 'Loading rate…' : 'Rate unavailable'}
            </em>
          </div>
        </div>

        {summary.rows.length > 0 && (
          <div className="ac-results-grid">
            <div>
              <h3>Highest-consuming appliances</h3>
              {!top.length && <p className="ac-muted">Set hours above 0 to rank appliances.</p>}
              <ol className="ac-top">
                {top.map((r, i) => (
                  <li key={r.id}>
                    <span className="ac-rank">{i + 1}</span>
                    <span className="ac-top-name">
                      <strong>{r.name}</strong>
                      <small>{Math.round(r.share * 100)}% of your usage</small>
                    </span>
                    <span className="ac-top-value">
                      {kwhText(r.monthlyKwh)}
                      {r.monthlyCost !== null && <small>{money(r.monthlyCost)}</small>}
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            <div>
              <h3>Breakdown by appliance</h3>
              <ul className="ac-breakdown">
                {summary.rows.map((r, i) => (
                  <li key={r.id}>
                    <div className="ac-breakdown-label">
                      <span>
                        {r.name}{Number(r.quantity) > 1 && ` ×${r.quantity}`}
                        {daysOf(r) !== 30 && ` · ${daysOf(r)} days`}
                      </span>
                      <span>
                        {kwhText(r.monthlyKwh)}
                        {r.monthlyCost !== null && ` · ${money(r.monthlyCost)}`}
                      </span>
                    </div>
                    <div className="ac-bar" aria-hidden="true">
                      <div
                        style={{ width: `${Math.max(r.share * 100, r.monthlyKwh > 0 ? 1.5 : 0)}%` }}
                        className={i === 0 && r.monthlyKwh > 0 ? 'ac-bar-top' : ''}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <p className="ac-footnote">
          Estimates use rated wattage and a constant rate. Actual usage varies with
          appliance age, thermostat cycling and standby power, and real bills add fixed
          charges and taxes that may differ by provider.
        </p>
      </section>
    </div>
  );
}
