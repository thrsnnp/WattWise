from pathlib import Path
from datetime import date
import json
import sys
import time
from threading import Lock
from contextvars import ContextVar
from functools import wraps
from backend import database_rates

import joblib
import numpy as np
import pandas as pd

from fastapi import HTTPException

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "ml"))

import provider_registry as registry  # noqa: E402  (shared with ml/ training scripts)

MODEL_DIR = registry.MODEL_DIR

BASELINE = "Previous Month Baseline"
ML_NAME = "Rate Change Ridge Regression"

# Forecast status per provider:
#   "ml"           – trained rate-change model beat the baseline on held-out months
#   "baseline"     – previous recorded rate carried forward (baseline was as good or better)
#   "insufficient" – too little history to evaluate a model; baseline shown, low confidence
FORECAST_LABELS = {
    "ml": "Machine learning",
    "baseline": "Statistical baseline",
    "insufficient": "Insufficient history",
}


def _read_json(path):
    if not path.exists():
        return None
    with open(path, encoding="utf-8") as file:
        return json.load(file)


def _load_provider(config):
    """Load one provider in isolation. Never raises: failures are recorded."""
    provider_id = config["id"]
    entry = {"config": config, "data": None, "v1": None, "v2": None,
             "artifact": None, "method": BASELINE, "status": "baseline",
             "error": None}
    try:
        entry["data"] = registry.load_rates(config)
    except registry.DatasetError as error:
        entry["error"] = str(error)
        entry["status"] = "unavailable"
        print(f"[WattWise] {provider_id} unavailable: {error}")
        return entry

    v1 = _read_json(MODEL_DIR / "providers" / provider_id / "metrics.json")
    v2 = _read_json(MODEL_DIR / "experiment_v2" / provider_id / "metrics.json")
    entry["v1"], entry["v2"] = v1, v2

    trained = (
        v1 and v1.get("status", "trained") == "trained"
        and v2 and v2.get("status", "trained") == "trained"
    )
    if not trained:
        entry["status"] = "insufficient"
        if not (v1 and v2):
            print(f"[WattWise] {provider_id}: no trained metrics, using baseline")
        return entry

    use_ml = (
        v2["beats_baseline"]
        and v2["ml_mae"] < v1["results"][BASELINE]["mae"]
    )
    artifact_path = MODEL_DIR / "experiment_v2" / provider_id / "rate_forecaster.joblib"
    if use_ml and artifact_path.exists():
        entry["artifact"] = joblib.load(artifact_path)
        entry["method"] = ML_NAME
        entry["status"] = "ml"
    return entry


REGISTRY = {
    config["id"]: _load_provider(config)
    for config in registry.providers()
}

# Keep the original training snapshot and artifacts unchanged.
_snapshot = None
_snapshot_time = 0.0
_snapshot_lock = Lock()
_request_registry = ContextVar("rate_registry", default=None)


def _active_registry():
    current = _request_registry.get()
    return REGISTRY if current is None else current


def _database_snapshot():
    global _snapshot, _snapshot_time
    if database_rates.source() == "csv":
        return REGISTRY
    with _snapshot_lock:
        if _snapshot is not None and time.monotonic() - _snapshot_time < 30:
            return _snapshot
        try:
            frames = database_rates.fetch_rates([e["config"] for e in REGISTRY.values()])
            from backend import model_runtime
            versions = {v["provider_id"]: v for v in model_runtime.active_models()}
            fresh = {}
            for pid, original in REGISTRY.items():
                data = frames[pid]
                old = original["data"]
                changed = old is None or not old["rate"].astype(float).round(6).equals(data["rate"].round(6))
                fresh[pid] = {**original, "data": data, "error": None,
                              "evaluation_stale": changed, "rate_source": "supabase"}
                if pid in versions:
                    v = versions[pid]
                    fresh[pid].update(persisted=v, method=v["selected_model"], artifact=v["model_parameters"], status="baseline" if v["model_parameters"] is None else "ml", evaluation_stale=model_runtime.training.fingerprint(data)!=v["dataset_fingerprint"])
            _snapshot = fresh
            _snapshot_time = time.monotonic()
            return fresh
        except Exception as error:
            print("[WattWise] Database refresh failed:", type(error).__name__)
            raise HTTPException(status_code=503, detail="Electricity rate database unavailable") from None


def _with_rates(fn):
    @wraps(fn)
    def wrapped(*args, **kwargs):
        if _request_registry.get() is not None:
            return fn(*args, **kwargs)
        token = _request_registry.set(_database_snapshot())
        try:
            return fn(*args, **kwargs)
        finally:
            _request_registry.reset(token)
    return wrapped


REGIONS = registry.regions()
REGION_NAMES = {r["id"]: r["name"] for r in REGIONS}


