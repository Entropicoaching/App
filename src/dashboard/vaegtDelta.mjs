// Ordre 3540: vægtændring til AI-rapporten. En ændring, der afrundes til nul, vises som 0.0 uden fortegn.
export function vaegtDelta(start, slut) {
  if (start == null || slut == null) return null
  const tekst = (slut - start).toFixed(1)
  return Number(tekst) === 0 ? '0.0' : tekst
}
export function vaegtDeltaTekst(delta) {
  if (delta == null) return null
  return `${Number(delta) > 0 ? '+' : ''}${delta}kg`
}
