import test from 'node:test'
import assert from 'node:assert/strict'
import { dageLoggetTekst } from './nutritionWeek.mjs'

test('2920: dækningstekst kun ved 1 til 6 loggede dage', () => {
  assert.equal(dageLoggetTekst(3), '3 af 7 dage med log')
  assert.equal(dageLoggetTekst(6), '6 af 7 dage med log')
  assert.equal(dageLoggetTekst(7), null)
  assert.equal(dageLoggetTekst(0), null)
  assert.equal(dageLoggetTekst(2.5), null)
  assert.equal(dageLoggetTekst(undefined), null)
})

let React, renderToStaticMarkup
try {
  React = await import('react')
  ;({ renderToStaticMarkup } = await import('react-dom/server'))
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
}

test('2920: dagens måltider står lige under Kostmål, og gennemsnittet siger antal loggede dage', {
  skip: !React || !renderToStaticMarkup ? 'React mangler i kopien' : false,
}, async () => {
  const { default: KostMaal } = await import('./KostMaal.mjs')
  const dage = ['2026-11-02', '2026-11-01', '2026-10-31', '2026-10-30', '2026-10-29', '2026-10-28', '2026-10-27']
  const lav = n => ({ enabled: true, today: '2026-11-02',
    athlete: { id: 'synthetic-a', kcal_target: 2400, protein_target: 150 },
    weightLogs: [{ logged_at: '2026-11-02', weight: 80 }],
    session: { user: { id: 'synthetic-coach' } },
    readContext: { coachId: 'synthetic-coach', day: '2026-11-02', athleteIds: ['synthetic-a'] },
    coachNutrition: { coachId: 'synthetic-coach', day: '2026-11-02', athleteIds: ['synthetic-a'],
      state: 'ready', complete: true, from: '2026-10-27', through: '2026-11-02', targets: [],
      rows: dage.slice(0, n).map((date, i) => ({ id: `synthetic-${i}`, athlete_id: 'synthetic-a', date, meal: 'Syntetisk måltid', kcal: 2400, protein: 150 })) } })
  const tre = renderToStaticMarkup(React.createElement(KostMaal, lav(3)))
  assert.match(tre, /3 af 7 dage med log/)
  assert.ok(tre.indexOf('Måltider ') > tre.indexOf('Kostmål') && tre.indexOf('Måltider ') < tre.indexOf('>Vægt<'), 'Måltider over Vægt')
  assert.ok(tre.indexOf('Måltider ') < tre.indexOf('Seneste 7 dage'), 'Måltider over ugetallene')
  assert.ok(tre.indexOf('Måltider ') < tre.indexOf('Rediger'), 'Måltider over Rediger')
  const syv = renderToStaticMarkup(React.createElement(KostMaal, lav(7)))
  assert.doesNotMatch(syv, /dage med log\)/)
  assert.match(syv, /7 loggede dage/)
  // 3393: snittet vises fra 2 loggede dage (samme tærskel som weekText); 1 dag er ikke et snit.
  assert.match(renderToStaticMarkup(React.createElement(KostMaal, lav(2))), /2 af 7 dage med log\)/)
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(KostMaal, lav(1))), /Seneste 7 dage: gns|dage med log\)/)
})
