// College-data constraint (panel request): senior-high records (GRADE 11/12,
// or any "GRADE <n>") must never be scored by the academic-risk models.
// The rule keys on the program string, not Year Level — a few college rows
// legitimately carry year level 0.
//
// No retraining and no ONNX contract change: the graphs still contain the
// GRADE 11/12 one-hot slots, but non-college rows are filtered before any
// tensor is built, so those slots can never fire.

import contract from '../../models/onnx_inputs.json' with { type: 'json' }

const NON_COLLEGE_RE = /^grade\s*\d+$/i

const normalize = (s) => String(s == null ? '' : s)
  .toLowerCase()
  .replace(/[_/\\]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()

const COLLEGE_PROGRAMS = new Set(
  contract.categorical_vocabularies['Course/Program Enrolled'].vocabulary
    .filter((v) => !NON_COLLEGE_RE.test(v))
    .map(normalize)
)

// Real degree programs present in the CSV but absent from the trained one-hot
// vocabulary. They are college records, so they must not be flagged as invalid;
// the models simply encode them as an all-zero category slice.
const EXTRA_COLLEGE_PROGRAMS = new Set(['bsba fm'])

export const CollegeDataGuard = {
  normalize,

  // Only an explicit "GRADE <n>" program is non-college. Unrecognized values
  // stay in the accepted set but are reported (the graph encodes them as an
  // all-zero one-hot slice).
  isNonCollege(row) {
    return NON_COLLEGE_RE.test(normalize(row && row.program))
  },

  classify(row) {
    const p = normalize(row && row.program)
    if (NON_COLLEGE_RE.test(p)) return 'non-college'
    if (p === '' || COLLEGE_PROGRAMS.has(p) || EXTRA_COLLEGE_PROGRAMS.has(p)) return 'college'
    return 'unrecognized'
  },

  partition(rows) {
    const accepted = []
    const excluded = []
    const unrecognized = new Set()
    rows.forEach((row, index) => {
      const kind = this.classify(row)
      if (kind === 'non-college') {
        excluded.push({ index, program: row.program, displayId: row.displayId })
      } else {
        accepted.push(row)
        if (kind === 'unrecognized') unrecognized.add(row.program || '(empty)')
      }
    })
    return {
      accepted,
      excluded,
      unrecognizedPrograms: Array.from(unrecognized).sort(),
      summary: {
        input_rows: rows.length,
        accepted_rows: accepted.length,
        excluded_non_college_rows: excluded.length,
        excluded_programs: Array.from(new Set(excluded.map((e) => e.program))).sort(),
        excluded_sample_ids: excluded.slice(0, 10).map((e) => e.displayId),
        unrecognized_programs: Array.from(unrecognized).sort(),
        rule: 'program matching /^grade \\d+$/i is excluded before inference',
      },
    }
  },
}
