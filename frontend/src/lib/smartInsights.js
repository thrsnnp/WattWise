// Calculations behind Smart Insights. Pure functions only: no React, no network,
// nothing saved. Tested in frontend/tests/smartInsights.test.js.
//
//   Anomaly detection   statistical (interquartile range) or a percentage rule
//   Bill breakdown      mathematical rate/consumption decomposition
//   Budget warning      average consumption × the existing rate forecast
//   Recommendations     inputs for the existing /api/budget/optimize endpoint
//
// None of this is machine learning; only the forecasted rate may come from a model.

import { budgetLevel } from './budgetStatus.js';

export const MIN_REFERENCE = 6;        // earlier bills needed before using IQR
export const NOTABLE_INCREASE = 30;    // percent, used when history is limited
export const AVERAGE_MONTHS = 3;
export const PERIOD_DAYS = { min: 25, max: 35 }; // a comparable monthly period
export const DEFAULT_MAX_CUT = 0.25;   // largest share of an appliance's hours to suggest

const EPS = 1e-9;
const round2 = n => Math.round((n + Number.EPSILON) * 100) / 100;

// Number() turns null and '' into 0, which would look like a real reading.
export function toNumber(v) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// ---- dates (plain YYYY-MM-DD strings, so time zones can't shift them) ----

export const manilaToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(now);

export function parseDay(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  const real = date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
  return real ? { key: m[0], time: date.getTime() } : null;
}

export function addMonths(ym, count) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + count, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function monthsBetween(a, b) {
  const [ay, am] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  return (by - ay) * 12 + (bm - am);
}

export const nextMonth = today => addMonths(today.slice(0, 7), 1);

export function daysInMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

// ---- monthly bill records ----

/**
 * One bill per invoice month, oldest first, plus everything that was left out
 * and why, so the page can say so instead of dropping records silently.
 */
export function prepareBills(records, { today = manilaToday() } = {}) {
  const excluded = [];
  const byMonth = new Map();

  for (const r of records || []) {
    const day = parseDay(r?.billing_date);
    const kwh = toNumber(r?.consumption_kwh);
    const amount = toNumber(r?.bill_amount);
    const month = day?.key.slice(0, 7) ?? null;
    const skip = reason => excluded.push({ id: r?.id, month, reason });

    if (!day || kwh === null || amount === null || kwh < 0 || amount < 0) { skip('invalid'); continue; }
    if (day.key > today) { skip('future'); continue; }

    let period = null;
    if (r.billing_period_start && r.billing_period_end) {
      const start = parseDay(r.billing_period_start);
      const end = parseDay(r.billing_period_end);
      const days = start && end ? Math.round((end.time - start.time) / 86400000) : NaN;
      if (!(days >= PERIOD_DAYS.min && days <= PERIOD_DAYS.max)) { skip('period'); continue; }
      period = { start: start.key, end: end.key, days };
    }

    const bill = { id: r.id, month, date: day.key, kwh, amount, period };
    if (!byMonth.has(month)) byMonth.set(month, []);
    byMonth.get(month).push(bill);
  }

  const bills = [];
  for (const [month, group] of byMonth) {
    const [first, ...others] = group;
    const same = others.every(b => b.kwh === first.kwh && b.amount === first.amount);
    if (same) {
      bills.push(first);
      others.forEach(b => excluded.push({ id: b.id, month, reason: 'copy' }));
    } else {
      // Different figures for one month: no safe way to pick, so use none.
      group.forEach(b => excluded.push({ id: b.id, month, reason: 'ambiguous' }));
    }
  }

  bills.sort((a, b) => a.month.localeCompare(b.month));
  return { bills, excluded, usesInvoiceMonths: bills.some(b => !b.period) };
}

// ---- anomaly detection ----

// Linear interpolation between closest ranks (the method behind NumPy's default
// and Excel's PERCENTILE.INC).
export function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (sorted.length - 1) * p / 100;
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
}

export const average = values =>
  (values.length ? values.reduce((s, v) => s + v, 0) / values.length : null);

// Null when there is nothing valid to divide by.
export function percentChange(current, previous) {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return (current - previous) / previous * 100;
}

export function iqrBounds(values) {
  const q1 = percentile(values, 25);
  const q3 = percentile(values, 75);
  const iqr = q3 - q1;
  return { q1, q3, iqr, lower: q1 - 1.5 * iqr, upper: q3 + 1.5 * iqr };
}

/**
 * Judges one value against the ones before it (`reference` excludes `current`).
 * result: 'high' | 'low' | 'normal' (IQR), 'notable' | 'steady' (percentage
 * rule), or 'unknown'.
 */
