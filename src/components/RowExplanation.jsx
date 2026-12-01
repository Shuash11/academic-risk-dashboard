import { useEffect, useState } from 'react'
import { explainRow } from '../lib/modelExplain.js'
import { RiskBands } from '../lib/riskBands.js'

// Fetched lazily on first row click; the bundle is cached for later rows.
let bundlePromise = null
export function getExplainBundle() {
  if (!bundlePromise) {
    bundlePromise = fetch('./data/model_explain.json')
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() })
      .catch((err) => { bundlePromise = null; throw err })
  }
  return bundlePromise
}

export function useExplainBundle() {
  const [bundle, setBundle] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let active = true
    getExplainBundle()
      .then((data) => { if (active) { setBundle(data); setLoading(false) } })
      .catch((err) => { if (active) { setError(err.message); setLoading(false) } })
    return () => { active = false }
  }, [])
  return { bundle, error, loading }
}

const fmt = (v, digits = 4) => (typeof v === 'number' && isFinite(v) ? v.toFixed(digits) : '—')
const pct = (v) => (typeof v === 'number' && isFinite(v) ? (v * 100).toFixed(2) + '%' : '—')

function ContribTable({ title, items }) {
  const top = [...items].sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)).slice(0, 6)
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? items : top
  return (
    <div className="mt-3">
      <p className="text-xs font-bold uppercase tracking-wide text-slate-600">{title}</p>
      <div className="mt-1 overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-[0.7rem]">
          <caption className="sr-only">{title} — per-feature contributions for this row</caption>
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="py-1.5 px-2 text-left font-semibold">Feature</th>
              <th className="py-1.5 px-2 text-right font-semibold">xᵢ</th>
              <th className="py-1.5 px-2 text-right font-semibold">{items[0]?.weight != null ? 'wᵢ / μᵢ' : 'μᵢ,c'}</th>
              <th className="py-1.5 px-2 text-right font-semibold">Contribution</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((c, i) => (
              <tr key={i} className="bg-white">
                <td className="py-1.5 px-2 text-slate-700 max-w-[16rem] truncate" title={c.name}>{c.name}</td>
                <td className="py-1.5 px-2 text-right tabular-nums">{fmt(c.value, 4)}</td>
                <td className="py-1.5 px-2 text-right tabular-nums">{fmt(c.weight != null ? c.weight : c.mean, 4)}</td>
                <td className="py-1.5 px-2 text-right tabular-nums font-semibold">{fmt(c.contribution, 6)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {items.length > 6 && (
        <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-1 text-[0.7rem] font-semibold text-slate-700 underline underline-offset-2 hover:text-slate-900">
          {showAll ? 'Show top 6 only' : `Show all ${items.length} features`}
        </button>
      )}
    </div>
  )
}

function PathList({ steps }) {
  return (
    <ol className="mt-1 space-y-1 text-[0.7rem] text-slate-700">
      {steps.length === 0 && <li className="text-slate-500 italic">no splits — leaf at root</li>}
      {steps.map((s, i) => (
        <li key={i} className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-50 border border-slate-200 px-2 py-1">
          <span className="font-mono tabular-nums">{fmt(s.value, 4)}</span>
          <span className="text-slate-500">{s.goTrue ? '≤' : '>'}</span>
          <span className="font-mono tabular-nums">{fmt(s.threshold, 4)}</span>
          <span className="text-slate-500 truncate max-w-[13rem]" title={s.name}>{s.name}</span>
          <span className={`ml-auto font-bold ${s.goTrue ? 'text-emerald-700' : 'text-amber-700'}`}>{s.goTrue ? 'yes' : 'no'}</span>
        </li>
      ))}
    </ol>
  )
}

function Formula({ text }) {
  return <p className="mt-2 rounded-lg bg-slate-900 text-slate-100 px-3 py-2 font-mono text-[0.68rem] leading-relaxed">{text}</p>
}

function ModelCard({ title, explanation, onnxResult }) {
  const computed = explanation.proba[1]
  const authoritative = onnxResult ? onnxResult.proba : null
  const diff = authoritative != null ? Math.abs(computed - authoritative) : null
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-bold text-slate-900">{title}</h4>
        {onnxResult && <span className="text-[0.7rem] text-slate-500">ONNX band: <strong className="text-slate-800">{onnxResult.band.name}</strong></span>}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
          <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-slate-500">Computed from parameters</p>
          <p className="mt-0.5 text-base font-extrabold tabular-nums text-slate-900">{pct(computed)}</p>
        </div>
        <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
          <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-slate-500">ONNX output (authoritative)</p>
          <p className="mt-0.5 text-base font-extrabold tabular-nums text-slate-900">{authoritative != null ? pct(authoritative) : '—'}</p>
        </div>
      </div>
      {diff != null ? (
        <p className="mt-1 text-[0.68rem] text-slate-500">difference: {diff.toExponential(2)}</p>
      ) : (
        <p className="mt-1 text-[0.68rem] text-amber-700">This model was not run — no authoritative output to compare.</p>
      )}
      {onnxResult && (
        <p className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[0.66rem] text-slate-700">
          band: {RiskBands.bandRule(onnxResult.proba)}
        </p>
      )}

      <Formula text={explanation.formula} />

      {explanation.kind === 'lr' && (
        <>
          <p className="mt-2 text-xs text-slate-700">
            z = {fmt(explanation.score, 6)} → P(at-risk) = {pct(explanation.proba[1])}
          </p>
          <ContribTable title="Feature contributions to z" items={explanation.contributions} />
        </>
      )}

      {explanation.kind === 'nb' && (
        <>
          <p className="mt-2 text-xs text-slate-700">
            joint log score: class 0 = {fmt(explanation.logScores[0], 4)} · class 1 = {fmt(explanation.logScores[1], 4)}
          </p>
          <p className="mt-1 text-[0.7rem] text-slate-500">
            log priors: [{explanation.logPrior.map((p) => fmt(p, 4)).join(', ')}] · normalized log P(class|x): [{explanation.logProba.map((p) => fmt(p, 4)).join(', ')}]
          </p>
          <ContribTable title="Class-1 log-likelihood contributions" items={explanation.perFeature[1]} />
        </>
      )}

      {explanation.kind === 'dt' && (
        <>
          <p className="mt-2 text-xs text-slate-700">
            leaf #{explanation.trees[0].leafId} → P(at-risk) = {pct(explanation.trees[0].positive)}
          </p>
          <PathList steps={explanation.trees[0].path} />
        </>
      )}

      {explanation.kind === 'rf' && (
        <>
          <p className="mt-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1.5">
            {explanation.sampled} real trees out of {explanation.totalTrees} — a sample, not the full ensemble. The ONNX probability above is the complete forest's result.
          </p>
          <p className="mt-1 text-xs text-slate-700">sample mean P(at-risk) = {pct(explanation.positive)}</p>
          <div className="mt-2 space-y-3">
            {explanation.trees.map((tree, i) => (
              <div key={tree.treeId} className="rounded-lg border border-slate-200 p-2">
                <p className="text-[0.7rem] font-bold text-slate-700">Tree {i + 1} (id {tree.treeId}) · leaf #{tree.leafId} · P(at-risk) = {pct(tree.positive)}</p>
                <p className="text-[0.65rem] text-slate-500">stored leaf weight {fmt(tree.storedWeight, 6)} × {explanation.totalTrees} trees</p>
                <PathList steps={tree.path} />
              </div>
            ))}
          </div>
        </>
      )}
    </article>
  )
}

export function RowExplanation({ row, results, models, selectedIndex }) {
  const { bundle, error, loading } = useExplainBundle()

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4" aria-live="polite">
      <h3 className="text-sm font-bold tracking-tight text-slate-900">How the models computed this row</h3>
      <p className="mt-1 text-xs text-slate-600">
        Real values from this row and the deployed model parameters — no illustrative numbers. ONNX output is authoritative; the reconstruction can differ slightly from float32 rounding.
      </p>
      {loading && <p className="mt-4 text-sm text-slate-500 italic">Loading model parameters…</p>}
      {error && <p className="mt-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">Could not load model parameters: {error}. The explanation is unavailable, but the predictions above are still valid.</p>}
      {bundle && (
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
          {models.map((m) => {
            const explanation = explainRow(row, bundle, m.id)
            return explanation ? (
              <ModelCard key={m.id} title={m.label} explanation={explanation} onnxResult={results[m.id] ? results[m.id][selectedIndex] : null} />
            ) : null
          })}
        </div>
      )}
    </div>
  )
}
