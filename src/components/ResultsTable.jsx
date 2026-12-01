import { useEffect, useState, useMemo } from 'react'
import { RiskBands } from '../lib/riskBands.js'
import { SignalNotes } from '../lib/signalNotes.js'
import { RowExplanation } from './RowExplanation.jsx'
import { RowHoverCard } from './RowHoverCard.jsx'

function BandPill({ band }) {
  const map = {
    'band-low': 'bg-emerald-50 text-emerald-800 border-emerald-200',
    'band-medium': 'bg-amber-50 text-amber-800 border-amber-200 border-dashed',
    'band-high': 'bg-red-50 text-red-800 border-red-200',
  }
  return <span className={`inline-flex items-center gap-1 text-[0.72rem] font-bold tracking-wide rounded-full px-2.5 py-1 border ${map[band.css] || 'bg-slate-50 border-slate-200'}`}>{band.name}</span>
}
function fmtCell(v) { return typeof v === 'number' && isFinite(v) ? String(Math.round(v * 10000) / 10000) : null }

function worstBand(bands) {
  const order = { 'High': 2, 'Medium': 1, 'Low': 0 }
  let worst = bands[0]
  for (const b of bands) { if ((order[b.name] || 0) > (order[worst.name] || 0)) worst = b }
  return worst
}

// Shared band summary: the filter and the rendered group must agree exactly
// on a student's band (worst across the run's models and enrollments).
function bandSummaryFor(group, models, results) {
  const bands = []
  let worstProb = 0
  group.indices.forEach((idx) => {
    models.forEach((m) => {
      const r = results[m.id] ? results[m.id][idx] : null
      if (r) { bands.push(r.band); worstProb = Math.max(worstProb, r.proba) }
    })
  })
  return {
    count: group.rows.length,
    worstBand: bands.length > 0 ? worstBand(bands) : { name: 'Low', css: 'band-low' },
    worstProb,
    bandNames: [...new Set(bands.map((b) => b.name))],
  }
}