export function evaluate(current, reference) {
  const previous = reference.length ? reference[reference.length - 1] : null;
  const change = previous === null ? null : percentChange(current, previous);
  const base = { current, previous, change, average: average(reference), count: reference.length };

  if (!reference.length) return { ...base, method: 'none', result: 'unknown', bounds: null };

  let zeroSpread = false;
  if (reference.length >= MIN_REFERENCE) {
    const bounds = iqrBounds(reference);
    if (bounds.iqr > EPS) {
      const result = current > bounds.upper ? 'high' : current < bounds.lower ? 'low' : 'normal';
      return { ...base, method: 'iqr', result, bounds };
    }
    zeroSpread = true;
  }

  const result = change === null ? 'unknown' : change >= NOTABLE_INCREASE - EPS ? 'notable' : 'steady';
  return { ...base, method: 'percent', result, bounds: null, zeroSpread };
}

/** Bills in, verdict out. `statuses` can hold both a bill and a usage flag. */
export function detectAnomaly(bills) {
  if (bills.length < 2) return { statuses: ['insufficient'], latest: bills.at(-1) ?? null };
  const latest = bills.at(-1);
  const earlier = bills.slice(0, -1);
  const bill = evaluate(latest.amount, earlier.map(b => b.amount));
  const usage = evaluate(latest.kwh, earlier.map(b => b.kwh));

  const statuses = [];
  if (bill.result === 'high') statuses.push('highBill');
  if (usage.result === 'high') statuses.push('highUsage');
  if (!statuses.length && [bill, usage].some(m => m.result === 'notable')) statuses.push('notable');
  if (!statuses.length) {
    const judged = [bill, usage].filter(m => m.result !== 'unknown');
    statuses.push(!judged.length ? 'insufficient'
      : judged.every(m => m.method === 'iqr') ? 'within' : 'steady');
  }
  return {
    statuses, latest, previous: earlier.at(-1), bill, usage,
    gapMonths: monthsBetween(earlier.at(-1).month, latest.month)
  };
}

// ---- bill increase breakdown ----

const validRate = v => {
  const n = toNumber(v);
  return n !== null && n > 0 ? n : null;
};

// Published rates keyed by month. A blank rate stays missing.
export function ratesByMonth(rows, providerId) {
  const map = {};
  for (const r of rows || []) {
    const rate = validRate(r?.rate);
    if (rate === null || (providerId && r.provider_id !== providerId)) continue;
    map[String(r.rate_month).slice(0, 7)] = {
      rate,
      verified: r.source_verified === true,
      referenceKwh: validRate(r.reference_consumption_kwh),
      sourceUrl: r.source_url || null
    };
  }
  return map;
}

/**
 * Splits the change between two bills. Amounts are rounded to centavos in a way
 * that keeps them adding up exactly:
 *   consumptionEffect + rateEffect = estimatedChange
 *   estimatedChange + unexplained  = actualChange
 */
export function decomposeBill(previous, current, previousRate, currentRate) {
  const r1 = validRate(previousRate);
  const r2 = validRate(currentRate);
  const c1 = toNumber(previous?.kwh);
  const c2 = toNumber(current?.kwh);
  const b1 = toNumber(previous?.amount);
  const b2 = toNumber(current?.amount);
  if ([r1, r2, c1, c2, b1, b2].some(v => v === null)) return null;

  const previousCost = round2(c1 * r1);
  const estimatedChange = round2(c2 * r2 - c1 * r1);
  const consumptionEffect = round2((c2 - c1) * r1);
  const rateEffect = round2(estimatedChange - consumptionEffect);
  const actualChange = round2(b2 - b1);
  return {
    previousCost,
    currentCost: round2(previousCost + estimatedChange),
    consumptionEffect,
    rateEffect,
    estimatedChange,
    actualChange,
    unexplained: round2(actualChange - estimatedChange)
  };
}

export function explainBreakdown(b, money) {
  const { consumptionEffect: c, rateEffect: r, estimatedChange: t } = b;
  const peso = n => money(Math.abs(n));
  const up = n => (n > 0 ? 'higher' : 'lower');
  if (c === 0 && r === 0) {
    return 'Your estimated electricity cost didn’t change: consumption and the published rate were the same.';
  }
  const head = t === 0
    ? 'Your estimated electricity cost stayed the same.'
    : `Your estimated electricity cost ${t > 0 ? 'increased' : 'decreased'} by ${peso(t)}.`;
  if (c === 0) return `${head} All of it is associated with the ${up(r)} electricity rate.`;
  if (r === 0) return `${head} All of it is associated with ${up(c)} consumption.`;
  if (c > 0 === r > 0) {
    return `${head} ${peso(c)} is associated with ${up(c)} consumption, while ${peso(r)} is associated with the ${up(r)} electricity rate.`;
  }
  const effect = n => (n > 0 ? `added ${peso(n)}` : `took off ${peso(n)}`);
  return `${head} The two moved in opposite directions: ${up(c)} consumption ${effect(c)}, while the ${up(r)} electricity rate ${effect(r)}.`;
}

