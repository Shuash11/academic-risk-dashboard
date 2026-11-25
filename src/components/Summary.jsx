import { RiskBands } from '../lib/riskBands.js'

export function Summary({ summary }) {
  const isEmpty = !summary || !summary.length
  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-sm">
      <div className="flex items-center gap-3 mb-1">
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-bold">2</span>
        <p className="m-0 text-[0.72rem] font-bold tracking-[0.12em] uppercase text-slate-500">Overview</p>
      </div>
      <h2 className="text-[1.15rem] font-bold tracking-tight text-slate-900">Summary</h2>
      <p className="mt-1 text-sm text-slate-600 max-w-[70ch]">Counts and risk-band shares for this run. For monitoring and triage, not a formal evaluation.</p>
      <div className="mt-1 h-px bg-slate-100" />
      {isEmpty ? (
        <p className="mt-6 text-sm text-slate-500 italic rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center">No results yet — run predictions to see the summary.</p>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {summary.map((s) => (
              <div key={s.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-semibold tracking-wide uppercase text-slate-500">{s.model}</p>
                <p className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">{s.n} <span className="text-sm font-medium text-slate-500">rows</span></p>
                <p className="mt-1 text-sm tabular-nums"><span className="font-bold text-slate-900">{s.atRisk}</span> <span className="text-slate-600">at-risk</span> <span className="text-slate-500">· {(Math.round(s.rate * 1000) / 10).toFixed(1)}%</span></p>
                <p className="text-xs text-slate-500">mean P = {RiskBands.fmtProba(s.meanProba)}</p>
              </div>
            ))}
          </div>
          <div className="mt-6 overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full text-sm">
              <caption className="sr-only">Per-model summary</caption>
              <thead className="bg-slate-900 text-white">
                <tr className="text-left text-[0.72rem] tracking-wide uppercase">
                  <th className="py-3 px-3 font-semibold">Model</th>
                  <th className="py-3 px-3 font-semibold text-right">Rows</th>
                  <th className="py-3 px-3 font-semibold text-right">At-risk</th>
                  <th className="py-3 px-3 font-semibold text-right">Rate</th>
                  <th className="py-3 px-3 font-semibold text-right">Mean P</th>
                  <th className="py-3 px-3 font-semibold text-right">Low</th>
                  <th className="py-3 px-3 font-semibold text-right">Med</th>
                  <th className="py-3 px-3 font-semibold text-right">High</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {summary.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3 font-medium text-slate-900">{s.model}</td>
                    <td className="py-3 px-3 text-right tabular-nums">{s.n}</td>
                    <td className="py-3 px-3 text-right tabular-nums font-semibold">{s.atRisk}</td>
                    <td className="py-3 px-3 text-right tabular-nums">{(Math.round(s.rate * 10000) / 100).toFixed(1)}%</td>
                    <td className="py-3 px-3 text-right tabular-nums">{RiskBands.fmtProba(s.meanProba)}</td>
                    <td className="py-3 px-3 text-right tabular-nums"><span className="inline-flex min-w-[1.6rem] justify-center rounded-full bg-emerald-50 text-emerald-900 border border-emerald-200 px-1.5 py-0.5 text-xs font-bold">{s.dist.Low}</span></td>
                    <td className="py-3 px-3 text-right tabular-nums"><span className="inline-flex min-w-[1.6rem] justify-center rounded-full bg-amber-50 text-amber-900 border border-amber-200 px-1.5 py-0.5 text-xs font-bold">{s.dist.Medium}</span></td>
                    <td className="py-3 px-3 text-right tabular-nums"><span className="inline-flex min-w-[1.6rem] justify-center rounded-full bg-red-50 text-red-900 border border-red-200 px-1.5 py-0.5 text-xs font-bold">{s.dist.High}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Panel revision #6: explain why a Medium-band count is not a classification result. */}
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
            <p className="text-xs font-bold uppercase tracking-wide text-amber-900">How labels and risk bands are decided — and why Medium does not mean at-risk</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-900">
              The model's <strong>label</strong> is 1 (at-risk) only when P(at-risk) ≥ 0.5 — the classification threshold used in training. The <strong>band</strong> is a separate presentation cutoff: Low ≤ 0.39, Medium 0.40–0.69, High ≥ 0.70. A student can therefore be labeled not-at-risk yet appear in the Medium band (any probability from 0.40 to 0.49). Band counts are for triage only, not classification results or validated institutional thresholds.
            </p>
            <p className="mt-1 text-xs leading-relaxed text-amber-900">
              If the Naive Bayes results showed <strong>1,778 predictions in Medium</strong>, that is the number of student-semester predictions whose probability fell in the 0.40–0.69 range — one student with several enrollments can appear more than once. It does not mean 1,778 distinct students were classified at-risk. Read the label column for the model's decision; use the band for prioritization.
            </p>
          </div>
        </>
      )}
    </section>
  )
}
