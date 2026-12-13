import {useState,useEffect,useRef} from 'react';
import {supabase} from '../lib/supabase';
export default function RateEditor({editor,onClose,onSaved}) {
  const {mode,provider,row}=editor;
  const monthNow=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit'}).formatToParts(new Date());
  const maxMonth=monthNow.find(p=>p.type==='year').value+'-'+monthNow.find(p=>p.type==='month').value;
  const [month,setMonth]=useState(row?.date || maxMonth);
  const [rate,setRate]=useState(row?.rate ?? '');
  const [reference,setReference]=useState(row?.reference_consumption_kwh ?? '');
  const [url,setUrl]=useState(row?.source_url || '');
  const [remarks,setRemarks]=useState('');
  const [verified,setVerified]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const ref=useRef(null), lock=useRef(false);
  useEffect(()=>{ref.current.showModal();},[]);
  async function save(e){
    e.preventDefault(); if(lock.current)return;
    setError('');
    if(!verified || !/^https?:\/\/[^\s]+$/i.test(url.trim()) || !Number.isFinite(Number(rate)) || Number(rate)<=0 || Number(rate)>1000){setError('Enter a valid rate, publication URL and verification confirmation.');return;}
    lock.current=true;setBusy(true);
    try {
      const {data,error}=await supabase.rpc('admin_save_electricity_rate',{p_provider_id:provider,p_rate_month:month+'-01',p_rate:Number(rate),p_source_url:url.trim(),p_source_verified:verified,p_reference_consumption_kwh:reference===''?null:Number(reference),p_remarks:remarks.trim()||null,p_mode:mode});
      if(error)throw error;
      if(!data?.success)throw new Error('Save was not confirmed. Refresh before retrying.');
      onSaved();
    }catch(e){setError(e.message || 'Unable to save rate. Refresh before retrying.');}finally{lock.current=false;setBusy(false);}
  }
  return <dialog ref={ref} className="ww-rate-editor" onCancel={e=>{e.preventDefault();if(!lock.current)onClose();}}>
    <form onSubmit={save}>
      <header><h2>{mode==='add'?'Add Monthly Rate':'Edit Monthly Rate'}</h2><p>{provider} · Residential · PHP/kWh</p></header>
      <div className="ww-rate-editor-fields">
      <label>Billing month<input type="month" required min="1900-01" max={maxMonth} disabled={mode==='edit'||busy} value={month} onChange={e=>setMonth(e.target.value)}/></label>
      <label>Rate (PHP/kWh)<input type="number" required min="0.000001" max="1000" step="0.000001" disabled={busy} value={rate} onChange={e=>setRate(e.target.value)}/></label>
      <label>Reference consumption (kWh, optional)<input type="number" min="1" max="2147483647" step="1" disabled={busy} value={reference} onChange={e=>setReference(e.target.value)}/></label>
      <label>Official publication URL<input type="url" required maxLength={2048} disabled={busy} value={url} onChange={e=>setUrl(e.target.value)}/></label>
      <label>Remarks (optional; replaces previous remarks if entered)<textarea maxLength={1000} disabled={busy} value={remarks} onChange={e=>setRemarks(e.target.value)}/></label>
      <label className="ww-rate-confirm"><input type="checkbox" required disabled={busy} checked={verified} onChange={e=>setVerified(e.target.checked)}/>I checked the rate, billing month, service area, VAT and consumption basis against the official publication.</label>
      <p>Save only actual published rates. This does not retrain the model.</p>
      {error&&<p role="alert" className="ww-admin-error">{error}</p>}
      </div><footer><button type="button" className="ww-logs-view" disabled={busy} onClick={onClose}>Cancel</button><button className="ww-admin-refresh" disabled={busy||!verified}>{busy?'Saving…':'Save Monthly Rate'}</button></footer>
    </form></dialog>;
}
