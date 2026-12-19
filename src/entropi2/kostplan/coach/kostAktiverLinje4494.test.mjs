// Ordre 4494 (4484 fund 2): 4471s måltidslinje ("Atleten kan vælge mellem 2 retter på 1 dag") står også over
// "Aktivér for atleten" i kostplan-editoren, regnet af de rækker, Aktivér skriver (alternativRaekker), med 4471s valgLinje.
// Uden valg står intet. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { openPortalPlan } from './portalModel.mjs'
import { memoryStorage } from './portal.fixture.mjs'
import { forslagSkabelon } from './PortalPlan.mjs'
import { alternativRaekker } from '../planAdapter.mjs'
import { valgLinje } from './claudeValg4444.mjs'
import { coachPlanView } from './view.mjs'

const date = '2026-12-21'
const athlete = { id: 'synthetic-adult-4494', age: 30, bodyweight: 80, goal: 'maintain', kcal_target: 9999, protein_target: 999 }
const skabelon = () => forslagSkabelon([[{ foodId: '' }], [{ foodId: '' }], [{ foodId: '' }]], 4, true)
const aaben = (lager = memoryStorage()) => openPortalPlan({ enabled: true, coachId: 'synthetic-coach', athlete, date, storage: () => lager, today: '2026-12-19' }).controller
const h = (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity).filter(x => x !== false && x != null && x !== '') })
const tekst = n => typeof n === 'string' || typeof n === 'number' ? String(n) : (n.children ?? []).map(tekst).join('')
const alle = tree => { const ud = []; const gaa = n => { if (n && typeof n === 'object') { ud.push(n); n.children?.forEach(gaa) } }; gaa(tree); return ud }
// Linjen og forælderen til knappen "Aktivér for atleten".
const find = c => {
  const noder = alle(coachPlanView(h, c.snapshot(), c))
  const knap = noder.find(n => n.type === 'button' && tekst(n) === 'Aktivér for atleten')
  const raekke = noder.find(n => n.children?.includes(knap))
  const forael = noder.find(n => n.children?.includes(raekke))
  return { linje: noder.find(n => n.props['data-valg-linje']), knap, raekke, forael }
}
const klar = async (c, sendt) => {
  c.setActivationAdapter({ check: async () => ({ state: 'ready', active: null }),
    activate: async plan => { sendt.push(structuredClone(plan)); return { ok: true, athleteId: athlete.id, date,
      planId: '44940000-0000-4000-8000-000000000001', versionId: '44940000-0000-4000-8000-000000000002', valg: 'gemt' } } })
  await c.checkActivation(); assert.equal(await c.save(), true)
}

test('4494: linjen står over Aktivér og følger de retter, Aktivér skriver', async () => {
  const c = aaben(); assert.equal(c.generate(skabelon(), { holdAntal: true }), true)
  const sendt = []; await klar(c, sendt)
  const { linje, knap, raekke, forael } = find(c)
  assert.ok(knap, 'Aktivér-knappen findes'); assert.ok(linje, 'linjen vises')
  assert.match(tekst(linje), /^Atleten kan vælge mellem \d( til \d)? retter på 1 dag$/)
  // Lige over rækken med Aktivér.
  assert.equal(forael.children.indexOf(linje) + 1, forael.children.indexOf(raekke))
  const vist = tekst(linje)
  assert.equal(await c.activate(), true)
  assert.equal(sendt.length, 1)
  // Samme regning som afsendelsen: 4471s valgLinje af de rækker, alternativRaekker laver af den sendte plan.
  assert.equal(vist, valgLinje([{ raekker: alternativRaekker(sendt[0], 'v') }]))
  const lav = Math.min(...c.snapshot().valg.filter(e => e.length).map(e => e.length + 1))
  assert.ok(lav >= 2)
  // Efter aktivering står linjen ikke længere (intet nyt at aktivere).
  assert.equal(find(c).linje, undefined)
})

test('4494: uden valg står ingen linje over Aktivér', async () => {
  const c = aaben(); c.generate(skabelon(), { holdAntal: true })
  for (const [j, extra] of c.snapshot().valg.entries()) if (extra.length) assert.equal(c.laasRet(j, 0), true)
  assert.ok(c.snapshot().valg.every(e => !e.length))
  const sendt = []; await klar(c, sendt)
  const { linje, knap } = find(c)
  assert.ok(knap); assert.equal(linje, undefined)
  assert.equal(await c.activate(), true)
  assert.deepEqual(alternativRaekker(sendt[0], 'v'), [])
})
