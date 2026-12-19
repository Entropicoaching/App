import test from 'node:test'
import assert from 'node:assert/strict'
import { FOODS } from './foedevarer/index.mjs'
import { catalogFoods } from './coach/model.mjs'
import { forslagSkabelon } from './coach/PortalPlan.mjs'
import { anbefaletAntal } from './maaltidsRegler.mjs'
import { lavUge } from '../../../scripts/kostplan/lav-uge.mjs'
import * as valg from './valg4423.mjs'
import { generateCoachValg } from './coach/coachValg4423.mjs'

// Ordre 4429 (Marc 18. dec.: atleten skal "selv vælge fx mellem 2 til 3 måltider"; 4423's genkontrol: ca. 10 % af
// måltiderne fik kun én ret, ca. 21 % med "vil ikke have" kyllingebryst, og intet loft over ønsker pr. atlet).
// Syntetiske mål, ingen rigtige data.
const foods = catalogFoods(FOODS)
const byId = new Map(FOODS.map(f => [f.id, f]))
const tomme = [[{ foodId: '' }], [{ foodId: '' }], [{ foodId: '' }]]
const FORDELING = { standard: [0.2, 0.5, 0.3], 'høj protein': [0.3, 0.4, 0.3], 'høj kulhydrat': [0.15, 0.6, 0.25], 'høj fedt': [0.2, 0.35, 0.45] }
const IKKE = { ingen: [], kyllingebryst: ['Kyllingebryst'], svinekød: ['Svinekød mørbrad', 'Svinekam', 'Hakket svinekød', 'Skinke mager'],
  mælk: ['Mælk minimælk', 'Mælk letmælk', 'Mælk sødmælk'] }
const KCAL = Array.from({ length: 11 }, (_, i) => 1600 + 200 * i)
const maalFor = (kcal, [p, c, f]) => ({ kcal, protein: Math.round(kcal * p / 4), carb: Math.round(kcal * c / 4), fat: Math.round(kcal * f / 9) })
const inden5 = (x, m) => Math.abs(x.kcal - m.kcal) <= 0.05 * m.kcal + 1e-9 && Math.abs(x.protein - m.protein) <= 0.05 * Math.max(m.protein, 1) + 1e-9
const planUde = (meals, t) => ['kcal', 'protein'].some(k => Math.abs(meals.reduce((s, m) => s + m[k], 0) - t[k]) > 0.05 * t[k])

test('4429: Generér med valg giver mindst 2 retter pr. måltid ved 1.600 til 3.600 kcal, 4 fordelinger og "vil ikke have"', () => {
  const brud = [], enRet = []
  let maaltider = 0
  for (const [ik, vilIkke] of Object.entries(IKKE)) for (const kcal of KCAL) for (const [fn, f] of Object.entries(FORDELING)) {
    const targets = maalFor(kcal, f)
    const { alternativer, maal } = generateCoachValg(forslagSkabelon(tomme, anbefaletAntal(kcal), true), targets, foods, { holdAntal: true, oensker: { vilIkke } })
    alternativer.forEach((alts, j) => {
      maaltider++
      const sted = `${ik} ${kcal} ${fn} ${alts[0].name}`
      for (const a of alts) {
        if (!a.faerre && !inden5(a.totals, maal?.[j] ?? alts[0].totals)) brud.push(`${sted}: ${Math.round(a.totals.kcal)}/${Math.round(a.totals.protein)} uden for 5 %`)
        for (const i of a.items) if (vilIkke.includes(i.food.name)) brud.push(`${sted}: ${i.food.name}`)
      }
      if (alts.length < valg.MIN_ALTERNATIVER) {
        enRet.push(sted)
        // Kun hvis det er umuligt: planens egen dag ligger allerede uden for 5 %; coachen ser én linje om hvorfor.
        if (!alts[0].faerre || typeof alts[0].grund !== 'string' || !alts[0].grund.startsWith('Kun én ret')) brud.push(`${sted}: kun én ret uden grund`)
        if (!maal || !planUde(maal, targets)) brud.push(`${sted}: kun én ret, selv om planens dag holder 5 %`)
      }
    })
  }
  assert.deepEqual(brud, [])
  // Før 4429: ca. 14 % uden præferencer og 25 % uden kyllingebryst i dette gitter (plan\4429\TJEK.md).
  assert.ok(enRet.length <= 0.01 * maaltider, `${enRet.length} af ${maaltider} måltider med kun én ret: ${enRet.slice(0, 5).join('; ')}`)
})

test('4429: et måltid uden protein får ingen ret med protein (5 % af 0 g måles mod 1 g)', () => {
  const a = valg.lavAlternativer({ name: 'Mellemmåltid', items: [{ name: 'Æble', grams: 150 }] }, { antal: 3, reserve: 0 })
  assert.ok(a.length >= 2, `kun ${a.length} ret`)
  for (const x of a) assert.ok(x.totals.protein <= 0.05, `${x.items.map(i => i.name).join(', ')}: ${x.totals.protein} g protein`)
  assert.ok(Math.abs(valg.afvigelse({ kcal: 100, protein: 3 }, { kcal: 100, protein: 0 }).protein) > 0.05)
})

test('4429: små aftensmåltider og frugtmellemmåltider får 2 retter (hovedretsportioner er ikke et krav, når de ikke kan ramme)', () => {
  for (const [name, items] of [['Aftensmad', [['Laks fersk', 75], ['Broccoli', 50], ['Olivenolie', 15]]], ['Mellemmåltid', [['Æble', 250]]],
    ['Mellemmåltid', [['Mandler', 45]]], ['Frokost', [['Tofu fast', 100], ['Ris kogt', 220], ['Broccoli', 50], ['Olivenolie', 15]]]]) {
    const a = valg.lavAlternativer({ name, items: items.map(([n, g]) => ({ name: n, grams: g })) }, { antal: 3, reserve: 0, oensker: { vilIkke: ['Kyllingebryst'] } })
    assert.ok(a.length >= 2 && !a.some(x => x.faerre), `${name} ${items[0][0]}: ${a.length} ret`)
    for (const x of a) for (const i of x.items) assert.notEqual(i.name, 'Kyllingebryst')
  }
})