function StudentGroup({ group, models, allModels, results, selectedRow, onSelectRow, isExpanded, onToggle }) {
  const { displayId, indices, rows: groupRows } = group
  const [hover, setHover] = useState(null)
  const showHover = (e, idx) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setHover({ index: idx, x: e.clientX || rect.left, y: e.clientY || rect.bottom })
  }

  const groupSummary = useMemo(() => bandSummaryFor(group, models, results), [group, models, results])

  return (
    <div className="relative border border-slate-200 rounded-xl bg-white">
      <button
        type="button"
        onClick={onToggle}
        onMouseEnter={(e) => showHover(e, indices[0] ?? null)}
        onMouseMove={(e) => showHover(e, indices[0] ?? null)}
        onMouseLeave={() => setHover(null)}
        onFocus={(e) => showHover(e, indices[0] ?? null)}
        onBlur={() => setHover(null)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left rounded-xl hover:bg-slate-50 transition"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className={`shrink-0 text-slate-400 transition-transform ${isExpanded ? 'rotate-90' : ''}`}><path d="M9 18l6-6-6-6"/></svg>
        <span className="font-bold text-slate-900 text-sm min-w-0 truncate">{displayId}</span>
        <span className="text-xs text-slate-500 shrink-0">{groupRows.length} enrollment{groupRows.length > 1 ? 's' : ''}</span>
        <span className="ml-auto shrink-0"><BandPill band={groupSummary.worstBand} /></span>
      </button>

      {hover && hover.index != null && groupRows[indices.indexOf(hover.index)] && (
        <RowHoverCard
          row={groupRows[indices.indexOf(hover.index)]}
          index={hover.index}
          results={results}
          models={allModels}
          idLabel={displayId}
          position={{ x: hover.x, y: hover.y }}
        />
      )}

      {isExpanded && (
        <div className="border-t border-slate-100 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr className="text-left text-[0.7rem] uppercase tracking-wide text-slate-500">
                <th className="py-2 px-4 font-semibold">#</th>
                {models.length === 1 ? (
                  <>
                    <th className="py-2 px-4 font-semibold text-right">{models[0].label}</th>
                    <th className="py-2 px-4 font-semibold text-right">P(at-risk)</th>
                    <th className="py-2 px-4 font-semibold">Band</th>
                  </>
                ) : models.map((m) => <th key={m.id} className="py-2 px-4 font-semibold">{m.label}</th>)}
                <th className="py-2 px-4 font-semibold">Program</th>
                <th className="py-2 px-4 font-semibold">Enrollment</th>
                <th className="py-2 px-4 font-semibold">Year</th>
                <th className="py-2 px-4 font-semibold">GWA</th>
                <th className="py-2 px-4 font-semibold text-right" title="Subjects this semester (parsed from Final Grades)">n_subjects_t</th>
                <th className="py-2 px-4 font-semibold text-right" title="Mean final grade (parsed from Final Grades)">mean_grade_t</th>
                <th className="py-2 px-4 font-semibold text-right" title="Failed subjects in grades string (grade exactly 5.0)">n_failed_grades_t</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {groupRows.map((row, localIdx) => {
                const absIdx = indices[localIdx]
                const sel = selectedRow === absIdx ? 'bg-slate-900/[0.04] ring-1 ring-inset ring-slate-900' : ''
                return (
                  <tr key={absIdx} onClick={() => onSelectRow(absIdx)} onMouseEnter={(e) => showHover(e, absIdx)} onMouseMove={(e) => showHover(e, absIdx)} onMouseLeave={() => setHover(null)} className={`cursor-pointer hover:bg-slate-50 transition ${sel}`}>
                    <td className="py-2.5 px-4 tabular-nums text-slate-600 text-right">{localIdx + 1}</td>
                    {models.length === 1 ? (results[models[0].id] ? <>
                      <td className="py-2.5 px-4 text-right tabular-nums font-medium">{results[models[0].id][absIdx].label}</td>
                      <td className="py-2.5 px-4 text-right tabular-nums">{RiskBands.fmtProba(results[models[0].id][absIdx].proba)}</td>
                      <td className="py-2.5 px-4"><BandPill band={results[models[0].id][absIdx].band} /></td>
                    </> : <td colSpan={3} className="py-2.5 px-4 text-slate-500">not run</td>) : models.map((m) => { const rr = results[m.id] ? results[m.id][absIdx] : null; return rr ? <td key={m.id} className="py-2.5 px-4 tabular-nums whitespace-nowrap">{rr.label} · {RiskBands.fmtProba(rr.proba)} <span className="ml-1"><BandPill band={rr.band} /></span></td> : <td key={m.id} className="py-2.5 px-4 text-slate-500">not run</td> })}
                    <td className="py-2.5 px-4 text-xs text-slate-700">{row.program || '—'}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">{row.enrollHist || '—'}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">{fmtCell(row.year) || '—'}</td>
                    <td className="py-2.5 px-4 text-xs tabular-nums font-medium">{fmtCell(row.gwa) ?? <span className="text-slate-400">—</span>}</td>
                    <td className="py-2.5 px-4 text-xs tabular-nums text-right">{fmtCell(row.nSubjects) ?? <span className="text-slate-400" title="no parsable grades → in-graph median imputation">—</span>}</td>
                    <td className="py-2.5 px-4 text-xs tabular-nums text-right">{fmtCell(row.meanGrade) ?? <span className="text-slate-400" title="no parsable grades → in-graph median imputation">—</span>}</td>
                    <td className="py-2.5 px-4 text-xs tabular-nums text-right">{fmtCell(row.nFailedGrades) ?? <span className="text-slate-400" title="no parsable grades → in-graph median imputation">—</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function ResultsTable({ rows, results, activeModels, allModels, selectedModelId, selectedRow, onSelectRow, isPrinting }) {
  const models = activeModels.length ? activeModels : selectedModelId === 'compare-all' ? allModels : allModels.filter((m) => m.id === selectedModelId)
  const hasRows = rows.length > 0
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [expandedGroups, setExpandedGroups] = useState(new Set())
  const [search, setSearch] = useState('')
  const [program, setProgram] = useState('All programs')
  const [risk, setRisk] = useState('All risks')
  const [sort, setSort] = useState('Original order')

  const programs = useMemo(() => {
    const found = new Set()
    rows.forEach((r) => { if (r.program && r.program.trim()) found.add(r.program.trim()) })
    return Array.from(found).sort((a, b) => a.localeCompare(b))
  }, [rows])

  const grouped = useMemo(() => {
    if (!hasRows) return []
    const map = new Map()
    rows.forEach((row, idx) => {
      const key = row.displayId || 'Row ' + (idx + 1)
      if (!map.has(key)) map.set(key, { displayId: key, indices: [], rows: [] })
      const g = map.get(key)
      g.indices.push(idx)
      g.rows.push(row)
    })
    return Array.from(map.values())
  }, [rows, hasRows])

  const filteredGrouped = useMemo(() => {
    let out = grouped
    // Panel revisions #2 and #9: academic-program and high-risk filtering.
    if (program !== 'All programs') {
      out = out.filter((g) => g.rows.some((r) => (r.program || '').trim() === program))
    }
    if (risk !== 'All risks') {
      out = out.filter((g) => bandSummaryFor(g, models, results).worstBand.name === risk)
    }
    const q = search.trim().toLowerCase()
    if (q) out = out.filter((g) => g.displayId.toLowerCase().includes(q))
    if (sort === 'Student ID') {
      out = [...out].sort((a, b) => a.displayId.localeCompare(b.displayId))
    } else if (sort === 'Program A–Z' || sort === 'Program Z–A') {
      const dir = sort === 'Program A–Z' ? 1 : -1
      out = [...out].sort((a, b) => {
        const pa = (a.rows[0]?.program || '').toLowerCase()
        const pb = (b.rows[0]?.program || '').toLowerCase()
        return dir * (pa.localeCompare(pb) || a.displayId.localeCompare(b.displayId))
      })
    }
    return out
  }, [grouped, program, risk, search, sort, models, results])

  const totalGroups = filteredGrouped.length
  const totalPages = Math.max(1, Math.ceil(totalGroups / pageSize))
  const safePage = Math.min(page, totalPages)
  const start = (safePage - 1) * pageSize
  const end = Math.min(start + pageSize, totalGroups)
  const pageGroups = filteredGrouped.slice(start, end)

  useEffect(() => { setPage(1) }, [totalGroups, pageSize, selectedModelId, activeModels.length, program, risk, sort, search])
  useEffect(() => {
    if (selectedRow >= 0 && hasRows) {
      const targetId = rows[selectedRow]?.displayId
      if (targetId) {
        const groupIdx = filteredGrouped.findIndex((g) => g.displayId === targetId)
        if (groupIdx >= 0) {
          const neededPage = Math.floor(groupIdx / pageSize) + 1
          if (neededPage !== safePage) setPage(neededPage)
          setExpandedGroups((prev) => new Set([...prev, targetId]))
        }
      }
    }
  }, [selectedRow, pageSize])

  const clearFilters = () => {
    setProgram('All programs')
    setRisk('All risks')
    setSort('Original order')
    setSearch('')
    setPage(1)
  }
  const hasFilters = program !== 'All programs' || risk !== 'All risks' || sort !== 'Original order' || search.trim() !== ''

  const toggleGroup = (id) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const expandAll = () => setExpandedGroups(new Set(filteredGrouped.map((g) => g.displayId)))
  const collapseAll = () => setExpandedGroups(new Set())

  if (!hasRows) {
    return (
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-sm">
        <div className="flex items-center gap-3 mb-1">
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-bold">4</span>
          <p className="m-0 text-[0.72rem] font-bold tracking-[0.12em] uppercase text-slate-500">Details</p>
        </div>
        <h2 className="text-[1.15rem] font-bold tracking-tight text-slate-900">Student predictions</h2>
        <div className="mt-1 h-px bg-slate-100" />
        <p className="mt-4 text-sm text-slate-600">Grouped by Student ID — expand a student to view all their enrollment predictions.</p>
        <p className="mt-6 text-sm text-slate-500 italic rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center">No predictions yet.</p>
      </section>
    )
  }

  const pageList = (() => {
    const pages = []
    const delta = 1
    for (let i = 1; i <= totalPages; i++) {
      if (i === 1 || i === totalPages || (i >= safePage - delta && i <= safePage + delta) || (totalPages <= 7)) pages.push(i)
      else if (pages[pages.length - 1] !== '…') pages.push('…')
    }
    return pages
  })()

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-sm">
      <div className="flex items-center gap-3 mb-1">
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-bold">4</span>
        <p className="m-0 text-[0.72rem] font-bold tracking-[0.12em] uppercase text-slate-500">Details</p>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[1.15rem] font-bold tracking-tight text-slate-900">Student predictions</h2>
          <p className="mt-1 text-sm text-slate-600">Grouped by Student ID. Expand a student to view all their enrollment predictions.</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500 hidden sm:inline">Students per page</span>
          <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} aria-label="Students per page" className="border border-slate-200 rounded-full bg-white px-2.5 py-1.5 text-sm font-medium">
            <option value={10}>10</option>
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
        </div>
      </div>
      {/* Panel revisions #2 and #9: program sort + program/risk-band filters. */}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <label htmlFor="program-filter" className="sr-only">Filter by academic program</label>
        <select id="program-filter" value={program} onChange={(e) => setProgram(e.target.value)} className="border border-slate-200 rounded-full bg-white px-3 py-1.5 text-xs font-medium max-w-[16rem]" aria-label="Filter by academic program">
          <option value="All programs">All programs ({programs.length})</option>
          {programs.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <label htmlFor="risk-filter" className="sr-only">Filter by risk band</label>
        <select id="risk-filter" value={risk} onChange={(e) => setRisk(e.target.value)} className="border border-slate-200 rounded-full bg-white px-3 py-1.5 text-xs font-medium" aria-label="Filter by risk band">
          <option value="All risks">All risk bands</option>
          <option value="Low">Low risk</option>
          <option value="Medium">Medium risk</option>
          <option value="High">High risk</option>
        </select>
        <label htmlFor="sort-filter" className="sr-only">Sort students by</label>
        <select id="sort-filter" value={sort} onChange={(e) => setSort(e.target.value)} className="border border-slate-200 rounded-full bg-white px-3 py-1.5 text-xs font-medium" aria-label="Sort students by">
          <option value="Original order">Sort: original order</option>
          <option value="Student ID">Sort: Student ID</option>
          <option value="Program A–Z">Sort: Program A–Z</option>
          <option value="Program Z–A">Sort: Program Z–A</option>
        </select>
        {hasFilters && (
          <button onClick={clearFilters} type="button" className="text-xs font-semibold text-slate-700 hover:text-slate-900 px-2.5 py-1.5 rounded-full bg-white border border-slate-200">
            Clear filters
          </button>
        )}
        {activeModels.length === 0 && <span className="text-slate-400">Run predictions to filter by risk band</span>}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span className="inline-flex items-center gap-2">
          <span className="inline-flex w-1.5 h-1.5 rounded-full bg-emerald-500" /> {totalGroups} student{totalGroups !== 1 ? 's' : ''} · {rows.length} total rows · page {safePage}/{totalPages}
        </span>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID…"
            className="border border-slate-200 rounded-full bg-white px-3 py-1.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-slate-300 w-32"
          />
          <button onClick={expandAll} className="text-xs font-semibold text-slate-700 hover:text-slate-900 px-2 py-1 rounded-full bg-white border border-slate-200">Expand all</button>
          <button onClick={collapseAll} className="text-xs font-semibold text-slate-700 hover:text-slate-900 px-2 py-1 rounded-full bg-white border border-slate-200">Collapse all</button>
        </div>
      </div>
      <div className="mt-1 h-px bg-slate-100" />

      <div className="mt-5 space-y-2">
        {pageGroups.length === 0 ? (
          <p className="text-sm text-slate-500 italic rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center">
            No students match these filters.{' '}
            {risk !== 'All risks' && activeModels.length === 0 ? 'Run predictions first to filter by risk band, or ' : ''}
            <button onClick={clearFilters} type="button" className="not-italic font-semibold text-slate-700 underline underline-offset-2 hover:text-slate-900">clear filters</button>.
          </p>
        ) : pageGroups.map((group) => (
          <StudentGroup
            key={group.displayId}
            group={group}
            models={models}
            allModels={allModels}
            results={results}
            selectedRow={selectedRow}
            onSelectRow={onSelectRow}
            isExpanded={expandedGroups.has(group.displayId)}
            onToggle={() => toggleGroup(group.displayId)}
          />
        ))}
      </div>

      {/* print-only full table — mounted only during a print so 5k+ rows don't
          rebuild the DOM on every results update. See App.jsx beforeprint/afterprint. */}
      {isPrinting && <div className="print-only hidden">
        <div className="mt-4 text-xs font-semibold text-slate-700">Student predictions — full ({rows.length} rows, all columns)</div>
        <table className="w-full text-[7pt] border-collapse mt-2">
          <thead>
            <tr className="bg-slate-900 text-white">
              <th className="py-1.5 px-2 text-left">#</th>
              <th className="py-1.5 px-2 text-left">ID</th>
              {models.length === 1 ? (
                <>
                  <th className="py-1.5 px-2 text-right">{models[0].label} label</th>
                  <th className="py-1.5 px-2 text-right">P(at-risk)</th>
                  <th className="py-1.5 px-2 text-left">Band</th>
                </>
              ) : models.map((m) => <th key={m.id} className="py-1.5 px-2 text-left">{m.label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((row, i) => (
              <tr key={'print-' + i} className="border-b border-slate-200">
                <td className="py-1 px-2 tabular-nums text-right">{i + 1}</td>
                <td className="py-1 px-2 font-medium">{row.displayId}</td>
                {models.length === 1 ? (results[models[0].id] ? <>
                  <td className="py-1 px-2 text-right">{results[models[0].id][i].label}</td>
                  <td className="py-1 px-2 text-right">{RiskBands.fmtProba(results[models[0].id][i].proba)}</td>
                  <td className="py-1 px-2">{results[models[0].id][i].band.name}</td>
                </> : <td colSpan={3} className="py-1 px-2">not run</td>) : models.map((m) => { const rr = results[m.id] ? results[m.id][i] : null; return rr ? <td key={m.id} className="py-1 px-2">{rr.label} · {RiskBands.fmtProba(rr.proba)} {rr.band.name}</td> : <td key={m.id} className="py-1 px-2">not run</td> })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>}

      {/* pagination */}
      <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 screen-only">
        <p className="text-xs text-slate-600">
          {totalGroups === 0 ? (
            <>Showing <span className="font-semibold text-slate-900">0</span> students</>
          ) : (
            <>Showing <span className="font-semibold text-slate-900">{start + 1}–{end}</span> of <span className="font-semibold text-slate-900">{totalGroups}</span> student{totalGroups !== 1 ? 's' : ''}</>
          )}
        </p>
        <div className="flex items-center gap-1">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={safePage === 1} className="px-3 py-1.5 rounded-full border border-slate-200 bg-white text-sm font-medium disabled:opacity-40 hover:bg-slate-50">‹ Prev</button>
          <div className="hidden sm:flex items-center gap-1 mx-1">
            {pageList.map((p, i) => p === '…' ? <span key={'e' + i} className="px-1 text-slate-400">…</span> : (
              <button key={p} onClick={() => setPage(p)} className={`w-8 h-8 rounded-full text-sm font-semibold border ${p === safePage ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}>{p}</button>
            ))}
          </div>
          <span className="sm:hidden text-xs font-mono bg-slate-100 border border-slate-200 rounded-full px-2 py-1">{safePage} / {totalPages}</span>
          <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={safePage === totalPages} className="px-3 py-1.5 rounded-full border border-slate-200 bg-white text-sm font-medium disabled:opacity-40 hover:bg-slate-50">Next ›</button>
        </div>
      </div>

      {selectedRow >= 0 && selectedRow < rows.length && (
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-5 screen-only" aria-live="polite">
          {(() => { const row = rows[selectedRow]; const perModels = activeModels.length ? activeModels : models; return (
            <>
              <h3 className="text-sm font-bold tracking-tight text-slate-900">Row {selectedRow + 1} · {row.displayId}</h3>
              <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg bg-white border border-slate-200 p-3"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">GWA</dt><dd className="mt-1 font-medium text-slate-900">{fmtCell(row.gwa) ?? <span className="text-slate-400 text-xs">missing → in-graph fill</span>}</dd></div>
                <div className="rounded-lg bg-white border border-slate-200 p-3"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Failed / Dropped</dt><dd className="mt-1 font-medium text-slate-900">{fmtCell(row.failed) ?? '—'} / {fmtCell(row.dropped) ?? '—'}</dd></div>
                <div className="rounded-lg bg-white border border-slate-200 p-3"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Units / Year</dt><dd className="mt-1 font-medium text-slate-900">{fmtCell(row.units) ?? '—'} / {fmtCell(row.year) ?? '—'}</dd></div>
                <div className="rounded-lg bg-white border border-slate-200 p-3"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500" title="Subjects this semester (parsed from Final Grades)">n_subjects_t</dt><dd className="mt-1 font-medium text-slate-900">{fmtCell(row.nSubjects) ?? <span className="text-slate-400 text-xs">no parsable grades → in-graph fill</span>}</dd></div>
                <div className="rounded-lg bg-white border border-slate-200 p-3"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500" title="Mean final grade (parsed from Final Grades)">mean_grade_t</dt><dd className="mt-1 font-medium text-slate-900">{fmtCell(row.meanGrade) ?? <span className="text-slate-400 text-xs">no parsable grades → in-graph fill</span>}</dd></div>
                <div className="rounded-lg bg-white border border-slate-200 p-3"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500" title="Failed subjects in grades string (grade exactly 5.0)">n_failed_grades_t</dt><dd className="mt-1 font-medium text-slate-900">{fmtCell(row.nFailedGrades) ?? <span className="text-slate-400 text-xs">no parsable grades → in-graph fill</span>}</dd></div>
                <div className="rounded-lg bg-white border border-slate-200 p-3"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Program</dt><dd className="mt-1 font-medium text-slate-900">{row.program || <span className="text-slate-400 text-xs">missing → in-graph fill</span>}</dd></div>
                <div className="rounded-lg bg-white border border-slate-200 p-3"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Enrollment</dt><dd className="mt-1 font-medium text-slate-900">{row.enrollHist || <span className="text-slate-400 text-xs">missing</span>}</dd></div>
                <div className="rounded-lg bg-white border border-slate-200 p-3"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Previous standing</dt><dd className="mt-1 font-medium text-slate-900">{row.prevStanding || <span className="text-slate-400 text-xs">missing</span>}</dd></div>
                <div className="rounded-lg bg-white border border-slate-200 p-3 sm:col-span-2">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500" title="Business subject grade parsed from Final Grades">Business grade (BUSP)</dt>
                  <dd className="mt-1 font-medium text-slate-900">{Number.isFinite(row.businessGrade) ? row.businessGrade : <span className="text-slate-400 text-xs">no BUSP grade in this record</span>}</dd>
                </div>
              </dl>
              {row.subjectGrades?.length > 0 && (
                <div className="rounded-lg bg-white border border-slate-200 p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Subject grades (parsed from Final Grades)</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {row.subjectGrades.map((s, i) => (
                      <span key={i} className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs ${/^BUSP$/i.test(s.code) ? 'bg-indigo-50 border-indigo-200 text-indigo-900 font-bold' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                        <span className="font-mono">{s.code}</span><span className="tabular-nums">: {s.grade}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-4 rounded-xl bg-white border border-slate-200 p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Model outputs · class 1 = at-risk</p>
                <ul className="mt-2 space-y-2">
                  {perModels.map((m) => { const r = results[m.id] ? results[m.id][selectedRow] : null; return <li key={m.id} className="flex items-center justify-between gap-3 text-sm border border-slate-100 rounded-lg px-3 py-2 bg-slate-50"><span className="font-medium text-slate-800">{m.label}</span>{r ? <span className="flex items-center gap-2 tabular-nums">label <strong>{r.label}</strong> · {RiskBands.fmtProba(r.proba)} <BandPill band={r.band} /></span> : <span className="text-slate-500 text-xs">not run</span>}</li> })}
                </ul>
              </div>
              <RowExplanation row={row} results={results} models={allModels} selectedIndex={selectedRow} />

              <div className="mt-4 rounded-xl bg-amber-50 border border-amber-200 p-4">
                <p className="text-sm font-bold text-amber-900">Signals — association only, not model explanations</p>
                <ul className="mt-2 list-disc ml-5 space-y-1 text-sm text-amber-900">
                  {SignalNotes.forRow(row).map((n, idx) => <li key={idx}>{n}</li>)}
                </ul>
              </div>
            </>
          )})()}
        </div>
      )}
    </section>
  )
}
