"""Metrics recomputed from confusion matrices + per-model feature importance.

Every reported metric derives from TP/TN/FP/FN at the fixed threshold (0.5),
so the JSON can be re-verified with plain arithmetic. Importance methods:
  DT/RF -> impurity-based (Gini) feature_importances_
  LR     -> signed coefficients (class 1 = at-risk) + normalized |coef|
  NB     -> signed mean difference (class 1 - class 0) + normalized |diff|
  Dummy  -> not applicable (the baseline learns no feature signal)

Importance is read from each fitted pipeline's transformed feature matrix, so
the reported names are the exact numeric/one-hot features the classifier used
and the scores are measured, never estimated or manually assigned.
"""

import numpy as np
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)

from config import CATEGORICAL_FEATURES, NUMERIC_FEATURES, THRESHOLD, sanitize


class Evaluator:
    def __init__(self, threshold=THRESHOLD):
        self.threshold = threshold

    def score_on_test(self, estimator, X_test, y_test):
        proba = estimator.predict_proba(X_test)[:, 1]
        pred = (proba >= self.threshold).astype(int)
        tn, fp, fn, tp = confusion_matrix(y_test, pred, labels=[0, 1]).ravel()
        tn, fp, fn, tp = int(tn), int(fp), int(fn), int(tp)
        total = tp + tn + fp + fn
        accuracy = (tp + tn) / total if total else 0.0
        precision = tp / (tp + fp) if (tp + fp) else 0.0
        recall = tp / (tp + fn) if (tp + fn) else 0.0
        specificity = tn / (tn + fp) if (tn + fp) else 0.0
        f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0
        roc_auc = float(roc_auc_score(y_test, proba))
        pr_auc = float(average_precision_score(y_test, proba))
        # Cross-check against sklearn helpers (must match to 4 decimals).
        assert round(accuracy, 4) == round(accuracy_score(y_test, pred), 4)
        assert round(precision, 4) == round(
            precision_score(y_test, pred, zero_division=0), 4
        )
        assert round(recall, 4) == round(recall_score(y_test, pred, zero_division=0), 4)
        assert round(f1, 4) == round(f1_score(y_test, pred, zero_division=0), 4)
        return {
            "accuracy": accuracy,
            "precision": precision,
            "recall": recall,
            "specificity": specificity,
            "f1_score": f1,
            "roc_auc": roc_auc,
            "pr_auc": pr_auc,
            "threshold": self.threshold,
            "confusion_matrix": [[tn, fp], [fn, tp]],
            "tp": tp,
            "tn": tn,
            "fp": fp,
            "fn": fn,
        }


class ImportanceExtractor:
    """Per-model importance over the fitted preprocessor's output features."""

    METHODS = {
        "decision_tree": "impurity-based (Gini) feature_importances_",
        "random_forest": "impurity-based (Gini) feature_importances_",
        "logistic_regression": "signed coefficients (class 1 = at-risk) + normalized absolute |coef|",
        "naive_bayes": "signed class-conditional mean difference (class 1 - class 0) + normalized |diff|",
        "dummy": "not applicable (baseline learns no feature signal)",
    }

    def __init__(self):
        # Sanitized column name -> original column name (for the manuscript).
        self._numeric = {sanitize(c): c for c in NUMERIC_FEATURES}
        self._categorical = {sanitize(c): c for c in CATEGORICAL_FEATURES}

    def _describe(self, transformed_name):
        """Map 'num__X' / 'cat__X_value' to display + provenance fields."""
        if "__" not in transformed_name:
            return {
                "name": transformed_name,
                "transformed_name": transformed_name,
                "source": None,
                "category": None,
                "encoding": None,
            }
        prefix, rest = transformed_name.split("__", 1)
        if prefix == "num":
            return {
                "name": rest,
                "transformed_name": transformed_name,
                "source": self._numeric.get(rest, rest),
                "category": None,
                "encoding": "numeric",
            }
        if prefix == "cat":
            matches = [
                key for key in self._categorical
                if rest == key or rest.startswith(key + "_")
            ]
            key = max(matches, key=len) if matches else None
            source = self._categorical.get(key) if key else None
            category = (rest[len(key) + 1:]
                        if key and rest.startswith(key + "_") else None)
            return {
                # Preserve the existing dashboard display convention for `name`.
                "name": rest.replace(" ", "_").replace("/", "_"),
                "transformed_name": transformed_name,
                "source": source,
                "category": category,
                "encoding": "one_hot",
            }
        return {
            "name": rest.replace(" ", "_").replace("/", "_"),
            "transformed_name": transformed_name,
            "source": None,
            "category": None,
            "encoding": None,
        }

    def extract(self, model_id, fitted_pipeline):
        if model_id == "dummy":
            return {
                "method": self.METHODS[model_id],
                "applicable": False,
                "features": [],
                "top5_share": 0.0,
            }

        preprocess = fitted_pipeline.named_steps["preprocess"]
        names = list(preprocess.get_feature_names_out())
        clf = fitted_pipeline.named_steps["clf"]

        signed = None
        if model_id in ("decision_tree", "random_forest"):
            raw = np.asarray(clf.feature_importances_, dtype=float)
        elif model_id == "logistic_regression":
            # Binary LogisticRegression: coef_ is [1, n_features], signed.
            signed = np.asarray(clf.coef_, dtype=float).ravel()
            raw = np.abs(signed)
        elif model_id == "naive_bayes":
            signed = np.asarray(clf.theta_[1] - clf.theta_[0], dtype=float)
            raw = np.abs(signed)
        else:
            raise ValueError("Unknown model: %s" % model_id)

        if len(names) != len(raw):
            raise ValueError(
                "Feature-name count (%d) != importance count (%d) for %s"
                % (len(names), len(raw), model_id)
            )

        total = float(raw.sum())
        normed = (raw / total) if total > 0 else np.zeros_like(raw)
        order = np.argsort(-normed, kind="stable")

        features = []
        for rank, idx in enumerate(order, start=1):
            feature = {"rank": rank}
            feature.update(self._describe(names[idx]))
            feature["value"] = float(raw[idx])
            feature["importance"] = float(normed[idx])
            if model_id == "logistic_regression":
                feature["coefficient"] = float(signed[idx])
                feature["abs_coefficient"] = float(raw[idx])
            elif model_id == "naive_bayes":
                feature["mean_difference"] = float(signed[idx])
                feature["abs_mean_difference"] = float(raw[idx])
            features.append(feature)

        return {
            "method": self.METHODS[model_id],
            "applicable": True,
            "features": features,
            "top5_share": float(sum(f["importance"] for f in features[:5])),
        }


