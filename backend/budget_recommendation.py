"""Smart budget and appliance recommendations for the next bill.

Nothing here is machine learning. The caller supplies the predicted consumption
and the forecasted rate (the rate comes from the existing ML forecast); this
module only does arithmetic and applies the written rules below.

Budget (money set aside for electricity):
    predicted bill    P = predicted kWh x rate
    recommended       R = P x (1 + allowance)
    INCREASE  when budget < R
    DECREASE  when budget > R x (1 + tolerance)
    MAINTAIN  otherwise (R <= budget <= R x (1 + tolerance))

Appliances (actual use):
    monthly kWh  = watts x quantity x hours/day x days/month / 1000
    monthly cost = monthly kWh x rate
    DECREASE  only when the predicted bill is over the current budget, only for
              non-essential appliances with an allowed cut, largest users first,
              in 15-minute steps, until the bill fits the budget
    MAINTAIN  essential or protected appliances, cuts that are not needed, and
              cuts too small to matter
    INCREASE  never suggested: WattWise does not record any need for more use,
              and spare budget alone is not a reason to use more electricity
"""

import math
from decimal import ROUND_HALF_UP, Decimal

from fastapi import APIRouter
from pydantic import BaseModel, Field

STEP_HOURS = 0.25        # cuts are suggested in 15-minute steps
MIN_SAVING = 5.0         # PHP; smaller cuts are not worth changing a habit for
EPS = 1e-9

INCREASE_NOTE = (
    "No appliance is suggested for more use. WattWise doesn’t record whether you "
    "need more use from an appliance, and spare budget alone isn’t a reason to use "
    "more electricity."
)


