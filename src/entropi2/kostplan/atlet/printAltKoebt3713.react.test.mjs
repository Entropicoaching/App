// 3713: Print svarer, naar alt er markeret koebt. Syntetiske data, ægte React.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import ApprovedPlanShopping from './ApprovedPlanShopping.mjs'
import { shoppingFixture, today, dates, athleteId } from './approvedShopping.fixture.mjs'
import { all, propsOf, tick, button, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import { danskDato } from './approvedShoppingModel.mjs'

test('3713: Print med alt købt viser "Alt er købt" i stedet for tavshed', async t => {
  const f = shoppingFixture(), dom = hostFixture(), root = createRoot(dom.host), printed = []
  dom.doc.defaultView.print = () => printed.push(true)
  dom.globals({ localStorage: { getItem: () => null, setItem() {} } })
  t.after(async () => { try { await act(async () => { root.unmount(); await tick() }) } finally { dom.restore() } })
  await act(async () => { root.render(h(ApprovedPlanShopping, { enabled: true, athleteId, today, client: f.client, clipboard: null })); await tick() })
  const section = () => all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Indkøb fra kostplanen')
  const date = dates[0]
  const input = all(section(), 'input').find(n => n.getAttribute('aria-label') === `Indkøb ${danskDato(date)}`)
  await act(async () => { propsOf(input).onChange({ currentTarget: { checked: true } }); await tick() })
  const marks = () => all(section(), 'button').filter(n => (n.getAttribute('aria-label') || '').startsWith('Købt:'))
  assert.ok(marks().length > 0)
  for (let i = 0; i < marks().length; i++) {
    const b = marks().find(n => n.getAttribute('aria-checked') === 'false')
    if (!b) break
    await act(async () => { propsOf(b).onClick(); await tick() })
  }
  assert.ok(marks().every(n => n.getAttribute('aria-checked') === 'true'))
  const print = button(section(), 'Print indkøbsliste')
  assert.ok(print)
  await act(async () => { propsOf(print).onClick(); await tick() })
  assert.match(section().textContent, /Alt er købt, intet at printe\./)
  assert.deepEqual(printed, [])
  // Afmarkeres en vare, forsvinder linjen og Print printer resten.
  await act(async () => { propsOf(marks()[0]).onClick(); await tick() })
  assert.doesNotMatch(section().textContent, /Alt er købt/)
  await act(async () => { propsOf(marks()[0]).onClick(); await tick() })
  assert.doesNotMatch(section().textContent, /Alt er købt/, 'gen-markering uden nyt tryk viser ikke beskeden')
  await act(async () => { propsOf(marks()[0]).onClick(); await tick() })
  await act(async () => { propsOf(button(section(), 'Print indkøbsliste')).onClick(); await tick() })
  assert.equal(printed.length, 1)
})
