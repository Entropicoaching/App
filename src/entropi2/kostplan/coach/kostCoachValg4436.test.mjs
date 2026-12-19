// Ordre 4436 (Marc 18. dec. kl. 21:24: "der skal være både en kontrol men også en mulighed for individuel variation").
// Coachens Kost-fane viser pr. måltid, hvilken ret atleten har valgt (eller "Ikke valgt endnu"), og atletens ønsker.
// Kun læsning. Uden valgtabellerne (prod før migration 4423) vises intet ekstra og ingen fejl. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const D = '2026-12-19'
const plus = n => new Date(Date.parse(D + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const id = n => `44360000-0000-4000-8000-${String(n).padStart(12, '0')}`
const athlete = { id: id(1), name: 'Prøveatlet' }
const vare = (name, protein, kcal, grams = 150) => ({ grams, food: { name, nutrientsPer100g: { energyKcal: kcal, proteinG: protein } } })
const ret = (name, ...portions) => ({ name, portions })
const MAALTIDER = [
  [ret('Morgenmad', vare('Skyr', 11, 60, 250), vare('Havregryn', 13, 370, 60)), ret('Morgenmad', vare('Æg', 13, 140, 120), vare('Rugbrød', 6, 220, 80))],
  [ret('Frokost', vare('Kyllingebryst', 23, 110), vare('Ris kogt', 3, 130, 200)), ret('Frokost', vare('Tun i vand', 24, 100), vare('Pasta kogt', 5, 150, 200))],
  [ret('Aftensmad', vare('Laks fersk', 20, 200), vare('Kartofler', 2, 80, 250)), ret('Aftensmad', vare('Hakket oksekød 8 %', 20, 150), vare('Bulgur kogt', 4, 110, 200))],
]
const versioner = [0, 1, 2, 3, 4, 5, 6].map(i => ({ id: id(100 + i), plan_id: id(200 + i), version_no: 1, meals: MAALTIDER.map(m => m[0]) }))
const plans = versioner.map((v, i) => ({ id: v.plan_id, athlete_id: athlete.id, valid_from: plus(i + 2), status: 'godkendt' }))
const alternativer = versioner.flatMap(v => MAALTIDER.flatMap((alts, j) => alts.map((meal, k) => ({ version_id: v.id, dagtype: 0, maaltid_nr: j, alternativ_nr: k, meal }))))
// Morgenmad og aftensmad er valgt (ret 2 og ret 1), frokost ikke.
const valg = versioner.flatMap(v => [{ version_id: v.id, maaltid_nr: 0, alternativ_nr: 1 }, { version_id: v.id, maaltid_nr: 2, alternativ_nr: 0 }])
const oensker = [
  { athlete_id: athlete.id, slags: 'tekst', tekst: 'Mere fisk', maaltid: null, varer: null, created_at: '2026-12-18T10:00:00Z' },
  { athlete_id: athlete.id, slags: 'vil_ikke', varer: ['Rosenkål'], maaltid: null, tekst: null, created_at: '2026-12-18T09:00:00Z' },
]

// Falsk klient: svarer pr. tabel og husker alle kald, så prøven kan se, at intet skrives.
function klient(tabeller, { fejl = false } = {}) {
  const kald = []
  const from = tabel => {
    const filtre = []
    const q = {
      select: () => q, gt: () => q, limit: () => q, order: () => q,
      eq: (k, v) => (filtre.push(r => r[k] === v), q),
      in: (k, vs) => (filtre.push(r => vs.includes(r[k])), q),
      then: (ok, nej) => Promise.resolve(fejl || !(tabel in tabeller)
        ? { data: null, error: { code: '42P01', message: `relation "public.${tabel}" does not exist` } }
        : { data: tabeller[tabel].filter(r => filtre.every(f => f(r))), error: null }).then(ok, nej),
    }
    for (const skriv of ['insert', 'upsert', 'update', 'delete']) q[skriv] = () => { kald.push(skriv + ' ' + tabel); return q }
    kald.push('from ' + tabel)
    return q
  }
  return { from, kald }
}
const fuld = () => klient({ kost_valg_v1_alternativer: alternativer, kostplan_v1_versions: versioner, kostplan_v1_plans: plans, kost_valg_v1_valg: valg, kost_oensker_v1: oensker })

test('4436: coachen ser pr. måltid atletens valgte ret, "Ikke valgt endnu" og ønskerne', async () => {
  const { laesCoachValg, coachValgView, IKKE_VALGT_ENDNU } = await import('./KostCoachValg4436.mjs')
  const c = fuld()
  const model = await laesCoachValg({ client: c, athlete, today: D })
  assert.deepEqual(model.maaltider.map(m => [m.navn, m.valgt]), [
    ['Morgenmad', 'Æg med rugbrød'], ['Frokost', null], ['Aftensmad', 'Laks fersk med kartofler']])
  assert.deepEqual(model.oensker, ['Ønsker: Mere fisk', 'Vil ikke have: Rosenkål'])
  const html = renderToStaticMarkup(coachValgView(model))
  for (const tekst of ['Atletens valg', 'Morgenmad', 'Æg med rugbrød', 'Frokost', IKKE_VALGT_ENDNU, 'Laks fersk med kartofler', 'Mere fisk', 'Rosenkål'])
    assert.ok(html.includes(tekst), tekst)
  assert.equal(IKKE_VALGT_ENDNU, 'Ikke valgt endnu')
  assert.deepEqual(c.kald.filter(k => !k.startsWith('from ')), [], 'coachens visning skriver intet')
})

test('4436: en uge, der er startet, vises stadig for coachen (valgene gælder hele ugen)', async () => {
  const { laesCoachValg } = await import('./KostCoachValg4436.mjs')
  const startet = plans.map((p, i) => ({ ...p, valid_from: plus(i - 3) }))
  const c = klient({ kost_valg_v1_alternativer: alternativer, kostplan_v1_versions: versioner, kostplan_v1_plans: startet, kost_valg_v1_valg: valg, kost_oensker_v1: [] })
  const model = await laesCoachValg({ client: c, athlete, today: D })
  assert.equal(model.maaltider.length, 3)
  assert.equal(model.maaltider.filter(m => m.valgt).length, 2)
})

test('4436: uden valgtabellerne (før migration 4423) vises intet og intet kaster', async () => {
  const { laesCoachValg, coachValgView } = await import('./KostCoachValg4436.mjs')
  assert.equal(await laesCoachValg({ client: klient({ kostplan_v1_versions: versioner, kostplan_v1_plans: plans }), athlete, today: D }), null)
  assert.equal(await laesCoachValg({ client: klient({}, { fejl: true }), athlete, today: D }), null)
  assert.equal(await laesCoachValg({ client: null, athlete, today: D }), null)
  assert.equal(coachValgView(null), null)
  assert.equal(coachValgView({ maaltider: [], oensker: [] }), null)
})

test('4436: kun ønsker uden retter at vælge imellem giver kun ønskelisten', async () => {
  const { laesCoachValg, coachValgView } = await import('./KostCoachValg4436.mjs')
  const c = klient({ kost_valg_v1_alternativer: [], kostplan_v1_versions: [], kostplan_v1_plans: [], kost_valg_v1_valg: [], kost_oensker_v1: oensker })
  const model = await laesCoachValg({ client: c, athlete, today: D })
  assert.deepEqual(model.maaltider, [])
  const html = renderToStaticMarkup(coachValgView(model))
  assert.ok(html.includes('Mere fisk') && !html.includes('Ikke valgt endnu'))
})

test('4436: Kost-fanen kobler den nye komponent; AthleteView og Dashboard er urørte', () => {
  const kilde = readFileSync(new URL('./KostFaneUge.mjs', import.meta.url), 'utf8')
  assert.match(kilde, /import KostCoachValg4436 from '\.\/KostCoachValg4436\.mjs'/)
  assert.match(kilde, /h\(KostCoachValg4436, \{ client, athlete, today \}\)/)
  for (const fil of ['../../../AthleteView.jsx', '../../../Dashboard.jsx'])
    assert.ok(!readFileSync(new URL(fil, import.meta.url), 'utf8').includes('4436'), fil)
})

test('4436: modellen hentes kun, når fanen læser (ikke statisk i Kost-fanen)', () => {
  const kilde = readFileSync(new URL('./KostCoachValg4436.mjs', import.meta.url), 'utf8')
  assert.ok(!/^import .*vaelgModel4424/m.test(kilde))
  assert.ok(kilde.includes("import('../atlet/vaelgModel4424.mjs')"))
})
