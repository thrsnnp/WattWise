import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Search,
  RefreshCw,
  ClipboardList,
  ShieldOff,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  X
} from 'lucide-react';

import { supabase } from '../lib/supabase';
import './AdminActivityLogs.css';

const PAGE_SIZE = 10;

function actionLabel(action) {
  const labels = {
    USER_SUSPENDED: 'Account suspended',
    USER_REACTIVATED: 'Account reactivated',
    RATE_ADDED: 'Rate added',
    RATE_UPDATED: 'Rate updated',
    MODEL_RETRAINED: 'Model retrained'
  };

  return labels[action] ||
    String(action || 'Unknown action')
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/^./, c => c.toUpperCase());
}

function formatDate(value) {
  if (!value) return 'Not available';

  return new Date(value).toLocaleString('en-PH', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

function targetName(log) {
  if (log.action === 'MODEL_RETRAINED') return `${log.details?.provider_id} · v${log.details?.model_version}`;
  if (log.details?.provider_id) return `${log.details.provider_id} · ${log.details.rate_month || ""}`;
  return log.details?.target_name ||
    log.target_name ||
    (log.target_user_id ? 'Unnamed user' : 'Not applicable');
}

function actionClass(action) {
  if (action === 'USER_SUSPENDED') return 'suspended';
  if (action === 'USER_REACTIVATED') return 'reactivated';
  return 'neutral';
}

export default function AdminActivityLogs() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('all');
  const [date, setDate] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);

  const dialogRef = useRef(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const { data, error: rpcError } =
        await supabase.rpc('admin_get_activity_logs');

      if (rpcError) throw rpcError;

      setLogs(Array.isArray(data) ? data : []);
      setPage(1);
    } catch (err) {
      setLogs([]);
      setError(err.message || 'Unable to load activity logs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    setPage(1);
  }, [search, action, date]);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (selected && dialog && !dialog.open) {
      dialog.showModal();
    } else if (!selected && dialog?.open) {
      dialog.close();
    }
  }, [selected]);

  const actionOptions = [
    ...new Set(logs.map(log => log.action).filter(Boolean))
  ].sort();

  const filtered = logs.filter(log => {
    const query = search.trim().toLowerCase();

    const searchable = [
      log.id,
      log.action,
      actionLabel(log.action),
      log.admin_name,
      targetName(log),
      log.target_user_id,
      log.details?.reason
    ].filter(Boolean).join(' ').toLowerCase();

    const localDate = log.created_at
      ? new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Manila',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit'
        }).format(new Date(log.created_at))
      : '';

    return (
      (!query || searchable.includes(query)) &&
      (action === 'all' || log.action === action) &&
      (!date || localDate === date)
    );
  });

  const totalPages = Math.max(
    1, Math.ceil(filtered.length / PAGE_SIZE)
  );

  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;

  const visible = filtered.slice(
    start, start + PAGE_SIZE
  );

  const cards = [
    {
      label: 'Recent activities',
      value: logs.length,
      icon: ClipboardList
    },
    {
      label: 'Account suspensions',
      value: logs.filter(
        l => l.action === 'USER_SUSPENDED'
      ).length,
      icon: ShieldOff
    },
    {
      label: 'Account reactivations',
      value: logs.filter(
        l => l.action === 'USER_REACTIVATED'
      ).length,
      icon: ShieldCheck
    }
  ];

  return (
    <div className="ww-logs">

      <p>
        Monitor administrative actions and account changes.
      </p>

      <div className="ww-logs-cards">
        {cards.map(({ label, value, icon: Icon }) => (
          <article key={label}>
            <div className="ww-logs-card-label">
              <span>{label}</span>
              <Icon size={21} />
            </div>
            <strong>
              {loading ? '...' : error ? '—' : value}
            </strong>
          </article>
        ))}
      </div>

      <section className="ww-admin-panel">

        <div className="ww-logs-toolbar">
          <div>
            <h2>Activity history</h2>
            <p>Review recent administrative actions.</p>
          </div>

          <button
            className="ww-admin-refresh"
            onClick={loadLogs}
            disabled={loading}
          >
            <RefreshCw size={17} />
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        <div className="ww-logs-filters">

          <div className="ww-logs-search">
            <Search size={19} />
            <input
              aria-label="Search activity logs"
              placeholder="Search activities..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          <select
            aria-label="Filter by action"
            value={action}
            onChange={e => setAction(e.target.value)}
          >
            <option value="all">All actions</option>
            {actionOptions.map(value => (
              <option key={value} value={value}>
                {actionLabel(value)}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Filter by date"
            value={date}
            onChange={e => setDate(e.target.value)}
          />

          {(search || action !== 'all' || date) && (
            <button
              className="ww-logs-view"
              onClick={() => {
                setSearch('');
                setAction('all');
                setDate('');
              }}
            >
              Clear
            </button>
          )}

        </div>

        {error ? (
          <p role="alert" className="ww-admin-error">
            {error}
          </p>
        ) : loading ? (
          <div className="ww-logs-empty">
            Loading activity logs...
          </div>
        ) : (
          <>
            <div className="ww-logs-table-wrap">
              <table className="ww-logs-table">
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Administrator</th>
                    <th>Target</th>
                    <th>Date and time</th>
                    <th>Details</th>
                  </tr>
                </thead>

                <tbody>
                  {visible.map(log => (
                    <tr key={log.id}>
                      <td>
                        <span className={
                          'ww-logs-badge ' +
                          actionClass(log.action)
                        }>
                          {actionLabel(log.action)}
                        </span>
                      </td>

                      <td>{log.admin_name || 'Unknown'}</td>
                      <td>{targetName(log)}</td>
                      <td>{formatDate(log.created_at)}</td>

                      <td>
                        <button
                          className="ww-logs-view"
                          onClick={() => setSelected(log)}
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}

                  {!visible.length && (
                    <tr>
                      <td colSpan={5}>
                        <div className="ww-logs-empty">
                          No matching activities found.
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="ww-logs-pagination">
              <span>
                Showing {filtered.length ? start + 1 : 0}
                {'–'}
                {Math.min(start + PAGE_SIZE, filtered.length)}
                {' of '}{filtered.length} activities
              </span>

              <div>
                <button
                  aria-label="Previous page"
                  disabled={currentPage <= 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  <ChevronLeft size={18} />
                </button>

                <span className="ww-logs-page-number">
                  {currentPage} / {totalPages}
                </span>

                <button
                  aria-label="Next page"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage(currentPage + 1)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          </>
        )}

        <p className="ww-logs-limit">
          Showing up to the latest 200 recorded activities.
          All timestamps use Philippine time.
        </p>

      </section>

      <section className="ww-admin-panel ww-logs-privacy">
        <ShieldCheck size={23} />
        <div>
          <h2>Audit integrity</h2>
          <p>
            Activity logs are read-only in this interface.
            Administrative actions are recorded for
            accountability and security.
          </p>
        </div>
      </section>

      <dialog
        ref={dialogRef}
        className="ww-logs-dialog"
        onCancel={e => {
          e.preventDefault();
          setSelected(null);
        }}
        onClick={e => {
          if (e.target === e.currentTarget) {
            setSelected(null);
          }
        }}
      >
        {selected && (
          <>
            <header className="ww-logs-dialog-header">
              <div>
                <h2>Activity details</h2>
                <p>Audit record #{selected.id}</p>
              </div>

              <button
                aria-label="Close activity details"
                onClick={() => setSelected(null)}
              >
                <X size={22} />
              </button>
            </header>

            <div className="ww-logs-dialog-body">

              <div className="ww-logs-detail-grid">
                {[
                  ['Action', actionLabel(selected.action)],
                  ['Administrator', selected.admin_name],
                  ['Target', targetName(selected)],
                  ...(selected.action === 'MODEL_RETRAINED' ? [['Model version', selected.details.model_version], ['Selected model', selected.details.selected_model], ['Baseline MAE', selected.details.baseline_mae], ['Selected MAE', selected.details.selected_mae], ['Dataset end', selected.details.dataset_end], ['Improvement (%)', selected.details.improvement_percent]] : selected.details?.provider_id ? [['Previous rate', selected.details.old_rate], ['New rate', selected.details.new_rate], ['Source URL', selected.details.source_url], ['Remarks', selected.details.remarks]] : [['New status', selected.details?.new_status]]),
                  ['Date and time', formatDate(selected.created_at)],
                  ['Record ID', selected.id]
                ].map(([label, value]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <strong>{value ?? 'Not available'}</strong>
                  </div>
                ))}
              </div>

              <div className="ww-logs-reason">
                <span>Reason for action</span>
                <p>
                  {selected.details?.reason ||
                    'No reason recorded.'}
                </p>
              </div>

              <div className="ww-logs-reason">
                <span>Target account ID</span>
                <p>
                  {selected.target_user_id || 'Not applicable'}
                </p>
              </div>

            </div>

            <footer className="ww-logs-dialog-footer">
              <button
                className="ww-logs-view"
                onClick={() => setSelected(null)}
              >
                Close
              </button>
            </footer>
          </>
        )}
      </dialog>

    </div>
  );
}
