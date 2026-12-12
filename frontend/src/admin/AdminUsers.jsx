
import { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import { Search, RefreshCw, Users, Shield, User } from 'lucide-react';
import { supabase } from '../lib/supabase';

const PAGE_SIZE = 10;

const formatDate = value => {
  if (!value) return 'Never';
  return new Date(value).toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
};

export default function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [page, setPage] = useState(1);
  const dialogRef = useRef(null);
  const [statusAction, setStatusAction] = useState(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setStatusAction(null);
    setReason('');
    setActionError('');
  }, [selected]);

  useEffect(() => {
    setPage(1);
  }, [search, role, status]);

  useEffect(() => {
    if (!selected) return;

    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;

    dialog.showModal();
    document.body.style.overflow = 'hidden';

    return () => {
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [selected]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    setSelected(null);

    try {
      const { data, error } =
        await supabase.rpc('admin_get_users');

      if (error) throw error;
      setUsers(Array.isArray(data) ? data : []);
    } catch (err) {
      setUsers([]);
      setError(err.message || 'Unable to load accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const updateAccountStatus = async () => {
    if (!selected || selected.role !== 'user'
        || !statusAction || saving) return;

    if (reason.trim().length < 5
        || reason.trim().length > 500) {
      setActionError('Enter a reason of 5 to 500 characters.');
      return;
    }

    setSaving(true);
    setActionError('');
    setNotice('');

    try {
      const suspend = statusAction === 'suspend';

      const { data, error } = await supabase.rpc(
        'admin_set_user_status',
        {
          p_user_id: selected.id,
          p_suspend: suspend,
          p_reason: reason.trim()
        }
      );

      if (error) throw error;
      if (!data?.success) {
        throw new Error('Account update was unsuccessful.');
      }

      setSelected(null);
      setStatusAction(null);
      setReason('');

      await loadUsers();

      setNotice(
        suspend
          ? 'Account suspended successfully.'
          : 'Account reactivated successfully.'
      );

    } catch (err) {
      setActionError(
        err.message || 'Unable to update account status.'
      );
    } finally {
      setSaving(false);
    }
  };

  const filtered = users.filter(u => {
    const query = search.trim().toLowerCase();

    const matchesSearch = [
      u.full_name,
      u.email,
      u.provider_name
    ].some(value =>
      String(value || '').toLowerCase().includes(query)
    );

    return matchesSearch
      && (role === 'all' || u.role === role)
      && (status === 'all' || u.status === status);
  });

  const totalPages = Math.max(
    1, Math.ceil(filtered.length / PAGE_SIZE)
  );

  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;

  const visibleUsers = filtered.slice(
    startIndex,
    startIndex + PAGE_SIZE
  );

  const pageNumbers = [...new Set([
    1,
    currentPage - 1,
    currentPage,
    currentPage + 1,
    totalPages
  ])].filter(n => n >= 1 && n <= totalPages)
    .sort((a, b) => a - b);

  useEffect(() => {
    setPage(previous => Math.min(previous, totalPages));
  }, [totalPages]);

  const stats = [
    {
      label: 'Total accounts',
      value: users.length,
      icon: Users
    },
    {
      label: 'Regular users',
      value: users.filter(u => u.role === 'user').length,
      icon: User
    },
    {
      label: 'Administrators',
      value: users.filter(u => u.role === 'admin').length,
      icon: Shield
    },
    {
      label: 'Active accounts',
      value: users.filter(u => u.status === 'Active').length,
      icon: Users
    }
  ];

  return (
    <>
      <p>Manage and monitor registered WattWise accounts.</p>

      {notice && (
        <div className="ww-status-success" role="status">
          <span>{notice}</span>
          <button
            aria-label="Dismiss notification"
            onClick={() => setNotice('')}
          >
            <X size={18} />
          </button>
        </div>
      )}

      <div className="ww-admin-cards">
        {stats.map(({ label, value, icon: Icon }) => (
          <article key={label}>
            <div className="ww-users-stat-label">
              <span>{label}</span>
              <Icon size={20} />
            </div>
            <h2>{loading ? '...' : error ? '—' : value}</h2>
          </article>
        ))}
      </div>

      <section className="ww-admin-panel">
        <div className="ww-users-heading">
          <div>
            <h2>Registered accounts</h2>
            <p>View account information and status.</p>
          </div>

          <button
            className="ww-admin-refresh"
            onClick={loadUsers}
            disabled={loading}
          >
            <RefreshCw size={16} />
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>

        <div className="ww-users-filters">
          <div className="ww-users-search">
            <Search size={18} />
            <input
              aria-label="Search accounts"
              placeholder="Search name, email or provider..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          <select
            aria-label="Filter by role"
            value={role}
            onChange={e => setRole(e.target.value)}
          >
            <option value="all">All roles</option>
            <option value="admin">Administrator</option>
            <option value="user">Regular user</option>
          </select>

          <select
            aria-label="Filter by status"
            value={status}
            onChange={e => setStatus(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="Active">Active</option>
            <option value="Unconfirmed">Unconfirmed</option>
            <option value="Suspended">Suspended</option>
          </select>
        </div>

        {error && (
          <p role="alert" className="ww-admin-error">
            {error}
          </p>
        )}

        <div className="ww-users-table-wrap">
          <table className="ww-users-table">
            <thead>
              <tr>
                <th>Account</th>
                <th>Role</th>
                <th>Provider</th>
                <th>Status</th>
                <th>Registered</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {visibleUsers.map(u => (
                <tr key={u.id}>
                  <td>
                    <div className="ww-users-account">
                      <div className="ww-users-avatar">
                        {(u.full_name || u.email || 'U')
                          .charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <strong>{u.full_name || 'Unnamed user'}</strong>
                        <span>{u.email || 'No email'}</span>
                      </div>
                    </div>
                  </td>

                  <td>
                    <span className={
                      'ww-user-role ' + u.role
                    }>
                      {u.role === 'admin' ? 'Admin' : 'User'}
                    </span>
                  </td>

                  <td>
                    {u.provider_name || u.provider_id || 'Not selected'}
                  </td>

                  <td>
                    <span className={
                      'ww-user-status ' +
                      String(u.status).toLowerCase()
                    }>
                      {u.status}
                    </span>
                  </td>

                  <td>{formatDate(u.created_at)}</td>

                  <td>
                    <button
                      className="ww-users-view"
                      onClick={() => setSelected(u)}
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}

              {!filtered.length && (
                <tr>
                  <td colSpan="6" className="ww-users-empty">
                    {loading
                      ? 'Loading accounts...'
                      : error
                        ? 'Accounts unavailable.'
                        : 'No matching accounts found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="ww-users-pagination">
          <p className="ww-users-count">
            {filtered.length
              ? `Showing ${startIndex + 1}-${Math.min(
                  startIndex + PAGE_SIZE, filtered.length
                )} of ${filtered.length} accounts`
              : 'Showing 0 accounts'}
            {filtered.length !== users.length
              ? ` (${users.length} total)`
              : ''}
          </p>

          <nav aria-label="Account pagination"
            className="ww-page-buttons">

            <button
              aria-label="Previous page"
              disabled={currentPage === 1 || loading}
              onClick={() => setPage(currentPage - 1)}
            >
              <ChevronLeft size={17} />
            </button>

            {pageNumbers.map((n, index) => (
              <span className="ww-page-item" key={n}>
                {index > 0 &&
                  n - pageNumbers[index - 1] > 1 && (
                    <span className="ww-page-ellipsis">...</span>
                  )}

                <button
                  className={currentPage === n ? 'active' : ''}
                  aria-current={currentPage === n ? 'page' : undefined}
                  disabled={loading}
                  onClick={() => setPage(n)}
                >
                  {n}
                </button>
              </span>
            ))}

            <button
              aria-label="Next page"
              disabled={currentPage === totalPages || loading}
              onClick={() => setPage(currentPage + 1)}
            >
              <ChevronRight size={17} />
            </button>
          </nav>
        </div>
      </section>

      {selected && createPortal(
        <dialog
          ref={dialogRef}
          className="ww-user-dialog"
          aria-labelledby="ww-user-dialog-title"
          onCancel={e => {
            e.preventDefault();
            if (!saving) setSelected(null);
          }}
          onClick={e => {
            if (!saving && e.target === e.currentTarget) {
              setSelected(null);
            }
          }}
        >
          <div className="ww-user-dialog-content">
            <div className="ww-user-dialog-header">
              <div className="ww-user-dialog-identity">
                <div className="ww-users-avatar">
                  {(selected.full_name || selected.email || 'U')
                    .charAt(0).toUpperCase()}
                </div>

                <div>
                  <h2 id="ww-user-dialog-title">
                    Account details
                  </h2>
                  <p>Registered user information</p>
                </div>
              </div>

              <button
                className="ww-dialog-close"
                aria-label="Close account details"
                disabled={saving}
                onClick={() => setSelected(null)}
                autoFocus
              >
                <X size={21} />
              </button>
            </div>

            <div className="ww-users-details">
              {[
                ['Full name', selected.full_name],
                ['Email', selected.email],
                ['Role', selected.role === 'admin'
                  ? 'Administrator' : 'Regular user'],
                ['Status', selected.status],
                ['Provider', selected.provider_name
                  || selected.provider_id || 'Not selected'],
                ['Registered', formatDate(selected.created_at)],
                ['Last sign-in', formatDate(selected.last_sign_in_at)],
                ['Email verified', selected.email_confirmed
                  ? 'Yes' : 'No']
              ].map(([label, value]) => (
                <div key={label}>
                  <span>{label}</span>
                  <strong>{value || 'Not available'}</strong>
                </div>
              ))}
            </div>

            {selected.role === 'user' ? (
              <section className="ww-account-management">
                <h3>Account management</h3>

                {!statusAction ? (
                  <>
                    <p>
                      {selected.status === 'Suspended'
                        ? 'Restore access to this account.'
                        : 'Restrict account access without deleting saved records.'}
                    </p>

                    <button
                      className={
                        selected.status === 'Suspended'
                          ? 'ww-reactivate-button'
                          : 'ww-suspend-button'
                      }
                      onClick={() => {
                        setStatusAction(
                          selected.status === 'Suspended'
                            ? 'reactivate' : 'suspend'
                        );
                        setReason('');
                        setActionError('');
                      }}
                    >
                      {selected.status === 'Suspended'
                        ? 'Reactivate account'
                        : 'Suspend account'}
                    </button>
                  </>
                ) : (
                  <div className="ww-status-confirmation">
                    <h3>
                      {statusAction === 'suspend'
                        ? 'Confirm account suspension'
                        : 'Confirm account reactivation'}
                    </h3>

                    <p>
                      {statusAction === 'suspend'
                        ? 'This account will lose access to protected household records until reactivated.'
                        : 'This will remove the account suspension. Normal authentication requirements still apply.'}
                    </p>

                    <label htmlFor="ww-status-reason">
                      Reason for this action *
                    </label>

                    <textarea
                      id="ww-status-reason"
                      rows={3}
                      maxLength={500}
                      value={reason}
                      disabled={saving}
                      placeholder="Enter the reason..."
                      onChange={e => setReason(e.target.value)}
                    />

                    <small>{reason.length}/500 characters</small>

                    <p className="ww-status-audit-note">
                      This action will be recorded in Activity Logs.
                    </p>

                    {actionError && (
                      <p role="alert" className="ww-admin-error">
                        {actionError}
                      </p>
                    )}

                    <div className="ww-status-actions">
                      <button
                        className="ww-users-view"
                        disabled={saving}
                        onClick={() => {
                          setStatusAction(null);
                          setReason('');
                          setActionError('');
                        }}
                      >
                        Cancel
                      </button>

                      <button
                        className={
                          statusAction === 'suspend'
                            ? 'ww-suspend-button'
                            : 'ww-reactivate-button'
                        }
                        disabled={
                          saving || reason.trim().length < 5
                        }
                        onClick={updateAccountStatus}
                      >
                        {saving
                          ? 'Processing...'
                          : statusAction === 'suspend'
                            ? 'Confirm suspension'
                            : 'Confirm reactivation'}
                      </button>
                    </div>
                  </div>
                )}
              </section>
            ) : (
              <div className="ww-admin-protected">
                Administrator account — protected from
                suspension through this interface.
              </div>
            )}

            <div className="ww-user-dialog-footer">
              <button
                className="ww-users-view"
                disabled={saving}
                onClick={() => setSelected(null)}
              >
                Close
              </button>
            </div>
          </div>
        </dialog>,
        document.body
      )}
    </>
  );
}