test('4429: holdDagen tager en ret fra et måltid med 3 før et med 2, og gør aldrig dagen værre end planen', () => {
  const ret = (kcal, protein = 30) => ({ name: 'x', totals: { kcal, protein }, items: [] })
  // Måltid 0 har 3 retter, måltid 1 har 2; dagen bryder opad i kcal. Måltid 0 giver en ret fra sig, måltid 1 beholder 2.
  const ud = valg.holdDagen([[ret(500), ret(530), ret(510)], [ret(500), ret(538)]], { kcal: 1000, protein: 60 })
  assert.deepEqual(ud.map(a => a.map(x => x.totals.kcal)), [[500, 510], [500, 538]])
  // Planens dag ligger 8 % under i kcal og 8 % over i protein: en ret, der sænker dagens kcal yderligere, går, selv om
  // proteinbruddet ikke kan lukkes; retter, der løfter dagen, bliver.
  const lav = valg.holdDagen([[ret(460, 32.4), ret(450, 32), ret(480, 32)], [ret(460, 32.4), ret(470, 32)]], { kcal: 1000, protein: 60 })
  assert.deepEqual(lav.map(a => a.map(x => x.totals.kcal)), [[460, 480], [460, 470]])
})

test('4429: loft på 10 ønskeretter og 15 "vil ikke have" pr. atlet; ud over det afvises med en kort tekst', () => {
  const ret = { maaltid: 'frokost', varer: ['Rugbrød', 'Æg helt'] }
  const varer = ['Kyllingebryst', 'Laks fersk', 'Torsk', 'Rejer', 'Tun i vand', 'Kalkun', 'Svinekam', 'Svinekød mørbrad', 'Hakket svinekød',
    'Hakket oksekød 8%', 'Bøf/oksefilet', 'Skinke mager', 'Æg helt', 'Mælk letmælk', 'Mælk sødmælk', 'Mælk minimælk']
  assert.doesNotThrow(() => valg.tjekOensker({ retter: Array(6).fill(ret), tekster: Array(4).fill('mere laks'), vilIkke: varer.slice(0, 15) }))
  assert.throws(() => valg.tjekOensker({ retter: Array(7).fill(ret), tekster: Array(4).fill('mere laks') }), /højst have 10 ønskeretter/)
  assert.throws(() => valg.tjekOensker({ tekster: Array(2000).fill('laks') }), /højst have 10 ønskeretter/)
  assert.throws(() => valg.tjekOensker({ vilIkke: varer }), /højst have 15 varer under "vil ikke have"/)
  assert.equal(valg.loftFejl({ retter: Array(11).fill(ret) }), 'Du kan højst have 10 ønskeretter. Fjern et ønske først.')
  assert.equal(valg.loftFejl({ retter: [ret], vilIkke: ['Torsk'] }), null)
  assert.equal(valg.MAKS_OENSKE_RETTER, 10)
  assert.equal(valg.MAKS_VIL_IKKE, 15)
})

test('4429: lav-uge med valg 3 giver mindst 2 retter pr. måltid, også med "vil ikke have"', () => {
  const morgen = { name: 'Morgenmad', items: ['Havregryn', 'Mælk minimælk', 'Skyr naturel', 'Æble'] }
  const frokost = { name: 'Frokost', items: ['Rugbrød', 'Kyllingebryst', 'Æg helt', 'Agurk', 'Tomat'] }
  const mellem = { name: 'Mellemmåltid', items: ['Skyr naturel', 'Müsli uden sukker', 'Banan'] }
  const aften = { name: 'Aftensmad', items: ['Ris kogt', 'Laks fersk', 'Broccoli', 'Olivenolie'] }
  const brud = []
  let maaltider = 0, enRet = 0
  for (const [kcal, protein] of [[2000, 140], [2600, 165], [3200, 200]]) for (const [ik, vilIkke] of Object.entries(IKKE)) {
    const fat = Math.round(0.3 * kcal / 9 / 5) * 5
    const ind = { athleteId: '44290000-0000-4000-8000-00000000a001', goal: 'vedligehold', intensity: 0.5, rationale: 'Syntetisk kostklient.',
      basisAsOf: '2026-12-18', targets: { kcal, protein, as_of: '2026-12-18' }, fat, carb: Math.round((kcal - 4 * protein - 9 * fat) / 4 / 5) * 5,
      start: '2026-12-21', dagtyper: [[morgen, frokost, mellem, aften]], oensker: { vilIkke } }
    try { lavUge({ ...ind, oensker: undefined }) } catch { continue }
    const { valg: v, tekst } = lavUge({ ...ind, valg: 3 })
    for (const alts of v.alternativer[0]) {
      maaltider++
      if (alts.length < 2) { enRet++; if (!alts[0].grund || !tekst.includes(alts[0].grund)) brud.push(`${kcal} ${ik}: kun én ret uden grund`) }
      for (const a of alts) for (const p of a.portions) if (vilIkke.includes(byId.get(p.foodId).name)) brud.push(`${kcal} ${ik}: ${byId.get(p.foodId).name}`)
    }
  }
  assert.ok(maaltider >= 24, `kun ${maaltider} måltider prøvet`)
  assert.deepEqual(brud, [])
  assert.equal(enRet, 0)
})
