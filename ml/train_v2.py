from pathlib import Path
import json
import numpy as np
import pandas as pd
import joblib

from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.model_selection import TimeSeriesSplit, GridSearchCV
from sklearn.metrics import mean_absolute_error, mean_squared_error

import sys
from datetime import datetime, timezone
import provider_registry as registry

BASE = Path(__file__).resolve().parent
OUTPUT = BASE / "models" / "experiment_v2"
OUTPUT.mkdir(parents=True, exist_ok=True)

# Providers come from ml/data/providers.json.
# Usage:  python ml/train_v2.py            (all enabled providers)
#         python ml/train_v2.py BLCI CELCO (only these providers)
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
    "change_1",
    "change_2",
    "rolling_3",
    "month_sin",
    "month_cos"
]

def create_search():
    pipeline = make_pipeline(
        StandardScaler(),
        Ridge()
    )

    return GridSearchCV(
        pipeline,
        {
            "ridge__alpha": [
                0.1, 1, 10, 100, 1000
            ]
        },
        cv=TimeSeriesSplit(n_splits=3),
        scoring="neg_mean_absolute_error",
        refit=True
    )

summary_path = OUTPUT / "summary.json"
summary = {}
if summary_path.exists():
    with open(summary_path, encoding="utf-8") as file:
        summary = json.load(file)

for provider, filename in PROVIDERS.items():

    # Validated, provider-only data with calendar gaps preserved as NaN
    df = registry.load_rates(ALL_PROVIDERS[provider])

    rates = df["rate"]
    changes = rates.diff()

    df["lag_1"] = rates.shift(1)
    df["change_1"] = changes.shift(1)
    df["change_2"] = changes.shift(2)
    df["rolling_3"] = rates.shift(1).rolling(3).mean()

    month = df.index.month

    df["month_sin"] = np.sin(2 * np.pi * month / 12)
    df["month_cos"] = np.cos(2 * np.pi * month / 12)

    df["target_change"] = changes

    data = df.dropna(
        subset=FEATURES + ["target_change", "rate"]
    )

    X = data[FEATURES]
    y = data["target_change"]

    cutoff = rates.last_valid_index() - pd.DateOffset(months=11)

    test_indices = [
        i for i, date in enumerate(data.index)
        if date >= cutoff
    ]

    reason = None
    if len(test_indices) < registry.MIN_EVAL_SAMPLES:
        reason = (f"only {len(test_indices)} evaluation months "
                  f"(need {registry.MIN_EVAL_SAMPLES})")
    elif min(test_indices) < registry.MIN_TRAIN_SAMPLES:
        reason = (f"only {min(test_indices)} training months before evaluation "
                  f"(need {registry.MIN_TRAIN_SAMPLES})")

    if reason:
        provider_dir = OUTPUT / provider
        provider_dir.mkdir(exist_ok=True)
        stale = provider_dir / "rate_forecaster.joblib"
        if stale.exists():
            stale.unlink()
        metrics = {
            "provider_id": provider,
            "status": "insufficient_data",
            "reason": reason,
            "observed_records": int(rates.count()),
            "usable_samples": len(data),
            "evaluation_samples": len(test_indices),
            "beats_baseline": False,
            "improvement_percent": 0.0,
            "dataset_end": rates.last_valid_index().strftime("%Y-%m"),
            "source_verified": False,
            "experimental": True
        }
        summary[provider] = metrics
        with open(provider_dir / "metrics.json", "w", encoding="utf-8") as file:
            json.dump(metrics, file, indent=4)
        print(f"\n{provider}: insufficient data ({reason}). Baseline only.")
        continue

    actual = []
    baseline = []
    predicted = []
    selected_alphas = []

    for i in test_indices:

        search = create_search()

        search.fit(
            X.iloc[:i],
            y.iloc[:i]
        )

        previous_rate = float(
            X.iloc[i]["lag_1"]
        )

        predicted_change = float(
            search.predict(X.iloc[[i]])[0]
        )

        forecast = previous_rate + predicted_change

        actual.append(float(data.iloc[i]["rate"]))
        baseline.append(previous_rate)
        predicted.append(forecast)

        selected_alphas.append(
            search.best_params_["ridge__alpha"]
        )

    baseline_mae = float(
        mean_absolute_error(actual, baseline)
    )

    ml_mae = float(
        mean_absolute_error(actual, predicted)
    )

    baseline_rmse = float(
        np.sqrt(mean_squared_error(actual, baseline))
    )

    ml_rmse = float(
        np.sqrt(mean_squared_error(actual, predicted))
    )

    improvement = (
        (baseline_mae - ml_mae) / baseline_mae * 100
        if baseline_mae > 0 else 0
    )

    final_search = create_search()
    final_search.fit(X, y)

    provider_dir = OUTPUT / provider
    provider_dir.mkdir(exist_ok=True)

    joblib.dump(
        {
            "model": final_search.best_estimator_,
            "model_name": "Rate Change Ridge Regression",
            "features": FEATURES,
            "target": "monthly_rate_change",
            "provider_id": provider
        },
        provider_dir / "rate_forecaster.joblib"
    )

    metrics = {
        "provider_id": provider,
        "observed_records": int(rates.count()),
        "usable_samples": len(data),
        "evaluation_samples": len(actual),
        "baseline_mae": baseline_mae,
        "baseline_rmse": baseline_rmse,
        "ml_mae": ml_mae,
        "ml_rmse": ml_rmse,
        "improvement_percent": float(improvement),
        "beats_baseline": ml_mae < baseline_mae,
        "selected_alphas": selected_alphas,
        "final_alpha": final_search.best_params_["ridge__alpha"],
        "dataset_end": rates.last_valid_index().strftime("%Y-%m"),
        "source_verified": False,
        "experimental": True,
        "status": "trained",
        "trained_at": datetime.now(timezone.utc).isoformat()
    }

    summary[provider] = metrics

    with open(
        provider_dir / "metrics.json",
        "w",
        encoding="utf-8"
    ) as file:
        json.dump(metrics, file, indent=4)

    print("\n" + "=" * 50)
    print("PROVIDER:", provider)
    print("Usable samples:", len(data))
    print("Evaluation samples:", len(actual))
    print(f"Baseline MAE:  {baseline_mae:.4f}")
    print(f"ML MAE:        {ml_mae:.4f}")
    print(f"Baseline RMSE: {baseline_rmse:.4f}")
    print(f"ML RMSE:       {ml_rmse:.4f}")
    print(f"Improvement:   {improvement:.2f}%")
    print("Beats baseline:", metrics["beats_baseline"])
    print("Final alpha:", metrics["final_alpha"])

with open(
    summary_path,
    "w",
    encoding="utf-8"
) as file:
    json.dump(summary, file, indent=4)

print("\n" + "=" * 50)
print("EXPERIMENT V2 COMPLETE")
print("=" * 50)

for provider, result in summary.items():
    if result.get("status") == "insufficient_data":
        print(f"{provider:12} | insufficient data: {result['reason']}")
        continue
    print(
        f"{provider:12} | "
        f"Baseline: {result['baseline_mae']:.4f} | "
        f"ML: {result['ml_mae']:.4f} | "
        f"Improvement: {result['improvement_percent']:.2f}%"
    )

print("\nResults saved in:", OUTPUT)
