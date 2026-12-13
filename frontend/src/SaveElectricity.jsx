import { useEffect, useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { money, kwh, monthLabel } from './lib/format';
import { monthlyKwh } from './lib/applianceMath';
import {
  SUPPORTED_PROVIDERS,
  useProviders,
  isSupported
} from './lib/providers';
import { useLatestRate } from './lib/useLatestRate';
import { APPLIANCE_TIPS, HABITS, ALL_TIP_IDS, REMINDERS } from './lib/savingTips';
import SavingArt, { HeroArt, BulbArt } from './lib/SavingArt';
import { Card } from './lib/UserUI';
import './SaveElectricity.css';

const storageKey = uid => `wattwise:saving-habits:${uid}`;

// Ticked tips stay in this browser, per user. Nothing is sent to the database.
function loadDone(uid) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(uid)) || '[]');
    return Array.isArray(saved) ? saved.filter(id => ALL_TIP_IDS.includes(id)) : [];
  } catch {
    return [];
  }
}

function Tip({ id, done, onToggle, children }) {
  const checked = done.includes(id);
  return (
    <label className={`wws-tip ${checked ? 'done' : ''}`}>
      <input type="checkbox" checked={checked} onChange={() => onToggle(id)}/>
      <i aria-hidden="true">{checked && <Check size={14} strokeWidth={3}/>}</i>
      <span>{children}</span>
    </label>
  );
}

function Progress({ done }) {
  const total = ALL_TIP_IDS.length;
  const n = done.length;
  const text = n === 0
    ? 'Tick the ones you already do.'
    : n === total
      ? 'You’re doing all of them. Great work!'
      : `You’re doing ${n} of ${total}. ${n >= total / 2 ? 'More than halfway there.' : 'Pick one more to try this week.'}`;
  return (
    <div className="wws-progress">
      <p role="status">{text}</p>
      <div className="wwu-bar" aria-hidden="true"><i style={{ width: `${100 * n / total}%` }}/></div>
    </div>
  );
}

const EXAMPLES = [
  ['Air conditioner', { watts: 900, hours: 8, quantity: 1, days: 30 }],
  ['Electric fan', { watts: 60, hours: 8, quantity: 2, days: 30 }],
  ['Rice cooker', { watts: 500, hours: 1, quantity: 1, days: 30 }]
];

const FIELDS = [
  ['watts', 'Watts', 10, 3000, 10, v => `${v} W`],
  ['hours', 'Hours used a day', 0, 24, 0.5, v => `${v} h`],
  ['days', 'Number of days', 1, 31, 1, v => v],
  ['quantity', 'Quantity', 1, 10, 1, v => v]
];

