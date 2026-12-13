"""Shared provider registry and dataset loader.

Used by the training scripts (ml/train_multi.py, ml/train_v2.py) and by the
backend (backend/forecast_engine.py), so every part of WattWise reads the same
provider list and validates each dataset the same way.

Each provider's CSV is loaded and validated on its own: rows are never mixed
between providers, and missing months stay missing (no interpolation).
"""

from pathlib import Path
import json
import os

import numpy as np
import pandas as pd

ML_DIR = Path(__file__).resolve().parent
DATA_DIR = ML_DIR / "data"
MODEL_DIR = ML_DIR / "models"
REGISTRY_PATH = DATA_DIR / "providers.json"

REQUIRED_COLUMNS = ["date", "rate", "provider_id"]

# Minimum data before a provider gets a machine-learning model.
# Below these, WattWise falls back to the previous-month baseline and labels
# the forecast as low-confidence instead of claiming accuracy.
MIN_TRAIN_SAMPLES = 12
MIN_EVAL_SAMPLES = 6


class DatasetError(Exception):
    """A provider's dataset is missing or fails validation."""


def load_registry():
    with open(REGISTRY_PATH, encoding="utf-8") as file:
        return json.load(file)


def enabled_regions(registry=None):
    """Region ids to serve. Optional WATTWISE_REGIONS=VII filter (default: all registry regions)."""
    registry = registry or load_registry()
    configured = os.environ.get("WATTWISE_REGIONS", "").strip()
    all_ids = [r["id"] for r in registry["regions"]]
    if not configured:
        return all_ids
    wanted = [r.strip().upper() for r in configured.split(",") if r.strip()]
    return [r for r in all_ids if r in wanted]


def regions(registry=None):
    registry = registry or load_registry()
    active = set(enabled_regions(registry))
    return [r for r in registry["regions"] if r["id"] in active]


def providers(registry=None, include_disabled=False):
    registry = registry or load_registry()
    active = set(enabled_regions(registry))
    return [
        p for p in registry["providers"]
        if include_disabled or (p.get("enabled", True) and p["region"] in active)
    ]


def get(provider_id, registry=None):
    provider_id = provider_id.upper()
    for p in providers(registry, include_disabled=True):
        if p["id"] == provider_id:
            return p
    raise KeyError(provider_id)


def load_rates(provider):
    """Load and validate one provider's CSV.

    Returns a DataFrame indexed by month start (freq MS) with a numeric `rate`
    column. Calendar gaps and blank rates are kept as NaN.
    """
    path = DATA_DIR / provider["file"]
    if not path.exists():
        raise DatasetError(f"Dataset file not found: {provider['file']}")

    df = pd.read_csv(path)

    missing = [c for c in REQUIRED_COLUMNS if c not in df.columns]
    if missing:
        raise DatasetError(f"{provider['file']}: missing columns {missing}")

    try:
        df["date"] = pd.to_datetime(df["date"], format="%Y-%m", errors="raise")
    except (ValueError, TypeError) as error:
        raise DatasetError(f"{provider['file']}: dates must be YYYY-MM ({error})")

    df["rate"] = pd.to_numeric(df["rate"], errors="coerce")

    if df["date"].duplicated().any():
        dupes = df.loc[df["date"].duplicated(), "date"].dt.strftime("%Y-%m")
        raise DatasetError(f"{provider['file']}: duplicate months {list(dupes)}")

    ids = set(df["provider_id"].dropna().astype(str).str.upper())
    if ids != {provider["id"]}:
        raise DatasetError(
            f"{provider['file']}: provider_id {sorted(ids)} does not match {provider['id']}"
        )

    rates = df["rate"].dropna()
    if rates.empty:
        raise DatasetError(f"{provider['file']}: no rate values")
    if not (np.isfinite(rates).all() and (rates > 0).all()):
        raise DatasetError(f"{provider['file']}: rates must be positive numbers")

    df = df.sort_values("date").set_index("date").asfreq("MS")
    return df


def quality_report(df):
    """Summary of gaps for transparency in the API and training logs."""
    rate = df["rate"]
    last_valid = rate.last_valid_index()
    return {
        "records": int(rate.count()),
        "calendar_months": int(len(df)),
        "missing_rates": int(rate.isna().sum()),
        "missing_months": [d.strftime("%Y-%m") for d in rate[rate.isna()].index],
        "dataset_start": df.index.min().strftime("%Y-%m"),
        "dataset_end": last_valid.strftime("%Y-%m"),
        "latest_rate": float(rate.loc[last_valid]),
    }
