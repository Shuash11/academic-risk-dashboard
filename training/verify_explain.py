"""Parity check: reconstructed per-row math vs actual ONNX outputs.

Reads one real CSV row, rebuilds the 44-feature transformed vector using the
extracted ONNX preprocessing parameters, recomputes LR / NB / DT probabilities
in plain Python, and compares them with onnxruntime outputs. RF sampled trees
are reported separately (they cannot equal the full ensemble).

Run: python training/verify_explain.py
"""

import csv
import json
import math
import os
import re

import numpy as np
import onnxruntime as ort

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSV_PATH = os.path.join(os.path.expanduser("~"), "Downloads", "cleaned_student_data_hya.csv")
BUNDLE = os.path.join(ROOT, "public", "data", "model_explain.json")
GRADE_RE = re.compile(r":\s*([0-9]+(?:\.[0-9]+)?)\s*$")


def grade_aggregates(text):
    vals = []
    for seg in str(text).split(";"):
        m = GRADE_RE.search(seg.strip())
        if m:
            vals.append(float(m.group(1)))
    if not vals:
        return float("nan"), float("nan"), float("nan")
    return len(vals), sum(vals) / len(vals), sum(1 for v in vals if v == 5.0)


def read_row():
    with open(CSV_PATH, newline="", encoding="utf-8-sig") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            n, mean, failed = grade_aggregates(row["Final Grades"])
            vals = [row["GWA"], row["Number of Failed Courses"], row["Number of Dropped Courses"],
                    row["Total Units Taken"], row["Year Level"], n, mean, failed]
            if all(v == v for v in vals):
                return row, vals
    raise RuntimeError("no complete row found")


def transform(raw_numeric, row, prep):
    vec = []
    for i, v in enumerate(raw_numeric):
        vec.append((float(v) - prep["numericOffset"][i]) * prep["numericScale"][i])
    trace = []
    for i, key in enumerate(["program", "enroll", "standing"]):
        col = ["Course/Program Enrolled", "Enrollment History", "Previous Academic Standing"][i]
        value = str(row[col]).strip() or prep["fillStrings"][i]
        cats = prep["categories"][i]
        one_hot = [0.0] * len(cats)
        idx = cats.index(value) if value in cats else -1
        if idx >= 0:
            one_hot[idx] = 1.0
        trace.append({"column": col, "value": value, "index": idx})
        vec.extend(one_hot)
    return vec, trace


def softmax(logits):
    m = max(logits)
    exps = [math.exp(v - m) for v in logits]
    s = sum(exps)
    return [v / s for v in exps]


def traverse(tree, vec):
    node_by_id = {n["id"]: n for n in tree["nodes"]}
    node = node_by_id[tree["root"]]
    path = []
    while node["mode"] != "LEAF":
        go_true = vec[node["f"]] <= node["v"]
        path.append((node["f"], node["v"], go_true))
        node = node_by_id[node["t"] if go_true else node["n"]]
    weights = {c["class"]: c["w"] for c in tree["classes"] if c["node"] == node["id"]}
    return path, weights


def export_fixture(path, n=5):
    """Write real rows + ONNX outputs for the JS parity check."""
    import onnx
    from export_explain import attr

    rows = []
    with open(CSV_PATH, newline="", encoding="utf-8-sig") as fh:
        for record in csv.DictReader(fh):
            nvals, mean, failed = grade_aggregates(record["Final Grades"])
            raw = [record["GWA"], record["Number of Failed Courses"], record["Number of Dropped Courses"],
                   record["Total Units Taken"], record["Year Level"], nvals, mean, failed]
            if not all(v == v for v in raw):
                continue
            rows.append((record, raw))
            if len(rows) >= n:
                break
    # Add real rows with the ONNX `zeros:[1]` categories the reviewer flagged.
    covered = set()
    with open(CSV_PATH, newline="", encoding="utf-8-sig") as fh:
        for record in csv.DictReader(fh):
            tags = []
            for key, wanted in [("Course/Program Enrolled", "AB ENGLISH"),
                                ("Course/Program Enrolled", "BSBA-FM"),
                                ("Enrollment History", "Enrollment #10"),
                                ("Previous Academic Standing", "New/No Previous Record")]:
                if record[key] == wanted:
                    tags.append(wanted)
            new_tags = [t for t in tags if t not in covered]
            if not new_tags:
                continue
            nvals, mean, failed = grade_aggregates(record["Final Grades"])
            raw = [record["GWA"], record["Number of Failed Courses"], record["Number of Dropped Courses"],
                   record["Total Units Taken"], record["Year Level"], nvals, mean, failed]
            if not all(v == v for v in raw):
                continue
            rows.append((record, raw))
            covered.update(new_tags)
            if all(t in covered for t in ["BSBA-FM", "AB ENGLISH", "Enrollment #10", "New/No Previous Record"]):
                break

    fixture = []
    for record, raw in rows:
        feeds = {}
        for name, value in zip(["GWA", "Number_of_Failed_Courses", "Number_of_Dropped_Courses",
                                "Total_Units_Taken", "Year_Level", "n_subjects_t", "mean_grade_t",
                                "n_failed_grades_t"], raw):
            feeds[name] = np.array([[np.float32(value)]], dtype=np.float32)
        for name, key in [("Course_Program_Enrolled", "Course/Program Enrolled"),
                          ("Enrollment_History", "Enrollment History"),
                          ("Previous_Academic_Standing", "Previous Academic Standing")]:
            feeds[name] = np.array([[str(record[key])]], dtype=object)
        outputs = {}
        for model_id in ["logistic_regression", "naive_bayes", "decision_tree", "random_forest"]:
            sess = ort.InferenceSession(os.path.join(ROOT, "models", model_id + ".onnx"),
                                        providers=["CPUExecutionProvider"])
            label, proba = sess.run(None, feeds)
            outputs[model_id] = {
                "label": int(np.asarray(label).ravel()[0]),
                "proba": [float(v) for v in np.asarray(proba).ravel()],
            }
        fixture.append({
            "row": {
                "displayId": record["Student ID"],
                "gwa": float(raw[0]), "failed": float(raw[1]), "dropped": float(raw[2]),
                "units": float(raw[3]), "year": float(raw[4]),
                "nSubjects": float(raw[5]), "meanGrade": float(raw[6]), "nFailedGrades": float(raw[7]),
                "program": record["Course/Program Enrolled"],
                "enrollHist": record["Enrollment History"],
                "prevStanding": record["Previous Academic Standing"],
            },
            "onnx": outputs,
        })
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(fixture, fh, indent=2)
    print("fixture written:", path, "rows:", len(fixture))


