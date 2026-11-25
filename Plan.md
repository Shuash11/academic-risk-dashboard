# Plan — Thesis Defense Revisions (all 10 items)

**Source of requirements:** `Minutes_of_Defense.docx` (Nov 4, 2026) at workspace root; user clarifications in session.
**Repo:** `academic-risk-dashboard` (Vite + React 18 + Tailwind 3, 4 ONNX models in-browser).
**Date:** 2026-11-25.

## 1. Goal and acceptance criteria

Implement every panel revision in the defense minutes:

1. Remove the 5,000-row "range" limit so the models read the full imported dataset.
2. Sort/filter student records by academic program.
3. Audit and correct every displayed 2024–2025 result.
4. Show evaluation indicators for every prediction model.
5. Show the calculation formula for each indicator (and a worked calculation).
6. Explain/review the Naïve Bayes "1,778 Medium" classification.
7. Incorporate the business grade information (`BUSP` subject grades in `Final Grades`).
8. Use/preserve the official six-digit Student ID as the primary identifier.
9. Add High-Risk student filtering by program on the dashboard.
10. Add dataset comparison ranges/rows to the comparison view.

**Acceptance:** `npm run build` passes; each behavior observable in the UI; all model-contract/parity semantics preserved; 2024–2025 displays match `model_metrics.json`; the full dataset can be imported without truncation.

## 2. Confirmed findings (evidence)

