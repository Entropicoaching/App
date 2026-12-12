import { all } from '../../nutrition/diaryTemplate.fixture.mjs'

// 3954: listen er delt i afdelinger (ét ul pr. afdeling). Prøverne, der tæller og indekserer varer i planens rækkefølge,
// ser listen som samlet række efter varens plads i result.items.
const plads = node => Number(node.getAttribute('data-shopping-index') ?? String(/Vare (\d+) af/.exec(node.getAttribute('aria-label') ?? '')?.[1] - 1))
export const samletListe = scope => {
  const ytre = all(scope, 'ul').find(n => n.getAttribute('aria-label') === 'Samlet bruttobehov')
  if (!ytre) return undefined
  const children = all(ytre, 'ul').flatMap(u => Array.from(u.children)).sort((a, b) => plads(a) - plads(b))
  return { children, textContent: children.map(r => r.textContent).join(' '), querySelectorAll: s => children.flatMap(r => all(r, s)),
    getAttribute: () => 'Samlet bruttobehov' }
}
export const samledeMarks = scope => all(scope, 'button').filter(n => n.getAttribute('role') === 'checkbox').sort((a, b) => plads(a) - plads(b))

// Forventet synlig rækketekst: omregnede kogte varer som tør vare, alt andet som varens egen linje.
import { rowTekst, toerVisning } from './shoppingGroups.mjs'
export const forventetRaekke = item => rowTekst({ item, visning: toerVisning(item) })
export const kildeLinje = item => `${item.names.join(' / ')}: ${String(item.grams).replace('.', ',')} g.`
