import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mount, nodes, text } from './reactFixture.mjs'
registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react' && context.parentURL === new URL('./KostMaal.mjs', import.meta.url).href)
    return { url: new URL('./reactFixture.mjs', import.meta.url).href, shortCircuit: true }
  return next(specifier, context)
} })
const { default: KostMaal } = await import('./KostMaal.mjs')

// Ordre 2570: coachens Kost & mål viser vægtklassen mod seneste vejning. Syntetiske data, kun visning.
const today = '2026-11-16', id = 'synthetic-klasse-athlete'
const vejning = weight => [{ id: 'w1', athlete_id: id, logged_at: today, weight }]
const props = (weight_class, weightLogs) => ({ enabled: true, athlete: { id, bodyweight: 80, weight_class }, today, weightLogs })
const linje = p => nodes(mount(KostMaal, p).render(), n => n.props?.['data-vaegtklasse'] !== undefined)
const sider = p => text(mount(KostMaal, p).render())

test('over, under og på klassegrænsen, én decimal og komma', () => {
  assert.equal(text(linje(props(83, vejning(84.6)))[0]), 'Vægtklasse 83 kg · 1,6 kg over')
  assert.equal(text(linje(props(83, vejning(82.6)))[0]), 'Vægtklasse 83 kg · 0,4 kg under')
  assert.equal(text(linje(props(83, vejning(83)))[0]), 'Vægtklasse 83 kg · på klassegrænsen')
  assert.equal(text(linje(props('83', vejning(84.6)))[0]), 'Vægtklasse 83 kg · 1,6 kg over')
})

test('linjen står én gang, lige efter seneste vejning, og tallet kun ét sted', () => {
  const all = sider(props(83, vejning(84.6)))
  assert.equal(all.split('Vægtklasse').length, 2)
  assert.equal(all.split('83 kg').length, 2)
  assert.ok(all.indexOf('Vægtklasse') > all.indexOf('Seneste vejning'))
})

test('uden klasse eller vejning er der ingen linje og ingen tom tekst', () => {
  for (const klasse of [undefined, null, '', 0, -83, 'abc', NaN]) {
    assert.equal(linje(props(klasse, vejning(84.6))).length, 0)
    assert.ok(!sider(props(klasse, vejning(84.6))).includes('Vægtklasse'))
  }
  assert.equal(linje(props(83, [])).length, 0)
  assert.ok(!sider(props(83, [])).includes('Vægtklasse'))
})

test('vejninger der ikke er hentet endnu giver ingen linje', () => {
  assert.equal(linje({ ...props(83, vejning(84.6)), weightState: 'loading' }).length, 0)
})
