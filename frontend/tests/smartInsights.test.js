// Run with: npm test   (Node's built-in test runner, no extra packages)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  prepareBills, percentile, iqrBounds, percentChange, evaluate, detectAnomaly,
  ratesByMonth, decomposeBill, explainBreakdown, expectedConsumption, forecastFor,
  projectBudget, optimizerAppliances, isProtected, savedKwh, largestSaving, usageDays,
  manilaToday, nextMonth, daysInMonth
} from '../src/lib/smartInsights.js';

const today = '2026-12-14';
const peso = n => `PHP ${n}`;
const rec = (month, kwh, amount, extra = {}) => ({
  id: `${month}-${kwh}-${amount}`, billing_date: `${month}-05`, consumption_kwh: kwh, bill_amount: amount, ...extra
});
const series = (kwhs, amounts) => kwhs.map((k, i) =>
  rec(`2026-${String(i + 1).padStart(2, '0')}`, k, amounts[i]));
const detect = records => detectAnomaly(prepareBills(records, { today }).bills);

describe('monthly records', () => {
  it('sorts chronologically', () => {
    const { bills } = prepareBills([rec('2026-03', 3, 3), rec('2026-01', 1, 1), rec('2026-02', 2, 2)], { today });
    assert.deepEqual(bills.map(b => b.month), ['2026-01', '2026-02', '2026-03']);
  });
  it('excludes invalid and future records, with a reason', () => {
    const { bills, excluded } = prepareBills([
      rec('2026-01', null, 100), rec('2026-02', 100, 'abc'), rec('2026-03', -5, 100), rec('2026-13', 1, 1),
      { ...rec('2026-04', 1, 1), billing_date: '2026-02-30' }, rec('2027-01', 100, 100), rec('2026-05', 100, 1500)
    ], { today });
    assert.deepEqual(bills.map(b => b.month), ['2026-05']);
    assert.deepEqual(excluded.map(e => e.reason), ['invalid', 'invalid', 'invalid', 'invalid', 'invalid', 'future']);
  });
  it('excludes a month with conflicting records instead of choosing one', () => {
    const { bills, excluded } = prepareBills([rec('2026-01', 1, 10), rec('2026-02', 2, 20), rec('2026-02', 9, 90)], { today });
    assert.deepEqual(bills.map(b => b.month), ['2026-01']);
    assert.equal(excluded.filter(e => e.reason === 'ambiguous').length, 2);
  });
  it('counts identical copies of a month once', () => {
    const { bills, excluded } = prepareBills([rec('2026-02', 2, 20), rec('2026-02', 2, 20)], { today });
    assert.equal(bills.length, 1);
    assert.equal(excluded[0].reason, 'copy');
  });
  it('excludes billing periods that are not about a month long', () => {
    const p = (s, e) => ({ billing_period_start: s, billing_period_end: e });
    const { bills, excluded, usesInvoiceMonths } = prepareBills([
      rec('2026-01', 1, 1, p('2025-12-01', '2025-12-31')), rec('2026-02', 1, 1, p('2025-12-01', '2026-01-31')),
      rec('2026-03', 1, 1, p('2026-02-20', '2026-03-01')), rec('2026-04', 1, 1, p('2026-04-01', '2026-03-01'))
    ], { today });
    assert.deepEqual(bills.map(b => b.month), ['2026-01']);
    assert.equal(excluded.length, 3);
    assert.equal(usesInvoiceMonths, false);
  });
});

