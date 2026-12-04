"""
Build script for HridyaVayu GitHub Pages (gh-pages branch).

Exports:
  - data/model_six_stack.json    : Exact trained StandardScaler + 6 base models
                                   (XGBoost, LightGBM, Random Forest, Gradient Boosting,
                                   Extra Trees, MLP Neural Net) + Stacking Meta-Learner LR
  - data/eda_data.json           : Exact EDA summary from data/dataset.csv
  - data/initial_telemetry.json  : Seed telemetry snapshot from asthmai.db + six_model_metrics.json
  - index.html (at repo root)    : Built React web_ui/index.html with ./hv-static-engine.js injected
"""

import json
import os
import pickle
import sqlite3
import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_OUT = os.path.join(ROOT, "data")


def r4(v):
    return round(float(v), 5)


def export_sklearn_clf_tree(estimator):
    tree = estimator.tree_
    n = tree.node_count
    feat, thresh, left, right, leaves = [], [], [], [], []
    for i in range(n):
        if tree.children_left[i] == -1:
            vals = tree.value[i][0]
            total = float(np.sum(vals))
            probs = [r4(v / total) if total > 0 else 0.0 for v in vals]
            leaf_idx = len(leaves)
            leaves.append(probs)
            feat.append(-1)
            thresh.append(0)
            left.append(leaf_idx)
            right.append(0)
        else:
            feat.append(int(tree.feature[i]))
            thresh.append(r4(tree.threshold[i]))
            left.append(int(tree.children_left[i]))
            right.append(int(tree.children_right[i]))
    return {"f": feat, "t": thresh, "l": left, "r": right, "v": leaves}


def export_sklearn_reg_tree(estimator):
    tree = estimator.tree_
    n = tree.node_count
    feat, thresh, left, right = [], [], [], []
    for i in range(n):
        if tree.children_left[i] == -1:
            feat.append(-1)
            thresh.append(r4(tree.value[i][0][0]))
            left.append(-1)
            right.append(-1)
        else:
            feat.append(int(tree.feature[i]))
            thresh.append(r4(tree.threshold[i]))
            left.append(int(tree.children_left[i]))
            right.append(int(tree.children_right[i]))
    return {"f": feat, "t": thresh, "l": left, "r": right}


def export_xgb_model(xgb_clf):
    booster = xgb_clf.get_booster()
    dumps = booster.get_dump(dump_format="json")
    trees = []
    for d in dumps:
        root = json.loads(d)
        feat, thresh, left, right = [], [], [], []

        def walk(node):
            idx = len(feat)
            if "leaf" in node:
                feat.append(-1)
                thresh.append(r4(node["leaf"]))
                left.append(-1)
                right.append(-1)
                return idx
            split_f = str(node["split"])
            f_idx = int(split_f[1:]) if split_f.startswith("f") else int(split_f)
            feat.append(f_idx)
            thresh.append(r4(node["split_condition"]))
            left.append(-1)
            right.append(-1)
            children = {c["nodeid"]: c for c in node.get("children", [])}
            l_idx = walk(children[node["yes"]])
            r_idx = walk(children[node["no"]])
            left[idx] = l_idx
            right[idx] = r_idx
            return idx

        walk(root)
        trees.append({"f": feat, "t": thresh, "l": left, "r": right})
    return {"n_classes": len(xgb_clf.classes_), "trees": trees}


def export_lgb_model(lgb_clf):
    dump = lgb_clf.booster_.dump_model()
    trees = []
    for t_info in dump["tree_info"]:
        root = t_info["tree_structure"]
        feat, thresh, left, right = [], [], [], []

        def walk(node):
            idx = len(feat)
            if "leaf_value" in node:
                feat.append(-1)
                thresh.append(r4(node["leaf_value"]))
                left.append(-1)
                right.append(-1)
                return idx
            feat.append(int(node["split_feature"]))
            thresh.append(r4(node["threshold"]))
            left.append(-1)
            right.append(-1)
            l_idx = walk(node["left_child"])
            r_idx = walk(node["right_child"])
            left[idx] = l_idx
            right[idx] = r_idx
            return idx

        walk(root)
        trees.append({"f": feat, "t": thresh, "l": left, "r": right})
    return {"n_classes": len(lgb_clf.classes_), "trees": trees}


def export_mlp_model(mlp):
    return {
        "activation": mlp.activation,
        "coefs": [[[r4(x) for x in row] for row in mat] for mat in mlp.coefs_],
        "intercepts": [[r4(x) for x in vec] for vec in mlp.intercepts_],
    }


