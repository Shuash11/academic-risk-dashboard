import { RiskBands } from '../lib/riskBands.js'
import { explainRow } from '../lib/modelExplain.js'
import { useExplainBundle } from './RowExplanation.jsx'

const pct = (v) => (typeof v === 'number' && isFinite(v) ? (v * 100).toFixed(2) + '%' : '—')
const f = (v, d = 4) => (typeof v === 'number' && isFinite(v) ? v.toFixed(d) : '—')

const BAND_CLASS = {
  Low: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Medium: 'bg-amber-50 text-amber-800 border-amber-200',
  High: 'bg-red-50 text-red-800 border-red-200',
}

function computation(ex) {
  if (ex.kind === 'lr') return `z = ${f(ex.score)} → sigmoid(z) = ${pct(ex.proba[1])}`
  if (ex.kind === 'nb') return `log scores [${f(ex.logScores[0], 2)}, ${f(ex.logScores[1], 2)}] → softmax`
  if (ex.kind === 'dt') return `${ex.trees[0].path.length} splits → leaf #${ex.trees[0].leafId}, P = ${pct(ex.trees[0].positive)}`
  if (ex.kind === 'rf') return `${ex.sampled} real trees [${ex.trees.map((t) => pct(t.positive)).join(', ')}] → mean ${pct(ex.positive)}`
  return ''
}

export function RowHoverCard({ row, index, results, models, idLabel, position }) {
  const { bundle, error, loading } = useExplainBundle()
  // Follow the cursor so the card appears right next to the hovered row even
  // inside an expanded, horizontally scrollable table.
  const width = Math.min(544, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 16)
  const vpW = typeof window !== 'undefined' ? window.innerWidth : 1200
  const vpH = typeof window !== 'undefined' ? window.innerHeight : 900
  const style = {
    position: 'fixed',
    left: Math.max(8, Math.min((position?.x || 0) + 14, vpW - width - 8)),
    top: Math.max(8, Math.min((position?.y || 0) + 16, vpH - 380)),
    width,
  }

  return (
    <div style={style} className="pointer-events-none z-[60] rounded-xl border border-slate-300 bg-white p-4 shadow-2xl">
      <p className="text-xs font-bold text-slate-900">
        {idLabel} · row {index + 1} · how the 4 models computed it
      </p>
      <p className="mt-0.5 text-[0.65rem] text-slate-500">
        Real values from this row and the deployed model parameters. Click the row for the full breakdown.
      </p>
      {loading && <p className="mt-3 text-xs text-slate-500 italic">Loading model parameters…</p>}
      {error && <p className="mt-3 text-xs text-red-700">Model parameters unavailable: {error}</p>}
      {bundle && (
        <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {models.map((m) => {
            const result = results[m.id] ? results[m.id][index] : null
            const ex = explainRow(row, bundle, m.id)
            return (
              <div key={m.id} className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[0.7rem] font-bold text-slate-900">{m.label}</span>
                  {result ? (
                    <span className={`rounded-full border px-1.5 py-0.5 text-[0.6rem] font-bold ${BAND_CLASS[result.band.name] || ''}`}>{result.band.name}</span>
                  ) : <span className="text-[0.6rem] text-slate-400">not run</span>}
                </div>
                {ex && <p className="mt-1 font-mono text-[0.62rem] leading-relaxed text-slate-700">{computation(ex)}</p>}
                {result && (
                  <>
                    <p className="mt-1 text-[0.62rem] text-slate-600">
                      ONNX P(at-risk) = {f(result.proba, 4)} · computed = {ex ? pct(ex.proba[1]) : '—'}
                    </p>
                    <p className="mt-0.5 rounded bg-white border border-slate-200 px-1.5 py-1 font-mono text-[0.62rem] text-slate-800">{RiskBands.bandRule(result.proba)}</p>
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}
      <p className="mt-2 text-[0.62rem] leading-relaxed text-slate-500">
        Bands are presentation cutoffs on P(at-risk) — Low ≤ 0.39, Medium 0.40–0.69, High ≥ 0.70 — not validated institutional thresholds. The label uses a separate 0.5 threshold, so a not-at-risk student can still be Medium. Random Forest shows 3 of 200 real sampled trees; ONNX is authoritative.
      </p>
    </div>
  )
}
