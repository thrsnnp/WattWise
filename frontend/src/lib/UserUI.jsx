import { CircleCheck, TriangleAlert, CircleAlert } from 'lucide-react';
import { pesos } from './format';
import './UserUI.css';

// Building blocks shared by Overview, Budget and Simulator.

export function Card({ title, note, action, children, className = '', ...rest }) {
  return (
    <section className={`wwu-card ${className}`} {...rest}>
      {(title || action) && (
        <div className="wwu-card-head">
          <div>
            {title && <h2>{title}</h2>}
            {note && <p className="wwu-note">{note}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const STATUS = {
  under: { Icon: CircleCheck, text: 'Within budget' },
  near: { Icon: TriangleAlert, text: 'Close to your budget' },
  over: { Icon: CircleAlert, text: 'Over budget' }
};

export function StatusPill({ level }) {
  const { Icon, text } = STATUS[level];
  return (
    <span className={`wwu-status ${level}`}>
      <Icon size={16} aria-hidden="true"/> {text}
    </span>
  );
}

/**
 * The bill meter: an amount filling a track, with a tick where the target sits.
 * The track always has room past the target, so going over is visible.
 */
export function BillMeter({ amount, target, level, label, targetLabel = 'Budget' }) {
  const max = Math.max(amount, target) * 1.12 || 1;
  const at = 100 * target / max;
  return (
    <div className={`wwu-meter ${level}`}>
      <div
        className="wwu-meter-track"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={Math.round(max)}
        aria-valuenow={Math.round(amount)}
        aria-valuetext={`${pesos(amount)} against ${targetLabel.toLowerCase()} of ${pesos(target)}`}
      >
        <div className="wwu-meter-fill" style={{ width: `${100 * amount / max}%` }}/>
        <i style={{ left: `${at}%` }}/>
      </div>
      <div className="wwu-meter-target">
        <span style={{ '--at': `${at}%` }}>{targetLabel} {pesos(target)}</span>
      </div>
    </div>
  );
}

export function ChartTip({ active, payload, render }) {
  if (!active || !payload?.length) return null;
  return <div className="wwu-tip">{render(payload[0].payload)}</div>;
}

// The same numbers as a chart, for anyone who prefers or needs a table.
export function DataTable({ columns, rows }) {
  return (
    <details className="wwu-table">
      <summary>View as a table</summary>
      <div>
        <table>
          <thead><tr>{columns.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
    </details>
  );
}
