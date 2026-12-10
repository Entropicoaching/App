// Ordre 3190 (Marc 7. dec.: "hvor man kun ser sit program i overview og så antager den bare man har løftet de vægte der stod").
// Valget står under Mig ved pausetimeren og huskes pr. atlet på telefonen (enkelVisning.js). Standard: fra.
// Ordre 3370b: har coachen valgt for atleten (athletes.enkel_visning), viser feltet coachens valg og kan ikke ændres her.
import { createElement as h, useState } from 'react'
import { isEgetEnkelValg, setEnkelVisning, coachensEnkelValg } from '../../enkelVisning.js'

export function EnkelVisningValg({ athleteId, athlete, storage, style, onChange } = {}) {
  const id = athlete?.id ?? athleteId
  const coach = coachensEnkelValg(athlete)
  const [eget, setEget] = useState(() => isEgetEnkelValg(id, storage))
  const on = coach ?? eget
  // Ordre 3443: afviser telefonens lager valget, skifter det ikke, og atleten får besked i stedet for et valg, der er væk ved næste åbning.
  const [fejl, setFejl] = useState(false)
  const toggle = () => {
    if (coach !== null) return
    const next = !eget
    const gemt = setEnkelVisning(id, next, storage)
    setFejl(!gemt)
    if (gemt) { setEget(next); onChange?.(next) }
  }
  return h('div', { role: 'group', 'aria-label': 'Enkel visning', 'data-enkel-visning-valg': '', style: { marginTop: 12, ...style } },
    h('p', { style: { margin: '0 0 6px', fontSize: 13, color: 'var(--e-tekst2)' } }, 'Enkel visning'),
    h('label', { style: { display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, cursor: coach === null ? 'pointer' : 'default', fontSize: 15 } },
      h('input', { type: 'checkbox', checked: on, onChange: toggle, disabled: coach !== null, 'data-enkel-visning-til': '',
        style: { width: 22, height: 22, margin: 0, accentColor: 'var(--e-amber)' } }),
      'Vis kun mit program'),
    h('p', { style: { margin: '4px 0 0', fontSize: 13, color: 'var(--e-tekst2)' } },
      coach !== null ? (coach ? 'Din coach har slået enkel visning til for dig.' : 'Din coach har slået enkel visning fra for dig.')
        : on ? 'Hjem og Program viser kun ugens pas. Tryk "Pas lavet", når du har løftet det, der står.'
          : 'Slå til, hvis du kun vil se dit program og trykke "Pas lavet" efter hvert pas.'),
    fejl ? h('p', { role: 'alert', 'data-valg-fejl': '', style: { margin: '4px 0 0', fontSize: 13, color: 'var(--e-tekst2)' } },
      'Valget kunne ikke gemmes på telefonen. Prøv igen.') : null)
}
