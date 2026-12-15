import unittest

from pydantic import ValidationError

from backend import main
from backend.budget_recommendation import RecommendRequest, budget_recommend, build_report, recommend_budget


def ap(name, watts, hours, *, qty=1, days=30, essential=False, cut=None):
    return {"name": name, "watts": watts, "quantity": qty, "hours_per_day": hours,
            "days_per_month": days, "is_essential": essential,
            "max_reduction_hours": hours * 0.25 if cut is None else cut}


def report(**kw):
    body = {"current_budget": 2500, "predicted_consumption_kwh": 200, "rate": 15, "appliances": []}
    body.update(kw)
    return build_report(RecommendRequest(**body))


class BudgetRule(unittest.TestCase):
    BILL = 856.63

    def test_all_five_allowances_change_the_recommended_budget(self):
        expected = {0: 856.63, 5: 899.46, 10: 942.29, 15: 985.12, 20: 1027.96}
        for allowance, amount in expected.items():
            r = recommend_budget(900, self.BILL, allowance, 5)
            self.assertEqual(r["recommended_budget"], amount, allowance)
            self.assertIn(f"{allowance}% safety allowance", r["reason"])

    def test_reported_case_budget_900(self):
        # 0%: 900 > 856.63 x 1.05 = 899.46 -> decrease; 5%: 899.46 <= 900 <= 944.43 -> maintain;
        # 10/15/20%: 900 below the recommended budget -> increase
        want = {0: ("decrease", 43.37), 5: ("maintain", 0), 10: ("increase", 42.29),
                15: ("increase", 85.12), 20: ("increase", 127.96)}
        for allowance, (action, change) in want.items():
            r = recommend_budget(900, self.BILL, allowance, 5)
            self.assertEqual((r["action"], r["change"]), (action, change), allowance)
            self.assertNotEqual(r["recommended_budget"], 900)

    def test_examples_from_spec(self):
        up = recommend_budget(2500, 3000, 10, 5)
        self.assertEqual((up["action"], up["recommended_budget"], up["change"]), ("increase", 3300, 800))
        down = recommend_budget(3500, 2500, 10, 5)
        self.assertEqual((down["action"], down["recommended_budget"], down["change"]), ("decrease", 2750, 750))

    def test_three_outcomes_at_the_boundaries(self):
        # bill 3000, 10% -> R 3300; 5% tolerance -> upper 3465
        self.assertEqual(recommend_budget(3299.99, 3000, 10, 5)["action"], "increase")
        self.assertEqual(recommend_budget(3100, 3000, 10, 5)["action"], "increase")   # covers bill, not allowance
        for budget in (3300, 3400, 3465):
            r = recommend_budget(budget, 3000, 10, 5)
            self.assertEqual((r["action"], r["change"], r["recommended_budget"]), ("maintain", 0, 3300), budget)
        self.assertEqual(recommend_budget(3465.01, 3000, 10, 5)["action"], "decrease")

    def test_tolerance_is_independent_of_allowance(self):
        for tolerance in (0, 5, 10):
            self.assertEqual(recommend_budget(3400, 3000, 10, tolerance)["recommended_budget"], 3300)
        self.assertEqual(recommend_budget(3400, 3000, 10, 0)["action"], "decrease")    # upper 3300
        self.assertEqual(recommend_budget(3400, 3000, 10, 5)["action"], "maintain")    # upper 3465
        self.assertEqual(recommend_budget(3400, 3000, 10, 10)["tolerance_limit"], 3630)

    def test_any_shortfall_increases(self):
        self.assertEqual(recommend_budget(2999.99, 3000, 0, 5)["action"], "increase")

    def test_explanation_follows_the_settings(self):
        a = recommend_budget(900, self.BILL, 10, 5)["reason"]
        b = recommend_budget(900, self.BILL, 20, 5)["reason"]
        self.assertIn("₱942.29", a)
        self.assertIn("₱1,027.96", b)
        self.assertIn("10% tolerance", recommend_budget(3400, 3000, 10, 10)["reason"])


