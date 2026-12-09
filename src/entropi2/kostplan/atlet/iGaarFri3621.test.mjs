import test from 'node:test'
import assert from 'node:assert/strict'
import { iGaarMedPlannavne, iGaarAndreRetter } from './kostIDagModel.mjs'
import { erFriRaekke } from '../friPulje.mjs'

// 3621: "Alt fra i går" må ikke gøre gårsdagens fri pulje til et planmåltid i dag.
const raekke = (meal, kcal) => ({ meal, kcal, protein: 20, carb: 30, fat: 10 })

test('3621: en Fri-række beholder sit navn; de andre rækker får stadig dagens plannavne', () => {
  const iGaar = [raekke('Morgenmad', 500), raekke('Fri: 250 kcal', 250), raekke('Kylling med ris', 700)]
  const ud = iGaarMedPlannavne(iGaar, ['Morgenmad', 'Frokost', 'Aftensmad'])
  assert.deepEqual(ud.map(row => row.meal), ['Morgenmad', 'Fri: 250 kcal', 'Frokost'])
  assert.equal(ud.filter(erFriRaekke).length, 1)
  assert.equal(ud.reduce((sum, row) => sum + row.kcal, 0), 1450)
})

test('3621: kun Fri-rækker fra i går giver ingen planmåltider og ingen andre retter', () => {
  const iGaar = [raekke('Fri: 300 kcal', 300), raekke('Fri: 200 kcal', 200)]
  assert.deepEqual(iGaarMedPlannavne(iGaar, ['Morgenmad', 'Frokost']).map(row => row.meal), ['Fri: 300 kcal', 'Fri: 200 kcal'])
  assert.equal(iGaarAndreRetter(iGaar, [{ name: 'Morgenmad', values: { kcal: 600, protein: 40 } }]), false)
})