@_with_rates
def get_provider(provider_id):
    provider_id = provider_id.upper()

    if provider_id not in _active_registry():
        raise HTTPException(
            status_code=404,
            detail="Unknown electricity provider"
        )

    item = _active_registry()[provider_id]
    if item["data"] is None:
        raise HTTPException(
            status_code=503,
            detail=f"Rate data for {provider_id} is unavailable: {item['error']}"
        )
    return item


@_with_rates
def list_providers():
    result = []
    for provider_id, item in _active_registry().items():
        config = item["config"]
        row = {
            "id": provider_id,
            "name": config["name"],
            "short_name": config.get("short_name", provider_id),
            "type": config.get("type"),
            "region": config["region"],
            "region_name": REGION_NAMES.get(config["region"], config["region"]),
            "province": config.get("province"),
            "service_area": config.get("service_area"),
            "dataset_note": config.get("dataset_note"),
            "available": item["data"] is not None,
            "method": item["method"],
            "uses_ml": item["artifact"] is not None,
            "forecast_status": item["status"],
            "source_verified": False,
            "rate_source": item.get("rate_source", "csv"),
            "evaluation_stale": item.get("evaluation_stale", False),
        }
        if item["data"] is not None:
            quality = registry.quality_report(item["data"])
            row.update({
                "records": quality["records"],
                "missing_rates": quality["missing_rates"],
                "dataset_start": quality["dataset_start"],
                "dataset_end": quality["dataset_end"],
                "latest_rate": quality["latest_rate"],
            })
        else:
            row.update({"records": 0, "error": item["error"]})
        result.append(row)
    return result


@_with_rates
def list_regions():
    providers = list_providers()
    return [
        {
            **region,
            "providers": [p["id"] for p in providers if p["region"] == region["id"]],
        }
        for region in REGIONS
    ]


@_with_rates
def history(provider_id):
    item = get_provider(provider_id)

    return [
        {
            "date": timestamp.strftime("%Y-%m"),
            "rate": None if pd.isna(rate) else float(rate)
        }
        for timestamp, rate in item["data"]["rate"].items()
    ]


@_with_rates
def latest(provider_id):
    item = get_provider(provider_id)
    rates = item["data"]["rate"].dropna()
    config = item["config"]

    last_date = rates.index[-1]
    database = item.get("rate_source") == "supabase"
    row = item["data"].loc[last_date]
    verified = database and bool(row["source_verified"] == True)
    reference = row["reference_consumption_kwh"] if database else config.get("reference_kwh")
    url = row["source_url"] if database else config.get("source_url")

    return {
        "provider_id": provider_id.upper(),
        "utility": config["name"],
        "region": config["region"],
        "province": config.get("province"),
        "date": last_date.strftime("%Y-%m"),
        "rate": float(rates.iloc[-1]),
        "unit": "PHP/kWh",
        "reference_consumption_kwh": None if pd.isna(reference) else int(reference),
        "source_url": None if pd.isna(url) else url,
        "source_verified": verified,
        "rate_source": item.get("rate_source", "csv"),
        "is_current": False,
        "notice": (
            "Latest recorded observation; source confirmed by an administrator, not independently verified." if verified else
            "Latest recorded dataset observation, not a verified current electricity rate."
        )
    }


@_with_rates
def latest_all(region=None):
    """Latest recorded rate for every available provider (for comparison)."""
    rows = []
    for provider_id, item in _active_registry().items():
        if item["data"] is None:
            continue
        if region and item["config"]["region"] != region.upper():
            continue
        info = latest(provider_id)
        rows.append({
            "provider_id": provider_id,
            "name": item["config"]["name"],
            "short_name": item["config"].get("short_name", provider_id),
            "region": info["region"],
            "province": info["province"],
            "date": info["date"],
            "rate": info["rate"],
        })
    return rows


@_with_rates
def evaluation(provider_id):
    item = get_provider(provider_id)
    if item.get("persisted"):
        v = item["persisted"]
        return {**v["metrics"], "trained_at":v["trained_at"], "model_version":v["version"], "evaluation_stale":item["evaluation_stale"], "rate_source":"supabase", "live_dataset_end":registry.quality_report(item["data"])["dataset_end"]}
    v1, v2 = item["v1"], item["v2"]

    if item["status"] == "insufficient":
        quality = registry.quality_report(item["data"])
        reason = (
            (v1 or {}).get("reason")
            or (v2 or {}).get("reason")
            or "No trained model metrics found for this provider."
        )
        return {
            "provider_id": provider_id.upper(),
            "selected_model": BASELINE,
            "uses_ml": False,
            "status": "insufficient_data",
            "reason": reason,
            "results": {},
            "beats_baseline": False,
            "improvement_percent": 0,
            "evaluation_records": 0,
            "records": quality["records"],
            "dataset_end": quality["dataset_end"],
            "source_verified": False,
            "experimental": True,
            "independent_test": False,
            "evaluation_horizon_months": 1
        }

    results = dict(v1["results"])

    results[ML_NAME] = {
        "mae": v2["ml_mae"],
        "rmse": v2["ml_rmse"]
    }

    return {
        **v1,
        "evaluation_stale": item.get("evaluation_stale", False),
        "live_dataset_end": registry.quality_report(item["data"])["dataset_end"],
        "rate_source": item.get("rate_source", "csv"),
        "provider_id": provider_id.upper(),
        "selected_model": item["method"],
        "uses_ml": item["artifact"] is not None,
        "results": results,
        "beats_baseline": v2["beats_baseline"],
        "improvement_percent": (
            v2["improvement_percent"]
            if item["artifact"] is not None else 0
        ),
        "source_verified": False,
        "experimental": True,
        "independent_test": False,
        "evaluation_horizon_months": 1
    }