def main():
    import sys
    if "--fixture" in sys.argv:
        export_fixture(sys.argv[sys.argv.index("--fixture") + 1])
        return
    with open(BUNDLE, encoding="utf-8") as fh:
        bundle = json.load(fh)
    row, raw = read_row()
    feeds = {}
    names = ["GWA", "Number_of_Failed_Courses", "Number_of_Dropped_Courses",
             "Total_Units_Taken", "Year_Level", "n_subjects_t", "mean_grade_t", "n_failed_grades_t"]
    for name, value in zip(names, raw):
        feeds[name] = np.array([[np.float32(value)]], dtype=np.float32)
    for name, key in [("Course_Program_Enrolled", "Course/Program Enrolled"),
                      ("Enrollment_History", "Enrollment History"),
                      ("Previous_Academic_Standing", "Previous Academic Standing")]:
        feeds[name] = np.array([[str(row[key])]], dtype=object)

    print("row:", {k: row[k] for k in ["Student ID", "GWA", "Course/Program Enrolled"]}, "raw numeric:", raw)
    for model_id in ["logistic_regression", "naive_bayes", "decision_tree", "random_forest"]:
        entry = bundle["models"][model_id]
        vec, trace = transform(raw, row, entry["preprocessing"])
        sess = ort.InferenceSession(os.path.join(ROOT, "models", model_id + ".onnx"), providers=["CPUExecutionProvider"])
        label, proba = sess.run(None, feeds)
        onnx_p = [float(v) for v in np.asarray(proba).ravel()]
        print("\n", model_id, "ONNX label=", int(np.asarray(label).ravel()[0]), "p=", [round(v, 6) for v in onnx_p])

        if model_id == "logistic_regression":
            coef, intercept = entry["coefficients"], entry["intercepts"]
            d = len(vec)
            z1 = intercept[1] + sum(coef[d + j] * vec[j] for j in range(d))
            p1 = 1.0 / (1.0 + math.exp(-z1))
            mine = [1.0 - p1, p1]
            print("  reconstructed p=%s max diff=%.6g" % ([round(v, 6) for v in mine],
                  max(abs(a - b) for a, b in zip(mine, onnx_p))))
        elif model_id == "naive_bayes":
            theta, sigma = entry["theta"], entry["sigma"]
            logits = []
            for c in (0, 1):
                ll = 0.0
                for j in range(len(vec)):
                    s = sigma[c * len(vec) + j]
                    d = vec[j] - theta[c * len(vec) + j]
                    if s <= 0:  # zero-variance one-hot: exact match = 0 contribution
                        ll += 0.0 if abs(d) < 1e-6 else -1e9
                    else:
                        ll += -0.5 * ((d * d) / s + math.log(2 * math.pi * s))
                logits.append(entry["jointi"][c] + ll)
            mine = softmax(logits)
            print("  reconstructed p=", [round(v, 6) for v in mine], "max diff=", max(abs(a - b) for a, b in zip(mine, onnx_p)))
        elif model_id in ("decision_tree", "random_forest"):
            trees = entry["trees"]
            p1_total = 0.0
            for tree in trees:
                path, weights = traverse(tree, vec)
                w1 = next(iter(weights.values()), 0.0)  # binary trees store the positive-class weight
                p1_total += w1 / len(trees)
                if model_id == "decision_tree":
                    print("  path=", [(vec[f] <= v, f, round(vec[f], 4), round(v, 4)) for f, v, _ in path][:12])
                    print("  leaf positive-class weight=", w1)
            mine = [1.0 - p1_total, p1_total]
            print("  reconstructed p=", [round(v, 6) for v in mine],
                  "max diff=", max(abs(mine[c] - onnx_p[c]) for c in (0, 1)), "(sample trees vs full ensemble)")


if __name__ == "__main__":
    main()
