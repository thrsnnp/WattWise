"""Candidate training only: no database writes or activation."""
import hashlib
import json
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.model_selection import GridSearchCV, TimeSeriesSplit

BASELINE = 'Previous Month Baseline'
CHANGE = 'Rate Change Ridge Regression'
LEVEL = 'Ridge Regression'
FOREST = 'Random Forest'
FEATURES = ['lag_1','lag_2','lag_3','rolling_3','rolling_6','month_sin','month_cos']
CHANGE_FEATURES = ['lag_1','change_1','change_2','rolling_3','month_sin','month_cos']

def fingerprint(frame):
    rows = [[d.strftime('%Y-%m-%d'), None if pd.isna(v) else format(float(v), '.6f')] for d,v in frame.rate.items()]
    return hashlib.sha256(json.dumps(rows,separators=(',',':')).encode()).hexdigest()

def candidates():
    return {FOREST: RandomForestRegressor(n_estimators=200,max_depth=5,min_samples_leaf=3,random_state=42,n_jobs=1), LEVEL: make_pipeline(StandardScaler(),Ridge(alpha=10)), CHANGE: GridSearchCV(make_pipeline(StandardScaler(),Ridge()), {'ridge__alpha':[.1,1,10,100,1000]},cv=TimeSeriesSplit(n_splits=3),scoring='neg_mean_absolute_error',n_jobs=1)}

def parameters(model, name):
    if name == FOREST:
        return {'kind':'forest','features':FEATURES,'trees':[{'left':t.tree_.children_left.tolist(),'right':t.tree_.children_right.tolist(),'feature':t.tree_.feature.tolist(),'threshold':t.tree_.threshold.tolist(),'value':t.tree_.value[:,0,0].tolist()} for t in model.estimators_]}
    if name == CHANGE:
        model=model.best_estimator_
    scaler,ridge=model.steps[0][1],model.steps[1][1]
    return {'kind':'linear','features':CHANGE_FEATURES if name==CHANGE else FEATURES,'target':'change' if name==CHANGE else 'level','mean':scaler.mean_.tolist(),'scale':scaler.scale_.tolist(),'coef':ridge.coef_.tolist(),'intercept':float(ridge.intercept_)}

def train_candidate(provider_id, frame, min_train=24, min_eval=6):
    r=frame.rate.astype(float).sort_index().asfreq('MS')
    d=pd.DataFrame({'rate':r,'target_change':r.diff()})
    for i in (1,2,3): d[f'lag_{i}']=r.shift(i)
    for i in (3,6): d[f'rolling_{i}']=r.shift(1).rolling(i).mean()
    d['change_1']=r.diff().shift(1); d['change_2']=r.diff().shift(2)
    d['month_sin']=np.sin(2*np.pi*d.index.month/12); d['month_cos']=np.cos(2*np.pi*d.index.month/12)
    d=d.dropna()
    indices=[i for i,date in enumerate(d.index) if date>=r.last_valid_index()-pd.DateOffset(months=11) and i>=min_train]
    if len(indices)<min_eval: return {'provider_id':provider_id,'status':'insufficient_data','reason':f'Only {len(indices)} eligible common evaluation months'}
    actual=d.rate.iloc[indices].to_numpy(); predictions={BASELINE: d.lag_1.iloc[indices].tolist(),FOREST:[],LEVEL:[],CHANGE:[]}
    for i in indices:
        for name,model in candidates().items():
            features=CHANGE_FEATURES if name==CHANGE else FEATURES
            target='target_change' if name==CHANGE else 'rate'
            model.fit(d[features].iloc[:i],d[target].iloc[:i])
            pred=float(model.predict(d[features].iloc[[i]])[0])
            predictions[name].append(max(0,pred+(float(d.lag_1.iloc[i]) if name==CHANGE else 0)))
    results={name:{'mae':float(np.mean(np.abs(actual-np.array(p)))),'rmse':float(np.sqrt(np.mean((actual-np.array(p))**2)))} for name,p in predictions.items()}
    selected=min(results,key=lambda name:results[name]['mae'])
    best_ml=min((FOREST,LEVEL,CHANGE),key=lambda name:results[name]['mae'])
    params=None
    if selected!=BASELINE:
        model=candidates()[selected]; features=CHANGE_FEATURES if selected==CHANGE else FEATURES
        model.fit(d[features],d['target_change' if selected==CHANGE else 'rate']); params=parameters(model,selected)
    b=results[BASELINE]['mae']; s=results[selected]['mae']
    metrics={'provider_id':provider_id,'status':'trained','selected_model':selected,'best_ml_model':best_ml,'uses_ml':selected!=BASELINE,'results':results,'records':int(r.count()),'usable_samples':len(d),'evaluation_records':len(indices),'evaluation_dates':[d.index[i].strftime('%Y-%m') for i in indices],'dataset_start':r.index.min().strftime('%Y-%m'),'dataset_end':r.last_valid_index().strftime('%Y-%m'),'evaluation_method':'Common-month expanding-window walk-forward','evaluation_horizon_months':1,'independent_test':False,'experimental':True,'source_verified':False,'beats_baseline':s<b,'improvement_percent':100*(b-s)/b if b else 0}
    return {'provider_id':provider_id,'status':'trained','dataset_fingerprint':fingerprint(frame),'dataset_start':r.index.min().strftime('%Y-%m-%d'),'dataset_end':r.last_valid_index().strftime('%Y-%m-%d'),'selected_model':selected,'records':int(r.count()),'usable_samples':len(d),'evaluation_records':len(indices),'baseline_mae':b,'selected_mae':s,'metrics':metrics,'model_parameters':params}

if __name__=='__main__':
    from backend import forecast_engine as engine, database_rates
    import sys
    frames=database_rates.fetch_rates([e['config'] for e in engine.REGISTRY.values()])
    requested=sys.argv[1:] or list(frames)
    for pid in requested:
        result=train_candidate(pid,frames[pid],engine.registry.MIN_TRAIN_SAMPLES,engine.registry.MIN_EVAL_SAMPLES)
        print(json.dumps({k:v for k,v in result.items() if k!='model_parameters'},allow_nan=False),flush=True)
