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

function TopTerms({ items, mode }) {
  const top = [...items].sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)).slice(0, 3)
  return (
    <div className="mt-1 space-y-0.5">
      {top.map((c, i) => (
        <p key={i} className="font-mono text-[0.6rem] text-slate-700 truncate" title={`${c.name}: ${JSON.stringify(c)}`}>
          {mode === 'lr'
            ? `${c.name.split('=')[0]} (${f(c.value, 2)}) × ${f(c.weight, 3)} = ${c.contribution >= 0 ? '+' : ''}${f(c.contribution, 3)}`
            : `${c.name.split('=')[0]} (${f(c.value, 2)}) μ=${f(c.mean, 2)} → ${c.contribution >= 0 ? '+' : ''}${f(c.contribution, 2)}`}
        </p>
      ))}
    </div>
  )
}

function PathSteps({ steps }) {
  return (
    <div className="mt-1 space-y-0.5">
      {steps.slice(0, 3).map((s, i) => (
        <p key={i} className="font-mono text-[0.6rem] text-slate-700 truncate">
          {f(s.value, 3)} {s.goTrue ? '≤' : '>'} {f(s.threshold, 3)}? {s.goTrue ? 'yes' : 'no'} · {s.name.split('=')[0]}
        </p>
      ))}
    </div>
  )
}

export function RowHoverCard({ row, index, results, models, idLabel, position }) {
  const { bundle, error, loading } = useExplainBundle()
  const vpW = typeof window !== 'undefined' ? window.innerWidth : 1200
  const vpH = typeof window !== 'undefined' ? window.innerHeight : 900
  const width = Math.min(600, vpW - 16)
  const style = {
    position: 'fixed',
    left: Math.max(8, Math.min((position?.x || 0) + 14, vpW - width - 8)),
    top: Math.max(8, Math.min((position?.y || 0) + 16, vpH - 540)),
    width,
  }
  const raw = [
    ['GWA', row.gwa], ['failed', row.failed], ['dropped', row.dropped],
    ['units', row.units], ['year', row.year], ['subjects', row.nSubjects],
    ['mean grade', row.meanGrade], ['failed grades', row.nFailedGrades],
    ['BUSP', row.businessGrade],
  ].map(([k, v]) => `${k} ${f(v, 2)}`).join(' · ')

  return (
    <div style={style} className="pointer-events-none z-[60] rounded-xl border border-slate-300 bg-white p-4 shadow-2xl">
      <p className="text-xs font-bold text-slate-900">
        {idLabel} · row {index + 1} · how the 4 models computed it
      </p>
      <p className="mt-0.5 text-[0.62rem] leading-relaxed text-slate-600">
        <strong>Input grades/values:</strong> {raw}
      </p>
      <p className="mt-0.5 text-[0.62rem] text-slate-500">
        Real uploaded values → model preprocessing → formula terms. Click the row for all transformed features.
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
                {ex && (
                  <>
                    <p className="mt-1 font-mono text-[0.62rem] leading-relaxed text-slate-700">
                      {ex.kind === 'lr' && `z = b + Σ(wᵢ × xᵢ) = ${f(ex.score)} → sigmoid = ${pct(ex.proba[1])}`}
                      {ex.kind === 'nb' && `log P(c) = prior + Σ likelihood = [${f(ex.logScores[0], 2)}, ${f(ex.logScores[1], 2)}] → softmax`}
                      {ex.kind === 'dt' && `path ${ex.trees[0].path.length} splits → leaf #${ex.trees[0].leafId}, P = ${pct(ex.trees[0].positive)}`}
                      {ex.kind === 'rf' && `${ex.sampled} trees [${ex.trees.map((t) => pct(t.positive)).join(', ')}] → mean ${pct(ex.positive)}`}
                    </p>
                    {ex.kind === 'lr' && <TopTerms items={ex.contributions} mode="lr" />}
                    {ex.kind === 'nb' && <TopTerms items={ex.perFeature[1]} mode="nb" />}
                    {ex.kind === 'dt' && <PathSteps steps={ex.trees[0].path} />}
                    {ex.kind === 'rf' && <PathSteps steps={ex.trees[0].path} />}
                  </>
                )}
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
        Values shown are the row's real grades and the deployed model parameters. Bands are presentation cutoffs on P(at-risk) — Low ≤ 0.39, Medium 0.40–0.69, High ≥ 0.70. Label uses 0.5; RF shows 3 of 200 real trees; ONNX is authoritative.
      </p>
    </div>
  )
}
