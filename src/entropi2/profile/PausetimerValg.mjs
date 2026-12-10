// Ordre 2033f (Marc 23. nov.: "nogle atleter der efter spørger om timeren kan tilvælges skjult da det stresser dem").
// Valget staar under Mig som TemaValg og huskes pr. atlet paa telefonen (restTimerVisning.js).
// Pausen registreres stadig, kun uret i dagens pas skjules. Standard: timeren vises.
import { createElement as h, useState } from 'react'
import { isRestTimerHidden, setRestTimerHidden } from '../../restTimerVisning.js'

// Ordre 3844: enkel (fra Mig, som kender Enkel-valget) deaktiverer valget, for Enkel viser aldrig uret.
export function PausetimerValg({ athleteId, storage, style, enkel = false } = {}) {
  const [hidden, setHidden] = useState(() => isRestTimerHidden(athleteId, storage))
  // Ordre 3443: afviser telefonens lager valget, skifter det ikke, og atleten får besked i stedet for et valg, der er væk ved næste åbning.
  const [fejl, setFejl] = useState(false)
  const toggle = () => {
    const next = !hidden
    const gemt = setRestTimerHidden(athleteId, next, storage)
    setFejl(!gemt)
    if (gemt) setHidden(next)
  }
  return h('div', { role: 'group', 'aria-label': 'Pausetimer', 'data-pausetimer-valg': '', style: { marginTop: 12, ...style } },
    h('p', { style: { margin: '0 0 6px', fontSize: 13, color: 'var(--e-tekst2)' } }, 'Pausetimer i dagens pas'),
    h('label', { style: { display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, cursor: enkel ? 'default' : 'pointer', fontSize: 15 } },
      h('input', { type: 'checkbox', checked: !hidden, onChange: toggle, disabled: enkel, 'data-pausetimer-vis': '',
        style: { width: 22, height: 22, margin: 0, accentColor: 'var(--e-amber)' } }),
      'Vis pausetimeren mellem sæt'),
    h('p', { style: { margin: '4px 0 0', fontSize: 13, color: 'var(--e-tekst2)' } },
      enkel ? 'Uret vises ikke i enkel visning.' : hidden ? 'Pausen registreres stadig, men uret vises ikke i passet.' : 'Slå fra, hvis uret stresser dig. Pausen registreres stadig.'),
    fejl ? h('p', { role: 'alert', 'data-valg-fejl': '', style: { margin: '4px 0 0', fontSize: 13, color: 'var(--e-tekst2)' } },
      'Valget kunne ikke gemmes på telefonen. Prøv igen.') : null)
}
