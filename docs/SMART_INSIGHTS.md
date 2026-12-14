# Smart Insights: methods

Smart Insights is a household page that follows **Predict → Detect → Explain → Recommend**. It reads the signed-in
user's own records, calculates everything in the browser, and saves nothing.

| Feature | Correct term | Machine learning? |
| --- | --- | --- |
| Anomaly detection, 6 or more earlier bills | Statistical anomaly detection (interquartile range) | No |
| Anomaly detection, fewer bills | Rule-based analytics (30% change threshold) | No |
| Bill increase breakdown | Mathematical rate/consumption decomposition | No |
| Expected consumption | Statistical estimate (three-month average) | No |
| Budget early warning | Predictive analytics using the existing rate forecast | Only when the provider's selected forecast model is an ML model |
| Appliance recommendations | Existing optimizer, rule-based decision support | No |

WattWise's machine learning remains its electricity rate forecasting engine.

## Preparing the records

- One bill per invoice month, oldest first, for the user's current provider.
- Left out, and listed on the page: missing or invalid values, future dates, billing periods outside 25–35 days,
  and months with conflicting bills. Identical copies count once.
- Bills without a saved billing period are compared by invoice month. The page says so.

## 1. Bill anomaly detection

Bill amount and consumption are judged separately. The latest bill is never part of its own reference.

- **Six or more earlier bills:** Q1 and Q3 use linear interpolation between closest ranks (the default in NumPy and
  Excel's `PERCENTILE.INC`). IQR = Q3 − Q1. Upper bound = Q3 + 1.5 × IQR, lower bound = Q1 − 1.5 × IQR.
  A value above the upper bound is "unusually high".
- **Fewer, or IQR = 0:** change = (current − previous) / previous × 100. An increase of 30% or more is "notable".
  This is a rule, not a statistical finding. If the previous value is zero, no percentage is given.

It cannot identify theft, faulty appliances, electrical faults or billing errors.

## 2. Bill increase breakdown

With consumption C, published rate R and actual bill B (1 = previous, 2 = current):

- Consumption effect = (C2 − C1) × R1
- Rate effect = C2 × (R2 − R1)
- Estimated change = consumption effect + rate effect = C2·R2 − C1·R1
- Unexplained difference = (B2 − B1) − estimated change

Rates come from `electricity_rates`, matched by provider and invoice month. If a rate is missing the breakdown is not
shown; a forecast is never used in its place.

Example: 100 → 120 kWh and ₱14 → ₱15 gives ₱280 + ₱120 = ₱400.

## 3. Predictive budget early warning

- Expected consumption = average of the latest three usable monthly bills (fewer are used with a warning). Appliance
  usage is not added, because it is already part of the bill.
- Forecasted rate = the `/api/forecast` entry for the next calendar month in Asia/Manila, matched by date. If that
  month is not covered, the page says so and offers a separately labelled latest-rate scenario.
- Projected cost = expected consumption × forecasted rate
- Utilization = projected cost / budget × 100
- Reduction needed = max(0, projected cost − budget) / forecasted rate
- Status uses the shared rule in `lib/budgetStatus.js`: approaching from 80%, over above 100%.

### Recommendations

Shown only when the projection is over budget. They come from the existing `/api/budget/optimize` endpoint.

- Savings (kWh) = watts × hours cut per day × days × quantity / 1000. Everyday appliances use the target month's days.
- Cuts are limited to 10%, 25% (default) or 50% of an appliance's saved hours.
- Appliances marked essential are never suggested. Neither are refrigeration, medical and safety items recognized by
  name, even if marked as not essential.

## Known limitations

- Protection by name depends on what the user typed; the Essential switch is the dependable control.
- Published rates are reference rates, some for a fixed consumption level, and their sources are still being verified.
- Projections exclude separate charges and taxes, and assume usage like recent months. They do not model seasons.
- Forecasts more than one month ahead have not been evaluated independently.

## Code and tests

- `frontend/src/lib/smartInsights.js`: calculations (pure functions)
- `frontend/src/lib/useLoad.js`: independent loading and error states
- `frontend/src/SmartInsights.jsx`, `SmartInsights.css`: the page
- `frontend/tests/smartInsights.test.js`: run with `npm test` in `frontend`
