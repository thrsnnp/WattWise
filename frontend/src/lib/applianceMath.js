// Single source of truth for the Appliance Calculator's arithmetic.
//   Daily kWh   = (watts × hours per day × quantity) / 1000
//   Monthly kWh = daily kWh × days used per month (default 30)
//   Monthly bill = monthly kWh × provider rate (PHP/kWh)
// Same formula as the saved inventory (Overview, Budget, backend optimizer):
//   wattage × quantity × hours_per_day × days_per_month / 1000

export const DAYS_PER_MONTH = 30;

export const LIMITS = {
  watts: { min: 1, max: 50000 },
  hours: { min: 0, max: 24, step: 0.5 },
  quantity: { min: 1, max: 100, step: 1 },
  days: { min: 1, max: 31, step: 1 }
};

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function dailyKwh({ watts, hours, quantity }) {
  return (num(watts) * num(hours) * num(quantity)) / 1000;
}

// Days used per month; missing or invalid values fall back to 30.
export function daysOf(appliance) {
  const d = Number(appliance.days);
  return Number.isFinite(d) && d >= 1 && d <= 31 ? d : DAYS_PER_MONTH;
}

export function monthlyKwh(appliance) {
  return dailyKwh(appliance) * daysOf(appliance);
}

export const isValidRate = rate =>
  typeof rate === 'number' && Number.isFinite(rate) && rate > 0;

// Returns per-appliance rows (sorted by consumption, highest first) and totals.
// Costs are null when no valid rate is available, so callers never show a bill
// computed from a missing or wrong rate.
export function summarize(appliances, rate) {
  const priced = isValidRate(rate);
  const rows = appliances.map(a => {
    const daily = dailyKwh(a);
    const monthly = daily * daysOf(a);
    return {
      ...a,
      dailyKwh: daily,
      monthlyKwh: monthly,
      monthlyCost: priced ? monthly * rate : null
    };
  });

  // Daily total = an ordinary day with everything in use; the monthly total
  // sums each appliance's own days, so it is not simply daily × 30.
  const totalDaily = rows.reduce((s, r) => s + r.dailyKwh, 0);
  const totalMonthly = rows.reduce((s, r) => s + r.monthlyKwh, 0);

  const ranked = [...rows]
    .sort((a, b) => b.monthlyKwh - a.monthlyKwh)
    .map(r => ({
      ...r,
      share: totalMonthly > 0 ? r.monthlyKwh / totalMonthly : 0
    }));

  return {
    rows: ranked,
    totalDaily,
    totalMonthly,
    monthlyBill: priced ? totalMonthly * rate : null
  };
}

// Monthly kWh of an appliance saved in Supabase (database column names).
export const savedMonthlyKwh = a =>
  num(a.wattage) * num(a.quantity) * num(a.hours_per_day) * num(a.days_per_month) / 1000;
