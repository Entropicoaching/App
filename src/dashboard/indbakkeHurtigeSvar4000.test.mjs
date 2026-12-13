import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SAVE_HINT as CONVERSATION_HINT } from './CoachQuickReplies.mjs'
import { createInboxController, SAVE_HINT } from './indbakke2Controller.mjs'
import { InboxPanel } from './Indbakke2View.mjs'

// Ordre 4000: indbakken bruger samtalens ordlyd ved tom egen liste.
const store = { getItem: () => null, setItem() {} }
function controller() {
  const q = { select: () => q, order: () => q, range: () => q, eq: () => q, in: () => q,
    then: resolve => resolve({ data: [], error: null }) }
  const scope = { enabled: true, coachId: 'coach-x', athletes: [{ id: 'a', name: 'A' }], hiddenAthleteIds: new Set() }
  return createInboxController({ enabled: true, database: { from: () => q }, getScope: () => scope, storage: () => store })
}

test('indbakken bruger samtalens ordlyd og siger aldrig Ingen gemte hurtige svar', () => {
  assert.equal(SAVE_HINT, CONVERSATION_HINT)
  const c = controller(); c.select('a'); c.templates()
  assert.equal(c.state.status, '')
  const html = renderToStaticMarkup(h(InboxPanel, { controller: c, state: { ...c.state } }))
  assert.ok(html.includes(CONVERSATION_HINT))
  assert.ok(!html.includes('Ingen gemte hurtige svar'))
})
