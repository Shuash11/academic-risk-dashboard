// Per-row model computation reconstruction. Feature B.
//
// Every value comes from public/data/model_explain.json, which is extracted
// from the deployed ONNX graphs by training/export_explain.py. The math here
// mirrors the graph ops exactly (verified against onnxruntime in
// training/verify_explain.py). ONNX output remains authoritative; RF shows a
// sample of real trees, not the full 200-tree ensemble.

const NUMERIC_KEYS = ['gwa', 'failed', 'dropped', 'units', 'year', 'nSubjects', 'meanGrade', 'nFailedGrades']
const NUMERIC_LABELS = ['GWA', 'Failed courses', 'Dropped courses', 'Units taken', 'Year level', 'n_subjects_t', 'mean_grade_t', 'n_failed_grades_t']
const CATEGORICAL_KEYS = ['program', 'enrollHist', 'prevStanding']
const CATEGORICAL_LABELS = ['Program', 'Enrollment', 'Standing']
const f32 = (v) => Math.fround(v)

function sigmoid(z) {
  return 1 / (1 + Math.exp(-z))
}

function logSumExp(values) {
  const max = Math.max(...values)
  return max + Math.log(values.reduce((s, v) => s + Math.exp(v - max), 0))
}

// Convert one raw row into the graph's transformed feature vector (feature
// count comes from the ONNX preprocessing categories, currently 45).
// Returns the intermediate values too, so the UI can show the real computation.
export function buildVector(row, prep) {
  const numeric = []
  const numericSteps = []
  NUMERIC_KEYS.forEach((key, i) => {
    const raw = row[key]
    const isMissing = !(typeof raw === 'number' && isFinite(raw))
    const imputed = isMissing ? prep.numericImpute[i] : f32(raw)
    const scaled = f32(f32(imputed - prep.numericOffset[i]) * prep.numericScale[i])
    numeric.push(scaled)
    numericSteps.push({ label: NUMERIC_LABELS[i], raw, isMissing, imputed, offset: prep.numericOffset[i], scale: prep.numericScale[i], scaled })
  })

  const categoricalSteps = []
  const oneHot = []
  CATEGORICAL_KEYS.forEach((key, i) => {
    const rawValue = String(row[key] == null ? '' : row[key]).trim()
    const value = rawValue === '' ? prep.fillStrings[i] : rawValue
    const cats = prep.categories[i]
    const index = cats.indexOf(value)
    const bits = cats.map((_, j) => (j === index ? 1 : 0))
    categoricalSteps.push({ label: CATEGORICAL_LABELS[i], raw: rawValue, used: value, index, categoryCount: cats.length })
    for (const bit of bits) oneHot.push(bit)
  })

  return { vector: numeric.concat(oneHot), numericSteps, categoricalSteps }
}

export function transformedNames(prep) {
  const names = NUMERIC_LABELS.slice()
  CATEGORICAL_KEYS.forEach((key, i) => {
    prep.categories[i].forEach((cat) => names.push(`${CATEGORICAL_LABELS[i]}=${cat}`))
  })
  return names
}

// Binary Logistic Regression: the graph applies sigmoid to ONE score built
// from the positive-class coefficients (verified against ONNX to ~3e-8).
export function explainLR(vector, params, names) {
  const d = vector.length
  const weights = params.coefficients.slice(d)
  let score = params.intercepts[1]
  const contributions = []
  for (let j = 0; j < d; j++) {
    const contribution = f32(weights[j] * vector[j])
    score = f32(score + contribution)
    contributions.push({ name: names[j], value: vector[j], weight: weights[j], contribution })
  }
  const proba1 = sigmoid(score)
  return {
    kind: 'lr',
    score,
    proba1,
    proba: [1 - proba1, proba1],
    label: proba1 >= 0.5 ? 1 : 0,
    contributions,
    formula: 'z = b + Σ(wᵢ × xᵢ) · P(at-risk) = 1 / (1 + e⁻ᶻ)',
  }
}

