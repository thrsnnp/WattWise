import os, json, time
from threading import Lock
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from fastapi import HTTPException, Header, APIRouter
from backend import database_rates, retraining_engine as training
import numpy as np

router=APIRouter()
lock=Lock()

def request(path, token=None, payload=None, privileged=False):
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY' if privileged else 'SUPABASE_ANON_KEY']
    headers={'apikey':key,'Accept':'application/json','Content-Type':'application/json'}
    if token or key.count('.')==2: headers['Authorization']='Bearer '+(token or key)
    req=Request(os.environ['SUPABASE_URL'].rstrip('/')+path,headers=headers,data=None if payload is None else json.dumps(payload,allow_nan=False).encode())
    with urlopen(req,timeout=30) as response: return json.load(response)

def active_models():
    return request('/rest/v1/forecast_model_versions?is_active=eq.true&select=provider_id,version,selected_model,dataset_fingerprint,metrics,model_parameters,trained_at',privileged=True)

def infer(params, values):
    x=np.array([values[k] for k in params['features']],dtype=float)
    if not np.isfinite(x).all(): raise ValueError('Missing model inputs')
    if params['kind']=='linear':
        return float(np.dot((x-np.array(params['mean']))/np.array(params['scale']),params['coef'])+params['intercept'])
    if params['kind']=='forest':
        outputs=[]
        for t in params['trees']:
            i=0
            for _ in range(len(t['left'])):
                if t['left'][i]==-1:
                    outputs.append(t['value'][i]); break
                i=t['left'][i] if np.float32(x[t['feature'][i]])<=t['threshold'][i] else t['right'][i]
            else: raise ValueError('Invalid tree')
        return float(np.mean(outputs))
    raise ValueError('Unknown model parameters')

@router.post('/api/admin/models/retrain')
def retrain(provider_id: str, authorization: str = Header(default='')):
    from backend import forecast_engine as engine
    if not authorization.startswith('Bearer '): raise HTTPException(401,'Authentication required')
    token=authorization[7:]
    try:
        user=request('/auth/v1/user',token)
        allowed=request('/rest/v1/rpc/is_admin',token,{})
    except HTTPError as e:
        raise HTTPException(401 if e.code==401 else 403 if e.code==403 else 503,'Authorization failed') from None
    except Exception: raise HTTPException(503,'Authorization unavailable') from None
    if allowed is not True: raise HTTPException(403,'Administrator required')
    pid=provider_id.upper()
    if pid not in engine.REGISTRY: raise HTTPException(404,'Unknown provider')
    if database_rates.source()!='supabase': raise HTTPException(409,'Database mode required')
    if not lock.acquire(blocking=False): raise HTTPException(409,'Training already running')
    try:
        configs=[e['config'] for e in engine.REGISTRY.values()]
        frame=database_rates.fetch_rates(configs)[pid]
        result=training.train_candidate(pid,frame,engine.registry.MIN_TRAIN_SAMPLES,engine.registry.MIN_EVAL_SAMPLES)
        if result['status']!='trained': return result
        fresh=database_rates.fetch_rates(configs)[pid]
        if training.fingerprint(fresh)!=result['dataset_fingerprint']: raise HTTPException(409,'Rates changed during training; retry')
        json.dumps(result,allow_nan=False)
        saved=request('/rest/v1/rpc/activate_forecast_model',payload={'p_admin_id':user['id'],'p_candidate':result},privileged=True)
        with engine._snapshot_lock: engine._snapshot=None
        return {**saved,'metrics':result['metrics']}
    except HTTPException: raise
    except Exception as e:
        print('[WattWise] Retraining failed:',type(e).__name__)
        raise HTTPException(503,'Retraining or activation failed; check model versions before retrying') from None
    finally: lock.release()
