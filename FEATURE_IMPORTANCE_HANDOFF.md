# Feature Importance Export — Dev & Agent Handoff

**Last updated:** 2026-12-06
**Status:** Option A export built. Reported model metrics and ONNX artifacts preserved.
**Audience:** model developer and future agents

---

## 1. TL;DR

The panel asked for the complete ranked feature importance (names, scores,
ranks, model + SMOTE variant, method, LR coefficients, Dummy N/A) from the
actual fitted models. The export now contains all of it for **both** variants.

- **With-SMOTE** importances come from the **reported 2026-12-04 fitted models**
  (`feature_importance.json` + `model_explain.json` extracted from their ONNX).
- **Without-SMOTE** importances come from a **seed-42 reproduction run** whose
  confusion matrices are identical to the reported without-SMOTE metrics.
- The reported metrics, ONNX models, and parity files are **unchanged**.
- The manuscript still needs its placeholder tables/text replaced.

Do not hand-edit the generated JSON. Do not overwrite the reported ONNX/models
unless the team decides to adopt a new run (see §4).

---

## 2. What the panel asked

1. Complete ranked feature names.
2. Individual importance scores.
3. Rank/order (highest to lowest).
4. Model name and variant (with SMOTE and without SMOTE).
5. Importance method per model.
6. Transformed names after preprocessing, including one-hot categories.
7. Logistic Regression coefficient values + absolute importance.
8. Dummy Classifier: feature importance not applicable.
9. Values from actual fitted models, not estimated or manually assigned.

---

## 3. Current export

Files:

- `public/data/feature_importance.json`
- the per-model `importance` block in `public/data/model_metrics.json`

Each model block keeps the legacy top-level view (`features`, `top5_share`,
`top5_share_statement`, `method`, `label`, `variant`) and adds:

```json
"variants": {
  "with_smote":    { "method": "...", "applicable": true,
                     "provenance": "...", "features": [ ... ], "top5_share": 0.0 },
  "without_smote": { "method": "...", "applicable": true,
                     "provenance": "...", "features": [ ... ], "top5_share": 0.0 }
}
```

Each feature entry:

```json
{
  "rank": 1,
  "name": "mean_grade_t",
  "transformed_name": "num__mean_grade_t",
  "source": "mean_grade_t",
  "category": null,
  "encoding": "numeric",
  "value": 0.19736623125209582,
  "importance": 0.19736623125209582
}
```

- `value` = raw score (Gini, `|coef|`, or `|mean difference|`).
- `importance` = normalized share, sums to 1.0 per model × variant.
- LR adds `coefficient` (signed, class 1 = at-risk) and `abs_coefficient`.
- NB adds `mean_difference` (class 1 − class 0) and `abs_mean_difference`.
- Dummy: `applicable: false`, empty features, method states not applicable.

Reported with-SMOTE top-5 shares (unchanged from the manuscript):

| Model | `top5_share` |
|---|---|
| Decision Tree | `0.7876847266631882` |
| Random Forest | `0.6149220973650402` |
| Logistic Regression | `0.37139279536474196` |
| Naive Bayes | `0.7246737278789327` |
| Dummy | `0.0` |

Reproduction without-SMOTE top-5 shares:

| Model | `top5_share` |
|---|---|
| Decision Tree | `0.768561134404605` |
| Random Forest | `0.737851793434437` |
| Logistic Regression | `0.366387242006920` |
| Naive Bayes | `0.730841900435524` |
| Dummy | `0.0` |

Both files contain an `importance_export` provenance block:

```json
{
  "exported_at": "2026-12-06T13:37:09+00:00",
  "source_model_export": "2026-12-04T17:39:27.998535+00:00",
  "with_smote": "reported fitted model (2026-12-04 export)",
  "without_smote": "seed-42 reproduction run; confusion matrix identical to the reported without-SMOTE metrics"
}
```

### Dashboard UI

`src/pages/FeatureImportance.jsx` now exposes the revision directly:

- **Variant toggle** — with SMOTE / without SMOTE.
- **Complete ranked table** — all 45 features, with rank, display name,
  transformed name, source/category, raw score, normalized importance, and
  the LR coefficient or NB mean difference.
- **CSV download** — current model × variant, including provenance.
- Variant-aware bar chart, cross-model consensus, and side-by-side cards.
- Dummy shows "Feature importance is not applicable."

No inference, ONNX, or data changes. `npm run build` passes. Visual/browser
verification was not available in this environment; the page was verified by
build + source inspection.

---

## 4. Why this is a reconstruction, not a single-run export

A full `training/main.py` rerun on this machine was executed and verified. It
reproduced the dataset counts and CV scores exactly, but the final fitted
models drifted slightly from the reported artifacts:

| Model | Reported | This-machine rerun |
|---|---|---|
| Random Forest | recall 52.55%, CM 772/697 | recall 52.89%, CM 777/692 |
| Logistic Regression | recall 70.86%, CM 1041/428 | recall 70.66%, CM 1038/431 |
| Naive Bayes | FP 8,485 | FP 8,486 |
| Decision Tree | recall 74.95% | same labels/CM; AUC −2e-5 |
| Dummy | unchanged | unchanged |

The documented environment difference is Python 3.12.4 (reported run) vs
3.12.0 (this machine); all library versions, the data hash, the seed, and the
CV fold recalls match. This is environment-level floating-point drift, not a
data or code bug.

Because the revision is about feature importance, not model results, the
reported metrics and ONNX artifacts were restored. The reconstruction keeps the
manuscript's numbers intact:

- **With-SMOTE**: exact reported-model importances. LR/NB raw parameters come
  from the reported ONNX and match the reported importances to ~1e-9.
