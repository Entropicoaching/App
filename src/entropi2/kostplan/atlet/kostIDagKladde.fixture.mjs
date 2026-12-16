// 4294: den gamle formular (field-Måltid, food-search, field-Vægt (kg)) er væk fra Kost; kladden skrives i Kost i dag.
// Hjælpere til ruteprøverne: Nyt måltid, Egne tal og vægtfeltet i Kost i dag. Kun syntetiske data.
import { act } from 'react'
import { all, propsOf, tick } from '../../nutrition/diaryTemplate.fixture.mjs'

const byLabel = (host, label) => all(host, 'input').find(n => n.getAttribute('aria-label') === label)
export const kostIDag = host => all(host, 'section').find(n => n.getAttribute('aria-label') === 'Kost i dag')
export const nytMaaltid = host => byLabel(host, 'Nyt måltid')
export const vaegtFelt = host => byLabel(host, 'Vægt i kg')
export const egneTal = host => all(host, '[data-egne-tal]')[0]
export const egneFelt = (host, navn) => {
  const gruppe = egneTal(host)
  return gruppe && all(gruppe, 'label').find(n => n.textContent.startsWith(navn))?.querySelector('input')
}

export async function skriv(node, value) {
  if (!node) throw new Error('feltet findes ikke')
  await act(async () => { propsOf(node).onChange({ currentTarget: { value } }); await tick() })
}

// Skriver et navn i Nyt måltid og åbner Egne tal med det; giver felterne tilbage.
export async function egneTalKladde(host, navn) {
  await skriv(nytMaaltid(host), navn)
  const knap = all(host, 'button').find(n => ['Egne tal', 'Ikke fundet: notér med egne tal'].includes(n.textContent) && n.getAttribute('aria-expanded') === 'false')
  if (!knap) throw new Error('Egne tal findes ikke')
  await act(async () => { propsOf(knap).onClick(); await tick() })
  return { maaltid: egneFelt(host, 'Måltid'), protein: egneFelt(host, 'Protein (g)') }
}