def export_six_model_stack():
    pkl_path = os.path.join(ROOT, "results", "review1_ensemble.pkl")
    with open(pkl_path, "rb") as f:
        pkg = pickle.load(f)

    scaler = pkg["scaler"]
    base = pkg["base_models"]
    stack = pkg["ensemble_model"]
    meta = stack.final_estimator_

    test_x = np.zeros((1, len(pkg["feature_columns"])))
    gb = base["Gradient Boosting"]
    gb_init = gb._raw_predict_init(test_x)[0]

    # Check Meta LR mode
    logits = np.zeros((1, meta.coef_.shape[1])) @ meta.coef_.T + meta.intercept_
    exp_l = np.exp(logits - np.max(logits))
    soft_p = exp_l / np.sum(exp_l)
    actual_p = meta.predict_proba(np.zeros((1, meta.coef_.shape[1])))[0]
    meta_mode = "multinomial" if np.max(np.abs(soft_p[0] - actual_p)) < 1e-6 else "ovr"

    # Use stack.estimators_ if available so exact meta-learner inputs match
    stack_est_map = {name: est for (name, _), est in zip(stack.estimators, stack.estimators_)}

    xgb_m = stack_est_map.get("xgboost", base["XGBoost"])
    lgb_m = stack_est_map.get("lightgbm", base["LightGBM"])
    rf_m = stack_est_map.get("random_forest", base["Random Forest"])
    gb_m = stack_est_map.get("gradient_boosting", base["Gradient Boosting"])
    et_m = stack_est_map.get("extra_trees", base["Extra Trees"])
    mlp_m = stack_est_map.get("mlp_neural_net", base["MLP Neural Net"])

    cat_encoders_map = {}
    for col, enc in (pkg.get("cat_encoders") or {}).items():
        if hasattr(enc, "classes_"):
            cat_encoders_map[col] = {str(cls): int(idx) for idx, cls in enumerate(enc.classes_)}

    model_json = {
        "version": "2.0-6model-stack",
        "architecture": "HridyaVayu 6-Model Stacking Ensemble (XGBoost, LightGBM, Random Forest, Gradient Boosting, Extra Trees, MLP) with Logistic Regression Meta-Learner",
        "feature_columns": list(pkg["feature_columns"]),
        "categorical_cols": list(pkg["categorical_cols"]),
        "cat_encoders": cat_encoders_map,
        "reverse_map": {str(k): str(v) for k, v in pkg["reverse_map"].items()},
        "scaler": {
            "mean": [r4(x) for x in scaler.mean_],
            "scale": [r4(x) for x in scaler.scale_],
        },
        "xgb": export_xgb_model(xgb_m),
        "lgb": export_lgb_model(lgb_m),
        "rf": {"trees": [export_sklearn_clf_tree(e) for e in rf_m.estimators_]},
        "gb": {
            "learning_rate": float(gb_m.learning_rate),
            "init": [r4(x) for x in gb_m._raw_predict_init(test_x)[0]],
            "stages": [
                [export_sklearn_reg_tree(gb_m.estimators_[s, c]) for c in range(gb_m.estimators_.shape[1])]
                for s in range(gb_m.estimators_.shape[0])
            ],
        },
        "et": {"trees": [export_sklearn_clf_tree(e) for e in et_m.estimators_]},
        "mlp": export_mlp_model(mlp_m),
        "meta_lr": {
            "mode": meta_mode,
            "order": [name for name, _ in stack.estimators],
            "coef": [[r4(x) for x in row] for row in meta.coef_],
            "intercept": [r4(x) for x in meta.intercept_],
        },
    }

    out_path = os.path.join(DATA_OUT, "model_six_stack.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(model_json, f, separators=(",", ":"))
    size_kb = os.path.getsize(out_path) / 1024
    print(f"[OK] Exported data/model_six_stack.json ({size_kb:.1f} KB, meta_mode={meta_mode})")


def export_eda():
    csv_path = os.path.join(DATA_OUT, "dataset.csv")
    df = pd.read_csv(csv_path)
    total_samples = len(df)
    risk_counts = {str(k): int(v) for k, v in df["Risk Class"].value_counts().to_dict().items()}
    pollutants = ["AQI", "PM2.5", "NO2 level", "SO2 level"]
    pollutant_by_risk = {
        p: {str(k): round(float(v), 2) for k, v in df.groupby("Risk Class")[p].mean().to_dict().items()}
        for p in pollutants
    }
    symptom_crosstab = {
        str(k): {str(ik): int(iv) for ik, iv in v.items()}
        for k, v in pd.crosstab(df["Asthma Symptoms Frequency"], df["Risk Class"]).to_dict().items()
    }
    night_crosstab = {
        str(k): {str(ik): int(iv) for ik, iv in v.items()}
        for k, v in pd.crosstab(df["Night Breathing Difficulty"], df["Risk Class"]).to_dict().items()
    }
    payload = {
        "success": True,
        "data": {
            "total_samples": total_samples,
            "features_count": len(df.columns) - 2,
            "classes": list(risk_counts.keys()),
            "risk_distribution": risk_counts,
            "pollutant_by_risk": pollutant_by_risk,
            "symptom_by_risk": symptom_crosstab,
            "night_by_risk": night_crosstab,
            "sample_records": df.head(20).to_dict(orient="records"),
        },
    }
    out_path = os.path.join(DATA_OUT, "eda_data.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"))
    print(f"[OK] Exported data/eda_data.json ({total_samples} samples)")