describe('anomaly detection', () => {
  it('no bills and one bill are insufficient', () => {
    assert.deepEqual(detect([]).statuses, ['insufficient']);
    assert.deepEqual(detect([rec('2026-01', 100, 1500)]).statuses, ['insufficient']);
  });
  it('uses linear-interpolated percentiles', () => {
    assert.equal(percentile([1, 2, 3, 4], 25), 1.75);
    assert.equal(percentile([4, 1, 3, 2], 75), 3.25);
    assert.deepEqual(iqrBounds([1, 2, 3, 4, 5]), { q1: 2, q3: 4, iqr: 2, lower: -1, upper: 7 });
  });
  it('limited history uses the 30% rule: 1,500 to 2,250 is +50%', () => {
    const r = detect([rec('2026-01', 100, 1500), rec('2026-02', 110, 2250)]);
    assert.equal(r.bill.change, 50);
    assert.equal(r.bill.method, 'percent');
    assert.deepEqual(r.statuses, ['notable']);
  });
  it('30% is the threshold', () => {
    assert.equal(evaluate(1300, [1000]).result, 'notable');
    assert.equal(evaluate(1299, [1000]).result, 'steady');
  });
  it('five earlier bills stay on the rule, six switch to IQR', () => {
    const k = [100, 104, 98, 107, 102, 103, 101];
    const b = k.map(v => v * 15);
    assert.equal(detect(series(k.slice(0, 6), b)).bill.method, 'percent');
    assert.equal(detect(series(k, b)).bill.method, 'iqr');
    assert.equal(detect(series(k, b)).bill.count, 6);
  });
  it('normal variation is within range', () => {
    const k = [100, 110, 95, 105, 102, 108, 104];
    assert.deepEqual(detect(series(k, k.map(v => v * 15))).statuses, ['within']);
  });
  it('flags a high bill on its own', () => {
    const r = detect(series([100, 110, 95, 105, 102, 108, 106], [1500, 1650, 1425, 1575, 1530, 1620, 2600]));
    assert.deepEqual(r.statuses, ['highBill']);
  });
  it('flags high consumption on its own', () => {
    const r = detect(series([100, 110, 95, 105, 102, 108, 190], [1500, 1650, 1425, 1575, 1530, 1620, 1600]));
    assert.deepEqual(r.statuses, ['highUsage']);
  });
  it('keeps the evaluated bill out of its own reference', () => {
    const r = detect(series([100, 110, 95, 105, 102, 108, 999], [1, 2, 3, 4, 5, 6, 7]));
    assert.equal(r.usage.average, 620 / 6);
  });
  it('zero IQR falls back to the percentage rule', () => {
    const small = evaluate(101, Array(6).fill(100));
    assert.equal(small.method, 'percent');
    assert.equal(small.zeroSpread, true);
    assert.equal(small.result, 'steady');
    assert.equal(evaluate(140, Array(6).fill(100)).result, 'notable');
  });
  it('a zero previous value does not divide by zero', () => {
    assert.equal(percentChange(50, 0), null);
    const r = detect([rec('2026-01', 0, 0), rec('2026-02', 50, 750)]);
    assert.equal(r.bill.change, null);
    assert.deepEqual(r.statuses, ['insufficient']);
  });
  it('duplicate months do not count as observations', () => {
    const r = detect([rec('2026-01', 100, 1500), rec('2026-02', 100, 1500), rec('2026-02', 150, 2000), rec('2026-03', 101, 1515)]);
    assert.equal(r.bill.count, 1);
    assert.equal(r.gapMonths, 2);
  });
});

