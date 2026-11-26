"""Export per-model explanation parameters from the deployed ONNX graphs.

Feature B (per-row computation explanation). No retraining and no ONNX
contract change: every number below is read directly from models/*.onnx,
so the browser can reconstruct a row's computation with real parameters.

Run:  python training/export_explain.py
Out:  public/data/model_explain.json
"""

import json
import os
from datetime import datetime, timezone

import numpy as np
import onnx
from onnx import AttributeProto, TensorProto

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
MODEL_DIR = os.path.join(ROOT, "models")
MODEL_FILES = {
    "decision_tree": "decision_tree.onnx",
    "random_forest": "random_forest.onnx",
    "logistic_regression": "logistic_regression.onnx",
    "naive_bayes": "naive_bayes.onnx",
}
OUT_PATH = os.path.join(ROOT, "public", "data", "model_explain.json")
RF_SAMPLED_TREES = [0, 1, 2]


def attr(node, name):
    for a in node.attribute:
        if a.name != name:
            continue
        if a.type == AttributeProto.FLOATS:
            return [float(v) for v in a.floats]
        if a.type == AttributeProto.INTS:
            return [int(v) for v in a.ints]
        if a.type == AttributeProto.STRINGS:
            return [v.decode("utf-8") for v in a.strings]
        if a.type == AttributeProto.INT:
            return int(a.i)
        if a.type == AttributeProto.FLOAT:
            return float(a.f)
        if a.type == AttributeProto.STRING:
            return a.s.decode("utf-8")
    return None


def ops(graph, op_type):
    return [n for n in graph.node if n.op_type == op_type]


def tensor(graph, name):
    for init in graph.initializer:
        if init.name != name:
            continue
        if init.raw_data:
            dtype = {
                TensorProto.FLOAT: np.float32,
                TensorProto.INT64: np.int64,
                TensorProto.INT32: np.int32,
            }[init.data_type]
            return np.frombuffer(init.raw_data, dtype=dtype).reshape(init.dims)
        if init.float_data:
            return np.array(init.float_data, dtype=np.float32).reshape(init.dims)
        if init.int64_data:
            return np.array(init.int64_data, dtype=np.int64).reshape(init.dims)
        raise ValueError("empty initializer: " + name)
    raise KeyError(name)


def rounded(values, digits=None):
    # Keep full float32 precision: rounding to 8 decimals turns tiny Gaussian
    # variances (~1e-9) into zero and corrupts the NB log-normalization.
    if digits is None:
        return [float(v) for v in np.asarray(values).ravel()]
    return [round(float(v), digits) for v in np.asarray(values).ravel()]


def preprocessing(graph):
    imputer = ops(graph, "Imputer")[0]
    scaler = ops(graph, "Scaler")[0]
    categories = [attr(n, "cats_strings") for n in ops(graph, "OneHotEncoder")]
    # The three LabelEncoder nodes with values_strings encode the most-frequent
    # fill for missing categoricals (one per categorical column).
    fills = []
    for n in ops(graph, "LabelEncoder"):
        values = attr(n, "values_strings")
        if values:
            fills.append(values[0])
    fill_for = [next((f for f in fills if f in cats), cats[0]) for cats in categories]
    return {
        "numericImpute": rounded(attr(imputer, "imputed_value_floats")),
        "numericOffset": rounded(attr(scaler, "offset")),
        "numericScale": rounded(attr(scaler, "scale")),
        "categories": categories,
        "fillStrings": fill_for,
        # ONNX OneHotEncoder `zeros` is [1] in these graphs, but a direct probe
        # of the graph's `transformed_column` shows category index 1 is still
        # encoded as a normal one-hot bit. Kept for documentation only — do NOT
        # treat these indices as dropped categories.
        "zeroIndices": [
            ([int(v) for v in z] if isinstance(z, (list, tuple)) else ([int(z)] if z else []))
            for z in (attr(n, "zeros") for n in ops(graph, "OneHotEncoder"))
        ],
    }


