// Ordre 3391 (fund 4 i 3370): coachens dagsaktivitet skal bruge dansk dato, også kl. 00:30.
// Før gav toISOString gårsdagens dato mellem midnat og kl. 01 (02 om sommeren). Kun syntetiske data.
process.env.TZ = 'Europe/Copenhagen'
import './testLoader.mjs'
import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
const { lavLaesninger } = await import('./laesninger.js')
const { lavLaesninger: baseline } = await import('./baselineLaesninger.js')
const { state } = await import('./synthetic.mjs')

const tilfaelde = [
  ['vintertid', '2026-12-08T23:30:00Z', '2026-12-09'],
  ['sommertid', '2026-06-14T22:30:00Z', '2026-06-15'],
]

for (const [navn, factory] of [['laesninger', lavLaesninger], ['baselineLaesninger', baseline]]) {
  for (const [tid, iso, dag] of tilfaelde) {
    test(`${navn}: fetchTodayActivity kl. 00:30 dansk ${tid} henter fra dagens dato`, async () => {
      mock.timers.enable({ apis: ['Date'], now: new Date(iso) })
      try {
        state.calls.length = 0; state.responses.length = 0
        state.responses.push({ data: [] })
        let todayData
        const h = factory({ setTodayData: value => { todayData = value } })
        assert.equal(await h.fetchTodayActivity(), true)
        const gte = state.calls[0].steps.find(step => step[0] === 'gte')
        assert.deepEqual(gte, ['gte', 'logged_at', dag])
        assert.deepEqual(todayData, { logs: [] })
      } finally {
        mock.timers.reset()
      }
    })
  }
}
