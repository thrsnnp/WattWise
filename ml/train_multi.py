from pathlib import Path
from datetime import datetime, timezone
import json
import joblib
import numpy as np
import pandas as pd

from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

import sys
import provider_registry as registry

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
MODEL_DIR = BASE_DIR / "models" / "providers"

MODEL_DIR.mkdir(parents=True, exist_ok=True)

# Providers come from ml/data/providers.json.
# Usage:  python ml/train_multi.py            (all enabled providers)
#         python ml/train_multi.py BLCI CELCO (only these providers)
REGISTRY = registry.load_registry()
ALL_PROVIDERS = {p["id"]: p for p in registry.providers(REGISTRY)}
requested = [a.upper() for a in sys.argv[1:]]
unknown = [a for a in requested if a not in ALL_PROVIDERS]
if unknown:
    raise SystemExit(f"Unknown or disabled provider(s): {unknown}")
PROVIDERS = {
    pid: ALL_PROVIDERS[pid]["file"]
    for pid in (requested or ALL_PROVIDERS)
}

FEATURES = [
    "lag_1",
    "lag_2",
    "lag_3",
    "rolling_3",
    "rolling_6",
    "month_sin",
    "month_cos"
]

BASELINE = "Previous Month Baseline"

def create_models():
    return {
        "Random Forest": RandomForestRegressor(
            n_estimators=200,
            max_depth=5,
            min_samples_leaf=3,
            random_state=42
        ),
        "Ridge Regression": make_pipeline(
            StandardScaler(),
            Ridge(alpha=10)
        )
    }

def prepare_data(filename, provider_id):
    # Validated, provider-only data with calendar gaps preserved as NaN
    df = registry.load_rates(ALL_PROVIDERS[provider_id])

    rates = df["rate"]

    df["lag_1"] = rates.shift(1)
    df["lag_2"] = rates.shift(2)
    df["lag_3"] = rates.shift(3)

    df["rolling_3"] = rates.shift(1).rolling(3).mean()
    df["rolling_6"] = rates.shift(1).rolling(6).mean()

    month = df.index.month

    df["month_sin"] = np.sin(2 * np.pi * month / 12)
    df["month_cos"] = np.cos(2 * np.pi * month / 12)

    data = df.dropna(subset=FEATURES + ["rate"])

    return df, data

