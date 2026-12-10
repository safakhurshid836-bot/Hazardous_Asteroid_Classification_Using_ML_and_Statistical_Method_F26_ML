"""Run from the project folder:  python web/app.py"""
import math
import threading
import webbrowser
from pathlib import Path

import joblib
import pandas as pd
from flask import Flask, jsonify, render_template, request

MODELS = Path(__file__).resolve().parent.parent / "models"
NAMES = ["decision_tree_with_h_moid", "decision_tree_without_h_moid",
         "random_forest_with_h_moid", "random_forest_without_h_moid"]
# name: (lowest allowed, highest allowed)
LIMITS = {"e": (0, 0.999), "a": (0.1, 1000), "i": (0, 180), "om": (0, 360),
          "w": (0, 360), "ma": (0, 360), "h": (-2, 35), "moid": (0, 100)}

app = Flask(__name__)
cache = {}


def load(name):
    if name not in cache:
        cache[name] = joblib.load(MODELS / f"{name}.joblib")
    return cache[name]


@app.get("/")
def home():
    return render_template("index.html")


@app.post("/predict")
def predict():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(error="Send the inputs as JSON."), 400

    values = {}
    for key, (low, high) in LIMITS.items():
        try:
            number = float(data[key])
        except (KeyError, TypeError, ValueError):
            return jsonify(error=f"Please enter a number for '{key}'."), 400
        if not math.isfinite(number) or not low <= number <= high:
            return jsonify(error=f"'{key}' must be between {low} and {high}."), 400
        values[key] = number

    # Calculated from a and e
    values["q"] = values["a"] * (1 - values["e"])
    values["per_y"] = values["a"] ** 1.5
    values["neo"] = int(values["q"] < 1.3)

    missing = [f"{n}.joblib" for n in NAMES if not (MODELS / f"{n}.joblib").exists()]
    if missing:
        return jsonify(error="Missing model files in the 'models' folder: "
                             + ", ".join(missing) + ". Run 03_models.ipynb first."), 503

    results = {}
    try:
        for name in NAMES:
            item = load(name)
            row = pd.DataFrame([values])[item["features"]]
            results[name] = {"pha": int(item["model"].predict(row)[0]),
                             "score": float(item["model"].predict_proba(row)[0, 1])}
    except Exception as error:  # e.g. a model saved with another library version
        return jsonify(error=f"Could not run the models: {error}"), 500

    return jsonify(results=results, calculated={k: values[k] for k in ["q", "per_y", "neo"]})


if __name__ == "__main__":
    threading.Timer(1.2, lambda: webbrowser.open("http://127.0.0.1:5000")).start()
    app.run(port=5000)