class Appliances(unittest.TestCase):
    def test_over_budget_cuts_non_essential_largest_first(self):
        # bill 200 x 15 = 3000, budget 2900 -> 6.67 kWh over
        r = report(current_budget=2900, appliances=[
            ap("Aircon", 1000, 4),          # 120 kWh, 30 kWh per daily hour
            ap("TV", 100, 5),               # 15 kWh
            ap("Refrigerator", 50, 24, essential=True),   # 36 kWh; inventory 171 of 200
        ])
        aircon, tv, fridge = r["appliances"]
        self.assertEqual(aircon["action"], "decrease")
        self.assertEqual(aircon["change_hours_per_day"], 0.25)       # 6.67 / 30 -> 0.25 h step
        self.assertEqual(aircon["kwh_change"], -7.5)
        self.assertEqual(aircon["cost_change"], -112.5)
        self.assertEqual(tv["action"], "maintain")
        self.assertIn("already bring", tv["reason"])
        self.assertEqual(fridge["action"], "maintain")
        self.assertIn("Essential", fridge["reason"])
        t = r["totals"]
        self.assertEqual(t["potential_savings"], 112.5)
        self.assertEqual(t["additional_cost"], 0)
        self.assertEqual(t["optimized_consumption_kwh"], 192.5)
        self.assertEqual(t["optimized_bill"], 2887.5)
        self.assertEqual(t["budget_gap"], 12.5)
        self.assertTrue(t["meets_budget"])

    def test_cuts_stop_at_the_limit_and_report_shortfall(self):
        r = report(current_budget=2000, appliances=[ap("Aircon", 1000, 4)])   # 66.7 kWh over
        a = r["appliances"][0]
        self.assertEqual(a["change_hours_per_day"], 1)               # 25% of 4 h
        self.assertEqual(r["totals"]["optimized_bill"], 2550)
        self.assertEqual(r["totals"]["budget_gap"], -550)
        self.assertFalse(r["totals"]["meets_budget"])
        self.assertEqual(r["budget"]["action"], "increase")

    def test_under_budget_keeps_everything(self):
        r = report(current_budget=3500, appliances=[ap("Aircon", 1000, 4), ap("Fan", 60, 8, essential=True)])
        self.assertEqual(r["budget"]["action"], "decrease")
        self.assertTrue(all(a["action"] == "maintain" for a in r["appliances"]))
        self.assertEqual(r["totals"]["potential_savings"], 0)
        self.assertEqual(r["totals"]["optimized_bill"], r["predicted_bill"])

    def test_essential_never_cut_even_far_over_budget(self):
        r = report(current_budget=500, appliances=[ap("Refrigerator", 150, 24, essential=True, cut=24)])
        self.assertEqual(r["appliances"][0]["action"], "maintain")
        self.assertFalse(r["totals"]["meets_budget"])

    def test_tiny_saving_is_not_suggested(self):
        r = report(current_budget=2999, appliances=[ap("Phone charger", 10, 4)])
        self.assertEqual(r["appliances"][0]["action"], "maintain")
        self.assertIn("less than", r["appliances"][0]["reason"])

    def test_never_increases_usage(self):
        r = report(current_budget=9000, appliances=[ap("Aircon", 1000, 4), ap("TV", 100, 5)])
        self.assertFalse(any(a["action"] == "increase" for a in r["appliances"]))
        self.assertIn("isn’t a reason", r["increase_note"])

    def test_no_appliances(self):
        r = report(current_budget=2000)
        self.assertEqual(r["appliance_status"], "no_appliances")
        self.assertEqual(r["appliances"], [])
        self.assertIsNone(r["totals"]["potential_savings"])
        self.assertEqual(r["budget"]["action"], "increase")

    def test_inventory_larger_than_consumption_gives_no_savings(self):
        r = report(current_budget=1000, appliances=[ap("Aircon", 2000, 8)])   # 480 kWh > 200
        self.assertEqual(r["appliance_status"], "inconsistent")
        self.assertIn("more than", r["inventory_warning"])
        self.assertTrue(all(a["action"] == "maintain" for a in r["appliances"]))
        self.assertIsNone(r["totals"]["potential_savings"])
        self.assertIsNone(r["totals"]["optimized_bill"])

    def test_unlisted_consumption_held_constant(self):
        r = report(current_budget=2900, appliances=[ap("Aircon", 1000, 4)])
        self.assertEqual(r["unlisted_kwh"], 80)
        self.assertEqual(r["appliances"][0]["monthly_kwh"], 120)
        self.assertEqual(r["appliances"][0]["monthly_cost"], 1800)


class Endpoint(unittest.TestCase):
    def test_endpoint_and_validation(self):
        paths = main.app.openapi()["paths"]
        self.assertIn("post", paths["/api/budget/recommend"])
        self.assertIn("post", paths["/api/budget/optimize"])
        ok = budget_recommend(RecommendRequest(current_budget=2500, predicted_consumption_kwh=200, rate=15))
        self.assertEqual(ok["predicted_bill"], 3000)
        self.assertIn("not machine learning", ok["method"]["recommendations"])
        bad = [
            {"current_budget": -1, "predicted_consumption_kwh": 200, "rate": 15},
            {"current_budget": 2500, "predicted_consumption_kwh": 0, "rate": 15},
            {"current_budget": 2500, "predicted_consumption_kwh": 200, "rate": 0},
            {"current_budget": 2500, "predicted_consumption_kwh": 200, "rate": 15, "allowance_percent": 80},
            {"current_budget": 2500, "predicted_consumption_kwh": 200, "rate": 15,
             "appliances": [ap("X", -5, 2)]},
            {"current_budget": 2500, "predicted_consumption_kwh": 200, "rate": 15,
             "appliances": [ap("X", 100, 25)]},
            {"current_budget": 2500, "predicted_consumption_kwh": 200, "rate": 15,
             "appliances": [{**ap("X", 100, 2), "quantity": 0}]},
            {"current_budget": 2500, "predicted_consumption_kwh": 200, "rate": 15,
             "appliances": [{**ap("X", 100, 2), "days_per_month": 40}]},
        ]
        for body in bad:
            with self.assertRaises(ValidationError, msg=str(body)):
                RecommendRequest(**body)

    def test_optimize_contract_unchanged(self):
        r = main.optimize_budget(main.BudgetRequest(
            monthly_budget=2900, rate=15, current_consumption=200,
            appliances=[ap("Aircon", 1000, 4)]))
        self.assertEqual(set(r), {
            "recommendations", "achievable_savings", "optimized_bill", "feasible", "inventory_warning",
            "monthly_budget", "estimated_current_bill", "allowed_monthly_kwh", "daily_kwh_target",
            "required_reduction_kwh", "potential_savings", "within_budget"})


class Rounding(unittest.TestCase):
    def test_half_up_like_a_bill(self):
        from backend.budget_recommendation import round2
        self.assertEqual(round2(15.5 * 15.69), 243.2)   # 243.195
        self.assertEqual(round2(0.125), 0.13)
        self.assertEqual(round2(2.675), 2.68)


if __name__ == "__main__":
    unittest.main()
