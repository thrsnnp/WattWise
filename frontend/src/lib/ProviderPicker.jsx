import { groupByProvince, regionLabel, visibleRegionId } from './providers';
import './providers.css';

/**
 * Region + provider selector.
 * value/onChange: provider id. `allowed` optionally restricts selectable ids.
 */
export default function ProviderPicker({
  value, onChange, providers, regions, allowed, idPrefix = 'provider',
  className = '', compact = false
}) {
  const usable = providers.filter(p =>
    p.available !== false && (!allowed || allowed.includes(p.id))
  );
  const current = usable.find(p => p.id === value);
  const region = current?.region || visibleRegionId(regions, usable);
  const inRegion = usable.filter(p => p.region === region);
  const visibleRegions = regions.filter(r => usable.some(p => p.region === r.id));

  function pickRegion(id) {
    const first = usable.find(p => p.region === id);
    if (first) onChange(first.id);
  }

  return (
    <div className={`ww-provider-picker ${compact ? 'compact' : ''} ${className}`}>
      {visibleRegions.length > 1 && (
        <label htmlFor={`${idPrefix}-region`}>
          <span>Area</span>
          <select
            id={`${idPrefix}-region`}
            value={region}
            onChange={e => pickRegion(e.target.value)}
          >
            {visibleRegions.map(r => (
              <option key={r.id} value={r.id}>{regionLabel(r)}</option>
            ))}
          </select>
        </label>
      )}
      <label htmlFor={`${idPrefix}-select`}>
        <span>Electricity provider</span>
        <select
          id={`${idPrefix}-select`}
          value={inRegion.some(p => p.id === value) ? value : ''}
          onChange={e => onChange(e.target.value)}
          disabled={!inRegion.length}
        >
          {!inRegion.some(p => p.id === value) && (
            <option value="" disabled>{inRegion.length ? 'Select provider' : 'Loading…'}</option>
          )}
          {groupByProvince(inRegion).map(g => (
            <optgroup key={g.province} label={g.province}>
              {g.providers.map(p => (
                <option key={p.id} value={p.id}>
                  {p.short_name !== p.name ? `${p.short_name} · ${p.name}` : p.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
    </div>
  );
}
