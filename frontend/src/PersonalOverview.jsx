import React,{useEffect,useState} from 'react';
import {ResponsiveContainer,LineChart,Line,XAxis,YAxis,Tooltip,PieChart,Pie,Cell} from 'recharts';
import {supabase} from './lib/supabase';
const money=n=>Number(n).toLocaleString('en-PH',{style:'currency',currency:'PHP'});
const colors=['#103BB8','#246BFD','#FFD84D','#91B9F9','#64748b'];
export default function PersonalOverview({session,profile,go,forecast}){
 const [data,setData]=useState(null),[error,setError]=useState('');
 const uid=session.user.id, now=new Date(),month=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`;
 useEffect(()=>{let active=true;Promise.all([supabase.from('electricity_bills').select('*').eq('user_id',uid).eq('provider_id',profile.provider_id).order('billing_date',{ascending:false}),supabase.from('appliances').select('*').eq('user_id',uid),supabase.from('energy_budgets').select('target_amount').eq('user_id',uid).eq('budget_month',month).order('created_at',{ascending:false}).limit(1)]).then(rows=>{if(!active)return;const bad=rows.find(r=>r.error);if(bad)setError(bad.error.message);else setData({bills:rows[0].data,appliances:rows[1].data,budget:rows[2].data[0]?.target_amount??null})}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[uid,profile.provider_id,month]);
 if(error)return <p className="notice" role="alert">Could not load dashboard: {error}</p>;
 if(!data)return <p className="panel">Loading your energy records…</p>;
 const {bills,appliances,budget}=data,b=bills[0],rate=b&&b.consumption_kwh>0?Number(b.effective_rate??b.bill_amount/b.consumption_kwh):null;
 const usage=appliances.map(a=>({name:a.name,kwh:+a.wattage*+a.quantity*+a.hours_per_day*+a.days_per_month/1000,essential:a.is_essential!==false})),total=usage.reduce((s,a)=>s+a.kwh,0),gap=b&&budget!==null?Number(b.bill_amount)-Number(budget):null;
 return <div className="personal-overview"><section className="overview-welcome"><small>YOUR PERSONAL ENERGY DASHBOARD</small><h2>Welcome back{profile.full_name?`, ${profile.full_name}`:''}!</h2><p>{profile.provider_id} · Residential energy insights</p></section><div className="overview-metrics">{[['Latest electricity bill',b?money(b.bill_amount):'—',b?.billing_date||'No saved bill'],['Latest consumption',b?`${b.consumption_kwh} kWh`:'—','From your latest bill'],['Effective bill rate',rate!==null?money(rate)+'/kWh':'—','Not a published utility rate'],['Monthly budget',budget!==null?money(budget):'—',month.slice(0,7)]].map(([label,value,sub])=><article className="tile" key={label}><small>{label}</small><h2>{value}</h2><p>{sub}</p></article>)}</div>
 <article className="panel"><h2>Budget outlook</h2>{gap===null?<p>Add a bill and monthly target to compare costs.</p>:<><p><strong>{money(Math.abs(gap))} {gap>0?'above':gap<0?'below':'difference from'} target</strong></p><div className={`ww-budget-status ${gap>0?'over':budget>0&&b.bill_amount/budget>=0.8?'near':'under'}`}>
  <div className="ww-budget-caption">
    <span>{gap>0?'Above target':gap===0?'Target reached':budget>0&&b.bill_amount/budget>=0.8?'Approaching target':'Within target'}</span>
    <strong>{budget>0?(100*b.bill_amount/budget).toFixed(1)+'%':'No positive target'}</strong>
  </div>
  <div className="ww-budget-track"
    role="progressbar"
    aria-label="Budget utilization"
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={budget>0?Math.min(100,100*b.bill_amount/budget):0}>
    <div className="ww-budget-fill"
      style={{width:(budget>0?Math.min(100,100*b.bill_amount/budget):0)+'%'}}/>
  </div>
</div><p>Latest bill compared with this month's target; not actual current-month spending.</p></>}<button className="primary" onClick={()=>go('Budget')}>Plan my budget</button></article>
 <article className="panel"><h2>Electricity consumption history</h2>{!bills.length?<p>No saved bills for this provider yet.</p>:<ResponsiveContainer width="100%" height={240}><LineChart data={[...bills].reverse().map(x=>({date:x.billing_date,kWh:+x.consumption_kwh}))}><XAxis dataKey="date" tick={{fontSize:11}}/><YAxis/><Tooltip/><Line dataKey="kWh" stroke="#246BFD" strokeWidth={3} dot/></LineChart></ResponsiveContainer>}{bills.length===1&&<p>One recorded bill. Add more bills to see a trend.</p>}</article>
 <article className="panel"><h2>Appliance energy breakdown</h2><p>{total.toFixed(2)} kWh/month estimated from saved appliances.</p>{total>0&&<ResponsiveContainer width="100%" height={220}><PieChart><Pie data={usage.filter(a=>a.kwh>0)} dataKey="kwh" nameKey="name" innerRadius={50} outerRadius={85}>{usage.filter(a=>a.kwh>0).map((a,i)=><Cell key={i} fill={colors[i%colors.length]}/>)}</Pie><Tooltip formatter={v=>`${Number(v).toFixed(2)} kWh`}/></PieChart></ResponsiveContainer>}{usage.map((a,i)=><div className="result" key={i}>{a.name} · {a.essential?'Essential':'Flexible'}<strong>{a.kwh.toFixed(2)} kWh</strong></div>)}{!usage.length&&<p>No appliances saved yet.</p>}</article>
 <article className="panel"><h2>Personalized energy insight</h2>{gap>0&&rate>0?<p>To reach your target at the latest effective rate, reduce approximately {(gap/rate).toFixed(2)} kWh. Use Budget to set acceptable reductions for flexible appliances; essential appliances are protected.</p>:<p>{gap!==null?'Your latest bill is within your target.':'Add a bill and budget to receive a personalized target.'}</p>}</article>
 <article className="panel"><h2>AI electricity rate forecast</h2>{(()=>{const f=forecast&&forecast.provider_id===profile.provider_id?forecast:null;if(!f)return <p>Loading the forecast for {profile.provider_id.replace('_',' ')}…</p>;const next=f.forecasts[0],label=d=>new Date(d+'-01T00:00:00').toLocaleDateString('en-PH',{month:'long',year:'numeric'});return <><p><strong>{money(next.predicted_rate)}/kWh</strong> estimated for {label(next.date)} ({f.utility}).</p><p>{f.forecast_status==='insufficient'?'Not enough rate history to evaluate a model for your provider, so this repeats the latest recorded rate.':f.uses_ml?'Machine-learning estimate of the monthly rate change.':'Statistical baseline: the latest recorded rate carried forward, because it was more accurate than the ML model for your provider.'} Based on data through {label(f.dataset_end)}. Experimental, not a current published rate.</p></>})()}<button onClick={()=>go('Forecast')}>View rates and forecast</button></article><div className="overview-metrics">{['Scan bill','Budget','Appliances','Simulator'].map(p=><button className="tile" key={p} onClick={()=>go(p)}>{p} →</button>)}</div></div>
}