- `src/config.js:41` `maxRows: 5000`; `src/App.jsx:47` `rowLimit` state; `src/App.jsx:145-148` truncation; `src/components/Controls.jsx:80-92` row-limit input. **This is the "range option" to remove** (user-confirmed).
- `src/components/ResultsTable.jsx`: groups by `displayId`, has ID search + pagination, **no program filter, no band filter, no sorting**. `groupSummary.worstBand` (lines 25-37) already computes worst band (High > Medium > Low) — reusable for filters.
- `public/data/model_metrics.json`: full per-model metrics (accuracy, precision, recall, specificity, f1, roc_auc, pr_auc, confusion matrix, tp/tn/fp/fn, cv mean_recall) for dummy/DT/RF/LR/NB. Test = 2024–2025: 19,445 rows, 8,613 students, 1,469 at-risk (7.55%). NB winning variant (with_smote): TP 1,192 / FN 277 / FP 9,891 / TN 8,085; recall 0.8114, precision 0.1076.
- `src/pages/ModelEvaluation.jsx`: already displays all 7 indicators per model + confusion matrices + plain-language "How to read these metrics" — **formulas are missing** (#5); `cv.mean_recall` exists in JSON but is not displayed.
- `src/lib/riskBands.js` + `src/config.js:29-36`: label = model output at threshold 0.5; bands are presentation cutoffs Low ≤0.39 / Medium 0.40–0.69 / High ≥0.70. A student can be labeled not-at-risk yet banded Medium — the likely explanation of the panel's "1,778 Medium" question (#6). `Summary.jsx` shows the Medium count (`s.dist.Medium`).
- Dataset `C:\Users\joashua\Downloads\cleaned_student_data_hya.csv` (71,036 rows): `Final Grades` holds `SUBJECT: grade` pairs; **BUSP** (business subject) appears 1,644 times (e.g. `BUSP: 1.4`). `src/lib/gradeParser.js` discards subject codes — only 3 aggregates survive → #7 gap.
- Student IDs: 15,212/15,401 distinct IDs are 6-digit; **189 are shorter** (e.g. `232`, `2138`, `21131`) — consistent with Excel stripping leading zeros. App keeps IDs as strings (`csvParser.js` returns raw strings; `featureMapper.js:134-137` `displayId`), so app-side is mostly compliant; dataset must be re-exported with IDs as text.
- `src/pages/Compare.jsx`: compares sklearn-vs-ONNX parity (1,500 rows) but shows only first 6 rows, no range/row selection → #10 gap.
- `src/pages/Performance.jsx` figures are flagged `pre-retraining` with `FigureStalenessNote`; the authoritative 2024–2025 values are in `model_metrics.json`, not the figures.

## 3. Assumptions and disclosed limitations

- "Remove range option" = remove the model row-limit (#1), per user clarification. Range controls in the Compare page (#10) are a different, explicitly requested feature and remain.
- "Business Grade" = the BUSP business-subject grade embedded in `Final Grades` (confirmed from the actual dataset); surfaced as per-subject grade detail, not as a new model input (the 11-input ONNX contract is fixed).
- "Six-digit ID" app fix = preserve exactly and warn on non-6-digit imports. **Recovering lost leading zeros requires the researchers to re-export the dataset with IDs formatted as text** — the app cannot infer them. Documented in README.
- Exact "1,778" provenance requires the panel's original run, but the label-vs-band explanation resolves the classification question in-system.
- Visual/runtime verification tooling: no browser/screenshot tool is available in this session; visual behavior will be verified by build + code inspection and the limitation disclosed.

## 4. Work packages (sequential; Lead owns all edits)

| WP | Revision(s) | Files | Outcome / check |
|----|-------------|-------|-----------------|
| 1 | #1 | `config.js`, `Controls.jsx`, `App.jsx` | No row-limit control or truncation; all rows scored |
| 2 | #2, #9 | `ResultsTable.jsx` (+ small lib helper if needed) | Program filter + sort, High-Risk filter (and combined), pagination/search intact |
| 3 | #4, #5 | `ModelEvaluation.jsx` | Formulas + worked NB calculation; CV recall shown per model |
| 4 | #3, #6 | `ModelEvaluation.jsx`, `Summary.jsx`, `README.txt` (audit note) | 2024–25 values consistent with JSON; label-vs-band explanation shown |
| 5 | #7 | `gradeParser.js`, `featureMapper.js`, `ResultsTable.jsx`, `AcademicProfile.jsx` | Per-subject grades retained; BUSP grade shown in drilldown/profile; aggregates unchanged |
| 6 | #8 | `App.jsx`, `Controls.jsx`, `README.txt` | IDs kept exact; import warning for non-6-digit IDs; dataset guidance documented |
| 7 | #10 | `Compare.jsx` | Row-range selection showing all 4 models' predictions for chosen slice |
| 8 | all | `npm run build`, Node smoke checks on pure libs with real dataset sample | Build passes; behavior verified; limitations reported |

**Increment checkpoints:** build after WP1–2, WP3–4, WP5–6, WP7; final full verification at WP8.

**Fixed boundaries:** 11-input ONNX contract, CPU/WASM-only inference, Tailwind-only styling, no new dependencies/bundlers, no test-runner artifacts (`.gitignore`), `models/` ↔ `public/models/` stay in sync (untouched).

## 5. Risks and mitigations

- Removing the 5k cap makes large imports slower (RF 56 MB, chunked inference already exists at 800 rows): chunking + progress overlay remain; no change to inference code.
- Extending GradeParser must not alter the three aggregate values (model parity): keep existing code path byte-identical; add subject extraction separately.
- Filters must not corrupt `selectedRow` (used by drilldown) or pagination: filter the grouped view, keep original indices, reset page on filter change.

## 6. Verification traceability

| User need | System behavior | Implementation | Check |
|-----------|-----------------|----------------|-------|
| #1 full dataset | all CSV rows imported/scored | WP1 | build + code inspection; import >5k rows |
| #2/#9 filters | program selection, sorting, High-Risk-only | WP2 | filter UI on grouped results; combined filters |
| #3 correct 2024–25 | displayed numbers == JSON | WP4 | compare displays to `model_metrics.json` |
| #4/#5 indicators/formulas | 7 metrics per model + formulas + worked example | WP3 | NB example arithmetic matches JSON to 4 dp |
| #6 NB Medium | label vs band explanation in UI | WP4 | Summary explanation present |
| #7 business grade | BUSP grade visible | WP5 | dataset row with BUSP shows grade |
| #8 six-digit ID | exact ID display + warning | WP6 | six-digit ID preserved; short ID warns |
| #10 comparison rows | range slice of parity rows | WP7 | select range, check row count/indices |

## 7. Delegation ledger

| Task | Specialist | Mode | Session ID | State | Scope | Deliverable |
|------|-----------|------|-----------|-------|-------|-------------|
| Map 10 revisions to codebase | Explorer | background | ses_df1ac5269ffe2JIIkdLzoPGiwv | **Failed** (timed out waiting for response headers) | read-only | none returned; investigation completed directly by Lead against source files |

No other background assignments. `npm ci` completed (audit warnings only). No release authorization given.

## 8. Progress

- [x] Repo cloned, docs read, requirements clarified (all 10 items)
- [x] Codebase + dataset investigated firsthand; ambiguities resolved
- [x] Plan written
- [x] WP1 — row-limit removal (`config.js`, `Controls.jsx`, `App.jsx`)
- [x] WP2 — program sort/filter + High-Risk filter (`ResultsTable.jsx`)
- [x] WP3 — all indicators + formulas/worked example + CV recall (`ModelEvaluation.jsx`)
- [x] WP4 — 2024–2025 audit (no discrepancies) + label-vs-band explanation (`Summary.jsx`, `README.txt`)
- [x] WP5 — BUSP/business grades retained + displayed (`gradeParser.js`, `featureMapper.js`, `ResultsTable.jsx`, `AcademicProfile.jsx`)
- [x] WP6 — six-digit ID preservation + non-six-digit import warning (`App.jsx`, `Controls.jsx`, `README.txt`)
- [x] WP7 — dataset row-range comparison (`Compare.jsx`, `App.jsx`)
- [x] WP8 — build + smoke checks run (results below)
- [x] Independent diff review — session `ses_df1387edcffeQn65JVi4C6YE9S` completed: 1 High, 1 Medium, 5 Low findings
- [x] Corrections for all 7 review findings (section 10)
- [x] Targeted re-verification of corrections — same reviewer session: all 7 resolved, no new findings
- [x] Final verification and completion report (no commit/push authorized)

## 9. Verification results (actually run)

- `npm ci` — completed; npm audit advisory notices only.
- `npm run build` (twice, after WP2 and after WP7) — **passed** both times (`✓ built in 11.38s`, `✓ built in 7.31s`); only pre-existing warnings about onnxruntime dynamic import and large chunks.
- Full-dataset parser smoke test (Node, real 71,036-row CSV): 71,036 records → 71,036 mapped rows (**no truncation**); 1,644 rows with BUSP grades; 6-digit IDs preserved (`100025`); 708 rows / 189 distinct short IDs (to be fixed in the dataset export).
- GradeParser additive check: `GE CONWOR: 2.5; BUSP: 1.4; PATH-FIT 1: 5` → aggregates `{nSubjects: 3, meanGrade: 2.9667, nFailedGrades: 1}` (unchanged semantics) and `subjects` includes `{code: 'BUSP', grade: 1.4}`.
- Metrics math check (Node vs `model_metrics.json`): recomputed accuracy/precision/recall/specificity/F1 from the winning NB confusion matrix match stored values **exactly** (e.g. recall 0.8114363512593601); test split 19,445 rows / 8,613 students / 1,469 at-risk / years [2024, 2025] matches every hardcoded display.
- Source-wide grep for 2024/2025 numbers in `src/` — all found values match the JSON; Performance figures are flagged pre-retraining.
- Grep for `maxRows|rowLimit|Row limit|truncated to` in `src/` — no matches after WP1.
- Visual/runtime verification: no browser/screenshot tool available in this session; UI behavior verified by build + source inspection only — **unverified visually** (disclosed).
- Dev server serve check: `http://127.0.0.1:5173/` → HTTP 200, root div and `src/main.jsx` entry present.

## 10. Correction round (Stage 9)

Independent reviewer found 7 issues; all were corrected:

| Severity | Finding | Correction |
|---|---|---|
| High | `StudentGroup` lost `indices` binding → `ReferenceError` expanding any student | Restored `indices` in destructuring (`ResultsTable.jsx:42`) |
| Medium | CV recall showed winning-variant value under "Without SMOTE" | Read `m.variants?.[variantView]?.cv?.mean_recall`; footnote clarifies selected variant |
| Low | "1,778 students in Medium" misstated row-level counts | Wording now says 1,778 student-semester predictions; notes repeat enrollments |
| Low | ID warning counted rows but called them distinct IDs | `Set` of distinct invalid IDs + affected row count in warning |
| Low | `AGENTS.md` still documented `maxRows:5000` / truncation | Both statements replaced with no-row-cap behavior (+ subject-grade note) |
| Low | Fractional range inputs produced fractional row indices | `step="1"`, floored and clamped start/count in `Compare.jsx` |
| Low | No-match filters rendered "Showing 1–0 of 0 students" | Conditional rendering of "Showing 0 students" |

Post-correction `npm run build` passed (`✓ built in 8.52s`); no stale cap references outside historical Plan notes. Reviewer re-verification (same session) confirmed all 7 findings RESOLVED with no new defects; `git diff --check` clean.

## 11. Completion

All 10 defense revisions implemented and verified to the available extent. No commit or push was authorized by the user. Repository visibility changed to **private** on explicit user request (2026-11-25). Note: GitHub Pages hosting for a private repository may require a paid plan — the Pages workflow remains in place but public site availability should be checked.
