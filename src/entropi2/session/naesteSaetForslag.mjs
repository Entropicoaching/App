// Ordre 4209: forslag til næste sæt i passet ud fra det netop loggede sæts RPE.
// Samme regnemodel som appens forslag fra sidste pas (laesninger.js suggestNextWeight):
// 3 % pr. RPE-trin mod planens RPE, afrundet til 2,5 kg. Ingen ny model.
import { erAntagetSaet } from '../../exerciseProgress.js'

const tal = v => v == null || v === '' ? null : Number(String(v).replace(',', '.'))

export const rundTil25 = w => Math.round(w / 2.5) * 2.5

export function rpeVaegt(weight, rpe, targetRpe) {
  const w = tal(weight), r = tal(rpe), t = tal(targetRpe)
  if (![w, r, t].every(Number.isFinite) || w <= 0) return null
  const forslag = rundTil25(w * (1 + (t - r) * 0.03))
  return forslag > 0 ? forslag : null
}

// Seneste loggede sæt af samme øvelse før næste sæt; kun med atletens egen RPE og planlagt RPE.
export function naesteSaetForslag({ logs, next, targetRpe }) {
  if (!next?.exercise || !Number.isFinite(tal(targetRpe))) return null
  const log = (logs || []).filter(l => l.exercise_id === next.exercise.id && !l.skipped && l.set_number < next.setNumber)
    .sort((a, b) => b.set_number - a.set_number)[0]
  if (!log || tal(log.rpe_actual) == null || erAntagetSaet(log)) return null
  const weight = rpeVaegt(log.weight, log.rpe_actual, targetRpe)
  if (weight == null) return null
  return { weight, log, fromRpe: tal(log.rpe_actual), targetRpe: tal(targetRpe), setNumber: next.setNumber }
}
