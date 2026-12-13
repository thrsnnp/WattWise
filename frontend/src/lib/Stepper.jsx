import { Minus, Plus } from 'lucide-react';
import { clamp } from './applianceMath';

export default function Stepper({ label, value, onChange, min, max, step, integer, unit }) {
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