describe('bill increase breakdown', () => {
  const d = (c1, r1, b1, c2, r2, b2) => decomposeBill({ kwh: c1, amount: b1 }, { kwh: c2, amount: b2 }, r1, r2);
  const reconciles = b => {
    assert.equal(Math.round((b.consumptionEffect + b.rateEffect) * 100), Math.round(b.estimatedChange * 100));
    assert.equal(Math.round((b.estimatedChange + b.unexplained) * 100), Math.round(b.actualChange * 100));
    assert.equal(Math.round((b.currentCost - b.previousCost) * 100), Math.round(b.estimatedChange * 100));
  };
  it('matches the worked example: 280 + 120 = 400', () => {
    const b = d(100, 14, 1400, 120, 15, 1800);
    assert.equal(b.previousCost, 1400);
    assert.equal(b.currentCost, 1800);
    assert.equal(b.consumptionEffect, 280);
    assert.equal(b.rateEffect, 120);
    assert.equal(b.estimatedChange, 400);
    assert.equal(b.unexplained, 0);
    assert.equal(explainBreakdown(b, peso),
      'Your estimated electricity cost increased by PHP 400. PHP 280 is associated with higher consumption, while PHP 120 is associated with the higher electricity rate.');
  });
  it('consumption only', () => {
    const b = d(100, 14, 1400, 120, 14, 1680);
    assert.deepEqual([b.consumptionEffect, b.rateEffect], [280, 0]);
    assert.match(explainBreakdown(b, peso), /All of it is associated with higher consumption/);
  });
  it('rate only', () => {
    const b = d(100, 14, 1400, 100, 15, 1500);
    assert.deepEqual([b.consumptionEffect, b.rateEffect], [0, 100]);
    assert.match(explainBreakdown(b, peso), /higher electricity rate/);
  });
  it('both decrease', () => {
    const b = d(120, 15, 1800, 100, 14, 1400);
    assert.deepEqual([b.consumptionEffect, b.rateEffect, b.estimatedChange], [-300, -100, -400]);
    assert.match(explainBreakdown(b, peso), /decreased by PHP 400.*lower consumption.*lower electricity rate/);
  });
  it('opposite directions, including a full offset', () => {
    assert.match(explainBreakdown(d(100, 14, 1400, 120, 13, 1560), peso), /opposite directions: higher consumption added PHP 280, while the lower electricity rate took off PHP 120/);
    assert.match(explainBreakdown(d(100, 15, 1500, 150, 10, 1500), peso), /stayed the same/);
  });
  it('no change', () => {
    const b = d(100, 14, 1400, 100, 14, 1400);
    assert.deepEqual([b.consumptionEffect, b.rateEffect, b.unexplained], [0, 0, 0]);
    assert.match(explainBreakdown(b, peso), /didn’t change/);
  });
  it('missing or blank rates give no result', () => {
    assert.equal(d(100, null, 1, 120, 15, 1), null);
    assert.equal(d(100, 14, 1, 120, undefined, 1), null);
    assert.equal(d(100, 14, 1, 120, 0, 1), null);
    const rates = ratesByMonth([
      { provider_id: 'CELCO', rate_month: '2026-10-01', rate: null },
      { provider_id: 'VECO', rate_month: '2026-11-01', rate: 15 },
      { provider_id: 'CELCO', rate_month: '2026-09-01', rate: '12.9', source_verified: true, reference_consumption_kwh: 200 }
    ], 'CELCO');
    assert.deepEqual(Object.keys(rates), ['2026-09']);
    assert.deepEqual(rates['2026-09'], { rate: 12.9, verified: true, referenceKwh: 200, sourceUrl: null });
  });
  it('reports what the estimate does not explain', () => {
    assert.equal(d(100, 14, 1450, 120, 15, 1900).unexplained, 50);
    assert.equal(d(100, 14, 1450, 120, 15, 1700).unexplained, -150);
  });
  it('always reconciles to the centavo', () => {
    let seed = 7;
    const rnd = max => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * max; };
    for (let i = 0; i < 500; i++) {
      reconciles(d(rnd(500), 8 + rnd(10), Math.round(rnd(800000)) / 100, rnd(500), 8 + rnd(10), Math.round(rnd(800000)) / 100));
    }
  });
});

describe('budget early warning', () => {
  const api = (...dates) => ({ forecasts: dates.map((date, i) => ({ date, predicted_rate: 15 + i, horizon_month: i + 1 })) });

  it('matches the worked example: 480 over', () => {
    const p = projectBudget({ consumption: 160, rate: 15.5, budget: 2000 });
    assert.equal(p.cost, 2480);
    assert.equal(p.excess, 480);
    assert.equal(p.difference, -480);
    assert.equal(p.utilization, 124);
    assert.equal(p.level, 'over');
    assert.ok(Math.abs(p.reductionKwh - 480 / 15.5) < 1e-9);
  });
  it('within and approaching, using the shared 80% line', () => {
    assert.equal(projectBudget({ consumption: 100, rate: 10, budget: 2000 }).level, 'under');
    assert.equal(projectBudget({ consumption: 160, rate: 10, budget: 2000 }).level, 'near');
    const exact = projectBudget({ consumption: 200, rate: 10, budget: 2000 });
    assert.equal(exact.level, 'near');
    assert.equal(exact.reductionKwh, 0);
  });
  it('missing or invalid budgets still give a cost, but no status', () => {
    for (const budget of [null, undefined, '', 0, -5, 'abc', NaN]) {
      const p = projectBudget({ consumption: 100, rate: 10, budget });
      assert.equal(p.cost, 1000);
      assert.equal(p.level, null);
    }
  });
  it('missing consumption or rate gives nothing', () => {
    assert.equal(projectBudget({ consumption: null, rate: 10, budget: 100 }), null);
    assert.equal(projectBudget({ consumption: 100, rate: null, budget: 100 }), null);
    assert.equal(projectBudget({ consumption: -1, rate: 10, budget: 100 }), null);
    assert.equal(expectedConsumption([]), null);
  });
  it('averages the latest three months and says when there are fewer', () => {
    const { bills } = prepareBills(series([999, 150, 160, 170], [1, 2, 3, 4]), { today });
    assert.deepEqual(expectedConsumption(bills), { kwh: 160, months: ['2026-02', '2026-03', '2026-04'], limited: false });
    assert.equal(expectedConsumption(bills.slice(0, 2)).limited, true);
  });
  it('picks the target month, not the first forecast', () => {
    const f = forecastFor(api('2026-12', '2027-01', '2027-02'), '2027-01');
    assert.deepEqual(f, { status: 'ok', rate: 16, horizon: 2 });
  });
  it('outdated, missing and failed forecasts never yield a rate', () => {
    assert.deepEqual(forecastFor(api('2026-10', '2026-11', '2026-12'), '2027-01'), { status: 'outdated', rate: null, last: '2026-12' });
    for (const bad of [null, undefined, {}, { forecasts: [] }, { detail: 'error' }, { forecasts: [{ date: '2027-01', predicted_rate: null }] }]) {
      assert.deepEqual(forecastFor(bad, '2027-01'), { status: 'missing', rate: null });
    }
  });
  it('uses the calendar in Manila, including across a year end', () => {
    assert.equal(manilaToday(new Date('2026-12-31T17:00:00Z')), '2027-01-01');
    assert.equal(manilaToday(new Date('2026-12-31T15:59:00Z')), '2026-12-31');
    assert.equal(nextMonth('2026-12-14'), '2027-01');
    assert.equal(daysInMonth('2028-02'), 29);
  });
});

