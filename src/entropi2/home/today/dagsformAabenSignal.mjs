// 3063: QuickLogs melder, at den fulde dagsform er åben; kortet "I dag" skjuler da sin "Udfyld dagsform".
// Kun i hukommelsen; intet gemmes og intet læses i databasen.
let aaben = false
const lyttere = new Set()
export function saetDagsformAaben(value) {
  const next = value === true
  if (next === aaben) return
  aaben = next
  for (const lytter of [...lyttere]) lytter(aaben)
}
export function erDagsformAaben() { return aaben }
export function lytDagsformAaben(lytter) { lyttere.add(lytter); return () => { lyttere.delete(lytter) } }