// ---- budget early warning ----

export function expectedConsumption(bills) {
  const recent = bills.slice(-AVERAGE_MONTHS);
  if (!recent.length) return null;
  return {
    kwh: average(recent.map(b => b.kwh)),
    months: recent.map(b => b.month),
    limited: recent.length < AVERAGE_MONTHS
  };
}

/**
 * The forecast for one specific month, never just "the first one", because some
 * providers' data ends months before others'.
 */
export function forecastFor(response, month) {
  const list = Array.isArray(response?.forecasts) ? response.forecasts : [];
  const usable = list.filter(f => validRate(f?.predicted_rate) !== null && /^\d{4}-\d{2}/.test(String(f?.date)));
  if (!usable.length) return { status: 'missing', rate: null };
  const hit = usable.find(f => String(f.date).slice(0, 7) === month);
  if (!hit) {
    const last = usable.map(f => String(f.date).slice(0, 7)).sort().at(-1);
    return { status: last < month ? 'outdated' : 'missing', rate: null, last };
  }
  return { status: 'ok', rate: validRate(hit.predicted_rate), horizon: toNumber(hit.horizon_month) };
}

/** Null unless consumption, rate and budget are all usable. */
export function projectBudget({ consumption, rate, budget }) {
  const use = toNumber(consumption);
  const price = validRate(rate);
  const cost = use !== null && use >= 0 && price !== null ? round2(use * price) : null;
  const target = toNumber(budget);
  if (cost === null) return null;
  if (target === null || target <= 0) return { cost, budget: null, level: null };
  const excess = Math.max(0, round2(cost - target));
  return {
    cost,
    budget: target,
    difference: round2(target - cost),
    excess,
    utilization: cost / target * 100,
    reductionKwh: excess / price,
    level: budgetLevel(cost, target)
  };
}

// ---- appliance recommendations ----

// Never suggested for cuts, even if someone turned "Essential" off.
const PROTECTED = new RegExp([
  'refrigerat', 'fridge', '\\bref\\b', 'freezer', 'chiller',
  'medic', 'oxygen', 'nebuli[sz]er', 'cpap', 'bipap', '\\bventilator', 'respirator', 'concentrator', 'dialysis',
  'insulin', 'breast ?pump', 'suction', 'infusion', 'hospital', 'wheelchair',
  'cctv', 'security', 'alarm', 'smoke', 'detector', 'emergency', 'sump'
].join('|'), 'i');

export const isProtected = a => a?.is_essential !== false || PROTECTED.test(String(a?.name ?? ''));

// The planner's default of 30 means "every day", so it follows the real month.
export function usageDays(daysPerMonth, month) {
  const days = Math.round(toNumber(daysPerMonth) ?? 30);
  const inMonth = daysInMonth(month);
  return days >= 30 ? inMonth : Math.min(inMonth, Math.max(1, days));
}

/**
 * Saved appliances in the format /api/budget/optimize expects. Protected ones
 * go in with a zero allowance; others may lose at most `maxCut` of their hours.
 * Rows the endpoint would reject are skipped and counted.
 */
export function optimizerAppliances(items, month, maxCut = DEFAULT_MAX_CUT) {
  const share = Math.min(1, Math.max(0, toNumber(maxCut) ?? 0));
  const appliances = [];
  let skipped = 0;
  for (const a of items || []) {
    const watts = toNumber(a.wattage);
    const quantity = toNumber(a.quantity);
    const hours = toNumber(a.hours_per_day);
    const name = String(a.name ?? '').trim().slice(0, 100);
    const ok = name && watts > 0 && watts <= 50000 && Number.isInteger(quantity) && quantity >= 1 &&
      quantity <= 100 && hours !== null && hours >= 0 && hours <= 24;
    if (!ok) { skipped += 1; continue; }
    const kept = isProtected(a);
    appliances.push({
      name,
      watts,
      quantity,
      hours_per_day: hours,
      days_per_month: usageDays(a.days_per_month, month),
      is_essential: kept,
      // Rounded down to a whole minute-ish step so it can't exceed the limit.
      max_reduction_hours: kept ? 0 : Math.floor(hours * share * 100 + EPS) / 100
    });
  }
  return { appliances, skipped };
}

// Energy savings (kWh) = watts × hours cut per day × days × quantity / 1000
export const savedKwh = (a, hoursCut) =>
  a.watts * Math.min(a.hours_per_day, Math.max(0, hoursCut)) * a.days_per_month * a.quantity / 1000;

/** The most these appliances could save within their limits. */
export const largestSaving = (appliances, rate) =>
  round2(appliances.reduce((s, a) => s + savedKwh(a, a.max_reduction_hours), 0) * (validRate(rate) ?? 0));