def validate_importance_payload(payload):
    """Structural checks for the exported importance document (returns errors)."""
    problems = []
    required = {"rank", "name", "transformed_name", "source", "category",
                "encoding", "value", "importance"}
    variants_expected = {"without_smote", "with_smote"}

    for model_id, model in payload.items():
        applicable = model.get("applicable")
        variants = model.get("variants") or {}
        if set(variants) != variants_expected:
            problems.append("%s: expected both SMOTE variants, got %s"
                            % (model_id, sorted(variants)))
            continue

        if model_id == "dummy":
            if applicable is not False:
                problems.append("dummy: applicable must be false")
            if model.get("features"):
                problems.append("dummy: features must be empty")
            if "not applicable" not in model.get("method", "").lower():
                problems.append("dummy: method must state not applicable")
            for variant, imp in variants.items():
                if imp.get("features"):
                    problems.append("dummy/%s: features must be empty" % variant)
                if imp.get("applicable") is not False:
                    problems.append("dummy/%s: applicable must be false" % variant)
            continue

        if applicable is not True:
            problems.append("%s: applicable must be true" % model_id)
        for variant, imp in variants.items():
            feats = imp.get("features") or []
            if imp.get("applicable") is not True:
                problems.append("%s/%s: applicable must be true" % (model_id, variant))
            if not feats:
                problems.append("%s/%s: no features" % (model_id, variant))
                continue
            ranks = [f.get("rank") for f in feats]
            if ranks != list(range(1, len(feats) + 1)):
                problems.append("%s/%s: ranks are not 1..N" % (model_id, variant))
            if len({f.get("name") for f in feats}) != len(feats):
                problems.append("%s/%s: duplicate feature names" % (model_id, variant))
            missing = [f.get("name") for f in feats if not required.issubset(f)]
            if missing:
                problems.append("%s/%s: missing fields on %s"
                                % (model_id, variant, missing[:3]))
            if any(float(f.get("value", 0)) < 0 for f in feats):
                problems.append("%s/%s: negative raw importance" % (model_id, variant))
            score_sum = sum(float(f.get("importance", 0)) for f in feats)
            if abs(score_sum - 1.0) > 1e-9:
                problems.append("%s/%s: normalized importance sums to %.12f"
                                % (model_id, variant, score_sum))
            top5 = sum(float(f.get("importance", 0)) for f in feats[:5])
            if abs(float(imp.get("top5_share", -1)) - top5) > 1e-12:
                problems.append("%s/%s: top5_share inconsistent" % (model_id, variant))
            if model_id == "logistic_regression":
                for f in feats:
                    if "coefficient" not in f or "abs_coefficient" not in f:
                        problems.append("%s/%s: LR coefficient missing"
                                        % (model_id, variant))
                        break
                    if abs(abs(f["coefficient"]) - f["abs_coefficient"]) > 1e-12:
                        problems.append("%s/%s: LR |coef| mismatch"
                                        % (model_id, variant))
                        break
            if model_id == "naive_bayes":
                if any("mean_difference" not in f or "abs_mean_difference" not in f
                       for f in feats):
                    problems.append("%s/%s: NB mean difference missing"
                                    % (model_id, variant))
    return problems
