// Ordre 4445 (Marc 18. dec. kl. 21:24: "der skal være både en kontrol men også en mulighed for individuel variation på dagen").
// Coachens Kost-fane viser pr. dag i den sendte uge, hvad atleten tilpassede (kost_dag_afvigelser_v1). Kun læsning.
// Ingen afvigelser eller ingen tabel: intet vises og intet kaster. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'

const FRA = '2026-12-14'
const id = n => `44450000-0000-4000-8000-${String(n).padStart(12, '0')}`
const athlete = { id: id(1), name: 'Prøveatlet' }
const fremmed = id(2)
const foods = [{ name: 'Laks fersk', grams: 150, kcal100: 200, protein100: 20 }, { name: 'Kartofler', grams: 250, kcal100: 80, protein100: 2 }]
const rows = [
  { athlete_id: athlete.id, dato: '2026-12-16', handlinger: [
    { type: 'ude', mealId: 'm2', skoen: 'normal', navn: 'Frokost' },
    { type: 'byt', mealId: 'm3', ret: { navn: 'Laks fersk og Kartofler', foods }, navn: 'Aftensmad' }] },
  { athlete_id: athlete.id, dato: '2026-12-15', handlinger: [{ type: 'spring', mealId: 'm4', navn: 'Mellemmåltid' }, { type: 'ukendt', mealId: 'x' }] },
  { athlete_id: athlete.id, dato: '2026-12-17', handlinger: [] },
  { athlete_id: athlete.id, dato: '2026-12-10', handlinger: [{ type: 'spring', mealId: 'm1', navn: 'Morgenmad' }] },
  { athlete_id: fremmed, dato: '2026-12-16', handlinger: [{ type: 'spring', mealId: 'm1', navn: 'Morgenmad' }] },
]

// Falsk klient: svarer pr. tabel med filtrene anvendt og husker kald, så prøven kan se, at intet skrives.
function klient(tabeller, { fejl = false } = {}) {
  const kald = []
  const from = tabel => {
    const filtre = []
    const q = {
      select: () => q, limit: () => q, order: () => q,
      eq: (k, v) => (filtre.push(r => r[k] === v), q),
      gte: (k, v) => (filtre.push(r => r[k] >= v), q),
      lte: (k, v) => (filtre.push(r => r[k] <= v), q),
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

test('4445: coachen ser pr. dag i den sendte uge, hvad atleten tilpassede', async () => {
  const { laesCoachDag, coachDagView } = await import('./KostCoachDag4445.mjs')
  const c = klient({ kost_dag_afvigelser_v1: rows })
  const dage = await laesCoachDag({ client: c, athlete, fra: FRA })
  assert.deepEqual(dage.map(d => [d.dato, d.tekst, d.linjer]), [
    ['2026-12-15', 'tir 15. dec.', ['Mellemmåltid: sprunget over']],
    ['2026-12-16', 'ons 16. dec.', ['Frokost: spist ude, normal', 'Aftensmad: byttet til Laks fersk og Kartofler']]])
  const html = renderToStaticMarkup(coachDagView(dage, FRA))
  for (const tekst of ['Atletens tilpassede dage, 14. til 20. dec.', 'ons 16. dec.', 'Frokost: spist ude, normal', 'Aftensmad: byttet til Laks fersk og Kartofler', 'Mellemmåltid: sprunget over'])
    assert.ok(html.includes(tekst), tekst)
  assert.ok(!html.includes('Morgenmad'), 'dage uden for ugen og fremmede atleter vises ikke')
  assert.deepEqual(c.kald, ['from kost_dag_afvigelser_v1'], 'coachens visning skriver intet')
})

test('4445: flyt, saml og spist ude med vare får hver sin linje', async () => {
  const { handlingLinje } = await import('./KostCoachDag4445.mjs')
  assert.equal(handlingLinje({ type: 'flyt', mealId: 'a', minut: 13 * 60, navn: 'Frokost' }), 'Frokost: flyttet til 13:00') // 4487: som ordren skriver det
  assert.equal(handlingLinje({ type: 'saml', mealId: 'a', medId: 'b', navn: 'Eftermiddag' }), 'Eftermiddag: slået sammen med næste måltid')
  assert.equal(handlingLinje({ type: 'ude', mealId: 'a', vare: { navn: 'Sushi, 10 stk.', kcal: 550, protein: 22 }, navn: 'Aftensmad' }), 'Aftensmad: spist ude, Sushi, 10 stk.')
  assert.equal(handlingLinje({ type: 'spring', mealId: 'a' }), 'Måltid: sprunget over')
  const { ugeTekst } = await import('./KostCoachDag4445.mjs')
  assert.equal(ugeTekst('2026-12-28'), '28. dec. til 3. jan.')
})

test('4445: ingen afvigelser, ingen tabel eller læsefejl: intet vises og intet kaster', async () => {
  const { laesCoachDag, coachDagView } = await import('./KostCoachDag4445.mjs')
  assert.deepEqual(await laesCoachDag({ client: klient({ kost_dag_afvigelser_v1: [] }), athlete, fra: FRA }), [])
  assert.equal(coachDagView([]), null)
  assert.equal(await laesCoachDag({ client: klient({}), athlete, fra: FRA }), null)
  assert.equal(await laesCoachDag({ client: klient({}, { fejl: true }), athlete, fra: FRA }), null)
  assert.equal(await laesCoachDag({ client: null, athlete, fra: FRA }), null)
  assert.equal(await laesCoachDag({ client: klient({ kost_dag_afvigelser_v1: rows }), athlete, fra: undefined }), null)
  assert.equal(coachDagView(null), null)
})

test('4445: Kost-fanen kobler komponenten ved siden af 4436 med den sendte uges start; AthleteView og Dashboard er urørte', () => {
  const kilde = readFileSync(new URL('./KostFaneUge.mjs', import.meta.url), 'utf8')
  assert.match(kilde, /import KostCoachDag4445 from '\.\/KostCoachDag4445\.mjs'/)
  assert.match(kilde, /h\(KostCoachValg4436, \{ client, athlete, today \}\),\s*\n\s*state\.week\?\.state === 'ready' && h\(KostCoachDag4445, \{ client, athlete, fra: state\.week\.start \}\)/)
  for (const fil of ['../../../AthleteView.jsx', '../../../Dashboard.jsx'])
    assert.ok(!readFileSync(new URL(fil, import.meta.url), 'utf8').includes('4445'), fil)
})

test('4445: Entropi 2s Kost & mål (ClaudeWeek) viser de tilpassede dage under den viste uge', () => {
  const kilde = readFileSync(new URL('./ClaudeWeek.mjs', import.meta.url), 'utf8')
  assert.match(kilde, /import KostCoachDag4445 from '\.\/KostCoachDag4445\.mjs'/)
  assert.match(kilde, /state\.week\.state === 'ready' && h\(KostCoachDag4445, \{ client, athlete, fra: state\.week\.start \}\)/)
})

test('4445: modellen hentes kun, når fanen læser (ikke statisk i Kost-fanen)', () => {
  const kilde = readFileSync(new URL('./KostCoachDag4445.mjs', import.meta.url), 'utf8')
  assert.ok(!/^import .*variation4425/m.test(kilde))
  assert.ok(kilde.includes("import('../atlet/variation4425.mjs')"))
})
