"""Build the panel-requested feature-importance export (Option A).

Preserves the reported 2026-12-04 model metrics and ONNX artifacts. The
with-SMOTE importances are reconstructed from those fitted models' stored
artifacts (feature_importance.json + model_explain.json, the latter extracted
from the reported ONNX graphs). The without-SMOTE importances come from the
seed-42 reproduction run, whose confusion matrices are identical to the
reported without-SMOTE metrics.

This is an audit/reconstruction tool for the 2026-12 revision; the normal
pipeline (`main.py`) produces the same schema from a single run.
"""

import argparse
import json
from datetime import datetime, timezone

import numpy as np

from config import CATEGORICAL_FEATURES, NUMERIC_FEATURES, sanitize
from evaluator import ImportanceExtractor, validate_importance_payload

METHODS = ImportanceExtractor.METHODS

WITH_PROVENANCE = "reported fitted model (2026-12-04 export)"
WITHOUT_PROVENANCE = (
    "seed-42 reproduction run; confusion matrix identical to the reported "
    "without-SMOTE metrics"
)


def load(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def dump(path, payload):
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=2)
        fh.write("\n")


def build_feature_meta(categories):
    """Map each transformed name to display name + provenance fields."""
    meta = {}
    for name in NUMERIC_FEATURES:
        transformed = "num__" + sanitize(name)
        meta[transformed] = {
            "transformed_name": transformed,
            "source": name,
            "category": None,
            "encoding": "numeric",
        }
    for column, values in zip(CATEGORICAL_FEATURES, categories):
        for value in values:
            transformed = "cat__%s_%s" % (sanitize(column), value)
            meta[transformed] = {
                "transformed_name": transformed,
                "source": column,
                "category": value,
                "encoding": "one_hot",
            }

    display = {}
    for transformed, item in meta.items():
        rest = transformed.split("__", 1)[1]
        name = rest.replace(" ", "_").replace("/", "_")
        if name in display:
            raise ValueError("Duplicate display name: %s" % name)
        display[name] = item
    return meta, display


def reported_features(model_id, old_features, display_meta, meta_index,
                      lr_coef, nb_diff):
    """Rebuild the winning-variant features from the reported fitted models."""
    ordered = sorted(old_features, key=lambda f: -float(f["importance"]))
    out = []
    for rank, item in enumerate(ordered, start=1):
        meta = display_meta.get(item["name"])
        if meta is None:
            raise ValueError("Unmapped reported feature: %s" % item["name"])
        idx = meta_index[meta["transformed_name"]]
        feature = {"rank": rank, "name": item["name"]}
        feature.update(meta)
        feature["importance"] = float(item["importance"])

        if model_id in ("decision_tree", "random_forest"):
            feature["value"] = float(item["importance"])
        elif model_id == "logistic_regression":
            coefficient = float(lr_coef[idx])
            feature["value"] = abs(coefficient)
            feature["coefficient"] = coefficient
            feature["abs_coefficient"] = abs(coefficient)
        elif model_id == "naive_bayes":
            difference = float(nb_diff[idx])
            feature["value"] = abs(difference)
            feature["mean_difference"] = difference
            feature["abs_mean_difference"] = abs(difference)
        else:
            raise ValueError("Unknown model: %s" % model_id)
        out.append(feature)
    return out


def top5(features):
    return float(sum(f["importance"] for f in features[:5]))


