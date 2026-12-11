from pathlib import Path
from datetime import date
import json

import joblib
import numpy as np
import pandas as pd

from fastapi import HTTPException

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "ml" / "data"
MODEL_DIR = ROOT / "ml" / "models"

PROVIDERS = {
    "VECO": {
        "name": "Visayan Electric",
        "file": "veco_rates.csv",
        "reference_kwh": 200,
        "source_url": "https://www.visayanelectric.com/customer-services/faq"
    },
    "MECO": {
        "name": "Mactan Electric Company",
        "file": "meco_rates.csv",
        "reference_kwh": None,
        "source_url": "https://mecomactan.com/rates/"
    },
    "CEBECO_I": {
        "name": "Cebu I Electric Cooperative",
        "file": "cebeco_i_rates.csv",
        "reference_kwh": 100,
        "source_url": "https://www.cebeco-1.com/"
    },
    "CEBECO_II": {
        "name": "Cebu II Electric Cooperative",
        "file": "cebeco_ii_rates.csv",
        "reference_kwh": None,
        "source_url": "https://www.pinas.solar/electricity-rate-trends-philippines/"
    },
    "CEBECO_III": {
        "name": "Cebu III Electric Cooperative",
        "file": "cebeco_iii_rates.csv",
        "reference_kwh": None,
        "source_url": "https://www.pinas.solar/electricity-rate-trends-philippines/"
    }
}

BASELINE = "Previous Month Baseline"
ML_NAME = "Rate Change Ridge Regression"

REGISTRY = {}

for provider_id, config in PROVIDERS.items():

    df = pd.read_csv(DATA_DIR / config["file"])

    df["date"] = pd.to_datetime(
        df["date"], format="%Y-%m"
    )

    df = df.sort_values("date").set_index("date")
    df = df.asfreq("MS")

    with open(
        MODEL_DIR / "providers" / provider_id / "metrics.json",
        encoding="utf-8"
    ) as file:
        v1 = json.load(file)

    with open(
        MODEL_DIR / "experiment_v2" / provider_id / "metrics.json",
        encoding="utf-8"
    ) as file:
        v2 = json.load(file)

    use_ml = (
        v2["beats_baseline"]
        and v2["ml_mae"] < v1["results"][BASELINE]["mae"]
    )

    artifact = None

    if use_ml:
        artifact = joblib.load(
            MODEL_DIR / "experiment_v2"
            / provider_id / "rate_forecaster.joblib"
        )

    REGISTRY[provider_id] = {
        "config": config,
        "data": df,
        "v1": v1,
        "v2": v2,
        "artifact": artifact,
        "method": ML_NAME if use_ml else BASELINE
    }


def get_provider(provider_id):
    provider_id = provider_id.upper()

    if provider_id not in REGISTRY:
        raise HTTPException(
            status_code=404,
            detail="Unknown electricity provider"
        )

    return REGISTRY[provider_id]


def list_providers():
    return [
        {
            "id": provider_id,
            "name": item["config"]["name"],
            "method": item["method"],
            "uses_ml": item["artifact"] is not None,
            "records": int(item["data"]["rate"].count()),
            "dataset_end": (
                item["data"]["rate"]
                .last_valid_index()
                .strftime("%Y-%m")
            ),
            "source_verified": False
        }
        for provider_id, item in REGISTRY.items()
    ]


def history(provider_id):
    item = get_provider(provider_id)

    return [
        {
            "date": timestamp.strftime("%Y-%m"),
            "rate": None if pd.isna(rate) else float(rate)
        }
        for timestamp, rate in item["data"]["rate"].items()
    ]


def latest(provider_id):
    item = get_provider(provider_id)
    rates = item["data"]["rate"].dropna()

    last_date = rates.index[-1]

    return {
        "provider_id": provider_id.upper(),
        "utility": item["config"]["name"],
        "date": last_date.strftime("%Y-%m"),
        "rate": float(rates.iloc[-1]),
        "unit": "PHP/kWh",
        "reference_consumption_kwh": (
            item["config"]["reference_kwh"]
        ),
        "source_url": item["config"]["source_url"],
        "source_verified": False,
        "is_current": False,
        "notice": (
            "Latest recorded dataset observation, "
            "not a verified current electricity rate."
        )
    }


def evaluation(provider_id):
    item = get_provider(provider_id)

    results = dict(item["v1"]["results"])

    results[ML_NAME] = {
        "mae": item["v2"]["ml_mae"],
        "rmse": item["v2"]["ml_rmse"]
    }

    return {
        **item["v1"],
        "provider_id": provider_id.upper(),
        "selected_model": item["method"],
        "uses_ml": item["artifact"] is not None,
        "results": results,
        "beats_baseline": item["v2"]["beats_baseline"],
        "improvement_percent": (
            item["v2"]["improvement_percent"]
            if item["artifact"] is not None else 0
        ),
        "source_verified": False,
        "experimental": True,
        "independent_test": False,
        "evaluation_horizon_months": 1
    }


def predict(provider_id, horizon=3):

    item = get_provider(provider_id)
    info = latest(provider_id)

    series = item["data"]["rate"]
    last_date = series.last_valid_index()

    rates = series.loc[:last_date].tolist()

    forecasts = []

    for step in range(1, horizon + 1):

        next_date = last_date + pd.DateOffset(months=step)

        previous_rate = float(rates[-1])

        if item["artifact"] is not None:

            if len(rates) < 3 or not np.isfinite(rates[-3:]).all():
                raise HTTPException(
                    status_code=503,
                    detail="Insufficient recent rates for ML forecast"
                )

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

            X = pd.DataFrame([values])[artifact["features"]]

            predicted_change = float(
                artifact["model"].predict(X)[0]
            )

            predicted = max(
                0, previous_rate + predicted_change
            )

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
    selected = metrics["results"][item["method"]]

    return {
        "provider_id": provider_id.upper(),
        "utility": info["utility"],
        "model": item["method"],
        "uses_ml": item["artifact"] is not None,
        "dataset_end": info["date"],
        "latest_rate": info["rate"],
        "generated_on": date.today().isoformat(),
        "mae": selected["mae"],
        "rmse": selected["rmse"],
        "evaluation_horizon_months": 1,
        "evaluation_records": metrics["evaluation_records"],
        "improvement_percent": metrics["improvement_percent"],
        "forecasts": forecasts,
        "is_current": False,
        "source_verified": False,
        "experimental": True,
        "notice": (
            "Experimental forecasts based on data through "
            + info["date"]
            + ". Source verification is pending. "
            "MAE and RMSE measure one-month-ahead evaluation. "
            "Longer-horizon forecasts have not been independently evaluated."
        )
    }
