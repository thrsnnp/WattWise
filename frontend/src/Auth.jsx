import {useState,useEffect} from 'react';
import {Zap,ArrowLeft,ShieldCheck} from 'lucide-react';
import {supabase} from './lib/supabase';
import {useProviders,isSupported} from './lib/providers';
import ProviderPicker from './lib/ProviderPicker';
export default function Auth({onBack,onSuspended}){const [mode,M]=useState('login'),[email,E]=useState(''),[password,P]=useState(''),[name,N]=useState(''),[message,S]=useState(''),[busy,B]=useState(false);async function submit(e){e.preventDefault();B(true);S('');try{let r=mode==='register'?await supabase.auth.signUp({email,password,options:{data:{full_name:name},emailRedirectTo:window.location.origin}}):await supabase.auth.signInWithPassword({email,password});if(r.error)throw r.error;if(mode==='register'&&!r.data.session)S('Check your email to confirm your account, then sign in.');}catch(e){
      const message = String(e.message || '');

      if (
        e.code === 'user_banned' ||
        /user is banned|account.*suspended/i.test(message)
      ) {
        P('');

        if (onSuspended) {
          onSuspended();
        } else {
          S(
            'Your account has been suspended. ' +
            'Please contact your administrator.'
          );
        }
      } else if (e.code === 'invalid_credentials') {
        S('Incorrect email or password.');
      } else if (e.code === 'email_not_confirmed') {
        S('Please verify your email before signing in.');
      } else {
        S(message || 'Unable to sign in. Please try again.');
      }
    }finally{B(false)}}return <section className={"auth-shell"+(mode==='register'?' auth-register':'')}><div className="auth-brand"><Zap size={64} fill="#ffd84d"/><small>WATTWISE / ENERGY INTELLIGENCE</small><h1>Make every watt count.</h1><p>Understand your bills and plan your household energy budget.</p><span className="auth-private"><ShieldCheck size={20}/> Your household records stay private.</span></div><div className="auth-form"><button type="button" className="auth-back" onClick={onBack}><ArrowLeft size={16}/><span>Back to home</span></button><h1>{mode==='login'?'Welcome back.':'Create your account.'}</h1><p className="muted">Your personal energy workspace awaits.</p><form onSubmit={submit}>{mode==='register'&&<label>Full name<input required value={name} onChange={e=>N(e.target.value)} autoComplete="name"/></label>}<label>Email<input type="email" required value={email} onChange={e=>E(e.target.value)} autoComplete="email"/></label><label>Password<input type="password" minLength={8} required value={password} onChange={e=>P(e.target.value)} autoComplete={mode==='login'?'current-password':'new-password'}/></label><button className="primary" disabled={busy}>{busy?'Please wait…':mode==='login'?'Sign in':'Create account'}</button></form>{message&&<p role="status" className="notice">{message}</p>}<button className="auth-switch" onClick={()=>{M(mode==='login'?'register':'login');S('')}}>{mode==='login'?'New to WattWise? Create account':'Already registered? Sign in'}</button></div></section>}
export function Onboarding({session,onDone,onLogout,outOfScope}){const catalog=useProviders();const [providers,P]=useState([]),[provider,V]=useState(''),[budget,B]=useState(''),[error,E]=useState(''),[busy,U]=useState(false);useEffect(()=>{supabase.from('electricity_providers').select('id,name').then(({data,error})=>error?E(error.message):P(data.filter(p=>isSupported(p.id))))},[]);async function save(e){e.preventDefault();if(!provider){E('Choose your electricity provider.');return}U(true);E('');try{if(budget){const now=new Date(),month=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`;const {error}=await supabase.from('energy_budgets').upsert({user_id:session.user.id,budget_month:month,target_amount:Number(budget)},{onConflict:'user_id,budget_month'});if(error)throw error}const {data,error}=await supabase.from('profiles').update({provider_id:provider}).eq('id',session.user.id).select().single();if(error)throw error;onDone(data)}catch(e){E(e.message)}finally{U(false)}}return <section className="onboard panel"><small>PERSONALIZE YOUR WORKSPACE</small><h1>Choose your electricity provider</h1>{outOfScope&&<p className="notice">WattWise now covers Central Visayas (Cebu and Bohol) only, so your previous provider is no longer available. Choose a provider below to continue. Your saved bills, budgets and appliances have not been deleted.</p>}<p>Choose the utility that bills your household. Rates and forecasts are experimental and based on each provider's published rate history.</p><form onSubmit={save}>{catalog.providers.length&&providers.length?<ProviderPicker value={provider} onChange={V} providers={catalog.providers} regions={catalog.regions} allowed={providers.map(p=>p.id)} idPrefix="onboard"/>:<label>Electricity provider<select required value={provider} onChange={e=>V(e.target.value)}><option value="">Select provider</option>{providers.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}<label>Monthly budget (optional, PHP)<input type="number" min="1" step=".01" value={budget} onChange={e=>B(e.target.value)}/></label><button className="primary" disabled={busy}>{busy?'Saving…':'Continue to dashboard'}</button></form>{error&&<p className="notice">{error}</p>}<button onClick={onLogout}>Sign out</button></section>}
