// Ordre 4416: én gældende kostplan pr. dag. Marc 18. dec.: kosten kom med retter, der ikke var handlet ind til.
// Står der flere godkendte planer for samme dag (fx samme uge sendt to gange), gælder den med senest gældende dato
// (effective_from) og derefter den senest godkendte (approved_at med mikrosekunder). Atletens Kost, Hjem, indkøb,
// ugeoversigten, coachens kostuge og historikken vælger alle her. Ingen kopier af reglen andre steder.

const STEMPEL = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/

// approved_at som heltal i mikrosekunder; null, når tiden ikke kan læses.
export function godkendtStempel(value) {
  const match = typeof value === 'string' && value.match(STEMPEL)
  if (!match) return null
  const ms = Date.parse(`${match[1]}T${match[2]}${match[4]}`)
  if (!Number.isFinite(ms)) return null
  return BigInt(ms) * 1000n + BigInt((match[3] ?? '').padEnd(6, '0'))
}

const tid = value => typeof value === 'bigint' ? value : typeof value === 'string' ? godkendtStempel(value) : null
// Negativ, når x gælder før y. Ukendt godkendelsestid tæller som ældst.
export function gaeldendeFoerst(x, y) {
  const fra = String(y.fra ?? '').localeCompare(String(x.fra ?? ''))
  if (fra) return fra
  const a = tid(x.godkendt), b = tid(y.godkendt)
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return a > b ? -1 : 1
}

// Kandidaterne sorteret med den gældende først. noegle(k) giver { fra, godkendt }.
export function sorterGaeldende(kandidater, noegle) {
  return [...kandidater].sort((x, y) => gaeldendeFoerst(noegle(x), noegle(y)))
}

// Den gældende kandidat, eller null. tvetydig er sand, når to forskellige står helt lige (samme dato og tid).
export function gaeldende(kandidater, noegle) {
  const [valgt, naeste] = sorterGaeldende(kandidater, noegle)
  return { valgt: valgt ?? null, tvetydig: Boolean(naeste) && gaeldendeFoerst(noegle(valgt), noegle(naeste)) === 0 }
}

// Skrivning: når nye planer er sendt, arkiveres ældre godkendte planer for samme atlet og samme dage.
// I databasen gør godkendelsestriggeren det samme i transaktionen (migration 20261218213000); her rydder
// appen selv op, så det også virker, før migrationen er kørt. Kun coachens egne atleter (RLS-politikken archive).
export async function arkiverAeldreGodkendte({ client, athleteId, beholdt }) {
  const dage = [...new Set(beholdt.map(b => b.date))]
  if (!dage.length) return 0
  const behold = new Set(beholdt.map(b => b.planId))
  const svar = await client.from('kostplan_v1_plans').select('id,valid_from').eq('athlete_id', athleteId)
    .eq('status', 'godkendt').in('valid_from', dage).limit(501)
  if (svar?.error || !Array.isArray(svar?.data)) throw Error('De ældre planer kunne ikke læses.')
  const gamle = svar.data.filter(p => !behold.has(p.id))
  for (const p of gamle) {
    const result = await client.from('kostplan_v1_plans').update({ status: 'arkiveret' }).eq('id', p.id).eq('status', 'godkendt').select('id')
    if (result?.error) throw Error('En ældre plan blev ikke arkiveret.')
  }
  return gamle.length
}
