// Ordre 2566r: to komponenter, der starter samtidig, læste den samme dagslog (kostlog). Her deler de
// ét kald, men kun mens det første kald er undervejs og højst NAABO_MS gammelt.
// Et kald, der kommer senere (fx efter en skrivning), starter altid et nyt og læser friske data.
const NAABO_MS = 100
const flyvende = new WeakMap()

export function delKald(klient, nøgle, start, { vindue = NAABO_MS, nu = () => Date.now() } = {}) {
  if (!klient || typeof klient !== 'object') return start()
  let kort = flyvende.get(klient)
  if (!kort) { kort = new Map(); flyvende.set(klient, kort) }
  const gammel = kort.get(nøgle)
  if (gammel && nu() - gammel.t <= vindue) return gammel.p
  const p = Promise.resolve().then(start)
  const post = { p, t: nu() }
  kort.set(nøgle, post)
  const ryd = () => { if (kort.get(nøgle) === post) kort.delete(nøgle) }
  p.then(ryd, ryd)
  return p
}