def train_provider(provider_id, filename):
    print("\n" + "=" * 55)
    print("PROVIDER:", provider_id)
    print("=" * 55)

    df, data = prepare_data(filename, provider_id)

    X = data[FEATURES]
    y = data["rate"]

    models = create_models()

    # Evaluate over the final 12 calendar months up to the last observed rate
    cutoff = df["rate"].last_valid_index() - pd.DateOffset(months=11)

    test_indices = [
        i for i, date in enumerate(data.index)
        if date >= cutoff
    ]

    if len(test_indices) < registry.MIN_EVAL_SAMPLES:
        raise InsufficientData(
            f"only {len(test_indices)} evaluation months "
            f"(need {registry.MIN_EVAL_SAMPLES})"
        )

    if min(test_indices) < registry.MIN_TRAIN_SAMPLES:
        raise InsufficientData(
            f"only {min(test_indices)} training months before evaluation "
            f"(need {registry.MIN_TRAIN_SAMPLES})"
        )

    predictions = {
        BASELINE: [],
        **{name: [] for name in models}
    }

    actual = []
    evaluation_dates = []

    # Expanding-window walk-forward validation
    for i in test_indices:
        X_train = X.iloc[:i]
        y_train = y.iloc[:i]
        X_test = X.iloc[[i]]

        actual.append(float(y.iloc[i]))
        evaluation_dates.append(
            data.index[i].strftime("%Y-%m")
        )

        predictions[BASELINE].append(
            float(X_test["lag_1"].iloc[0])
        )

        for name, model in models.items():
            model.fit(X_train, y_train)

            predictions[name].append(
                float(model.predict(X_test)[0])
            )

    results = {}

    for name, predicted in predictions.items():
        results[name] = {
            "mae": float(
                mean_absolute_error(actual, predicted)
            ),
            "rmse": float(
                np.sqrt(mean_squared_error(actual, predicted))
            )
        }

        print(f"\n{name}")
        print(f"MAE:  {results[name]['mae']:.4f}")
        print(f"RMSE: {results[name]['rmse']:.4f}")

    best_ml_name = min(
        models,
        key=lambda name: results[name]["mae"]
    )

    selected_name = min(
        results,
        key=lambda name: results[name]["mae"]
    )

    selected_model = None

    if selected_name != BASELINE:
        selected_model = models[selected_name]
        selected_model.fit(X, y)

    provider_dir = MODEL_DIR / provider_id
    provider_dir.mkdir(exist_ok=True)

    joblib.dump(
        {
            "provider_id": provider_id,
            "model": selected_model,
            "model_name": selected_name,
            "features": FEATURES,
            "forecast_strategy": (
                "last_observation"
                if selected_name == BASELINE
                else "machine_learning"
            )
        },
        provider_dir / "rate_forecaster.joblib"
    )

    baseline_mae = results[BASELINE]["mae"]
    selected_mae = results[selected_name]["mae"]

    improvement = (
        (baseline_mae - selected_mae)
        / baseline_mae * 100
        if baseline_mae > 0 else 0
    )

    metadata = {
        "provider_id": provider_id,
        "selected_model": selected_name,
        "best_ml_model": best_ml_name,
        "records": int(df["rate"].count()),
        "calendar_months": len(df),
        "missing_rates": int(df["rate"].isna().sum()),
        "usable_samples": len(data),
        "evaluation_records": len(actual),
        "evaluation_dates": evaluation_dates,
        "dataset_start": df.index.min().strftime("%Y-%m"),
        "dataset_end": df["rate"].last_valid_index().strftime("%Y-%m"),
        "latest_rate": float(df["rate"].dropna().iloc[-1]),
        "results": results,
        "beats_baseline": (
            results[best_ml_name]["mae"] < baseline_mae
        ),
        "improvement_percent": float(improvement),
        "source_file": filename,
        "source_verified": False,
        "experimental": True,
        "evaluation_method": "Expanding-window walk-forward",
        "evaluation_horizon_months": 1,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "status": "trained"
    }

    with open(
        provider_dir / "metrics.json",
        "w",
        encoding="utf-8"
    ) as file:
        json.dump(metadata, file, indent=4)

    print("\nObserved records:", metadata["records"])
    print("Usable samples:", len(data))
    print("Evaluation samples:", len(actual))
    print("Selected model:", selected_name)
    print("ML beats baseline:", metadata["beats_baseline"])
    print(f"Improvement: {improvement:.2f}%")
    print("Model saved successfully!")

    return metadata

def record_insufficient(provider_id, filename, reason):
    """Keep a metrics file so the API can explain why there is no model."""
    df = registry.load_rates(ALL_PROVIDERS[provider_id])
    provider_dir = MODEL_DIR / provider_id
    provider_dir.mkdir(exist_ok=True)
    stale = provider_dir / "rate_forecaster.joblib"
    if stale.exists():
        stale.unlink()
    metadata = {
        "provider_id": provider_id,
        "status": "insufficient_data",
        "reason": reason,
        "selected_model": BASELINE,
        **registry.quality_report(df),
        "results": {},
        "beats_baseline": False,
        "improvement_percent": 0.0,
        "evaluation_records": 0,
        "source_file": filename,
        "source_verified": False,
        "experimental": True,
        "trained_at": datetime.now(timezone.utc).isoformat()
    }
    with open(provider_dir / "metrics.json", "w", encoding="utf-8") as file:
        json.dump(metadata, file, indent=4)
    print(f"\n{provider_id}: insufficient data ({reason}). Baseline only.")
    return metadata


class InsufficientData(Exception):
    pass


summary_path = MODEL_DIR / "summary.json"
summary = {}
if summary_path.exists():
    with open(summary_path, encoding="utf-8") as file:
        summary = json.load(file)

for provider_id, filename in PROVIDERS.items():
    try:
        summary[provider_id] = train_provider(
            provider_id, filename
        )
    except InsufficientData as reason:
        summary[provider_id] = record_insufficient(
            provider_id, filename, str(reason)
        )

with open(
    summary_path,
    "w",
    encoding="utf-8"
) as file:
    json.dump(summary, file, indent=4)

print("\n" + "=" * 55)
print("MULTI-PROVIDER TRAINING COMPLETE")
print("=" * 55)

for provider_id, info in summary.items():
    if info.get("status") == "insufficient_data":
        print(f"{provider_id:12} | insufficient data: {info['reason']}")
        continue
    selected = info["selected_model"]
    mae = info["results"][selected]["mae"]
    rmse = info["results"][selected]["rmse"]

    print(
        f"{provider_id:12} | "
        f"{selected:25} | "
        f"MAE: {mae:.4f} | "
        f"RMSE: {rmse:.4f}"
    )

print("\nModels saved in:", MODEL_DIR)
