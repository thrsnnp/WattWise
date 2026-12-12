import { useState, useEffect } from 'react';

import {
  User,
  ShieldCheck,
  Settings,
  Info,
  Lock,
  Save,
  Eye,
  EyeOff
} from 'lucide-react';

import { supabase } from '../lib/supabase';
import {
  defaults,
  readPreferences,
  savePreferences
} from './adminPreferences';

import './AdminSettings.css';

function Message({ value }) {
  if (!value) return null;

  return (
    <p
      role="status"
      className={
        'ww-settings-message ' +
        (value.ok ? 'success' : 'error')
      }
    >
      {value.text}
    </p>
  );
}

export default function AdminSettings({
  profile,
  onProfileUpdate
}) {
  const [account, setAccount] = useState(null);
  const [accountError, setAccountError] = useState('');
  const [name, setName] = useState(profile.full_name || '');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState(null);

  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState(null);

  const [preferences, setPreferences] = useState(
    () => readPreferences(profile.id)
  );

  const [preferencesMessage, setPreferencesMessage] =
    useState(null);

  useEffect(() => {
    let active = true;

    supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;

      if (error) {
        setAccountError('Unable to load account information.');
      } else {
        setAccount(data.user);
      }
    });

    return () => { active = false; };
  }, []);

  async function updateProfile(e) {
    e.preventDefault();
    setProfileMessage(null);

    const fullName = name.trim();

    if (fullName.length < 2 || fullName.length > 100) {
      setProfileMessage({
        ok: false,
        text: 'Enter a name between 2 and 100 characters.'
      });
      return;
    }

    setProfileBusy(true);

    try {
      const { data, error } = await supabase
        .from('profiles')
        .update({ full_name: fullName })
        .eq('id', profile.id)
        .select('*')
        .single();

      if (error) throw error;

      onProfileUpdate(data);
      setName(data.full_name);

      setProfileMessage({
        ok: true,
        text: 'Administrator profile updated successfully.'
      });
    } catch (err) {
      setProfileMessage({
        ok: false,
        text: err.message || 'Unable to update profile.'
      });
    } finally {
      setProfileBusy(false);
    }
  }

  async function changePassword(e) {
    e.preventDefault();
    setPasswordMessage(null);

    if (password.length < 8) {
      setPasswordMessage({
        ok: false,
        text: 'Use at least 8 characters.'
      });
      return;
    }

    if (password !== confirm) {
      setPasswordMessage({
        ok: false,
        text: 'New passwords do not match.'
      });
      return;
    }

    if (current === password) {
      setPasswordMessage({
        ok: false,
        text: 'Choose a different password.'
      });
      return;
    }

    if (!account?.email || account.id !== profile.id) {
      setPasswordMessage({
        ok: false,
        text: 'Account verification is unavailable.'
      });
      return;
    }

    setPasswordBusy(true);

    try {
      const verification =
        await supabase.auth.signInWithPassword({
          email: account.email,
          password: current
        });

      if (verification.error) {
        throw new Error(
          'Unable to verify your current password.'
        );
      }

      if (verification.data.user?.id !== profile.id) {
        throw new Error('Account verification failed.');
      }

      const { error } = await supabase.auth.updateUser({
        password
      });

      if (error) throw error;

      setCurrent('');
      setPassword('');
      setConfirm('');
      setShowPassword(false);

      setPasswordMessage({
        ok: true,
        text: 'Password changed successfully.'
      });

    } catch (err) {
      setPasswordMessage({
        ok: false,
        text: err.message || 'Unable to change password.'
      });
    } finally {
      setPasswordBusy(false);
    }
  }

  function updatePreferences(e) {
    e.preventDefault();

    try {
      savePreferences(profile.id, preferences);

      setPreferencesMessage({
        ok: true,
        text: 'Preferences saved successfully.'
      });
    } catch {
      setPreferencesMessage({
        ok: false,
        text: 'Unable to save browser preferences.'
      });
    }
  }

  function resetPreferences() {
    try {
      savePreferences(profile.id, defaults);
      setPreferences({ ...defaults });

      setPreferencesMessage({
        ok: true,
        text: 'Default preferences restored.'
      });
    } catch {
      setPreferencesMessage({
        ok: false,
        text: 'Unable to restore preferences.'
      });
    }
  }

  const created = account?.created_at || profile.created_at;

  return (
    <div className="ww-settings">

      <p>
        Manage your administrator account, security
        and monitoring preferences.
      </p>

      <div className="ww-settings-identity">
        <div className="ww-settings-avatar">
          <User size={32} />
        </div>
        <div>
          <h2>{profile.full_name || 'Administrator'}</h2>
          <p>{account?.email || 'Administrator account'}</p>
          <span className="ww-settings-role">
            <ShieldCheck size={14} /> Administrator
          </span>
        </div>
      </div>

      <section className="ww-admin-panel">
        <h2><User size={20} /> Administrator profile</h2>
        <p>Manage your personal account information.</p>

        {accountError && (
          <p role="alert">{accountError}</p>
        )}

        <form onSubmit={updateProfile}>
          <div className="ww-settings-grid">

            <label>
              Full name
              <input
                required
                maxLength={100}
                value={name}
                onChange={e => setName(e.target.value)}
                autoComplete="name"
              />
            </label>

            <label>
              Email address
              <input
                value={account?.email || ''}
                readOnly
              />
            </label>

            <label>
              Account role
              <input value="Administrator" readOnly />
            </label>

            <label>
              Account created
              <input
                value={created
                  ? new Date(created).toLocaleDateString(
                      'en-PH',
                      {
                        dateStyle: 'long',
                        timeZone: 'Asia/Manila'
                      }
                    )
                  : 'Not available'}
                readOnly
              />
            </label>
          </div>

          <div className="ww-settings-actions">
            <button
              className="ww-admin-refresh"
              disabled={profileBusy}
            >
              <Save size={16} />
              {profileBusy ? 'Saving...' : 'Save profile'}
            </button>
          </div>

          <Message value={profileMessage} />
        </form>
      </section>

      <section className="ww-admin-panel">
        <h2><Lock size={20} /> Account security</h2>
        <p>
          Change your password by verifying
          your current credentials.
        </p>

        <form onSubmit={changePassword}>
          <div className="ww-settings-grid">

            <label>
              Current password
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={current}
                onChange={e => setCurrent(e.target.value)}
              />
            </label>

            <label>
              New password
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
            </label>

            <label>
              Confirm new password
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
              />
            </label>

          </div>

          <button
            type="button"
            className="ww-settings-text-button"
            onClick={() => setShowPassword(v => !v)}
          >
            {showPassword
              ? <EyeOff size={16} />
              : <Eye size={16} />}
            {showPassword ? 'Hide passwords' : 'Show passwords'}
          </button>

          <div className="ww-settings-actions">
            <button
              className="ww-admin-refresh"
              disabled={passwordBusy || !account}
            >
              <Lock size={16} />
              {passwordBusy ? 'Updating...' : 'Change password'}
            </button>
          </div>

          <Message value={passwordMessage} />
        </form>
      </section>

      <section className="ww-admin-panel">
        <h2><Settings size={20} /> Monitoring preferences</h2>
        <p>
          Customize System Monitoring on this browser.
        </p>

        <form onSubmit={updatePreferences}>
          <div className="ww-settings-grid">

            <label>
              Automatic refresh
              <select
                value={String(preferences.autoRefresh)}
                onChange={e => setPreferences(p => ({
                  ...p,
                  autoRefresh: e.target.value === 'true'
                }))}
              >
                <option value="true">Enabled</option>
                <option value="false">Disabled</option>
              </select>
            </label>

            <label>
              Refresh interval
              <select
                value={preferences.refreshInterval}
                onChange={e => setPreferences(p => ({
                  ...p,
                  refreshInterval: Number(e.target.value)
                }))}
              >
                <option value={30}>30 seconds</option>
                <option value={60}>1 minute</option>
                <option value={120}>2 minutes</option>
                <option value={300}>5 minutes</option>
              </select>
            </label>

            <label>
              Monitoring timezone
              <select
                value={preferences.timezone}
                onChange={e => setPreferences(p => ({
                  ...p,
                  timezone: e.target.value
                }))}
              >
                <option value="Asia/Manila">
                  Philippine Standard Time (UTC+8)
                </option>
                <option value="UTC">
                  Coordinated Universal Time
                </option>
              </select>
            </label>

          </div>

          <div className="ww-settings-actions">
            <button
              type="button"
              className="ww-settings-secondary"
              onClick={resetPreferences}
            >
              Restore defaults
            </button>

            <button className="ww-admin-refresh">
              <Save size={16} /> Save preferences
            </button>
          </div>

          <Message value={preferencesMessage} />

          <small>
            Preferences are stored locally for this
            administrator and browser.
          </small>
        </form>
      </section>

      <section className="ww-admin-panel">
        <h2><Info size={20} /> System information</h2>

        <div className="ww-settings-info">
          {[
            ['Application', 'WattWise'],
            ['Release status', 'Academic prototype'],
            ['Frontend package version', '0.0.0'],
            ['Frontend', 'React / Vite'],
            ['Backend', 'Python / FastAPI'],
            ['Database and authentication', 'Supabase'],
            ['Forecasting', 'Hybrid forecasting']
          ].map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="ww-admin-panel">
        <h2><ShieldCheck size={20} /> Data privacy</h2>

        <p>
          Administrator access is limited to authorized
          platform management functions.
        </p>

        <div className="ww-settings-info">
          {[
            ['Account administration', 'Authorized'],
            ['Aggregate platform statistics', 'Authorized'],
            ['Provider and model monitoring', 'Authorized'],
            ['Private household records', 'Restricted'],
            ['User passwords', 'Restricted'],
            ['Database credentials', 'Restricted']
          ].map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <strong className={
                value === 'Authorized'
                  ? 'ww-settings-allowed'
                  : 'ww-settings-restricted'
              }>
                {value}
              </strong>
            </div>
          ))}
        </div>
      </section>

    </div>
  );
}
