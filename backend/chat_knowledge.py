"""What the WattWise AI Assistant is allowed to know.

Two sources, and nothing else:
  1. Written knowledge: the FAQs page, docs/SMART_INSIGHTS.md and the notes below.
     Only the few passages that match a question are sent (BM25 keyword ranking).
  2. Live figures: rates, forecasts and calculations from the existing WattWise
     functions. The language model explains these numbers; it never produces them.
"""
import json
import math
import re
import unicodedata
from collections import Counter
from pathlib import Path

from backend import forecast_engine as engine

ROOT = Path(__file__).resolve().parent.parent
FAQ_PATH = ROOT / "frontend/src/lib/faqs.json"
INSIGHTS_PATH = ROOT / "docs/SMART_INSIGHTS.md"

# Facts about the app that the FAQs don't cover. Tips match the Energy Tips page.
NOTES = [
    ("Why an electricity bill increases",
     "A bill goes up when consumption (kWh) rises, when the rate per kWh rises, or both. Common causes: hot months "
     "with longer air conditioner or fan use, a new appliance, more people at home, old or poorly maintained "
     "appliances, a longer billing period, or added charges and adjustments. To find the cause, compare the kWh and "
     "the rate on two bills. Signed-in users can open Smart Insights, which splits the change between consumption and "
     "rate. The assistant cannot see the user's bills."),
    ("Saving electricity, tips to reduce expenses: air conditioner",
     "Set it to about 24-26 C, clean the filters regularly, keep doors and windows closed, and run a fan with it so a "
     "higher setting still feels cool. It is often the biggest user at home when it runs for hours."),
    ("Saving electricity, tips to reduce expenses: refrigerator",
     "Decide what you need before opening it, check that the door seals close tightly, let hot food cool first but "
     "store it within two hours, and use the recommended setting instead of the coldest one."),
    ("Saving electricity, tips to reduce expenses: fan, lighting, TV and standby power",
     "Turn fans and lights off when leaving a room, clean fan blades (unplug first), use LED bulbs and daylight, turn "
     "devices off when nobody is using them and avoid leaving them on standby overnight."),
    ("Saving electricity, tips to reduce expenses: washing machine and ironing",
     "Wash full loads without overfilling, match the setting to the load, skip extra cycles, and iron many clothes in "
     "one session instead of heating the iron many times."),
    ("Energy Simulator",
     "For signed-in users. It shows how using less electricity, changing appliance hours, or a different rate would "
     "change the estimated monthly bill. Trying changes does not alter saved records."),
    ("Historical, predicted and official rates",
     "Historical (recorded) rates are past monthly rates in the WattWise dataset. Predicted rates are estimates for "
     "months after the latest recorded one. Official rates are only those announced or billed by the electricity "
     "provider. WattWise does not publish official rates."),
    ("Formulas for electricity cost",
     "Monthly kWh = watts x quantity x hours per day x days per month / 1000. Estimated cost = kWh x rate per kWh. "
     "Needed inputs: wattage (on the appliance label), hours per day, days per month, quantity, and the rate or the "
     "electricity provider."),
]

# Words people use in Bisaya (and Filipino), mapped to the English in the passages.
BISAYA = {
    "kuryente": "electricity", "koryente": "electricity", "suga": "light lighting electricity",
    "bayranan": "bill cost", "bayronon": "bill cost", "bayad": "bill pay cost", "balayran": "bill cost",
    "bill": "bill", "presyo": "rate price", "singil": "rate charge", "gasto": "expenses cost",
    "gastos": "expenses cost", "mahal": "increase high cost", "mitaas": "increase", "nitaas": "increase",
    "misaka": "increase", "nisaka": "increase", "motaas": "increase", "pagsaka": "increase", "taas": "high increase",
    "tipid": "save reduce", "tipiron": "save reduce", "makatipid": "save reduce", "makadaginot": "save reduce",
    "daginot": "save reduce", "pakunhod": "reduce", "kunhod": "reduce", "mokunhod": "reduce", "ubos": "reduce low",
    "ngano": "why", "unsa": "what", "unsaon": "how", "giunsa": "how", "pila": "how much", "kinsa": "who",
    "asa": "where", "tagna": "predict forecast", "gitagna": "predict forecast", "matagna": "predict forecast",
    "tagnaon": "predict forecast", "sunod": "next", "bulan": "month", "buwan": "month", "bulana": "month",
    "karon": "current latest", "konsumo": "consumption", "gamit": "use appliance consumption",
    "gigamit": "use", "aircon": "air conditioner", "bentilador": "fan", "elektrikpan": "fan",
    "ref": "refrigerator", "fridge": "refrigerator", "plantsa": "iron ironing", "labada": "washing machine",
    "badyet": "budget", "libre": "free", "sakto": "accurate accuracy", "tinuod": "accurate guaranteed",
    "kompanya": "provider", "impormasyon": "information", "luwas": "protected secure",
}
# Other ways of asking for the same thing. Used for questions only.
SIMILAR = {
    "reduce": "reduce save tips", "lower": "reduce save tips", "cut": "reduce save tips", "save": "save reduce",
    "saving": "save reduce", "expensive": "increase high cost", "higher": "increase high", "increasing": "increase cause",
    "increased": "increase cause", "fridge": "refrigerator", "ac": "air conditioner", "tv": "tv entertainment",
    "ocr": "ocr scanner", "scan": "scanner scan", "chatbot": "assistant", "secure": "protected", "safe": "protected",
}
STOP = set(
    "about please tell want know get give write much many there some any a an and are as at be by can do does for from has have how i if in is it its me my of on or that the their "
    "them then this to was what when where which who why will with you your wattwise ang sa ng nga ni si og ug ba "
    "ko mo nako akong imong kay man kung mga".split()
)


