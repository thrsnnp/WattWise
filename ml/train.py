from pathlib import Path
import json
import joblib
import numpy as np
import pandas as pd

from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "data" / "visayan_electric_rates.csv"
MODEL_DIR = BASE_DIR / "models"

MODEL_DIR.mkdir(exist_ok=True)

df = pd.read_csv(DATA_PATH, parse_dates=["billing_date"])
df = df.sort_values("billing_date").reset_index(drop=True)

rates = df["residential_rate"].astype(float)

assert not rates.isna().any(), "Missing rates"
assert (rates > 0).all(), "Invalid rates"
assert not df["billing_date"].duplicated().any(), "Duplicate dates"

expected = pd.date_range(
    df["billing_date"].min(),
    df["billing_date"].max(),
    freq="MS"
)

assert list(df["billing_date"]) == list(expected), "Missing months"

# Feature engineering: use only previously known rates
df["lag_1"] = rates.shift(1)
df["lag_2"] = rates.shift(2)
df["lag_3"] = rates.shift(3)

df["rolling_3"] = rates.shift(1).rolling(3).mean()
df["rolling_6"] = rates.shift(1).rolling(6).mean()

df["month"] = df["billing_date"].dt.month
df["month_sin"] = np.sin(2 * np.pi * df["month"] / 12)
df["month_cos"] = np.cos(2 * np.pi * df["month"] / 12)

FEATURES = [
    "lag_1",
    "lag_2",
    "lag_3",
    "rolling_3",
    "rolling_6",
    "month_sin",
    "month_cos"
]

data = df.dropna(subset=FEATURES).reset_index(drop=True)

X = data[FEATURES]
y = data["residential_rate"]

models = {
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

# Reserve the final 12 months for evaluation
test_start = len(data) - 12

results = {}
predictions = {
    "Previous Month Baseline": [],
    **{name: [] for name in models}
}

actual = []

# Walk-forward validation
for i in range(test_start, len(data)):
    X_train = X.iloc[:i]
    y_train = y.iloc[:i]
    X_test = X.iloc[[i]]

    actual.append(float(y.iloc[i]))

    predictions["Previous Month Baseline"].append(
        float(X_test["lag_1"].iloc[0])
    )

    for name, model in models.items():
        model.fit(X_train, y_train)
        predictions[name].append(
            float(model.predict(X_test)[0])
        )

for name, predicted in predictions.items():
    results[name] = {
        "mae": float(mean_absolute_error(actual, predicted)),
        "rmse": float(
            np.sqrt(mean_squared_error(actual, predicted))
        )
    }

    print(f"\n{name}")
    print(f"MAE:  {results[name]['mae']:.4f}")
    print(f"RMSE: {results[name]['rmse']:.4f}")

best_name = min(models, key=lambda name: results[name]["mae"])
best_model = models[best_name]

# Retrain selected ML model using all available records
best_model.fit(X, y)

joblib.dump(
    {
        "model": best_model,
        "model_name": best_name,
        "features": FEATURES
    },
    MODEL_DIR / "rate_forecaster.joblib"
)

metadata = {
    "selected_model": best_name,
    "records": len(df),
    "evaluation_records": len(actual),
    "dataset_start": str(df["billing_date"].min().date()),
    "dataset_end": str(df["billing_date"].max().date()),
    "results": results,
    "beats_baseline": (
        results[best_name]["mae"]
        < results["Previous Month Baseline"]["mae"]
    ),
    "source_verified": False
}

with open(MODEL_DIR / "metrics.json", "w") as file:
    json.dump(metadata, file, indent=4)

print("\nSelected ML model:", best_name)
print("Beats baseline:", metadata["beats_baseline"])
print("Model saved successfully!")