def round2(value: float) -> float:
    """Half-up to centavos, like a bill (plain round() turns 243.195 into 243.19)."""
    return float(Decimal(repr(round(value, 9))).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def peso(value: float) -> str:
    return f"₱{value:,.2f}"


class RecommendAppliance(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    watts: float = Field(gt=0, le=50000)
    quantity: int = Field(ge=1, le=100)
    hours_per_day: float = Field(ge=0, le=24)
    days_per_month: int = Field(ge=1, le=31)
    is_essential: bool = True
    max_reduction_hours: float = Field(default=0, ge=0, le=24)


class RecommendRequest(BaseModel):
    current_budget: float = Field(gt=0, le=10_000_000)
    predicted_consumption_kwh: float = Field(gt=0, le=100_000)
    rate: float = Field(gt=0, le=1000)
    allowance_percent: float = Field(default=10, ge=0, le=50)
    tolerance_percent: float = Field(default=5, ge=0, le=25)
    appliances: list[RecommendAppliance] = Field(default_factory=list, max_length=200)


def recommend_budget(budget: float, bill: float, allowance: float, tolerance: float) -> dict:
    """Increase, decrease or maintain the money set aside for electricity.

    The recommended budget is always P x (1 + allowance); it is never replaced by
    the current budget. Tolerance only widens the band above it in which the
    current budget is kept.
    """
    budget = round2(budget)
    bill = round2(bill)
    recommended = round2(bill * (1 + allowance / 100))
    upper = round2(recommended * (1 + tolerance / 100))
    pct = f"{allowance:g}%"
    if budget < recommended:
        action = "increase"
        change = round2(recommended - budget)
        if budget < bill:
            reason = (
                f"Your predicted bill ({peso(bill)}) is {peso(bill - budget)} more than your budget "
                f"({peso(budget)}). A budget of {peso(recommended)} covers it with a {pct} safety allowance."
            )
        else:
            reason = (
                f"Your budget ({peso(budget)}) covers your predicted bill ({peso(bill)}), but leaves less than "
                f"a {pct} safety allowance. A budget of {peso(recommended)} adds that allowance."
            )
    elif budget > upper:
        action = "decrease"
        change = round2(budget - recommended)
        reason = (
            f"Your budget ({peso(budget)}) is more than {peso(upper)}, the recommended budget "
            f"({peso(recommended)}, your predicted bill plus a {pct} safety allowance) plus the "
            f"{tolerance:g}% tolerance. {peso(recommended)} is enough, so the other {peso(change)} could go elsewhere."
        )
    else:
        action = "maintain"
        change = 0.0
        reason = (
            f"Your budget ({peso(budget)}) is between the recommended budget ({peso(recommended)}, your "
            f"predicted bill of {peso(bill)} plus a {pct} safety allowance) and {peso(upper)} (that plus the "
            f"{tolerance:g}% tolerance), so a change isn’t needed."
        )
    return {
        "action": action,
        "current_budget": budget,
        "recommended_budget": recommended,
        "tolerance_limit": upper,
        "change": change,
        "allowance_percent": allowance,
        "tolerance_percent": tolerance,
        "reason": reason,
    }


def _usage(a: RecommendAppliance, rate: float) -> tuple[float, float, float]:
    per_hour = a.watts * a.quantity * a.days_per_month / 1000   # kWh a month per daily hour
    kwh = per_hour * a.hours_per_day
    return per_hour, kwh, kwh * rate


def recommend_appliances(appliances: list[RecommendAppliance], rate: float, over_kwh: float) -> list[dict]:
    """One recommendation per appliance, in the order given."""
    rows = []
    for index, a in enumerate(appliances):
        per_hour, kwh, cost = _usage(a, rate)
        rows.append({
            "index": index, "name": a.name, "is_essential": a.is_essential,
            "hours_per_day": a.hours_per_day, "quantity": a.quantity,
            "days_per_month": a.days_per_month, "watts": a.watts,
            "monthly_kwh": round2(kwh), "monthly_cost": round2(cost),
            "action": "maintain", "change_hours_per_day": 0.0,
            "kwh_change": 0.0, "cost_change": 0.0, "reason": "",
            "_per_hour": per_hour, "_kwh": kwh, "_cap": min(a.hours_per_day, a.max_reduction_hours),
        })

    remaining = over_kwh
    # Largest users first, so the fewest habits change.
    for row in sorted(rows, key=lambda r: r["_kwh"], reverse=True):
        if row["is_essential"]:
            row["reason"] = "Essential or protected appliance, so WattWise doesn’t suggest using it less."
            continue
        if over_kwh <= EPS:
            row["reason"] = "Your predicted bill fits your budget, so there’s no need to use it less."
            continue
        if remaining <= EPS:
            row["reason"] = "Not needed: the cuts above already bring the predicted bill within your budget."
            continue
        cap = math.floor(row["_cap"] / STEP_HOURS + EPS) * STEP_HOURS
        if cap <= 0 or row["_per_hour"] <= 0:
            row["reason"] = "Its current hours leave less than 15 minutes a day to cut within the limit you chose."
            continue
        needed = math.ceil(remaining / row["_per_hour"] / STEP_HOURS - EPS) * STEP_HOURS
        hours = min(cap, needed)
        saved_kwh = hours * row["_per_hour"]
        saved = saved_kwh * rate
        if saved < MIN_SAVING:
            row["reason"] = f"Cutting it would save less than {peso(MIN_SAVING)} a month, so it isn’t worth changing."
            continue
        remaining -= saved_kwh
        row.update({
            "action": "decrease",
            "change_hours_per_day": hours,
            "kwh_change": -round2(saved_kwh),
            "cost_change": -round2(saved),
            "reason": (
                f"It uses {row['monthly_kwh']:g} kWh ({peso(row['monthly_cost'])}) a month and isn’t essential. "
                f"Using it {hours:g} {'hour' if hours == 1 else 'hours'} less a day "
                f"({row['hours_per_day']:g} to {row['hours_per_day'] - hours:g}) helps bring the bill within your budget."
            ),
        })

    for row in rows:
        for key in ("_per_hour", "_kwh", "_cap"):
            row.pop(key)
    return rows


def build_report(req: RecommendRequest) -> dict:
    rate = req.rate
    kwh = req.predicted_consumption_kwh
    bill = round2(kwh * rate)
    budget = recommend_budget(req.current_budget, bill, req.allowance_percent, req.tolerance_percent)

    inventory = sum(_usage(a, rate)[1] for a in req.appliances)
    reliable = inventory <= kwh + 0.01
    over_kwh = max(0.0, bill - req.current_budget) / rate

    if not req.appliances:
        rows, status = [], "no_appliances"
    elif not reliable:
        rows = recommend_appliances(req.appliances, rate, 0)
        for row in rows:
            row["reason"] = "No suggestion: your saved appliances add up to more than your predicted consumption."
        status = "inconsistent"
    else:
        rows, status = recommend_appliances(req.appliances, rate, over_kwh), "ok"

    # Each appliance has one recommendation, so nothing is counted twice.
    saved_kwh = -sum(r["kwh_change"] for r in rows if r["action"] == "decrease")
    added_kwh = sum(r["kwh_change"] for r in rows if r["action"] == "increase")
    savings = round2(-sum(r["cost_change"] for r in rows if r["action"] == "decrease"))
    additional = round2(sum(r["cost_change"] for r in rows if r["action"] == "increase"))
    optimized_kwh = max(0.0, kwh - saved_kwh + added_kwh)
    optimized_bill = round2(max(0.0, bill - savings + additional))
    gap = round2(req.current_budget - optimized_bill)

    return {
        "method": {
            "rate": "Supplied by the caller (WattWise’s rate forecast).",
            "bill": "Mathematical: predicted consumption x rate.",
            "recommendations": "Rule-based, not machine learning.",
        },
        "rate": rate,
        "predicted_consumption_kwh": round2(kwh),
        "predicted_bill": bill,
        "budget": budget,
        "appliance_status": status,
        "appliances": rows,
        "inventory_kwh": round2(inventory),
        "unlisted_kwh": round2(max(0.0, kwh - inventory)) if reliable else None,
        "inventory_warning": (
            f"Your saved appliances add up to {round2(inventory):g} kWh a month, more than the "
            f"{round2(kwh):g} kWh you’re expected to use. Check their hours and wattage before relying on savings."
            if status == "inconsistent" else None
        ),
        "increase_note": INCREASE_NOTE,
        "totals": {
            "potential_savings": savings if status == "ok" else None,
            "additional_cost": additional if status == "ok" else None,
            "optimized_consumption_kwh": round2(optimized_kwh) if status == "ok" else None,
            "optimized_bill": optimized_bill if status == "ok" else None,
            "budget_gap": gap if status == "ok" else None,
            "meets_budget": (optimized_bill <= req.current_budget + 0.005) if status == "ok" else None,
        },
        "notice": "Potential savings, not guaranteed. Your actual bill depends on how you use electricity and on charges that may differ.",
    }


router = APIRouter()


@router.post("/api/budget/recommend")
def budget_recommend(request: RecommendRequest):
    return build_report(request)