def export_initial_telemetry():
    db_path = os.path.join(ROOT, "asthmai.db")
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    total_users = cur.execute('SELECT COUNT(*) FROM "user"').fetchone()[0]
    total_sensors = cur.execute("SELECT COUNT(*) FROM sensor_data").fetchone()[0]
    total_alerts = cur.execute("SELECT COUNT(*) FROM alert").fetchone()[0]
    total_predictions = cur.execute("SELECT COUNT(*) FROM predictions").fetchone()[0]
    avg_risk = round(float(cur.execute("SELECT AVG(score) FROM predictions").fetchone()[0] or 0.0), 3)
    recent_predictions = [
        dict(r)
        for r in cur.execute(
            """SELECT id, timestamp, patient_name, risk_level, score, aqi,
                      baseline_score, rf_score, gb_score
               FROM predictions ORDER BY id DESC LIMIT 15"""
        ).fetchall()
    ]
    dist_rows = cur.execute("SELECT risk_level, COUNT(*) as cnt FROM predictions GROUP BY risk_level").fetchall()
    dist = {"Low": 0, "Medium": 0, "High": 0}
    for r in dist_rows:
        if r["risk_level"] in dist:
            dist[r["risk_level"]] = r["cnt"]
    recent_sensors = [
        dict(r)
        for r in cur.execute(
            """SELECT id, user_id, timestamp, air_quality, pm25, so2_level, no2_level, co2_level, humidity, temperature
               FROM sensor_data ORDER BY id DESC LIMIT 10"""
        ).fetchall()
    ]
    recent_alerts = [
        dict(r)
        for r in cur.execute(
            """SELECT id, user_id, message, timestamp
               FROM alert ORDER BY id DESC LIMIT 10"""
        ).fetchall()
    ]
    conn.close()

    six_metrics = {}
    six_path = os.path.join(ROOT, "results", "six_model_metrics.json")
    if os.path.exists(six_path):
        with open(six_path, "r", encoding="utf-8") as f:
            six_metrics = json.load(f)

    seed = {
        "stats": {
            "total_users": total_users,
            "total_sensors": total_sensors,
            "total_predictions": total_predictions,
            "high_risk_alerts": total_alerts,
            "avg_risk": avg_risk,
        },
        "distribution": dist,
        "six_model_metrics": six_metrics,
        "recent_predictions": recent_predictions,
        "recent_sensors": recent_sensors,
        "recent_alerts": recent_alerts,
    }
    out_path = os.path.join(DATA_OUT, "initial_telemetry.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(seed, f, indent=2)
    print(f"[OK] Exported data/initial_telemetry.json ({total_predictions} predictions)")


def build_gh_pages_root_index():
    src = os.path.join(ROOT, "web_ui", "index.html")
    with open(src, "r", encoding="utf-8") as f:
        html = f.read()

    # Point built JS/CSS chunks from ./assets/... to ./web_ui/assets/... when served from repo root (gh-pages)
    html = html.replace('src="./assets/', 'src="./web_ui/assets/')
    html = html.replace('href="./assets/', 'href="./web_ui/assets/')

    # Inject static 6-model + HS256 JWT engine BEFORE React bundle boots
    engine_tag = '    <script src="./hv-static-engine.js"></script>\n    <script type="module"'
    if "./hv-static-engine.js" not in html:
        html = html.replace('    <script type="module"', engine_tag, 1)

    dst = os.path.join(ROOT, "index.html")
    with open(dst, "w", encoding="utf-8") as f:
        f.write(html)
    print("[OK] Built root index.html for GitHub Pages (gh-pages)")


def main():
    os.makedirs(DATA_OUT, exist_ok=True)
    export_six_model_stack()
    export_eda()
    export_initial_telemetry()
    build_gh_pages_root_index()
    print("\n=== HridyaVayu GitHub Pages build complete ===")


if __name__ == "__main__":
    main()
