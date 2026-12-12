import AdminSettings from './AdminSettings';
import AdminSystem from './AdminSystem';
import AdminModels from './AdminModels';
import AdminRates from './AdminRates';
import AdminProviders from './AdminProviders';
import AdminActivityLogs from './AdminActivityLogs';
import AdminUsers from './AdminUsers';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import {
  Zap,
  LayoutDashboard,
  Users,
  Building2,
  Database,
  BrainCircuit,
  Activity,
  ClipboardList,
  Settings,
  LogOut
} from 'lucide-react';

import './AdminDashboard.css';

const modules = [
  { name: 'Overview', icon: LayoutDashboard },
  { name: 'User Management', icon: Users },
  { name: 'Electricity Providers', icon: Building2 },
  { name: 'Rate Management', icon: Database },
  { name: 'ML Model Monitoring', icon: BrainCircuit },
  { name: 'System Monitoring', icon: Activity },
  { name: 'Activity Logs', icon: ClipboardList },
  { name: 'Settings', icon: Settings }
];

export default function AdminDashboard({
  profile,
  onLogout,
  onProfileUpdate
}) {
  const [page, setPage] = useState('Overview');
  const [stats, setStats] = useState(null);
  const [health, setHealth] = useState('Checking');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const { data, error: rpcError } =
        await supabase.rpc('admin_get_overview');

      if (rpcError) throw rpcError;
      setStats(data);
    } catch (err) {
      setStats(null);
      setError(err.message || 'Unable to load statistics.');
    } finally {
      setLoading(false);
    }

    setHealth('Checking');

    try {
      const baseUrl = (
        import.meta.env.VITE_API_URL ||
        'http://localhost:8000'
      ).replace(/\/$/, '');

      const response = await fetch(
        `${baseUrl}/api/health`,
        { signal: AbortSignal.timeout(8000) }
      );

      if (!response.ok) throw new Error('Backend unavailable');

      await response.json();
      setHealth('Online');
    } catch {
      setHealth('Unavailable');
    }
  }, []);

  useEffect(() => {
    if (profile?.role === 'admin' && page === 'Overview') {
      loadOverview();
    }
  }, [profile?.role, page, loadOverview]);

  const cards = [
    {
      label: 'Registered Users',
      value: stats?.total_users,
      detail: stats
        ? `${stats.regular_users} users / ${stats.admin_users} admin`
        : 'Account statistics'
    },
    {
      label: 'Saved Bills',
      value: stats?.total_bills,
      detail: 'Total saved electricity bills'
    },
    {
      label: 'Electricity Providers',
      value: stats?.total_providers,
      detail: 'Registered utility providers'
    },
    {
      label: 'System Health',
      value: health,
      detail: 'Backend connectivity'
    }
  ];

  if (profile?.role !== 'admin') {
    return <p>Access denied.</p>;
  }

  return (
    <div className="ww-admin">
      <aside className="ww-admin-sidebar">
        <div className="ww-admin-brand">
          <Zap fill="#ffd84d" color="#ffd84d" />
          <strong>WattWise.</strong>
        </div>

        <p className="ww-admin-label">
          ADMINISTRATION PANEL
        </p>

        <nav>
          {modules.map(({ name, icon: Icon }) => (
            <button
              key={name}
              className={page === name ? 'active' : ''}
              onClick={() => setPage(name)}
            >
              <Icon size={19} />
              {name}
            </button>
          ))}
        </nav>

        <button
          className="ww-admin-logout"
          onClick={onLogout}
        >
          <LogOut size={19} />
          Sign out
        </button>
      </aside>

      <div className="ww-admin-content">
        <div className="ww-admin-header">
          <span>Administration / {page}</span>
          <strong>
            {profile.full_name || 'Administrator'}
          </strong>
        </div>

        <div className="ww-admin-main">
          <small>WATTWISE / ADMINISTRATION</small>

          <h1>{page}</h1>

          {page === 'Overview' ? (
            <>
              <p>
                Monitor and manage the WattWise platform.
              </p>

              <div className="ww-admin-toolbar">
                <span>Platform overview</span>
                <button
                  onClick={loadOverview}
                  disabled={loading}
                  className="ww-admin-refresh"
                >
                  {loading ? 'Refreshing...' : 'Refresh data'}
                </button>
              </div>

              {error && (
                <p role="alert" className="ww-admin-error">
                  {error}
                </p>
              )}

              <div className="ww-admin-cards">
                {cards.map(({ label, value, detail }) => (
                  <article key={label}>
                    <span>{label}</span>
                    <h2 className={
                      value === 'Online'
                        ? 'ww-health-online'
                        : value === 'Unavailable'
                          ? 'ww-health-offline'
                          : ''
                    }>
                      {value ?? (loading ? '...' : '—')}
                    </h2>
                    <small>{detail}</small>
                  </article>
                ))}
              </div>

              <section className="ww-admin-panel">
                <h2>Platform activity</h2>
                <p>Aggregate account and household statistics.</p>

                <div className="ww-admin-activity-grid">
                  {[
                    ['Regular users', stats?.regular_users],
                    ['Administrators', stats?.admin_users],
                    ['Saved appliances', stats?.total_appliances],
                    ['Monthly budgets', stats?.total_budgets]
                  ].map(([label, value]) => (
                    <div key={label}>
                      <span>{label}</span>
                      <strong>{value ?? '—'}</strong>
                    </div>
                  ))}
                </div>
              </section>

              <section className="ww-admin-panel">
                <h2>Data privacy</h2>
                <p>
                  Administrative statistics are aggregated.
                  Private household bills, appliance records
                  and budget details remain protected.
                </p>
              </section>
            </>
          ) : page === 'User Management' ? (
            <AdminUsers />
          ) : page === 'Activity Logs' ? (
            <AdminActivityLogs />
          ) : page === 'Electricity Providers' ? (
            <AdminProviders />
          ) : page === 'Rate Management' ? (
            <AdminRates />
          ) : page === 'ML Model Monitoring' ? (
            <AdminModels />
          ) : page === 'System Monitoring' ? (
            <AdminSystem profile={profile} />
          ) : page === 'Settings' ? (
            <AdminSettings
              profile={profile}
              onProfileUpdate={onProfileUpdate}
            />
          ) : (
            <section className="ww-admin-panel">
              <h2>{page}</h2>
              <p>This module is pending implementation.</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
