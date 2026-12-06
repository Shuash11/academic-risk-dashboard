import { useEffect, useState, useMemo } from 'react'

const MODEL_COLORS = {
  dummy: '#64748b',
  decision_tree: '#059669',
  random_forest: '#1d4e89',
  logistic_regression: '#7c3aed',
  naive_bayes: '#d97706',
}

const VARIANTS = [
  { id: 'with_smote', label: 'With SMOTE' },
  { id: 'without_smote', label: 'Without SMOTE' },
]

const CSV_COLUMNS = [
  'model', 'variant', 'provenance', 'rank', 'name', 'transformed_name',
  'source', 'category', 'encoding', 'value', 'importance', 'coefficient',
  'abs_coefficient', 'mean_difference', 'abs_mean_difference',
]

function variantLabel(variant) {
  return VARIANTS.find((v) => v.id === variant)?.label || variant
}

function featuresFor(model, variant) {
  return model?.variants?.[variant]?.features || model?.features || []
}

function formatNumber(value, digits = 6) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
  return Number(value).toFixed(digits)
}

function formatSigned(value, digits = 6) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
  const number = Number(value)
  if (number === 0) return number.toFixed(digits)
  return (number > 0 ? '+' : '') + number.toFixed(digits)
}

function csvEscape(value) {
  if (value === null || value === undefined) return ''
  const text = String(value)
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
}

function downloadCsv({ modelId, modelLabel, variant, provenance, features }) {
  const rows = features.map((f) => ({
    model: modelLabel,
    variant,
    provenance: provenance || '',
    rank: f.rank,
    name: f.name,
    transformed_name: f.transformed_name,
    source: f.source,
    category: f.category,
    encoding: f.encoding,
    value: f.value,
    importance: f.importance,
    coefficient: f.coefficient,
    abs_coefficient: f.abs_coefficient,
    mean_difference: f.mean_difference,
    abs_mean_difference: f.abs_mean_difference,
  }))
  const lines = [
    CSV_COLUMNS.join(','),
    ...rows.map((row) => CSV_COLUMNS.map((column) => csvEscape(row[column])).join(',')),
  ]
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `feature_importance_${modelId}_${variant}.csv`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

function ImportanceBarChart({ features, color, topN = 15 }) {
  const top = features.filter((f) => f.importance > 0).slice(0, topN)
  const maxImp = top.length > 0 ? top[0].importance : 1

  const ref = (el) => {
    if (!el) return
    const dpr = window.devicePixelRatio || 1
    const barH = 28
    const gap = 4
    const padL = 180
    const padR = 60
    const padT = 10
    const padB = 10
    const H = padT + top.length * (barH + gap) + padB
    const W = 640

    el.width = W * dpr
    el.height = H * dpr
    el.style.width = '100%'
    el.style.height = H + 'px'
    const ctx = el.getContext('2d')
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, W, H)

    top.forEach((f, i) => {
      const y = padT + i * (barH + gap)
      const bw = maxImp > 0 ? ((W - padL - padR) * (f.importance / maxImp)) : 0

      ctx.fillStyle = '#f1f5f9'
      ctx.beginPath()
      ctx.roundRect(padL, y, W - padL - padR, barH, 4)
      ctx.fill()

      ctx.fillStyle = color
      ctx.beginPath()
      ctx.roundRect(padL, y, Math.max(bw, 2), barH, 4)
      ctx.fill()

      ctx.fillStyle = '#475569'
      ctx.font = '11px Inter, system-ui, sans-serif'
      ctx.textAlign = 'right'
      ctx.textBaseline = 'middle'
      const displayName = f.name.length > 24 ? f.name.slice(0, 22) + '…' : f.name
      ctx.fillText(displayName, padL - 8, y + barH / 2)

      ctx.fillStyle = '#0f172a'
      ctx.font = 'bold 11px Inter, sans-serif'
      ctx.textAlign = 'left'
      ctx.fillText((f.importance * 100).toFixed(2) + '%', padL + bw + 6, y + barH / 2)
    })
  }

  return <canvas ref={ref} width="640" height={10 + top.length * 32 + 10} className="w-full block" />
}