describe('appliance recommendations', () => {
  const item = (name, over = {}) => ({
    name, wattage: 1000, quantity: 1, hours_per_day: 8, days_per_month: 30, is_essential: false, ...over
  });
  it('no appliances', () => {
    assert.deepEqual(optimizerAppliances([], '2027-01'), { appliances: [], skipped: 0 });
    assert.equal(largestSaving([], 15), 0);
  });
  it('protects essential appliances', () => {
    const [a] = optimizerAppliances([item('Electric fan', { is_essential: true })], '2027-01', 0.5).appliances;
    assert.equal(a.is_essential, true);
    assert.equal(a.max_reduction_hours, 0);
    assert.equal(isProtected({ name: 'TV' }), true, 'unset counts as essential, as in Budget');
  });
  it('protects refrigeration, medical and safety equipment even when marked flexible', () => {
    for (const n of ['Refrigerator', 'Ref', 'Chest freezer', 'Nebulizer', 'Oxygen concentrator', 'CPAP machine', 'CCTV system', 'Emergency light']) {
      assert.equal(isProtected(item(n)), true, n);
    }
    for (const n of ['Air conditioner (window, 1 HP)', 'Electric iron', 'Television', 'Exhaust fan', 'Refresher blender']) {
      assert.equal(isProtected(item(n)), false, n);
    }
  });
  it('never allows a cut beyond the limit or beyond actual use', () => {
    for (const hours of [0, 0.1, 1, 7.3, 24]) {
      for (const cut of [0, 0.25, 0.5, 1, 5, -1]) {
        const [a] = optimizerAppliances([item('TV', { hours_per_day: hours })], '2027-01', cut).appliances;
        assert.ok(a.max_reduction_hours >= 0 && a.max_reduction_hours <= hours * Math.min(1, Math.max(0, cut)) + 1e-9);
      }
    }
    const [tv] = optimizerAppliances([item('TV')], '2027-01').appliances;
    assert.equal(savedKwh(tv, 99), savedKwh(tv, 8));
  });
  it('savings formula uses the days in the target month', () => {
    assert.equal(usageDays(30, '2027-01'), 31);
    assert.equal(usageDays(31, '2027-02'), 28);
    assert.equal(usageDays(12, '2027-02'), 12);
    const [tv] = optimizerAppliances([item('TV')], '2027-01').appliances;
    assert.equal(savedKwh(tv, 2), 62);
    assert.equal(largestSaving([tv], 10), 620);
  });
  it('skips rows the optimizer would reject', () => {
    const r = optimizerAppliances([item('A', { wattage: 0 }), item('B', { quantity: 1.5 }), item('C', { hours_per_day: 25 }), item('D')], '2027-01');
    assert.equal(r.appliances.length, 1);
    assert.equal(r.skipped, 3);
  });
  it('does not change the saved records', () => {
    const saved = Object.freeze(item('TV'));
    optimizerAppliances([saved], '2027-01');
    assert.equal(saved.hours_per_day, 8);
  });
});