def _fold(text):
    text = unicodedata.normalize("NFD", text.lower())
    return "".join(c for c in text if not unicodedata.combining(c))


def _stem(word):
    for suffix in ("ing", "ion", "ed", "es", "s", "e"):
        if word.endswith(suffix) and len(word) - len(suffix) >= 4:
            return word[: -len(suffix)]
    return word


def tokens(text, question=False):
    words = []
    for word in re.findall(r"[a-z0-9]+", _fold(text)):
        english = BISAYA.get(word, word)
        words.extend((SIMILAR.get(english, english) if question else english).split())
    return [_stem(w) for w in words if w not in STOP]


def _load_passages():
    passages = list(NOTES)
    try:
        for category in json.loads(FAQ_PATH.read_text(encoding="utf-8")):
            for item in category["items"]:
                parts = ["; ".join(p) if isinstance(p, list) else p for p in item["a"]]
                names = ", ".join(e["config"]["name"] for e in engine.REGISTRY.values())
                passages.append((item["q"], " ".join(parts).replace("PROVIDER_LIST", names)))
    except (OSError, ValueError, KeyError) as error:
        print("[WattWise] Chat: FAQ content not loaded:", type(error).__name__)
    try:
        for section in INSIGHTS_PATH.read_text(encoding="utf-8").split("\n## ")[1:]:
            title, _, body = section.partition("\n")
            passages.append(("Smart Insights - " + re.sub(r"^\d+\.\s*", "", title), re.sub(r"\s+", " ", body)[:900]))
    except OSError as error:
        print("[WattWise] Chat: Smart Insights notes not loaded:", type(error).__name__)
    return passages


class Index:
    """A small BM25 index. The title counts three times."""

    def __init__(self, passages):
        self.passages = passages
        self.docs = [Counter(tokens((title + " ") * 3 + body)) for title, body in passages]
        self.lengths = [sum(d.values()) for d in self.docs]
        self.mean = sum(self.lengths) / max(1, len(self.lengths))
        self.df = Counter(word for d in self.docs for word in d)

    def search(self, question, previous="", limit=4):
        # An earlier question helps with follow-ups such as "how accurate is it?".
        weights = Counter()
        for word in set(tokens(previous, question=True)):
            weights[word] = 0.3
        for word in set(tokens(question, question=True)):
            weights[word] = 1.0
        scored = []
        for i, doc in enumerate(self.docs):
            score = 0.0
            for word, weight in weights.items():
                if doc[word]:
                    idf = math.log(1 + (len(self.docs) - self.df[word] + 0.5) / (self.df[word] + 0.5))
                    tf = doc[word]
                    score += weight * idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * self.lengths[i] / self.mean))
            scored.append((score, i))
        scored.sort(key=lambda s: (-s[0], s[1]))
        best = scored[0][0] if scored else 0
        return [self.passages[i] for score, i in scored[:limit] if score > 2 and score >= best * 0.4]


INDEX = Index(_load_passages())

# ---- live figures -----------------------------------------------------------------