// Gaussian Naive Bayes: log prior + sum of per-feature Gaussian log-likelihoods,
// then softmax. Zero-variance one-hot features contribute 0 on an exact match.
export function explainNB(vector, params, names) {
  const theta = params.theta
  const sigma = params.sigma
  const d = vector.length
  const perFeature = []
  const scores = []
  for (let c = 0; c < 2; c++) {
    const contributions = []
    let total = params.jointi[c]
    for (let j = 0; j < d; j++) {
      const s = sigma[c * d + j]
      const delta = f32(vector[j] - theta[c * d + j])
      let contribution
      if (s <= 0) contribution = Math.abs(delta) < 1e-6 ? 0 : -1e9
      else contribution = f32(-0.5 * (f32(f32(delta * delta) / s) + Math.log(2 * Math.PI * s)))
      total = f32(total + contribution)
      contributions.push({ name: names[j], value: vector[j], mean: theta[c * d + j], variance: s, contribution })
    }
    scores.push(total)
    perFeature.push(contributions)
  }
  const norm = logSumExp(scores)
  const logProba = scores.map((s) => s - norm)
  const proba = logProba.map((s) => Math.exp(s))
  return {
    kind: 'nb',
    logPrior: params.jointi,
    logScores: scores,
    logProba,
    proba,
    label: proba[1] >= proba[0] ? 1 : 0,
    perFeature,
    formula: 'log P(c|x) = log P(c) + Σ [ −½·((xᵢ−μᵢ,c)²/σᵢ,c + ln(2πσᵢ,c)) ]',
  }
}

function walkTree(tree, vector, names, treeCount = 1) {
  const byId = new Map(tree.nodes.map((n) => [n.id, n]))
  let node = byId.get(tree.root)
  const path = []
  let guard = 0
  while (node && node.mode !== 'LEAF' && guard++ < 10000) {
    const value = vector[node.f]
    const goTrue = value <= node.v
    path.push({ name: names[node.f] || `feature ${node.f}`, value, threshold: node.v, goTrue })
    node = byId.get(goTrue ? node.t : node.n)
  }
  const leafClasses = node ? (tree.classes || []).filter((c) => c.node === node.id) : []
  const weight = leafClasses.length ? leafClasses[0].w : 0
  // ONNX stores each tree's leaf probability divided by the ensemble size;
  // multiplying by the tree count recovers that tree's real probability.
  const positive = Number.isFinite(weight) ? Math.min(1, Math.max(0, weight * treeCount)) : 0
  return { path, leafId: node ? node.id : null, storedWeight: weight, positive, proba: [1 - positive, positive] }
}

export function explainTree(vector, params, names) {
  const tree = params.trees[0]
  const result = walkTree(tree, vector, names, 1)
  return {
    kind: 'dt',
    trees: [{ treeId: tree.treeId, ...result }],
    proba: result.proba,
    label: result.positive >= 0.5 ? 1 : 0,
    formula: 'follow each split xᵢ ≤ threshold → leaf; leaf stores P(at-risk)',
  }
}

export function explainRF(vector, params, names) {
  const totalTrees = params.totalTrees || 200
  const trees = params.trees.map((tree) => ({ treeId: tree.treeId, ...walkTree(tree, vector, names, totalTrees) }))
  const mean = trees.reduce((s, t) => s + t.positive, 0) / (trees.length || 1)
  return {
    kind: 'rf',
    trees,
    sampled: trees.length,
    totalTrees,
    positive: mean,
    proba: [1 - mean, mean],
    label: mean >= 0.5 ? 1 : 0,
    formula: 'each tree\'s leaf probability = stored weight × number of trees; shown trees are a real sample, the ONNX ensemble output is authoritative',
  }
}

export function explainRow(row, bundle, modelId) {
  const params = bundle.models[modelId]
  if (!params) return null
  const built = buildVector(row, params.preprocessing)
  const names = transformedNames(params.preprocessing)
  let explanation = null
  if (modelId === 'logistic_regression') explanation = explainLR(built.vector, params, names)
  else if (modelId === 'naive_bayes') explanation = explainNB(built.vector, params, names)
  else if (modelId === 'decision_tree') explanation = explainTree(built.vector, params, names)
  else if (modelId === 'random_forest') explanation = explainRF(built.vector, params, names)
  return { ...explanation, built, modelId }
}
