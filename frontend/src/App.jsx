import AdminDashboard from './admin/AdminDashboard';
import AccountSuspended from './AccountSuspended';
import './AccountAccess.css';
import ForecastPage from './ForecastPage';
import LandingPage from './LandingPage';
import React,{useState,useEffect} from 'react';
import {Zap,ArrowUpRight,LayoutDashboard,ScanLine,Wallet,Plug,ChartNoAxesCombined,Menu,ArrowRight} from 'lucide-react';

import BillScanner from './BillScanner';
import PersonalOverview from './PersonalOverview';
import Simulator from './Simulator';
import EnergyPlanner from './EnergyPlanner';
import ApplianceCalculator from './ApplianceCalculator';
import './App.css';
import './InterfacePolish.css';
import Auth,{Onboarding} from './Auth';
import {supabase} from './lib/supabase';
const money=n=>Number(n).toLocaleString('en-PH',{style:'currency',currency:'PHP'});
const tabs=['Overview','Forecast','Scan bill','Budget','Appliances','Simulator'];
const icons=[LayoutDashboard,ChartNoAxesCombined,ScanLine,Wallet,Plug,Zap];
export default function App(){const [page,P]=useState('Home'),[forecast,F]=useState(null),[error,E]=useState(''),[rate,R]=useState(''),[kwh,K]=useState(''),[budget,B]=useState(''),[result,S]=useState(null),[name,N]=useState('Fan'),[watts,W]=useState(60),[hours,J]=useState(8),[reduction,D]=useState(10),[items,I]=useState([]),[inventoryVersion,setInventoryVersion]=useState(0);const [session,setSession]=useState(null),[ready,setReady]=useState(false),[profile,setProfile]=useState(null),[profileReady,setProfileReady]=useState(false),[profileError,setProfileError]=useState('');
const [accountStatus,setAccountStatus]=useState(null);
const [suspendedLogin,setSuspendedLogin]=useState(false);useEffect(()=>{let active=true;const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{if(active){setSession(next);setReady(true)}});return()=>{active=false;subscription.unsubscribe()}},[]);useEffect(() => {
  let active = true;

  setProfile(null);
  setProfileReady(false);
  setProfileError('');
  setAccountStatus(null);

  if (!session?.user.id) {
    return () => { active = false; };
  }

  async function loadAccount() {
    try {
      const { data: status, error: statusError } =
        await supabase.rpc('get_my_account_status');

      if (!active) return;
      if (statusError) throw statusError;

      setAccountStatus(status);

      if (status !== 'active') {
        setProfileError(
          status === 'suspended'
            ? 'Your account has been suspended.'
            : status === 'unverified'
              ? 'Please verify your email address.'
              : 'Your account profile is unavailable.'
        );
        return;
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', session.user.id)
        .maybeSingle();

      if (!active) return;
      if (error) throw error;

      if (!data) {
        // Recheck in case suspension occurred
        // between the status and profile requests.
        const { data: latestStatus, error: checkError } =
          await supabase.rpc('get_my_account_status');

        if (!active) return;
        if (checkError) throw checkError;

        setAccountStatus(latestStatus);
        setProfileError(
          latestStatus === 'suspended'
            ? 'Your account has been suspended.'
            : 'Your account profile is unavailable.'
        );
        return;
      }

      setProfile(data);

    } catch (err) {
      if (active) {
        console.error('Account loading failed:', err);
        setProfileError(
          'Unable to load your account. Please try again.'
        );
      }
    } finally {
      if (active) setProfileReady(true);
    }
  }

  loadAccount();

  return () => { active = false; };
}, [session?.user.id]);async function logout() {
  try {
    const { error } = await supabase.auth.signOut({
      scope: 'local'
    });

    if (error) {
      console.warn('Sign-out response:', error.message);
    }
  } catch (err) {
    console.warn('Sign-out failed:', err.message);
  } finally {
    // Remove only Supabase authentication session data.
    for (const storage of [localStorage, sessionStorage]) {
      const keys = Object.keys(storage);

      for (const key of keys) {
        if (/^sb-.*-auth-token(?:$|[.-])/.test(key)) {
          storage.removeItem(key);
        }
      }
    }

    setSuspendedLogin(false);

    // Reset account and application state.
    setSession(null);
    setProfile(null);
    setProfileReady(false);
    setProfileError('');
    setAccountStatus(null);

    P('Home');
    S(null);
    K('');
    R('');
    B('');
    I([]);
    N('Fan');
    W(60);
    J(8);
    D(10);
    E('');

    // Reload the public landing page.
    window.location.replace(window.location.origin);
  }
}
useEffect(() => {
  const controller = new AbortController();
  const provider = profile?.provider_id || 'VECO';

  F(null);

  fetch(
    '/api/forecast?provider_id=' + encodeURIComponent(provider),
    { signal: controller.signal }
  )
    .then(response => {
      if (!response.ok) throw new Error('Forecast unavailable');
      return response.json();
    })
    .then(data => {
      if (!controller.signal.aborted) F(data);
    })
    .catch(error => {
      if (error.name !== 'AbortError') {
        console.warn(error.message);
      }
    });

  return () => controller.abort();
}, [profile?.provider_id]);
function go(p){P(p);S(null);E('');window.scrollTo(0,0)}async function post(path,data){E('');S(null);try{let r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});if(!r.ok)throw Error('Check your inputs and backend connection.');let v=await r.json();S(v);return v}catch(e){E(e.message)}}const field=(label,value,set,min=0)=> <label>{label}<input type="number" min={min} step="any" value={value} onChange={e=>set(e.target.value)} required/></label>;if (ready && session && profileReady &&
    accountStatus === 'suspended') {
  return (
    <AccountSuspended
      hasSession={true}
      onExit={logout}
    />
  );
}