function BillExplainer({ profile }) {
  const [item, setItem] = useState(EXAMPLES[0][1]);
  const isGuest = !profile?.provider_id;

  const [guestProvider, setGuestProvider] = useState('VECO');

  const {
    providers,
    loading: providersLoading,
    error: providersError
  } = useProviders();

  const supported = providers.filter(p => isSupported(p.id));

  const providerOptions = supported.length
    ? supported.map(p => ({
        id: p.id,
        name: p.name || SUPPORTED_PROVIDERS[p.id]
      }))
    : Object.entries(SUPPORTED_PROVIDERS).map(([id, name]) => ({
        id,
        name
      }));

  const selectedGuestProvider = providerOptions.some(
    p => p.id === guestProvider
  )
    ? guestProvider
    : providerOptions[0]?.id || 'VECO';

  const providerId = isGuest
    ? selectedGuestProvider
    : profile.provider_id;

  const { latest, loading } = useLatestRate(providerId);
  const use = monthlyKwh(item);
  const hourLess = use - monthlyKwh({ ...item, hours: Math.max(0, item.hours - 1) });
  const utility =
    SUPPORTED_PROVIDERS[providerId] || providerId;
  const active = EXAMPLES.find(([, v]) => v === item)?.[0];

  return (
    <section className="wws-section" aria-labelledby="wws-bill">
      <h2 id="wws-bill">Understanding your electricity bill</h2>
      <div className="wwu-grid even wws-bill">
        <div>
          <dl className="wws-terms">
            <div>
              <dt>What is a kWh?</dt>
              <dd>A kilowatt-hour is the unit you’re billed in. It’s 1,000 watts running for one hour.</dd>
            </div>
            <div>
              <dt>What do watts tell you?</dt>
              <dd>How fast an appliance uses electricity. A 1,000 W iron uses as much in one hour as a 50 W fan does in 20.</dd>
            </div>
            <div>
              <dt>Why do hours matter?</dt>
              <dd>Usage builds up for as long as something is on. Twice the hours means twice the kWh, and twice the cost.</dd>
            </div>
            <div>
              <dt>Where does the rate come in?</dt>
              <dd>Your bill is roughly your kWh times the rate per kWh. When the rate rises, the same usage costs more.</dd>
            </div>
          </dl>
        </div>

        <Card title="See how it adds up" note="Move the sliders to try your own appliance.">

          {isGuest && (
            <div className="wws-provider-picker">

              <label htmlFor="wws-guest-provider">
                Electricity provider
              </label>

              <select
                id="wws-guest-provider"
                value={selectedGuestProvider}
                onChange={e => setGuestProvider(e.target.value)}
              >
                {providerOptions.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

              {providersLoading && (
                <p className="wwu-note">
                  Loading electricity providers...
                </p>
              )}

              {providersError && (
                <p className="wwu-note">
                  Showing supported providers.
                  Rates depend on backend availability.
                </p>
              )}

            </div>
          )}

          <div className="wwu-segment wws-examples" role="group" aria-label="Example appliances">
            {EXAMPLES.map(([name, values]) => (
              <button key={name} type="button" aria-pressed={active === name} onClick={() => setItem(values)}>
                {name}
              </button>
            ))}
          </div>
          <div className="wws-sliders">
            {FIELDS.map(([key, label, min, max, step, show]) => (
              <label key={key}>
                <span className="wwu-row"><span>{label}</span><strong>{show(item[key])}</strong></span>
                <input
                  type="range" min={min} max={max} step={step} value={item[key]}
                  aria-label={label}
                  onChange={e => setItem({ ...item, [key]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <div className="wws-answer" aria-live="polite">
            <div><span>Uses in a month</span><strong>{kwh(use, 2)}</strong></div>
            <div>
              <span>Costs about</span>
              <strong>{latest ? money(use * latest.rate) : loading ? '…' : 'Rate unavailable'}</strong>
            </div>
          </div>
          <p className="wwu-note">
            {latest && `At ${money(latest.rate)} per kWh, the latest recorded ${utility} rate (${monthLabel(latest.date)}). `}
            {latest && item.hours >= 1 && `One hour less a day would save about ${money(hourLess * latest.rate)}.`}
          </p>
        </Card>
      </div>

      <figure className="wws-formula">
        <figcaption>The formula</figcaption>
        <p>Monthly Energy Consumption (kWh) = (Watts × Hours Used × Number of Days × Quantity) / 1000</p>
        <p className="wws-worked">
          {kwh(use, 2)} = ({item.watts} × {item.hours} × {item.days} × {item.quantity}) / 1000
        </p>
      </figure>
    </section>
  );
}

function Reminders({ go }) {
  const [index, setIndex] = useState(0);
  return (
    <section className="wws-reminder" aria-labelledby="wws-reminder">
      <BulbArt/>
      <div>
        <h2 id="wws-reminder">WattWise reminder</h2>
        <p className="wws-quote" aria-live="polite" key={index}>{REMINDERS[index]}</p>
        <div className="wws-actions">
          <button type="button" className="wwu-btn" onClick={() => setIndex(i => (i + 1) % REMINDERS.length)}>
            <RefreshCw size={16}/> Another reminder
          </button>
          <button type="button" className="wwu-btn primary" onClick={() => go('Simulator')}>
            See what a change would save
          </button>
        </div>
      </div>
    </section>
  );
}

export default function SaveElectricity({ session, profile, go }) {
  const uid = session?.user?.id || 'guest';
  const [done, setDone] = useState(() => loadDone(uid));

  useEffect(() => {
    try {
      localStorage.setItem(storageKey(uid), JSON.stringify(done));
    } catch {
      // storage full or blocked: ticks still work for this visit
    }
  }, [uid, done]);

  const toggle = id =>
    setDone(list => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]));

  return (
    <div className={`wwu wws${session ? "" : " wws-public"}`}>
      <section className="wwu-hero split wws-hero">
        <div>
          <h2>Small habits, smaller bills</h2>
          <p className="wwu-hero-text">
            You pay for every kilowatt-hour your home uses. Cut the ones nobody needs and your
            monthly bill drops, without giving up comfort.
          </p>
          <p className="wwu-hero-text">
            Using less also eases demand on the power supply we all share, especially on hot days.
          </p>
        </div>
        <HeroArt/>
      </section>

      <section className="wws-section" aria-labelledby="wws-appliances">
        <div className="wws-head">
          <h2 id="wws-appliances">Tips for each appliance</h2>
          <Progress done={done}/>
        </div>
        <div className="wws-cards">
          {APPLIANCE_TIPS.map(a => (
            <article key={a.id} className={`wws-card ${a.wide ? 'wide' : ''}`}>
              <div className="wws-art"><SavingArt name={a.id}/></div>
              <div className="wws-card-body">
                <h3>{a.name}</h3>
                <p>{a.why}</p>
                <div className="wws-tips">
                  {a.tips.map(([id, text]) => (
                    <Tip key={id} id={id} done={done} onToggle={toggle}>{text}</Tip>
                  ))}
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="wws-section" aria-labelledby="wws-habits">
        <h2 id="wws-habits">Everyday habits that help</h2>
        <ul className="wws-habits">
          {HABITS.map(([id, Icon, title, text]) => (
            <li key={id}>
              <Icon size={24} aria-hidden="true"/>
              <Tip id={id} done={done} onToggle={toggle}><strong>{title}</strong>{text}</Tip>
            </li>
          ))}
        </ul>
      </section>

      <BillExplainer profile={profile}/>
      <Reminders go={go}/>
    </div>
  );
}