@_with_rates
def predict(provider_id, horizon=3):

    item = get_provider(provider_id)
    info = latest(provider_id)

    series = item["data"]["rate"]
    last_date = series.last_valid_index()

    rates = series.loc[:last_date].tolist()

    # The ML model needs the three most recent months. If any are missing
    # (a gap in the published data), fall back to the baseline rather than fail.
    use_ml = item["artifact"] is not None
    fallback_reason = None
    needed = 6 if item.get("persisted") and item["method"] != ML_NAME else 3
    if use_ml and (len(rates) < needed or not np.isfinite(rates[-needed:]).all()):
        use_ml = False
        fallback_reason = (
            "Recent months are missing from the dataset, so the previous "
            "recorded rate is carried forward instead of the ML model."
        )

    forecasts = []

    for step in range(1, horizon + 1):

        next_date = last_date + pd.DateOffset(months=step)

        previous_rate = float(rates[-1])

        if use_ml:

            month = next_date.month

            values = {
                "lag_1": rates[-1],
                "change_1": rates[-1] - rates[-2],
                "change_2": rates[-2] - rates[-3],
                "rolling_3": float(np.mean(rates[-3:])),
                "month_sin": np.sin(2 * np.pi * month / 12),
                "month_cos": np.cos(2 * np.pi * month / 12)
            }

            artifact = item["artifact"]

            if item.get("persisted"):
                from backend.model_runtime import infer
                values.update(lag_2=rates[-2], lag_3=rates[-3], rolling_6=float(np.mean(rates[-6:])))
                raw = infer(artifact, values)
                predicted = max(0, raw + (previous_rate if item["method"] == ML_NAME else 0))
            else:
                X = pd.DataFrame([values])[artifact["features"]]

                predicted_change = float(artifact["model"].predict(X)[0])
                predicted = max(0, previous_rate + predicted_change)

        else:
            predicted = previous_rate

        if not np.isfinite(predicted):
            raise HTTPException(
                status_code=503,
                detail="Invalid forecast result"
            )

        forecasts.append({
            "date": next_date.strftime("%Y-%m"),
            "predicted_rate": round(predicted, 2),
            "horizon_month": step,
            "recursive": step > 1
        })

        rates.append(predicted)

    metrics = evaluation(provider_id)
    method = item["method"] if use_ml else BASELINE
    selected = metrics["results"].get(method, {})
    insufficient = item["status"] == "insufficient"

    notice = (
        "Experimental forecasts based on data through "
        + info["date"]
        + ". Source verification is pending. "
        "MAE and RMSE measure one-month-ahead evaluation. "
        "Longer-horizon forecasts have not been independently evaluated."
    )
    if insufficient:
        notice = (
            "There is not enough historical data to evaluate a forecasting "
            "model for this provider (" + metrics["reason"] + "). The latest "
            "recorded rate (" + info["date"] + ") is shown for each month. "
            "Treat these values as a placeholder, not a prediction."
        )
    elif fallback_reason:
        notice = fallback_reason + " " + notice

    if item.get("evaluation_stale"):
        notice += " Historical data changed after the original training snapshot; metrics describe the previous evaluation. Retraining is required."

    return {
        "evaluation_stale": item.get("evaluation_stale", False),
        "rate_source": item.get("rate_source", "csv"),
        "provider_id": provider_id.upper(),
        "utility": info["utility"],
        "model": method,
        "uses_ml": use_ml,
        "forecast_status": "insufficient" if insufficient else ("ml" if use_ml else "baseline"),
        "dataset_end": info["date"],
        "latest_rate": info["rate"],
        "generated_on": date.today().isoformat(),
        "mae": selected.get("mae"),
        "rmse": selected.get("rmse"),
        "evaluation_horizon_months": 1,
        "evaluation_records": metrics["evaluation_records"],
        "improvement_percent": metrics["improvement_percent"],
        "forecasts": forecasts,
        "is_current": False,
        "source_verified": False,
        "experimental": True,
        "notice": notice
    }
