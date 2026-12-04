// 2918: markering af saet hvor logget RPE ligger mindst 1 over planlagt RPE.
// Ren hjaelper uden import; bruges af LogTab.
export function rpeOverMaal(actual, planned) {
  if (actual == null || planned == null || actual === '' || planned === '') return false
  const a = Number(actual), p = Number(planned)
  if (!Number.isFinite(a) || !Number.isFinite(p)) return false
  return a - p >= 1
}
export const RPE_OVER_MAAL_TEKST = 'over mål'
