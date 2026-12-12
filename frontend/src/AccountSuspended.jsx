import { Zap, ShieldAlert } from 'lucide-react';
import './AccountAccess.css';

export default function AccountSuspended({
  onExit,
  hasSession = false
}) {
  return (
    <div className="ww-access-page">
      <div className="ww-access-card">

        <div className="ww-access-brand">
          <Zap fill="#ffd84d" />
          WattWise<span>.</span>
        </div>

        <div className="ww-access-icon">
          <ShieldAlert size={34} />
        </div>

        <h1>Account suspended</h1>

        <p>
          Your WattWise account has been suspended
          by an administrator.
        </p>

        <p>
          Please contact your administrator to
          restore access to your account.
          Your saved household records have not
          been deleted.
        </p>

        <button onClick={onExit}>
          {hasSession ? 'Sign out' : 'Back to home'}
        </button>

        <small>WattWise · Account security</small>

      </div>
    </div>
  );
}
