import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';

import React,{useEffect,useState,useRef} from 'react';
import {createWorker} from 'tesseract.js';
import {supabase} from './lib/supabase';
import {useProviders,groupByProvince} from './lib/providers';
// Fallback names if the provider list can't be loaded from the backend.
const providers={VECO:'Visayan Electric',MECO:'Mactan Electric Company',CEBECO_I:'CEBECO I',CEBECO_II:'CEBECO II',CEBECO_III:'CEBECO III',BANELCO:'BANELCO (Bantayan Island)',CELCO:'CELCO (Camotes)',BOHECO_I:'BOHECO I',BOHECO_II:'BOHECO II',BLCI:'Bohol Light Company',PROSIELCO:'PROSIELCO (Siquijor)'};
const blank=p=>({provider_id:p||'VECO',billing_date:'',billing_period_start:'',billing_period_end:'',consumption_kwh:'',bill_amount:''});
const date=s=>{if(!s)return '';const [m,d,y]=s.split('/').map(Number);const v=new Date(Date.UTC(y,m-1,d));return y>=2000&&v.getUTCMonth()===m-1&&v.getUTCDate()===d?v.toISOString().slice(0,10):''};
const dateToken = '(\\d{1,2}\\s*[/.-]\\s*\\d{1,2}\\s*[/.-]\\s*\\d{4})';
const parseDate = s => date(s.replace(/\s/g,'').replace(/[.-]/g,'/'));
const providerPatterns=[['MECO',/mactan\s+electric|\bMECO\b|\bME[QGK]O[-\s]PB/i],['VECO',/visayan\s+electric|\bVECO\b/i],['CEBECO_III',/CEBECO\s*(?:III|3)\b/i],['CEBECO_II',/CEBECO\s*(?:II|2)\b/i],['CEBECO_I',/CEBECO\s*(?:I|1)\b/i],['BANELCO',/bantayan\s+(?:island\s+)?electric|\bBANELCO\b/i],['CELCO',/camotes\s+electric|\bCELCO\b/i],['BOHECO_II',/BOHECO\s*(?:II|2)\b|bohol\s+(?:II|2)\s+electric/i],['BOHECO_I',/BOHECO\s*(?:I|1)\b|bohol\s+(?:I|1)\s+electric/i],['BLCI',/bohol\s+light|\bBLCI\b/i],['PROSIELCO',/siquijor\s+electric|\bPROSIELCO\b/i]];
export function extractBill(text,provider,region='full'){
 const f=blank(provider); const get=r=>text.match(r)?.[1]||'';
 f.provider_id=providerPatterns.find(([,r])=>r.test(text))?.[0]||provider||'VECO';
 const d=label=>parseDate(get(new RegExp(label+'[ \\t:]*\\n?[ \\t]*'+dateToken,'i')));
 f.billing_date=d('\\b(?:invoice date|billing date)');
 if(!f.billing_date && region==='header') f.billing_date=d('\\bdate')||parseDate(get(new RegExp(dateToken)));
 f.billing_period_start=d('(?:p?eriod)\\s+from');
 f.billing_period_end=d('(?:p?eriod)\\s+to');
 const num='([0-9][0-9,]*(?:\\.\\d+)?)';
 const n=label=>get(new RegExp(label+'[ \\t:]*\\n?[ \\t]*'+num,'i')).replaceAll(',','');
 f.consumption_kwh=n('(?:kwh\\s+billed|kwh\\s+used|consumption(?:\\s*\\(kwh\\))?)')||n('diff\\.?\\s*reading');
 const present=n('pres(?:ent)?\\s*rdg'), previous=n('prev(?:ious)?\\s*rdg');
 const mult=n('mult\\.?');
 if(present&&previous&&mult&&Number(present)>=Number(previous)&&Number(mult)>0){const derived=String((Number(present)-Number(previous))*Number(mult)); if(!f.consumption_kwh)f.consumption_kwh=derived;else if(Number(f.consumption_kwh)!==Number(derived))f.consumption_kwh='';}
 f.bill_amount=get(/(?:current\s+amount|current\s+bill(?:\s+amount)?|current\s+charges)[\s:₱]*([\d,]+\.\d{2})(?!\d)/i).replaceAll(',','');
 return f;
}
function mergeFields(passes,provider){
 const form=blank(provider), warnings=[];
 const detected=passes.map(p=>providerPatterns.find(([,r])=>r.test(p.text))?.[0]).filter(Boolean);
 const unique=[...new Set(detected)]; if(unique.length===1)form.provider_id=unique[0];else warnings.push('Verify provider (not uniquely recognized).');
 const fields=Object.keys(form).filter(k=>k!=='provider_id');
 for(const key of fields){
 const vals=[...new Set(passes.map(p=>p.fields[key]).filter(Boolean).map(v=>key==='bill_amount'||key==='consumption_kwh'?String(Number(v)):v))];
 if(key==='consumption_kwh' && vals.length===1 && passes.filter(p=>p.fields[key]!==''&&Number(p.fields[key])===Number(vals[0])).length<2){warnings.push('Consumption: unverified candidate '+vals[0]+'; enter billed kWh manually.');continue;}
 if(vals.length===1)form[key]=vals[0];else if(vals.length>1)warnings.push(key.replaceAll('_',' ')+': conflicting candidates '+vals.join(' / '));else warnings.push(key.replaceAll('_',' ')+': not recognized');}

 if(form.billing_period_start&&form.billing_period_end&&form.billing_period_start>form.billing_period_end){warnings.push('Billing period dates conflict.');form.billing_period_start='';form.billing_period_end='';}
 return {form,warnings};
}
function crop(source,x,y,w,h){const c=document.createElement('canvas');const sx=Math.round(source.width*x),sy=Math.round(source.height*y),sw=Math.min(source.width-sx,Math.round(source.width*w)),sh=Math.min(source.height-sy,Math.round(source.height*h));c.width=sw*2;c.height=sh*2;c.getContext('2d').drawImage(source,sx,sy,sw,sh,0,0,c.width,c.height);return c;}
async function enhance(source){
 const img=source instanceof HTMLCanvasElement?source:await createImageBitmap(source);
 try{const c=document.createElement('canvas');const scale=Math.min(2,2400/Math.max(img.width,img.height));c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);const ctx=c.getContext('2d');ctx.drawImage(img,0,0,c.width,c.height);const pixels=ctx.getImageData(0,0,c.width,c.height);for(let i=0;i<pixels.data.length;i+=4){const g=.299*pixels.data[i]+.587*pixels.data[i+1]+.114*pixels.data[i+2];const v=Math.max(0,Math.min(255,(g-128)*1.35+145));pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=v;}ctx.putImageData(pixels,0,0);return c;}finally{if(img!==source)img.close();}
}
function MonthFirstDate({value,onChange,required,invalid}) {
  const selected = value
    ? new Date(value+'T00:00:00')
    : null;

  return <DatePicker
    selected={selected}
    onChange={d=>{
      if(!d){onChange('');return;}
      const y=d.getFullYear();
      const m=String(d.getMonth()+1).padStart(2,'0');
      const day=String(d.getDate()).padStart(2,'0');
      onChange(`${y}-${m}-${day}`);
    }}
    dateFormat="MM/dd/yyyy"
    placeholderText="MM/DD/YYYY"
    strictParsing
    required={required}
    maxDate={new Date()}
    minDate={new Date(2000,0,1)}
    showMonthDropdown
    showYearDropdown
    dropdownMode="select"
    wrapperClassName="ww-date-picker"
    className={invalid?'ww-date-invalid':''}
    autoComplete="off"
    isClearable={!required}
  />;
}
export default function BillScanner({session,profile,onBudget}){const catalog=useProviders();const uid=session.user.id;const [form,setForm]=useState(()=>blank(profile.provider_id)),[rows,setRows]=useState([]),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[saving,setSaving]=useState(false),[raw,setRaw]=useState(''),[preview,setPreview]=useState(''),[method,setMethod]=useState('manual');const alive=useRef(true);useEffect(()=>{alive.current=true;load();return()=>{alive.current=false}},[uid]);useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview)},[preview]);async function load(){const {data,error}=await supabase.from('electricity_bills').select('*').eq('user_id',uid).order('billing_date',{ascending:false});if(alive.current){if(error)setMsg(error.message);else setRows(data||[])}}async function scan(file){if(!file)return;if(file.size>15*1024*1024){setMsg('Choose a file under 15 MB.');return}setBusy(true);setMsg('');setRaw('');setForm(blank(profile.provider_id));setMethod('manual');setPreview(file.type.startsWith('image/')?URL.createObjectURL(file):'');let worker,doc;try{let source=file;if(file.type==='application/pdf'){const pdf=await import('pdfjs-dist');const {default:url}=await import('pdfjs-dist/build/pdf.worker.min.mjs?url');pdf.GlobalWorkerOptions.workerSrc=url;doc=await pdf.getDocument({data:await file.arrayBuffer()}).promise;const p=await doc.getPage(1),v=p.getViewport({scale:2}),c=document.createElement('canvas');c.width=v.width;c.height=v.height;await p.render({canvasContext:c.getContext('2d'),canvas:c,viewport:v}).promise;source=c;}worker=await createWorker('eng');const {data}=await worker.recognize(source);const passes=[];const add=(text,region)=>passes.push({text,region,fields:extractBill(text,profile.provider_id,region)});add(data.text,'full');try{const enhanced=await enhance(source);await worker.setParameters({tessedit_pageseg_mode:'11'});add((await worker.recognize(enhanced)).data.text,'full');const isMeco=passes.some(p=>providerPatterns[0][1].test(p.text))||profile.provider_id==='MECO';if(isMeco){for(const [region,x,y,w,h] of [['header',0,0,1,.20],['meter',0,.18,.39,.14],['amount',.39,.50,.61,.14]]){try{await worker.setParameters({tessedit_pageseg_mode:'6'});const text=(await worker.recognize(crop(enhanced,x,y,w,h))).data.text;add(text,region);}catch(e){console.warn('Region OCR unavailable',region);}}}}catch(e){console.warn('Enhanced OCR pass unavailable');}const merged=mergeFields(passes,profile.provider_id);if(alive.current){setRaw(passes.map((p,i)=>'--- '+p.region+' pass '+(i+1)+' ---\n'+p.text).join('\n'));setForm(merged.form);setMethod('ocr');setMsg('Review every field against the original bill. '+merged.warnings.join(' | '));}}catch(e){if(alive.current)setMsg('Scan failed. Enter details manually. '+e.message)}finally{try{await worker?.terminate()}finally{await doc?.destroy();if(alive.current)setBusy(false)}}}const k=Number(form.consumption_kwh),a=Number(form.bill_amount),rate=k>0?a/k:null;async function save(e){e.preventDefault();if(saving||busy)return;if(!Number.isFinite(k)||!Number.isFinite(a)||k<0||a<0||!form.billing_date||form.consumption_kwh===''||form.bill_amount===''){setMsg('Enter valid bill details.');return}if(form.billing_period_start&&form.billing_period_end&&form.billing_period_start>form.billing_period_end){setMsg('Billing period start must precede end.');return}setSaving(true);try{const {data:duplicates,error:check}=await supabase.from('electricity_bills').select('id').eq('user_id',uid).eq('provider_id',form.provider_id).eq('billing_date',form.billing_date).eq('consumption_kwh',k).eq('bill_amount',a).limit(1);if(check)throw check;if(duplicates.length){setMsg('Duplicate bill detected. This bill is already in your history.');return;}const {error}=await supabase.from('electricity_bills').insert({...form,billing_period_start:form.billing_period_start||null,billing_period_end:form.billing_period_end||null,user_id:uid,consumption_kwh:k,bill_amount:a,entry_method:method});if(error)throw error;setMsg('Bill saved.');setForm(blank(profile.provider_id));setRaw('');setPreview('');setMethod('manual');await load()}catch(e){setMsg(e.message)}finally{setSaving(false)}}async function remove(id){if(!window.confirm('Delete this bill?'))return;const {error}=await supabase.from('electricity_bills').delete().eq('id',id).eq('user_id',uid);if(error)setMsg(error.message);else await load()}const money=n=>Number(n).toLocaleString('en-PH',{style:'currency',currency:'PHP'});return <><article className="panel"><h2>Smart bill scanner</h2><p>Redact personal identifiers before scanning. Images and raw OCR text are not saved to the database. PDFs: first page only.</p><label>Upload bill<input disabled={busy||saving} type="file" accept="image/*,application/pdf" onChange={e=>{scan(e.target.files[0]);e.target.value=''}}/></label><label>Capture photo (supported mobile devices)<input disabled={busy||saving} type="file" accept="image/*" capture="environment" onChange={e=>{scan(e.target.files[0]);e.target.value=''}}/></label>{preview&&<img src={preview} alt="Bill preview" style={{maxWidth:'100%',maxHeight:320,objectFit:'contain'}}/>}{busy&&<p role="status" className="ww-scanning">Recognizing bill (full page and targeted regions)…</p>}{raw&&<details><summary>Review raw OCR text</summary><pre style={{whiteSpace:'pre-wrap'}}>{raw}</pre></details>}<form onSubmit={save}><fieldset className="ww-form-grid" disabled={busy||saving} style={{border:0,padding:0,margin:0}}><h3>Confirm bill details</h3><label>Provider<select value={form.provider_id} onChange={e=>setForm({...form,provider_id:e.target.value})}>{catalog.providers.length?catalog.regions.map(r=>groupByProvince(catalog.providers.filter(p=>p.region===r.id)).map(g=><optgroup key={r.id+g.province} label={`${g.province} · ${r.name}`}>{g.providers.map(p=><option key={p.id} value={p.id}>{p.short_name!==p.name?`${p.short_name} · ${p.name}`:p.name}</option>)}</optgroup>)):Object.entries(providers).map(([id,n])=><option key={id} value={id}>{n}</option>)}</select></label>{[['billing_date','Invoice date','date'],['billing_period_start','Period start (optional)','date'],['billing_period_end','Period end (optional)','date'],['consumption_kwh','Consumption (kWh)','number'],['bill_amount','Current amount (PHP), not arrears','number']].map(([key,label,type])=><label key={key}>{label}{type==='date'?' (MM/DD/YYYY)':''}{type==='date'?<MonthFirstDate key={key+'-'+raw} value={form[key]} required={!key.startsWith('billing_period')} invalid={method==='ocr'&&!form[key]} onChange={v=>setForm(old=>({...old,[key]:v}))}/>:<input type={type} step="any" min={0} required value={form[key]} aria-invalid={method==='ocr'&&!form[key]} onChange={e=>setForm({...form,[key]:e.target.value})}/>}</label>)}<p>Effective rate: {rate!==null&&form.bill_amount!==''?money(rate)+'/kWh':'—'}</p><button className="primary" type="submit">{saving?'Saving…':'Confirm and save bill'}</button></fieldset></form>{msg&&<p role="status" className="notice">{msg}</p>}</article><article className="panel"><h2>Bill history</h2>{!rows.length&&<p>No saved bills yet.</p>}{rows.map(b=><div className="result" key={b.id} style={{flexWrap:'wrap',gap:8}}><span>{b.billing_date} · {b.provider_id} · {b.consumption_kwh} kWh · {money(b.bill_amount)}</span><button disabled={!(Number(b.effective_rate)>0)} onClick={()=>onBudget(b)}>Use in budget</button><button onClick={()=>remove(b.id)}>Delete</button></div>)}</article></>}
