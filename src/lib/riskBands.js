import { AppConfig } from '../config.js'

export const RiskBands = {
  bandOf(p) {
    const bands = AppConfig.bands
    for (let i = 0; i < bands.length; i++) {
      if (p <= bands[i].max + 1e-12) return bands[i]
    }
    return bands[bands.length - 1]
  },
  fmtProba(p) {
    return (Math.round(p * 10000) / 10000).toFixed(4)
  },
  // Human-readable cutoff that turned a probability into a band.
  bandRule(p) {
    const band = RiskBands.bandOf(p)
    const [low, medium] = AppConfig.bands
    if (band.name === 'Low') return `${RiskBands.fmtProba(p)} ≤ ${low.max} → Low`
    if (band.name === 'Medium') return `${medium.min} ≤ ${RiskBands.fmtProba(p)} ≤ ${medium.max} → Medium`
    return `${RiskBands.fmtProba(p)} ≥ ${AppConfig.bands[2].min} → High`
  },
}