def tree_bundle(graph, tree_ids=None):
    node = ops(graph, "TreeEnsembleClassifier")[0]
    get = lambda key: attr(node, key)
    keys = {
        "tree": get("nodes_treeids"),
        "id": get("nodes_nodeids"),
        "feature": get("nodes_featureids"),
        "mode": get("nodes_modes"),
        "value": get("nodes_values"),
        "true": get("nodes_truenodeids"),
        "false": get("nodes_falsenodeids"),
    }
    c_tree, c_node = get("class_treeids"), get("class_nodeids")
    c_id, c_weight = get("class_ids"), get("class_weights")
    selected = tree_ids if tree_ids is not None else sorted(set(keys["tree"]))
    trees = []
    for tid in selected:
        idx = [i for i, t in enumerate(keys["tree"]) if t == tid]
        nodes = []
        for i in idx:
            entry = {"id": keys["id"][i], "mode": keys["mode"][i]}
            if keys["mode"][i] != "LEAF":
                entry.update({
                    "f": keys["feature"][i],
                    "v": float(keys["value"][i]),
                    "t": keys["true"][i],
                    "n": keys["false"][i],
                })
            nodes.append(entry)
        classes = [
            {"node": c_node[j], "class": c_id[j], "w": float(c_weight[j])}
            for j in range(len(c_tree)) if c_tree[j] == tid
        ]
        trees.append({
            "treeId": tid,
            "root": min(keys["id"][i] for i in idx),
            "nodes": nodes,
            "classes": classes,
        })
    return trees


def main():
    payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "source": "parameters extracted from models/*.onnx (no retraining, no contract change)",
        "note": "Reconstructed math is display-only; ONNX output is authoritative. Random Forest shows a "
                "sample of real trees, not the full ensemble.",
        "rawFeatureNames": [
            "GWA", "Number of Failed Courses", "Number of Dropped Courses", "Total Units Taken",
            "Year Level", "n_subjects_t", "mean_grade_t", "n_failed_grades_t",
            "Course/Program Enrolled", "Enrollment History", "Previous Academic Standing",
        ],
        "models": {},
    }

    for model_id, filename in MODEL_FILES.items():
        graph = onnx.load(os.path.join(MODEL_DIR, filename)).graph
        entry = {"preprocessing": preprocessing(graph)}
        if model_id == "logistic_regression":
            node = ops(graph, "LinearClassifier")[0]
            entry["coefficients"] = rounded(attr(node, "coefficients"))
            entry["intercepts"] = rounded(attr(node, "intercepts"))
            entry["classes"] = attr(node, "classlabels_ints")
        elif model_id == "naive_bayes":
            entry["theta"] = rounded(tensor(graph, "theta"))
            entry["sigma"] = rounded(tensor(graph, "sigma"))
            entry["jointi"] = rounded(tensor(graph, "jointi"))
            entry["sigmaSumLog"] = rounded(tensor(graph, "sigma_sum_log"))
        elif model_id == "decision_tree":
            entry["trees"] = tree_bundle(graph)
        elif model_id == "random_forest":
            node = ops(graph, "TreeEnsembleClassifier")[0]
            all_ids = sorted(set(attr(node, "nodes_treeids")))
            entry["totalTrees"] = len(all_ids)
            entry["sampledTreeIds"] = RF_SAMPLED_TREES
            entry["trees"] = tree_bundle(graph, RF_SAMPLED_TREES)
        payload["models"][model_id] = entry

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=2)

    print("wrote", OUT_PATH)
    for model_id, entry in payload["models"].items():
        extra = ""
        if "trees" in entry:
            extra = " trees=%d nodes=%d" % (len(entry["trees"]), sum(len(t["nodes"]) for t in entry["trees"]))
        if "coefficients" in entry:
            extra = " coefficients=%d" % len(entry["coefficients"])
        if "theta" in entry:
            extra = " theta=%d" % len(entry["theta"])
        print("  %-20s%s" % (model_id, extra))


if __name__ == "__main__":
    main()
