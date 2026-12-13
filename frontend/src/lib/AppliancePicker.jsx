import { useMemo, useState } from 'react';
import { Search, Plus, PlusCircle } from 'lucide-react';
import { CATEGORIES, CATALOG } from './applianceCatalog';
import { LIMITS } from './applianceMath';
import { ICONS } from './applianceIcons';

const blankCustom = { name: '', watts: '', hours: 4 };

/**
 * Searchable appliance catalog with a custom-appliance form.
 * Calls onAdd({ name, category, watts, hours, range? }). Render inside `.ac`.
 */
export default function AppliancePicker({
  onAdd, countByName = {}, title = 'Select appliances'
}) {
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

  // ---- custom appliance ----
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
    onAdd({ name, category: 'custom', watts, hours });
    setCustom(blankCustom);
    setCustomError('');
    setCustomOpen(false);
  }

  return (
    <section className="ac-card ac-catalog" aria-labelledby="ac-catalog-title">
      <div className="ac-card-head">
        <h2 id="ac-catalog-title">{title}</h2>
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
                onClick={() => onAdd({
                  name: item.name, category: item.category, watts: item.watts,
                  range: item.range, hours: item.hours
                })}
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
  );
}