_PROVIDER_PATTERNS = [
    ("VECO", r"\bveco\b|visayan electric"),
    ("MECO", r"\bmeco\b|mactan electric"),
    ("CEBECO_III", r"cebeco[\s_-]*(?:iii|3)\b|cebu (?:iii|3) electric"),
    ("CEBECO_II", r"cebeco[\s_-]*(?:ii|2)\b|cebu (?:ii|2) electric"),
    ("CEBECO_I", r"cebeco[\s_-]*(?:i|1)\b|cebu (?:i|1) electric"),
    ("BANELCO", r"\bbanelco\b|bantayan"),
    ("CELCO", r"\bcelco\b|camotes"),
    ("BOHECO_II", r"boheco[\s_-]*(?:ii|2)\b|bohol (?:ii|2) electric"),
    ("BOHECO_I", r"boheco[\s_-]*(?:i|1)\b|bohol (?:i|1) electric"),
    ("BLCI", r"\bblci\b|bohol light"),
]
_GROUPS = [(r"\bcebeco\b", ["CEBECO_I", "CEBECO_II", "CEBECO_III"]), (r"\bboheco\b", ["BOHECO_I", "BOHECO_II"])]


def find_providers(text):
    folded = _fold(text)
    found = [pid for pid, pattern in _PROVIDER_PATTERNS if re.search(pattern, folded)]
    for pattern, ids in _GROUPS:
        if re.search(pattern, folded) and not any(pid in found for pid in ids):
            found += ids
    return [pid for pid in found if pid in engine.REGISTRY][:3]


def wants_all_rates(text):
    """Asking for actual figures without naming a provider, not how rates or forecasts work."""
    words = set(re.findall(r"[a-z]+", " ".join(BISAYA.get(w, w) for w in re.findall(r"[a-z0-9]+", _fold(text)))))
    about_rates = words & {"rate", "rates", "price", "prices", "forecast", "forecasts", "provider", "providers"}
    figures = words & {"latest", "current", "now", "today", "next", "much", "every", "all", "each", "list"}
    compare = words & {"cheapest", "lowest", "highest", "compare", "comparison", "cheaper", "expensive"}
    return bool(about_rates and (figures or compare))


def wants_accuracy(text):
    words = set(tokens(text))
    return bool(words & {_stem(w) for w in ("accurate", "accuracy", "mae", "rmse", "model", "algorithm", "method",
                                            "forest", "ridge", "baseline", "error", "selected")})


@engine._with_rates
def provider_figures(provider_id, accuracy=False):
    info = engine.latest(provider_id)
    forecast = engine.predict(provider_id, 3)
    past = [h for h in engine.history(provider_id) if h["rate"] is not None][-6:]
    figures = {
        "provider": info["utility"],
        "provider_id": provider_id,
        "unit": "PHP per kWh",
        "latest_recorded_rate": {"month": info["date"], "rate": round(info["rate"], 4),
                                 "official": False, "source_verified": info["source_verified"]},
        "recent_recorded_rates": {h["date"]: round(h["rate"], 4) for h in past},
        "predicted_rates_estimates": {f["date"]: f["predicted_rate"] for f in forecast["forecasts"]},
        "forecasting_method_in_use": forecast["model"],
        "method_is_machine_learning": forecast["uses_ml"],
    }
    if forecast["mae"] is not None:
        figures["one_month_ahead_error"] = {"MAE": round(forecast["mae"], 3), "RMSE": round(forecast["rmse"], 3)}
    if forecast["forecast_status"] == "insufficient":
        figures["warning"] = "Too little history to evaluate a model; the latest rate is only carried forward."
    if accuracy:
        results = engine.evaluation(provider_id).get("results", {})
        figures["candidate_methods_MAE"] = {name: round(r["mae"], 3) for name, r in results.items()}
    return figures


@engine._with_rates
def all_latest():
    areas = {p["id"]: p["service_area"] for p in engine.list_providers()}
    return [{"provider": r["name"], "id": r["provider_id"], "area": areas.get(r["provider_id"]),
             "latest_recorded_rate": round(r["rate"], 4), "month": r["date"]} for r in engine.latest_all()]


# ---- calculations -----------------------------------------------------------------

_NUMBER = r"(\d[\d,]*(?:\.\d+)?)"
_PATTERNS = {
    "kwh": _NUMBER + r"\s*(?:kwh|kilowatt[\s-]*hours?)\b",
    "kw": _NUMBER + r"\s*(?:kw|kilowatts?)\b",
    "watts": _NUMBER + r"\s*-?\s*(?:w|watts?)\b",
    "hours": _NUMBER + r"\s*-?\s*(?:ka\s+)?(?:h|hrs?|hours?|oras)\b",
    "days": _NUMBER + r"\s*-?\s*(?:ka\s+)?(?:days?|adlaw)\b",
    "rate": r"(?:(?:₱|php|p|pesos?)\s*" + _NUMBER + r"|" + _NUMBER + r"\s*(?:pesos?|php))\s*(?:/|per|kada|a)\s*kwh\b",
}
_QUANTITY = r"\b(\d{1,3})\s*(?:x\s*)?(?:ka\s+(?:buok\s+)?)?(?:units?|pcs|pieces|electric fans?|fans?|bentilador|" \
            r"aircons?|air ?conditioners?|bulbs?|lights?|suga|tvs?|refrigerators?|fridges?|appliances?)\b"


