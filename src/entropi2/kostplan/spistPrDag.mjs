// 4345 (Marc 15. dec. 21:10: hver oplysning ét sted): summen pr. dato af kostrækker.
// Atletens Ugen (loggetPrDag) og coachens Kostlog mod planen bruger samme sum. Eget modul uden imports, så coachens chunk ikke vokser.
export function spistPrDag(raekker, datoer) {
  const dates = new Set(datoer), ud = new Map()
  for (const r of Array.isArray(raekker) ? raekker : []) {
    if (!dates.has(r?.date)) continue
    const f = ud.get(r.date) ?? { kcal: 0, protein: 0 }
    const plus = (n, v) => (n === null || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : n + Number(v))
    ud.set(r.date, { kcal: plus(f.kcal, r.kcal), protein: plus(f.protein, r.protein) })
  }
  return ud
}