- **Without-SMOTE**: the original fitted pipelines were never persisted, so the
  seed-42 reproduction is used. Its confusion matrices are identical to the
  reported without-SMOTE metrics; AUC/PR-AUC differ at ~1e-4.

If the team later prefers a single-run export, adopt the reproduction (or a new
run) and update the manuscript's metrics/tables. That is Option B; it is not
what the current artifacts use.

---

## 5. Data and environment

- Training CSV used for the verification run:
  `D:\Downloads\cleaned_student_data_hya (1).csv`
  - SHA256 `bc46f4d0b057ec27d403edef8487bc34b59032212c407abb9b542d74e681f000`
  - 71,036 rows × 12 columns
  - 882 Grade 11/12 rows (411 + 471); 70,154 college rows; 15,165 college students
- The separate `academic-risk-study` repo contains the source code and reports
  but **not** the raw CSV; it references the same hash. Do not assume the file
  is inside that repo.
- Python 3.12 stack: pandas 3.0.5, numpy 2.4.6, scikit-learn 1.9.0,
  imbalanced-learn 0.14.2, skl2onnx 1.20.0, onnx 1.22.0, onnxruntime 1.29.0.
- `onnxruntime` was installed for the verification run.

---

## 6. How the current export was built

The reconstruction script is `training/build_importance_export.py`. It:

1. Loads the reported `feature_importance.json` (winning variant) and
   `model_metrics.json` (reported metrics).
2. Loads `model_explain.json` (LR coefficients, NB theta, one-hot categories
   extracted from the reported ONNX).
3. Loads the reproduction `feature_importance.json` for `without_smote`.
4. Rebuilds the with-SMOTE features with ranks/provenance/raw values.
5. Embeds the full block in both output files and validates the schema.

Command used (from `training/`):

```powershell
py -3.12 build_importance_export.py `
  --reported-importance ..\public\data\feature_importance.json `
  --model-explain ..\public\data\model_explain.json `
  --reproduction-importance "C:\Users\User\AppData\Local\Temp\importance-run2-20261206-212522\feature_importance.json" `
  --metrics ..\public\data\model_metrics.json `
  --out-importance ..\public\data\feature_importance.json `
  --out-metrics ..\public\data\model_metrics.json
```

The reproduction path is ephemeral. A future rebuild needs a fresh
`feature_importance.json` from a seed-42 run, or a decision to adopt a new run
(Option B).

---

## 7. Verification results

- Reported metrics/best_params/CV: **unchanged** (deep-compared to the backup).
- With-SMOTE features: **exact match** to the reported importances (names and
  values), 45 per model.
- Without-SMOTE features: **exact match** to the reproduction run, 45 per model.
- Schema validator: **pass** (ranks 1..N, sums to 1, both variants, LR
  coefficients, NB mean differences, Dummy N/A, unique names).
- `npm run build`: **pass**.
- ONNX parity: unchanged (reported artifacts restored; DT/LR/NB labels match,
  RF known ~0.06 float32 divergence).
- `model_explain.json` remains consistent with the restored reported ONNX
  (LR/NB values match the reported importances to ~1e-9).

---

## 8. Rules for the dev and future agents

1. **Do not overwrite** `model_metrics.json`, `feature_importance.json`,
   `models/*.onnx`, or `public/models/*` unless the team explicitly adopts a
   new run.
2. **Never hand-edit** the generated JSON. Use `build_importance_export.py` for
   the reported-model reconstruction or `main.py` for a full run.
3. **Keep the provenance fields.** The without-SMOTE values are a reproduction;
   do not present them as the exact reported fitted model.
4. Keep the legacy top-level keys (`features`, `top5_share`,
   `top5_share_statement`, `method`, `label`, `variant`); the dashboard reads
   them.
5. Keep `name` (display) and `transformed_name` (exact sklearn) distinct.
6. Do not change the 11-input ONNX contract, inference, bands, CSV import, or
   dependencies. No WebGL. No new bundler/test framework.
7. No commit or push without explicit user approval.
8. If a full rerun is adopted, regenerate `model_explain.json` too and update
   every manuscript metric/table that changes.

---

## 9. Manuscript follow-ups (Option A)

The manuscript still contains placeholders/contradictions:

- Methods → Model Interpretation (extracted lines 216–218): remove the
  "full ranked lists not available" caveat; describe both variants and the LR
  signed coefficients.
- Results → Table 16: replace the status table with the actual ranked results
  (or remove it).
- Figure 8: replace the placeholder with a real feature-importance figure, or
  remove the figure reference.
- Discussion RQ2 (lines 417–420): remove the contradictory "no predictor
  identified" sentence; use the actual top features/scores.
- Chapter 5 summary (lines 450, 458): reconcile the "not carried forward" and
  "Mean Final Grade and GWA ranked highest" statements.
- Appendix D, Table 19: replace the status rows with the actual top-15 RF/DT
  table; put the full 45-feature lists in the supplementary CSV.
- State the provenance: with-SMOTE from the reported fitted models;
  without-SMOTE from a seed-42 reproduction with identical confusion matrices.
- Keep the non-causality caveat; do not describe importance as causal.

---

## 10. References

- Reconstruction: `training/build_importance_export.py`.
- Normal pipeline extraction: `training/evaluator.py:70` (`ImportanceExtractor`),
  `:130` (`extract`), `:188` (`validate_importance_payload`).
- Pipeline assembly: `training/main.py:168` (both variants), `:200` (metrics
  embed), `:225` (validation).
- Dataset path: `training/config.py:10`.
- Documentation: `README.txt:177`; dashboard copy: `src/pages/Training.jsx:325`.
- Previous retrain context: `Plan.md` (Feature C.2).
