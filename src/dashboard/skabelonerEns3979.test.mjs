import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import CoachQuickReplies, { SAVE_HINT } from './CoachQuickReplies.mjs'
import { InboxPanel } from './Indbakke2View.mjs'
import { createInboxController } from './indbakke2Controller.mjs'
import { withStarterTemplates } from './coachTemplateMessages.mjs'

// Ordre 3979: samme svarskabeloner overalt (egne svar plus startsvar, forklaring ved tom liste).
const store = (own) => { const m = new Map(); if (own) m.set('entropi_coach_message_templates_v1:coach-x', JSON.stringify(own))
  return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, v) } }
const starters = withStarterTemplates([]).map(r => r.name)

function controller(own) {
  const q = { select: () => q, order: () => q, range: () => q, eq: () => q, in: () => q,
    then: resolve => resolve({ data: [], error: null }) }
  const scope = { enabled: true, coachId: 'coach-x', athletes: [{ id: 'a', name: 'A' }], hiddenAthleteIds: new Set() }
  return createInboxController({ enabled: true, database: { from: () => q }, getScope: () => scope, storage: () => store(own) })
}

test('samtale: egne svar plus startsvar; uden egne en forklaring', () => {
  const html = renderToStaticMarkup(h(CoachQuickReplies, { coachId: 'coach-x', onPick() {}, storage: () => store([{ name: 'Eget', text: 'Hej' }]) }))
  for (const name of ['Eget', ...starters]) assert.ok(html.includes(`>${name}<`), name)
  assert.ok(!html.includes('data-favoritsvar-hint'))
  const tom = renderToStaticMarkup(h(CoachQuickReplies, { coachId: 'coach-x', onPick() {}, storage: () => store() }))
  assert.ok(tom.includes(SAVE_HINT))
  for (const name of starters) assert.ok(tom.includes(`>${name}<`), name)
})

test('indbakke: samme liste, og forklaringen vises i visningen ved tom egen liste', () => {
  const c = controller([{ name: 'Eget', text: 'Hej' }]); c.select('a'); c.templates()
  assert.deepEqual(c.state.templates.map(r => r.name), ['Eget', ...starters]); assert.equal(c.state.hint, '')
  const t = controller(); t.select('a'); t.templates()
  assert.deepEqual(t.state.templates.map(r => r.name), starters)
  assert.equal(t.state.status, 'Ingen gemte hurtige svar.'); assert.ok(t.state.hint)
  const html = renderToStaticMarkup(h(InboxPanel, { controller: t, state: { ...t.state } }))
  assert.ok(html.includes(t.state.hint)); assert.ok(html.includes('Ingen gemte hurtige svar.'))
})