def _numbers(text):
    """The figures in one message, or None when it describes several appliances at once."""
    folded = unicodedata.normalize("NFKC", text).lower()
    found = {}
    for name, pattern in _PATTERNS.items():
        values = [float(next(g for g in m.groups() if g).replace(",", "")) for m in re.finditer(pattern, folded)]
        if len(set(values)) > 1:
            return None
        if values:
            found[name] = values[0]
    if "kw" in found:
        found.setdefault("watts", found["kw"] * 1000)
        del found["kw"]
    match = re.search(_QUANTITY, folded)
    if match:
        found["quantity"] = int(match.group(1))
    return found


def calculation(question, earlier, providers):
    """Work out an appliance or bill cost with the existing WattWise calculators.

    Figures may be spread over several messages ("a 900 W aircon", then "8 hours, VECO").
    Returns None when the question has nothing to calculate.
    """
    from backend import main  # imported here because main includes the chat router

    current = _numbers(question)
    if current is None:
        return {"status": "several_items",
                "instruction": "Ask for one appliance at a time, or explain the formula. Do not compute a total."}
    if not current and not find_providers(question):
        return None
    values = {}
    for text in earlier:
        numbers = _numbers(text) or {}
        if "watts" in numbers or "kwh" in numbers:
            values = {}  # a new appliance or bill starts again
        values.update(numbers)
    if "watts" in current or "kwh" in current:
        values = {}
    values.update(current)
    if "watts" not in values and "kwh" not in values:
        return None

    if "rate" in values:
        rate, source = values["rate"], "rate given by the user"
    elif len(providers) == 1:
        info = engine.latest(providers[0])
        rate = info["rate"]
        source = f"latest recorded {info['utility']} rate ({info['date']}), not an official current rate"
    else:
        rate, source = None, None

    try:
        if "watts" in values:
            if "hours" not in values:
                return {"status": "missing", "have": values, "missing": ["hours of use per day"]
                        + ([] if rate else ["electricity provider or rate"])}
            days = int(values.get("days", 30))
            quantity = values.get("quantity", 1)
            done = main.calculate_appliance(main.ApplianceRequest(
                name="Appliance", watts=values["watts"], hours_per_day=values["hours"],
                days_per_month=days, quantity=quantity, rate=rate or 1))
            result = {"status": "done", "watts": values["watts"], "quantity": quantity,
                      "hours_per_day": values["hours"], "days_per_month": days,
                      "days_assumed": "days" not in values, "monthly_kwh": done["monthly_kwh"]}
            if rate:
                result.update(rate_per_kwh=round(rate, 4), rate_source=source, estimated_monthly_cost_php=done["monthly_cost"])
        else:
            result = {"status": "done", "consumption_kwh": values["kwh"]}
            if rate:
                done = main.estimate_bill(main.BillRequest(consumption=values["kwh"], rate=rate))
                result.update(rate_per_kwh=round(rate, 4), rate_source=source, estimated_bill_php=done["estimated_bill"])
        if not rate:
            result["missing"] = ["electricity provider or rate, to estimate the cost in pesos"]
        return result
    except ValueError:
        return {"status": "invalid", "have": values,
                "instruction": "One of these figures is outside a realistic range. Ask the user to check it."}


# ---- everything for one question --------------------------------------------------

def gather(question, earlier):
    """Knowledge for one question. `earlier` holds the user's previous messages, oldest first."""
    named = find_providers(question)
    providers = named or next((p for p in map(find_providers, reversed(earlier)) if p), [])
    recent = earlier[-1] if earlier else ""
    live = {}
    try:
        if providers:
            live["providers"] = [provider_figures(p, wants_accuracy(question)) for p in providers]
        elif wants_all_rates(question):
            live["latest_recorded_rate_of_every_provider"] = all_latest()
        result = calculation(question, earlier, providers)
        if result:
            live["calculation_by_wattwise"] = result
    except Exception as error:  # rates unavailable must not stop a general answer
        print("[WattWise] Chat: live figures unavailable:", type(error).__name__)
        live["notice"] = "Electricity rate data could not be loaded just now. Do not state any rate or forecast."
    return INDEX.search(question, recent), live