if (!session && suspendedLogin) {
  return (
    <AccountSuspended
      hasSession={false}
      onExit={() => {
        setSuspendedLogin(false);
        go('Home');
      }}
    />
  );
}

if (ready && session && profileReady && !profileError && profile?.role === 'admin') return <AdminDashboard profile={profile} onLogout={logout} onProfileUpdate={setProfile}/>; const privatePage=!['Home','Forecast'].includes(page);const needsAuth=privatePage&&!session;return <><header><button className="brand" onClick={()=>go('Home')}><Zap fill="#ffd84d"/> WattWise<span>.</span></button><nav><button onClick={()=>go('Home')}>Home</button><button onClick={()=>go('Forecast')}>Rates</button>{session&&<button onClick={logout}>Sign out</button>}<button className="yellow" onClick={()=>go('Overview')}>{session?'Open dashboard':'Sign in / Get started'} <ArrowUpRight size={16}/></button></nav></header>{privatePage&&!ready?<p className="panel">Checking session…</p>:needsAuth?<Auth
      onBack={()=>go('Home')}
      onSuspended={()=>setSuspendedLogin(true)}
    />:privatePage&&!profileReady?<p className="panel">Loading profile…</p>:privatePage&&profileError?<section className="panel"><p>{profileError}</p><button onClick={logout}>Sign out</button></section>:privatePage&&!profile?.provider_id?<Onboarding session={session} onDone={setProfile} onLogout={logout}/>:page==='Home'?<LandingPage go={go} session={session}/>:<div className="workspace"><aside>{tabs.map((t,i)=>{let Icon=icons[i];return <button key={t} className={page===t?'active':''} onClick={()=>go(t)}><Icon size={19}/>{t}</button>})}</aside><main><small>WATTWISE / {page.toUpperCase()}</small><h1>{page}</h1><p className="muted">Your electricity insights, all in one place.</p>{error&&<p className="notice">{error}</p>}{page==='Overview'&&<PersonalOverview key={session.user.id} session={session} profile={profile} go={go} forecast={forecast}/>}{page==='Forecast'&&<ForecastPage profile={profile}/>}{page==='Scan bill'&&<BillScanner key={session.user.id} session={session} profile={profile} onBudget={b=>{K(String(b.consumption_kwh));R(String(b.effective_rate));go('Budget')}}/>}{page==='Appliances'&&<ApplianceCalculator key={session.user.id} session={session} profile={profile} onSaved={()=>setInventoryVersion(v=>v+1)}/>}{['Budget','Appliances'].includes(page)&&<EnergyPlanner key={session.user.id+page+inventoryVersion} session={session} page={page} rate={rate} setRate={R} kwh={kwh} setKwh={K} budget={budget} setBudget={B}/>}{page==='Simulator'&&<Simulator key={session.user.id} session={session} profile={profile} rate={rate} kwh={kwh}/>}{result&&<article className="panel"><h2>Results</h2>{Object.entries(result).map(([k,v])=><div className="result" key={k}><span>{k.replaceAll('_',' ')}</span><strong>{typeof v==='boolean'?(v?'Yes':'No'):String(v)}</strong></div>)}</article>}{page==='Appliances'&&items.length>0&&<article className="panel"><h2>Appliance list (session only)</h2>{items.map((a,i)=><div className="result" key={i}>{a.name} · {a.monthly_kwh} kWh · {money(a.monthly_cost)} <button onClick={()=>I(items.filter((_,j)=>j!==i))}>Remove</button></div>)}</article>}</main></div>}<footer>WattWise • Academic prototype • Not affiliated with any electricity provider</footer></>}
