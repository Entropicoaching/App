// Ordre 4300 (overdragelsen 14. dec., prioritet 5: "Træning: fremgang og top set"): ved top set i enkel visning står
// én kort linje med seneste top set og ændringen siden ugen før; ét tryk folder ugerne ud. Samme regler og samme
// tal som fremgangen i passet (4228, hovedloeftUger): kun tunge sæt af de fire hovedløft.
// Kun loggede sæt: Hjems opslag af seneste sæt pr. navn (lastSetsByName) plus ugens egne logs. Under 2 uger: intet.
// Forskel fra passet: i enkel visning gemmer både kryds og "Pas lavet" planens tal med mærket "Pas lavet" (Marc 7. dec.:
// "så antager den bare man har løftet de vægte der stod"). Atleten har selv bekræftet sættet, så det tæller her som løftet;
// ellers så en løfter i enkel visning aldrig sine egne uger (kontrol 4300).
import { erAntagetSaet, hovedloeftFamilie } from '../../exerciseProgress.js'
import { ugenoegle } from '../../volume/ugenoegle.js'
import { planKg } from '../../planKg.mjs'
import { hovedloeftUger, ugeTekst } from '../session/fremgang/topSetFremgang.mjs'

const loeftet = r => r.antaget === true || erAntagetSaet(r) ? { ...r, antaget: false, note: null } : r
const noegle = r => r.id != null ? `id:${r.id}` : `${r.logged_at}|${r.set_number}|${r.weight}|${r.reps_completed}`

// historik: { foldet navn: [sæt] } fra readHomeLastSets; logs: ugens exercise_logs; exercises: alle ugens øvelser.
// Giver { familie: [{ uge, weight, reps, e1rm }] } nyeste uge først, kun løft med mindst 2 uger.
export function topSetUger({ historik, logs, exercises, now }) {
  const navnFor = new Map((Array.isArray(exercises) ? exercises : []).map(ex => [ex?.id, ex?.name]))
  const set = new Map()
  for (const [navn, rows] of Object.entries(historik && typeof historik === 'object' ? historik : {}))
    for (const r of Array.isArray(rows) ? rows : []) if (r) set.set(noegle(r), { ...loeftet(r), exercises: { name: navn } })
  for (const r of Array.isArray(logs) ? logs : []) {
    const navn = navnFor.get(r?.exercise_id)
    if (typeof navn === 'string') set.set(noegle(r), { ...loeftet(r), exercises: { name: navn } })
  }
  const ud = {}
  for (const loeft of hovedloeftUger([...set.values()], { now: now instanceof Date ? now.getTime() : now }))
    if (loeft.uger.length >= 2) ud[loeft.key] = loeft.uger
  return ud
}

// Hvilke øvelser i passet får linjen: top settet (fremhævet) i et hovedløft, ellers løftets første række i passet.
export function fremgangsKort(exercises, fremhaevet) {
  const ud = new Map()
  const liste = Array.isArray(exercises) ? exercises : []
  for (const ex of liste) {
    const familie = hovedloeftFamilie(ex?.name)
    if (!familie || ud.has(familie)) continue
    const top = liste.find(e => hovedloeftFamilie(e?.name) === familie && fremhaevet?.has?.(e?.id))
    ud.set(familie, (top ?? ex).id)
  }
  return new Map([...ud].map(([familie, id]) => [id, familie]))
}

const tal = v => String(planKg(v))
const fortegn = n => n > 0 ? '+' : '−'
// Mandag 7 dage før ugen: forrige kalenderuge.
const ugeFoer = uge => {
  const [aar, nr] = [Number(uge.slice(0, 4)), Number(uge.slice(6))]
  const jan4 = new Date(Date.UTC(aar, 0, 4)), mandag = new Date(jan4)
  mandag.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + 7 * (nr - 1) - 7)
  return ugenoegle(mandag.toISOString().slice(0, 10))
}

// "Sidst 150 kg × 3 · +2,5 kg fra sidste uge". Samme kg: ændringen i reps. Uge med hul: "fra uge 48".
export function topSetLinje(uger) {
  if (!Array.isArray(uger) || uger.length < 2) return null
  const [nu, foer] = uger
  const siden = ugeFoer(nu.uge) === foer.uge ? 'sidste uge' : ugeTekst(foer.uge).toLowerCase()
  const kg = Math.round((nu.weight - foer.weight) * 10) / 10, reps = nu.reps - foer.reps
  const aendring = kg !== 0 ? `${fortegn(kg)}${tal(Math.abs(kg))} kg fra ${siden}`
    : reps !== 0 ? `${fortegn(reps)}${Math.abs(reps)} ${Math.abs(reps) === 1 ? 'rep' : 'reps'} fra ${siden}`
    : `samme som ${siden}`
  return `Sidst ${tal(nu.weight)} kg × ${nu.reps} · ${aendring}`
}
