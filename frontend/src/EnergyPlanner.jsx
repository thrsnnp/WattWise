import { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { savedMonthlyKwh } from './lib/applianceMath';

// The saved appliance list on the Appliances page. Overview, Budget and
// Simulator read the same Supabase records.
export default function EnergyPlanner({ session }) {
  const uid = session.user.id;
  const [items, setItems] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('appliances').select('*').eq('user_id', uid);
    if (error) throw error;
    return data || [];
  }, [uid]);

  useEffect(() => {
    let active = true;
    load()
      .then(list => { if (active) setItems(list); })
      .catch(e => { if (active) setMessage(e.message); });
    return () => { active = false; };
  }, [load]);

  async function run(task) {
    setBusy(true);
    setMessage('');
    try { await task(); }
    catch (e) { setMessage(e.message); }
    finally { setBusy(false); }
  }

  const setEssential = (id, value) => {
    setItems(list => list.map(x => (x.id === id ? { ...x, is_essential: value } : x)));
    run(async () => {
      const { error } = await supabase.from('appliances')
        .update({ is_essential: value }).eq('id', id).eq('user_id', uid);
      if (error) {
        setItems(await load());
        throw error;
      }
    });
  };

  const remove = id => {
    if (!window.confirm('Remove appliance?')) return;
    run(async () => {
      const { error } = await supabase.from('appliances').delete().eq('id', id).eq('user_id', uid);
      if (error) throw error;
      setItems(await load());
    });
  };

  return (
    <article className="panel">
      <h2>My saved appliances</h2>
      {message && <p role="status">{message}</p>}
      {!items.length && (
        <p>No saved appliances yet. Add appliances above, then choose Save to my appliances.</p>
      )}
      {items.map(a => (
        <div className="result" key={a.id}>
          <span className="ww-saved-text">
            {a.name}{+a.quantity > 1 && ` ×${a.quantity}`} · {+a.wattage} W · {+a.hours_per_day} h/day
            {' '}· {a.days_per_month} days · {savedMonthlyKwh(a).toFixed(2)} kWh/month
          </span>
          <span className="ww-saved-actions">
            <label className="ww-saved-essential">
              <input
                type="checkbox" checked={a.is_essential !== false} disabled={busy}
                onChange={e => setEssential(a.id, e.target.checked)}
              /> Essential
            </label>
            <button disabled={busy} onClick={() => remove(a.id)}>Remove</button>
          </span>
        </div>
      ))}
    </article>
  );
}