def statement(features, model_id):
    if model_id == "dummy" or not features:
        return ("Feature importance is not applicable: the baseline learns "
                "no feature signal.")
    return "Top-5 features hold %.1f%% of total importance." % (top5(features) * 100)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--reported-importance", required=True,
                        help="reported feature_importance.json (old schema)")
    parser.add_argument("--model-explain", required=True,
                        help="model_explain.json extracted from the reported ONNX")
    parser.add_argument("--reproduction-importance", required=True,
                        help="feature_importance.json from the seed-42 reproduction")
    parser.add_argument("--metrics", required=True,
                        help="reported model_metrics.json to update")
    parser.add_argument("--out-importance", required=True)
    parser.add_argument("--out-metrics", required=True)
    args = parser.parse_args()

    reported = load(args.reported_importance)
    explain = load(args.model_explain)
    reproduction = load(args.reproduction_importance)
    metrics = load(args.metrics)

    reported_at = reported.get("generated_at")
    if reported_at != metrics.get("generated_at"):
        raise ValueError(
            "Reported importance/metrics timestamps differ: %s vs %s"
            % (reported_at, metrics.get("generated_at")))

    categories = explain["models"]["logistic_regression"]["preprocessing"]["categories"]
    meta, display_meta = build_feature_meta(categories)
    meta_index = {key: i for i, key in enumerate(meta)}

    lr = np.asarray(
        explain["models"]["logistic_regression"]["coefficients"], dtype=float)
    if lr.size != 2 * len(meta):
        raise ValueError("Unexpected LR coefficient count: %d" % lr.size)
    lr_coef = lr.reshape(2, len(meta))[1]  # class 1 = at-risk

    theta = np.asarray(explain["models"]["naive_bayes"]["theta"], dtype=float)
    if theta.size != 2 * len(meta):
        raise ValueError("Unexpected NB theta count: %d" % theta.size)
    theta = theta.reshape(2, len(meta))
    nb_diff = theta[1] - theta[0]  # class 1 - class 0

    payload = {}
    for model_id in ("dummy", "decision_tree", "random_forest",
                     "logistic_regression", "naive_bayes"):
        old = reported["models"][model_id]
        rep = reproduction["models"][model_id]["variants"]["without_smote"]

        if model_id == "dummy":
            with_features = []
            without_features = []
        else:
            with_features = reported_features(
                model_id, old["features"], display_meta, meta_index,
                lr_coef, nb_diff)
            without_features = rep["features"]

        with_imp = {
            "method": METHODS[model_id],
            "applicable": model_id != "dummy",
            "provenance": WITH_PROVENANCE,
            "features": with_features,
            "top5_share": top5(with_features),
            "top5_share_statement": statement(with_features, model_id),
        }
        without_imp = {
            "method": METHODS[model_id],
            "applicable": model_id != "dummy",
            "provenance": WITHOUT_PROVENANCE,
            "features": without_features,
            "top5_share": top5(without_features),
            "top5_share_statement": statement(without_features, model_id),
        }

        payload[model_id] = {
            "label": old["label"],
            "method": METHODS[model_id],
            "applicable": model_id != "dummy",
            "variant": "with_smote",
            "winning_variant": "with_smote",
            "features": with_features,
            "top5_share": with_imp["top5_share"],
            "top5_share_statement": with_imp["top5_share_statement"],
            "variants": {
                "with_smote": with_imp,
                "without_smote": without_imp,
            },
        }

    problems = validate_importance_payload(payload)
    if problems:
        raise AssertionError("importance export failed validation: %s"
                             % "; ".join(problems))

    exported_at = datetime.now(timezone.utc).isoformat()
    provenance = {
        "exported_at": exported_at,
        "source_model_export": reported_at,
        "with_smote": WITH_PROVENANCE,
        "without_smote": WITHOUT_PROVENANCE,
    }

    importance_doc = {
        "status": reported.get("status"),
        "generated_at": reported_at,
        "importance_export": provenance,
        "models": payload,
    }
    dump(args.out_importance, importance_doc)

    for model_id, entry in metrics["models"].items():
        entry["importance_method"] = METHODS[model_id]
        entry["importance_top5_share"] = payload[model_id]["top5_share"]
        entry["importance"] = {
            key: value for key, value in payload[model_id].items()
            if key != "label"
        }
    metrics["importance_export"] = provenance
    dump(args.out_metrics, metrics)

    print("Wrote", args.out_importance)
    print("Wrote", args.out_metrics)
    for model_id, entry in payload.items():
        print("%-18s features=%d top5=%.12f variants=%s"
              % (model_id, len(entry["features"]), entry["top5_share"],
                 sorted(entry["variants"])))


if __name__ == "__main__":
    main()
