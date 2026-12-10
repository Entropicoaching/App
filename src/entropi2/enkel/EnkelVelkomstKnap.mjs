// Ordre 3832 (Marc 7. dec.: "har nogle atleter der stadig er meget forvirret over appen"): ét tryk på velkomsten slår enkel visning til.
// Samme gemmevej som Mig (setEnkelVisning, valget huskes pr. atlet på telefonen); ingen ny kolonne. Coachens valg vinder, som i Mig.
import { createElement as h, useState } from 'react'
import { isEgetEnkelValg, setEnkelVisning, coachensEnkelValg } from '../../enkelVisning.js'

const tekst = { margin: '0.75rem 0 0', fontFamily: "'IBM Plex Sans', sans-serif", fontWeight: 300, fontSize: '0.85rem', color: '#7a7770', lineHeight: 1.6 }

// Selve trykket: gemmer atletens valg med den eksisterende gemmevej. Falsk, når telefonens lager afviser det.
export function slaaEnkelTilFraVelkomst(athlete, storage) {
  if (!athlete?.id || coachensEnkelValg(athlete) !== null) return false
  return setEnkelVisning(athlete.id, true, storage)
}

export function EnkelVelkomstKnap({ athlete, storage, style } = {}) {
  const id = athlete?.id
  const coach = coachensEnkelValg(athlete)
  const [til, setTil] = useState(() => isEgetEnkelValg(id, storage))
  const [fejl, setFejl] = useState(false)
  if (!id) return null
  if (coach === false) return null
  if (coach === true) return h('p', { 'data-enkel-velkomst': 'coach', style: { ...tekst, ...style } }, 'Din coach har slået enkel visning til for dig.')
  if (til) {
    return h('div', { 'data-enkel-velkomst': 'til', style: style },
      h('p', { role: 'status', style: tekst }, 'Enkel visning er slået til. Du slår den fra igen under Mere, Mig.'))
  }
  const tryk = () => {
    const gemt = slaaEnkelTilFraVelkomst(athlete, storage)
    setFejl(!gemt)
    if (gemt) setTil(true)
  }
  return h('div', { 'data-enkel-velkomst': 'fra', style: style },
    h('button', { type: 'button', onClick: tryk, 'data-enkel-velkomst-knap': '',
      style: { minHeight: 44, padding: '0.7rem 1.5rem', background: 'none', border: '1px solid #c8923a', color: '#edeae2', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase', cursor: 'pointer' } },
      'Vis kun mit program'),
    fejl ? h('p', { role: 'alert', 'data-valg-fejl': '', style: tekst }, 'Valget kunne ikke gemmes på telefonen. Prøv igen.') : null)
}
