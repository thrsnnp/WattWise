from pathlib import Path
from datetime import date
import os
import json

import joblib
import numpy as np
import pandas as pd

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent.parent

DATA_PATH = ROOT / "ml/data/visayan_electric_rates.csv"
MODEL_PATH = ROOT / "ml/models/rate_forecaster.joblib"
METRICS_PATH = ROOT / "ml/models/metrics.json"

app = FastAPI(
    title="WattWise API",
    description="Electricity rate forecasting and energy budgeting",
    version="1.0.0"
)

allowed_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173"
]

frontend_url = os.getenv("FRONTEND_URL", "").strip().rstrip("/")

if frontend_url:
    allowed_origins.append(frontend_url)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["*"]
)


from fastapi import Query
from backend import forecast_engine as engine
from backend.model_runtime import router as model_router
from backend.chat import router as chat_router
from backend.budget_recommendation import router as budget_recommendation_router
app.include_router(model_router)
app.include_router(chat_router)
app.include_router(budget_recommendation_router)


@app.get("/")
def root():
    return {
        "system": "WattWise API",
        "status": "online",
        "forecasting": "Provider-specific hybrid forecasting"
    }


@app.get("/api/health")
def health():
    providers = engine.list_providers()

    return {
        "status": "healthy",
        "model_loaded": True,
        "model": "Hybrid Forecasting",
        "records": sum(p["records"] for p in providers),
        "providers": len(providers),
        "ml_providers": sum(p["uses_ml"] for p in providers)
    }


@app.get("/api/providers")
def electricity_providers():
    return engine.list_providers()


@app.get("/api/regions")
def service_regions():
    return engine.list_regions()


@app.get("/api/rates/compare")
def compare_rates(region: str | None = None):
    return engine.latest_all(region)


@app.get("/api/rates/history")
def rate_history(provider_id: str = "VECO"):
    return engine.history(provider_id)


@app.get("/api/rates/latest")
def latest_rate(provider_id: str = "VECO"):
    return engine.latest(provider_id)


@app.get("/api/model/metrics")
def model_metrics(provider_id: str = "VECO"):
    return engine.evaluation(provider_id)


@app.get("/api/forecast")
def forecast(
    provider_id: str = "VECO",
    horizon: int = Query(default=3, ge=1, le=3)
):
    return engine.predict(provider_id, horizon)


class BillRequest(BaseModel):
    consumption: float = Field(ge=0, le=100000)
    rate: float = Field(gt=0, le=1000)


@app.post("/api/bill/estimate")
def estimate_bill(request: BillRequest):
    return {
        "consumption": request.consumption,
        "rate": request.rate,
        "estimated_bill": round(
            request.consumption * request.rate, 2
        ),
        "currency": "PHP",
        "notice": "Estimate only. Actual charges may differ."
    }


class BudgetAppliance(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    watts: float = Field(gt=0, le=50000)
    quantity: int = Field(ge=1, le=100)
    hours_per_day: float = Field(ge=0, le=24)
    days_per_month: int = Field(ge=1, le=31)
    is_essential: bool = True
    max_reduction_hours: float = Field(default=0, ge=0, le=24)


class BudgetRequest(BaseModel):
    monthly_budget: float = Field(gt=0)
    rate: float = Field(gt=0, le=1000)
    current_consumption: float = Field(ge=0)
    appliances: list[BudgetAppliance] = Field(default_factory=list, max_length=200)


@app.post("/api/budget/optimize")
def optimize_budget(request: BudgetRequest):
    allowed_kwh = request.monthly_budget / request.rate

    current_cost = (
        request.current_consumption * request.rate
    )

    required_reduction = max(
        0,
        request.current_consumption - allowed_kwh
    )

    inventory = sum(a.watts * a.quantity * a.hours_per_day * a.days_per_month / 1000 for a in request.appliances)
    inconsistent = inventory > request.current_consumption + 0.01
    remaining = required_reduction
    recommendations = []
    if not inconsistent:
        for a in sorted(request.appliances, key=lambda a: a.watts * a.quantity * a.days_per_month, reverse=True):
            if a.is_essential or remaining <= 1e-9:
                continue
            factor = a.watts * a.quantity * a.days_per_month / 1000
            hours = min(a.hours_per_day, a.max_reduction_hours, remaining / factor)
            saved = hours * factor
            if saved > 0:
                recommendations.append({"name": a.name, "reduce_hours_per_day": round(hours, 4), "savings": round(saved * request.rate, 2)})
                remaining -= saved
    achieved = required_reduction - remaining
    return {
        "recommendations": recommendations,
        "achievable_savings": round(achieved * request.rate, 2),
        "optimized_bill": round(current_cost - achieved * request.rate, 2),
        "feasible": remaining <= 1e-8,
        "inventory_warning": "Inventory exceeds baseline consumption; reconcile inputs before optimization." if inconsistent else "Unlisted consumption is held constant.",
        "monthly_budget": request.monthly_budget,
        "estimated_current_bill": round(current_cost, 2),
        "allowed_monthly_kwh": round(allowed_kwh, 2),
        "daily_kwh_target": round(allowed_kwh / 30, 2),
        "required_reduction_kwh": round(
            required_reduction, 2
        ),
        "potential_savings": round(
            max(0, current_cost - request.monthly_budget), 2
        ),
        "within_budget": current_cost <= request.monthly_budget
    }


class ApplianceRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    watts: float = Field(gt=0, le=50000)
    hours_per_day: float = Field(ge=0, le=24)
    days_per_month: int = Field(ge=1, le=31)
    quantity: int = Field(ge=1, le=100)
    rate: float = Field(gt=0, le=1000)


@app.post("/api/appliances/calculate")
def calculate_appliance(request: ApplianceRequest):
    kwh = (
        request.watts
        * request.hours_per_day
        * request.days_per_month
        * request.quantity
        / 1000
    )

    return {
        "name": request.name,
        "monthly_kwh": round(kwh, 2),
        "monthly_cost": round(kwh * request.rate, 2)
    }


class SimulationRequest(BaseModel):
    consumption: float = Field(ge=0)
    rate: float = Field(gt=0, le=1000)
    reduction_percent: float = Field(ge=0, le=100)


@app.post("/api/simulation")
def simulate(request: SimulationRequest):
    original_bill = request.consumption * request.rate

    new_consumption = request.consumption * (
        1 - request.reduction_percent / 100
    )

    new_bill = new_consumption * request.rate

    return {
        "original_bill": round(original_bill, 2),
        "new_bill": round(new_bill, 2),
        "new_consumption": round(new_consumption, 2),
        "monthly_savings": round(original_bill - new_bill, 2),
        "annual_savings": round(
            (original_bill - new_bill) * 12, 2
        )
    }
