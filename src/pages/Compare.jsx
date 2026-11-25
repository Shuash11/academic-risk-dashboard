import { useState } from 'react'
import parityData from '../../models/onnx_parity.json'
import { RiskBands } from '../lib/riskBands.js'
const rows = parityData?.models || {}

// Model sizes measured from public/models/*.onnx (Phase 3): DT 43,458 B,
// LR 4,387 B, NB 5,826 B, RF 59,075,606 B. Do not trust older hardcoded sizes.
const META = [
  { id: 'decision_tree', label: 'Decision Tree', size: '42 KB', type: 'Tree' },
  { id: 'random_forest', label: 'Random Forest', size: '56.3 MB', type: 'Ensemble' },
  { id: 'logistic_regression', label: 'Logistic Regression', size: '4 KB', type: 'Linear' },
  { id: 'naive_bayes', label: 'Naive Bayes', size: '6 KB', type: 'Probabilistic' },
]

// Panel revision #10: compare dataset outputs for a chosen range of rows.
// Uses the live imported dataset + run results (the parity JSON only stores
// six sample predictions), so the range can cover the whole dataset.
function DatasetRowComparison({ datasetRows, results, activeModels }) {
  const [start, setStart] = useState(1)
  const [count, setCount] = useState(10)

  const runModels = activeModels.length
    ? activeModels
    : META.filter((m) => results[m.id])
  const hasResults = datasetRows.length > 0 && runModels.some((m) => results[m.id])
  const safeStart = Math.floor(Math.min(Math.max(1, start), Math.max(1, datasetRows.length)))
  const safeCount = Math.floor(Math.min(Math.max(1, count), Math.max(1, datasetRows.length - safeStart + 1)))
  const slice = datasetRows.slice(safeStart - 1, safeStart - 1 + safeCount)
  const goFirst = () => setStart(1)
  const goMiddle = () => setStart(Math.max(1, Math.floor((datasetRows.length - safeCount) / 2) + 1))
  const goLast = () => setStart(Math.max(1, datasetRows.length - safeCount + 1))

  return (
    <section className="mt-8 rounded-2xl bg-white border border-slate-200 p-6">
      <h2 className="text-lg font-bold tracking-tight text-slate-900">Dataset row comparison</h2>
      <p className="mt-1 text-sm text-slate-600">
        Choose a range of imported rows to see every model's label, probability and band side by side. This only limits what is displayed — all rows are still scored.
      </p>

      {datasetRows.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500 italic rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center">Import a CSV on the Dashboard tab to compare dataset rows.</p>
      ) : !hasResults ? (
        <p className="mt-4 text-sm text-slate-500 italic rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center">Run predictions on the Dashboard to compare model outputs row by row.</p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <label htmlFor="range-start" className="font-semibold">Start row</label>
            <input id="range-start" type="number" min="1" step="1" max={datasetRows.length} value={start} onChange={(e) => setStart(Math.max(1, Math.floor(Number(e.target.value) || 1)))} className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-center tabular-nums" />
            <label htmlFor="range-count" className="font-semibold">Rows</label>
            <input id="range-count" type="number" min="1" step="1" max={datasetRows.length} value={count} onChange={(e) => setCount(Math.max(1, Math.floor(Number(e.target.value) || 1)))} className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-center tabular-nums" />
            <span className="text-slate-500">of {datasetRows.length.toLocaleString()} rows</span>
            <span className="mx-1 h-4 w-px bg-slate-200" />
            {[['First 10', goFirst], ['Middle', goMiddle], ['Last', goLast]].map(([label, fn]) => (
              <button key={label} onClick={fn} type="button" className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50">{label}</button>
            ))}
          </div>
          <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-900 text-white text-xs">
                <tr className="text-left">
                  <th className="py-2 px-3 font-semibold">#</th>
                  <th className="py-2 px-3 font-semibold">Student ID</th>
                  <th className="py-2 px-3 font-semibold">Program</th>
                  {runModels.map((m) => <th key={m.id} className="py-2 px-3 font-semibold">{m.label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {slice.map((row, i) => {
                  const abs = safeStart - 1 + i
                  return (
                    <tr key={abs} className="hover:bg-slate-50">
                      <td className="py-2 px-3 tabular-nums text-slate-500">{abs + 1}</td>
                      <td className="py-2 px-3 font-medium text-slate-900">{row.displayId}</td>
                      <td className="py-2 px-3 text-xs text-slate-700">{row.program || '—'}</td>
                      {runModels.map((m) => {
                        const r = results[m.id]?.[abs]
                        return (
                          <td key={m.id} className="py-2 px-3 tabular-nums">
                            {r ? <span className="whitespace-nowrap">{r.label} · {RiskBands.fmtProba(r.proba)} <span className={`inline-flex rounded-full border px-1.5 py-0.5 text-[0.65rem] font-bold ${r.band.css === 'band-high' ? 'bg-red-50 text-red-800 border-red-200' : r.band.css === 'band-medium' ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200'}`}>{r.band.name}</span></span> : <span className="text-slate-400">not run</span>}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">Showing rows {safeStart}–{safeStart + slice.length - 1}. Probabilities are local ONNX outputs; bands are presentation cutoffs, not validated risk thresholds.</p>
        </>
      )}
    </section>
  )
}

export function Compare({ rows: datasetRows = [], results = {}, activeModels = [] }) {
  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <div className="max-w-[72ch]">
        <h1 className="text-[1.7rem] sm:text-2xl font-extrabold tracking-tight text-slate-900">Model comparison</h1>
        <p className="mt-2 text-[0.95rem] leading-relaxed text-slate-600">Side-by-side evaluation from <code className="bg-slate-100 border border-slate-200 rounded px-1">onnx_parity.json</code> (sklearn vs ONNX, N=1,500, opset 14). No retraining — graph parity only.</p>
      </div>

      <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-900 text-white text-xs">
              <tr className="text-left">
                <th className="py-3 px-3 font-semibold">Model</th>
                <th className="py-3 px-3 font-semibold">Type</th>
                <th className="py-3 px-3 font-semibold text-right">Size</th>
                <th className="py-3 px-3 font-semibold text-center">Pred match</th>
                <th className="py-3 px-3 font-semibold text-right">Max |Δproba|</th>
                <th className="py-3 px-3 font-semibold text-center">≤ 1e-5</th>
                <th className="py-3 px-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {META.map((m) => {
                const p = rows[m.id] || {}
                const ok = p.pred_match
                const within = p.proba_match_tol_1e5
                const delta = p.max_abs_proba_diff
                // Formalized RF tolerance from onnx_parity.json — extract the documented
                // atol ("…; proba atol ~0.07 documented — …") shown under the strict-1e-5 fail pill.
                const rfTol = p.proba_tolerance_documented ? (p.proba_tolerance_documented.match(/atol ~(0\.\d+)/) || [])[1] : null
                return (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3 font-semibold text-slate-900">{m.label}</td>
                    <td className="py-3 px-3 text-slate-600">{m.type}</td>
                    <td className="py-3 px-3 text-right tabular-nums font-mono text-xs">{m.size}</td>
                    <td className="py-3 px-3 text-center">{ok ? <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">✓ exact</span> : <span className="text-amber-700">mismatch</span>}</td>
                    <td className="py-3 px-3 text-right tabular-nums font-mono text-xs">{delta != null ? delta.toExponential(2) : '—'}</td>
                    <td className="py-3 px-3 text-center">
                      {within ? (
                        <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">pass</span>
                      ) : (
                        <span className="inline-flex flex-col items-center gap-0.5">
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs">fail</span>
                          {rfTol && <span className="text-[0.6rem] text-amber-700">atol ~{rfTol} documented</span>}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3"><span className="inline-flex px-2.5 py-1 rounded-full bg-slate-900 text-white text-xs font-semibold">{p.status || 'converted'}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-600">
          <p>
            Tolerance: <code className="bg-white border border-slate-200 rounded px-1">proba_atol 1e-5</code> · <code>pred exact</code> · All 4 models <span className="font-semibold text-emerald-700">converted</span> on opset 14 — and all 4 match labels exactly on every checked row. Graph compat: numerics → <code>NaN</code> (median-imputed in-graph); categoricals → <code>""</code> (most-frequent fill in-graph) — re-declared for ONNX only.
          </p>
          <p className="mt-1.5">
            RandomForest proba diff can exceed 1e-5 (observed ~6e-2): expected float32-vs-float64 TreeEnsemble threshold flips at borderline splits (trees are discontinuous; scaler rounding can flip a branch while the majority vote — hence the label — is unchanged).
          </p>
        </div>
      </div>

      <DatasetRowComparison datasetRows={datasetRows} results={results} activeModels={activeModels} />

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white border border-slate-200 p-6">
          <h3 className="font-bold text-slate-900">When to choose what</h3>
          <ul className="mt-3 space-y-2.5 text-sm text-slate-700">
            <li className="flex gap-2"><span className="mt-1 w-1.5 h-1.5 rounded-full bg-slate-900 shrink-0" /><span><span className="font-semibold">Fast / offline:</span> Decision Tree, Naive Bayes — sub-second load, tiny payload.</span></li>
            <li className="flex gap-2"><span className="mt-1 w-1.5 h-1.5 rounded-full bg-brand-primary shrink-0" /><span><span className="font-semibold">Robust screening:</span> Random Forest — ensemble vote, labels match ONNX exactly (probabilities within ~6e-2), 56.3 MB fetch.</span></li>
            <li className="flex gap-2"><span className="mt-1 w-1.5 h-1.5 rounded-full bg-indigo-600 shrink-0" /><span><span className="font-semibold">Calibrated scores:</span> Logistic Regression — near-perfect ONNX parity (Δ 9.35e-08).</span></li>
          </ul>
        </div>
        <div className="rounded-2xl bg-slate-900 text-white p-6">
          <h3 className="font-bold">How to evaluate in the app</h3>
          <ol className="mt-3 list-decimal ml-5 space-y-1.5 text-sm text-slate-300">
            <li>Go to <span className="font-semibold text-white">Dashboard</span> → <span className="font-mono bg-white/10 rounded px-1">Compare all</span> or one model.</li>
            <li>Import a CSV on the Dashboard first.</li>
            <li><span className="font-semibold text-white">Run predictions</span> → see <span className="font-mono bg-white/10 rounded px-1">Summary</span> bands + per-row drilldown.</li>
            <li>Check <span className="font-mono bg-white/10 rounded px-1">Charts</span> for band / histogram side-by-side.</li>
          </ol>
          <p className="mt-3 text-xs text-slate-400">Tip: Random Forest is the reference for charts when Compare all is selected.</p>
        </div>
      </div>

      <div className="mt-6 rounded-2xl bg-white border border-slate-200 p-6">
        <h3 className="font-bold text-slate-900">Parity detail (sample predictions of the 1,500-row reference)</h3>
        <p className="text-sm text-slate-600">Sklearn predictions (reference) vs ONNX predictions on the same rows — the first 6 of the 1,500 checked rows.</p>
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-xs">
            <thead className="bg-slate-50">
              <tr className="text-left text-slate-600">
                <th className="py-2 px-3">Model</th>
                <th className="py-2 px-3">sklearn_pred</th>
                <th className="py-2 px-3">onnx_pred</th>
                <th className="py-2 px-3 text-right">max |Δ|</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {META.map((m) => {
                const p = rows[m.id]
                if (!p) return null
                return (
                  <tr key={m.id}>
                    <td className="py-2 px-3 font-medium">{m.label}</td>
                    <td className="py-2 px-3 font-mono">[{p.sklearn_pred?.join(', ')}]</td>
                    <td className="py-2 px-3 font-mono">[{p.onnx_pred?.join(', ')}]</td>
                    <td className="py-2 px-3 text-right font-mono">{p.max_abs_proba_diff?.toExponential(2)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