function TopFeaturesSummary({ models, variant }) {
  const label = variantLabel(variant)

  const consensus = useMemo(() => {
    // The Dummy baseline learns no feature signal — exclude it from the
    // classifier consensus so averages stay meaningful.
    const classifiers = models
      .map(([id, model]) => [id, model.variants?.[variant] || model])
      .filter(([, model]) => (model.features || []).length > 0)
    const featureMap = {}
    classifiers.forEach(([id, data]) => {
      data.features.forEach((f, idx) => {
        if (!featureMap[f.name]) featureMap[f.name] = { name: f.name, appearsIn: 0, totalImportance: 0, bestRank: Infinity, models: [] }
        featureMap[f.name].appearsIn++
        featureMap[f.name].totalImportance += f.importance
        if (f.importance > 0) {
          featureMap[f.name].bestRank = Math.min(featureMap[f.name].bestRank, idx + 1)
          featureMap[f.name].models.push({ id, importance: f.importance, rank: idx + 1 })
        }
      })
    })

    const n = classifiers.length
    return Object.values(featureMap)
      .map((f) => ({ ...f, avgImportance: f.totalImportance / n }))
      .filter((f) => f.avgImportance > 0)
      .sort((a, b) => b.avgImportance - a.avgImportance)
      .slice(0, 8)
  }, [models, variant])

  const classifierCount = models
    .map(([, model]) => model.variants?.[variant] || model)
    .filter((model) => (model.features || []).length > 0).length

  return (
    <div className="rounded-2xl bg-slate-900 text-white p-6">
      <h3 className="font-bold">Key predictors across all models</h3>
      <p className="mt-1 text-xs text-slate-400">Ranked by average importance across the {classifierCount} classifiers for the {label} variant (the Dummy baseline learns no feature signal).</p>
      <ol className="mt-4 space-y-3">
        {consensus.map((f, i) => (
          <li key={f.name} className="flex items-start gap-3">
            <span className="shrink-0 w-6 h-6 rounded-full bg-white/15 text-white flex items-center justify-center text-xs font-bold">{i + 1}</span>
            <div className="min-w-0">
              <p className="text-sm font-semibold">{f.name}</p>
              <p className="text-xs text-slate-400">Avg importance {(f.avgImportance * 100).toFixed(1)}% · present in {f.appearsIn}/{classifierCount} classifiers</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

export function FeatureImportance() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [selectedModel, setSelectedModel] = useState('decision_tree')
  const [selectedVariant, setSelectedVariant] = useState('with_smote')

  useEffect(() => {
    fetch('./data/feature_importance.json')
      .then((r) => { if (!r.ok) throw new Error('Failed to load'); return r.json() })
      .then(setData)
      .catch((e) => setError(e.message))
  }, [])

  if (error) {
    return (
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <h1 className="text-[1.7rem] sm:text-2xl font-extrabold tracking-tight text-slate-900">Feature Importance</h1>
        <p className="mt-4 text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-3">Could not load feature importance data: {error}. Run the Python export script first.</p>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <h1 className="text-[1.7rem] sm:text-2xl font-extrabold tracking-tight text-slate-900">Feature Importance</h1>
        <p className="mt-4 text-sm text-slate-500 italic rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center">Loading feature importance data...</p>
      </div>
    )
  }

  const models = Object.entries(data.models)
  const selectableModels = models.filter(([id]) => id !== 'dummy')
  const currentModel = data.models[selectedModel]
  const currentVariant = currentModel?.variants?.[selectedVariant] || null
  const currentFeatures = featuresFor(currentModel, selectedVariant)
  const currentMethod = currentVariant?.method || currentModel?.method
  const currentTop5 = currentVariant?.top5_share ?? currentModel?.top5_share
  const currentStatement = currentVariant?.top5_share_statement || currentModel?.top5_share_statement
  const currentProvenance = currentVariant?.provenance || data.importance_export?.[selectedVariant] || null
  const selectedVariantLabel = variantLabel(selectedVariant)
  const hasVariants = Boolean(currentModel?.variants)
  const signedKey = selectedModel === 'logistic_regression'
    ? 'coefficient'
    : selectedModel === 'naive_bayes'
      ? 'mean_difference'
      : null
  const signedLabel = selectedModel === 'logistic_regression'
    ? 'Coefficient'
    : selectedModel === 'naive_bayes'
      ? 'Mean difference'
      : null

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <div className="max-w-[72ch]">
        <h1 className="text-[1.7rem] sm:text-2xl font-extrabold tracking-tight text-slate-900">Feature Importance</h1>
        <p className="mt-2 text-[0.95rem] leading-relaxed text-slate-600">Which academic variables contribute most to predicting at-risk on the student's NEXT record (t+1), across the retrained models. Use the variant toggle to compare SMOTE and no-SMOTE; the complete ranked list and CSV export are below.</p>
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <div className="rounded-2xl bg-white border border-slate-200 p-6">
            <div className="flex items-center gap-3 mb-4">
              <p className="text-xs font-bold tracking-wide uppercase text-slate-600">Select model</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {selectableModels.map(([id, m]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelectedModel(id)}
                  className={`text-left p-3 rounded-xl border-2 text-sm font-semibold transition ${selectedModel === id ? 'text-white shadow' : 'bg-white border-slate-200 hover:border-slate-300'}`}
                  style={selectedModel === id ? { backgroundColor: MODEL_COLORS[id], borderColor: MODEL_COLORS[id] } : {}}
                >
                  <span className="block text-xs opacity-70">{m.label}</span>
                </button>
              ))}
            </div>

            {hasVariants && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <p className="text-xs font-bold tracking-wide uppercase text-slate-600">Variant</p>
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                  {VARIANTS.map((variant) => (
                    <button
                      key={variant.id}
                      type="button"
                      aria-pressed={selectedVariant === variant.id}
                      onClick={() => setSelectedVariant(variant.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${selectedVariant === variant.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                    >
                      {variant.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-5">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-3">Top features — {currentModel?.label} · {selectedVariantLabel}</p>
              {currentMethod && (
                <p className="mb-3 text-xs text-slate-600">
                  <span className="font-semibold">Method:</span> {currentMethod}
                  {currentStatement ? <span> · {currentStatement}</span> : currentTop5 != null ? <span> · Top-5 features hold {(currentTop5 * 100).toFixed(1)}% of total importance.</span> : null}
                </p>
              )}
              {currentProvenance && (
                <p className="mb-3 text-[0.7rem] text-slate-500 italic">Source: {currentProvenance}</p>
              )}
              <ImportanceBarChart features={currentFeatures} color={MODEL_COLORS[selectedModel] || '#0f172a'} topN={15} />
            </div>
          </div>
        </div>
        <TopFeaturesSummary models={models} variant={selectedVariant} />
      </div>

      <div className="mt-6 rounded-2xl bg-white border border-slate-200 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900">Complete ranked features</h2>
            <p className="mt-1 text-sm text-slate-600">{currentModel?.label} · {selectedVariantLabel} · {currentFeatures.length} features</p>
            {currentProvenance && <p className="mt-1 text-[0.7rem] text-slate-500 italic">Source: {currentProvenance}</p>}
          </div>
          <button
            type="button"
            onClick={() => downloadCsv({
              modelId: selectedModel,
              modelLabel: currentModel?.label,
              variant: selectedVariant,
              provenance: currentProvenance,
              features: currentFeatures,
            })}
            disabled={!currentFeatures.length}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Download CSV
          </button>
        </div>

        {currentFeatures.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[0.65rem] uppercase tracking-wide text-slate-500">
                  <th scope="col" className="py-2 pr-3 font-bold">Rank</th>
                  <th scope="col" className="py-2 pr-3 font-bold">Feature</th>
                  <th scope="col" className="py-2 pr-3 font-bold">Transformed name</th>
                  <th scope="col" className="py-2 pr-3 font-bold">Source / category</th>
                  <th scope="col" className="py-2 pr-3 font-bold text-right">Raw score</th>
                  <th scope="col" className="py-2 pr-3 font-bold text-right">Importance</th>
                  {signedKey && <th scope="col" className="py-2 font-bold text-right">{signedLabel}</th>}
                </tr>
              </thead>
              <tbody>
                {currentFeatures.map((f) => (
                  <tr key={f.transformed_name || f.name} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 pr-3 tabular-nums text-slate-500">{f.rank ?? '—'}</td>
                    <td className="py-2 pr-3 font-semibold text-slate-800">{f.name}</td>
                    <td className="py-2 pr-3 font-mono text-[0.68rem] text-slate-500">{f.transformed_name || '—'}</td>
                    <td className="py-2 pr-3 text-slate-500">
                      <span className="block">{f.source || '—'}</span>
                      {f.category && <span className="block text-[0.68rem] text-slate-400">{f.category}</span>}
                      {f.encoding === 'one_hot' && <span className="mt-0.5 inline-block text-[0.6rem] uppercase tracking-wide text-slate-400">one-hot</span>}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-slate-600">{formatNumber(f.value)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums font-bold text-slate-800">{(Number(f.importance) * 100).toFixed(3)}%</td>
                    {signedKey && <td className="py-2 text-right tabular-nums text-slate-600">{formatSigned(f[signedKey])}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-500 italic rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-3 text-center">
            {currentStatement || 'Feature importance is not applicable for this model.'}
          </p>
        )}

        <p className="mt-3 text-[0.7rem] text-slate-500">
          Raw score = Gini importance, |coefficient|, or |mean difference|. Importance = normalized share of the model's total. {signedKey ? 'The signed column is the LR coefficient or NB mean difference (class 1 − class 0). ' : ''}Importance reflects model reliance, not causal significance.
        </p>
      </div>

      <h2 className="mt-8 text-lg font-bold tracking-tight text-slate-900">All models side by side <span className="text-sm font-normal text-slate-500">· {selectedVariantLabel}</span></h2>
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        {models.map(([id, m]) => {
          const sideVariant = m.variants?.[selectedVariant]
          const sideFeatures = featuresFor(m, selectedVariant)
          const sideMethod = sideVariant?.method || m.method
          const sideStatement = sideVariant?.top5_share_statement || m.top5_share_statement
          const sideTop5 = sideVariant?.top5_share ?? m.top5_share
          return (
            <div key={id} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center gap-2 mb-1">
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: MODEL_COLORS[id] }} />
                <p className="text-sm font-bold text-slate-900">{m.label}</p>
              </div>
              <p className="text-xs text-slate-500">{sideMethod || '—'}{sideStatement ? <span> · {sideStatement}</span> : sideTop5 != null ? <span> · Top-5 share {(sideTop5 * 100).toFixed(1)}%</span> : null}</p>
              {sideFeatures.filter((f) => f.importance > 0).length > 0 ? (
                <div className="mt-3 space-y-1.5">
                  {sideFeatures.filter((f) => f.importance > 0).slice(0, 10).map((f) => (
                    <div key={f.transformed_name || f.name} className="flex items-center gap-2">
                      <span className="text-xs text-slate-600 w-44 truncate" title={f.transformed_name || f.name}>{f.name}</span>
                      <div className="flex-1 h-4 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: (f.importance * 100) + '%', backgroundColor: MODEL_COLORS[id] }} />
                      </div>
                      <span className="text-xs font-bold tabular-nums w-14 text-right">{(f.importance * 100).toFixed(2)}%</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500 italic rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-3 text-center">{sideStatement || 'Feature importance is not applicable for this model.'}</p>
              )}
            </div>
          )
        })}
      </div>

      <div className="mt-6 rounded-2xl bg-white border border-slate-200 p-6">
        <h3 className="font-bold text-slate-900">How feature importance works</h3>
        <p className="mt-1 text-sm text-slate-600">These are the retrained models' importances (leakage-free temporal evaluation). Each card states the method used — rendered from feature_importance.json, not hardcoded.</p>
        <ul className="mt-3 space-y-2 text-sm text-slate-600 list-disc ml-5 marker:text-slate-400">
          <li><strong>Decision Tree & Random Forest:</strong> Importance = impurity-based (Gini) <code className="bg-slate-100 border border-slate-200 rounded px-1">feature_importances_</code>.</li>
          <li><strong>Logistic Regression:</strong> Importance = normalized absolute coefficients <code className="bg-slate-100 border border-slate-200 rounded px-1">|coef|</code>; the export also records the signed coefficient.</li>
          <li><strong>Naive Bayes:</strong> Importance = normalized absolute class-conditional mean difference; the export also records the signed difference.</li>
          <li><strong>Dummy:</strong> Feature importance is not applicable (the baseline learns no feature signal).</li>
          <li><strong>Variants:</strong> both with-SMOTE and without-SMOTE rankings are exported; use the toggle to switch the view.</li>
          <li>Importance reflects how much each model relies on a feature — not causal significance.</li>
        </ul>
        {data.importance_export && (
          <p className="mt-3 text-[0.7rem] text-slate-500">
            Export provenance: with-SMOTE — {data.importance_export.with_smote}; without-SMOTE — {data.importance_export.without_smote}.
          </p>
        )}
      </div>
    </div>
  )
}
