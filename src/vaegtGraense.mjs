// Ordre 3234 (fund F27): én fælles rimelighedsregel for kropsvægt i alle levende vægtfelter.
// Under 30 eller over 250 kg gemmes ikke. Mere end 3 kg fra sidste vejning kræver ét ekstra tryk.
export const VAEGT_MIN = 30
export const VAEGT_MAX = 250
export const VAEGT_SPRING = 3
export const VAEGT_TJEK_TEKST = 'Tjek tallet'
export const VAEGT_SPOERG_TEKST = 'Gem alligevel?'

export function vaegtIGraense(kg) {
  return Number.isFinite(kg) && kg >= VAEGT_MIN && kg <= VAEGT_MAX
}

// kg: tallet atleten har tastet; sidsteKg: sidste vejning (eller null). Returnerer 'ok', 'tjek' eller 'spoerg'.
export function vaegtVurdering(kg, sidsteKg = null) {
  if (!vaegtIGraense(kg)) return 'tjek'
  if (Number.isFinite(sidsteKg) && sidsteKg > 0 && Math.abs(kg - sidsteKg) > VAEGT_SPRING + 1e-9) return 'spoerg'
  return 'ok'
}

// Seneste vejning før i dag (rækker nyeste først eller i vilkårlig rækkefølge).
export function sidsteVaegt(rows, todayStr) {
  let best = null
  for (const row of Array.isArray(rows) ? rows : []) {
    const kg = Number(row?.weight)
    if (!Number.isFinite(kg) || kg <= 0 || typeof row?.logged_at !== 'string' || row.logged_at >= todayStr) continue
    if (!best || row.logged_at > best.day) best = { day: row.logged_at, kg }
  }
  return best ? best.kg : null
}
