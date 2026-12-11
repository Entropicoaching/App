// Ordre 3627: værten (låst AthleteView) giver hverken fremgangError eller stævnefejl til Analysis.
// laesninger.js melder derfor fejl og nyt forsøg her, pr. art og atlet, og rydder ved et godt svar.
// Ingen læsning her; nyt forsøg er værtens egen bevogtede læsning.
const fejl = new Map()
const noegle = (art, athleteId) => `${art}:${athleteId}`

export function meldLaesefejl(art, athleteId, nytForsoeg) {
  if (athleteId == null) return
  fejl.set(noegle(art, athleteId), nytForsoeg)
}

export function ryddLaesefejl(art, athleteId) {
  fejl.delete(noegle(art, athleteId))
}

// Nyt forsøg (funktion), hvis seneste læsning fejlede; ellers null.
export function laesefejl(art, athleteId) {
  return athleteId == null ? null : fejl.get(noegle(art, athleteId)) ?? null
}

// Ordre 3855: nyt forsøg i gang pr. art og atlet, så Hent igen er deaktiveret i selve gengivelsen og ikke kun i DOM'en.
const gaar = new Set()
export function saetNytForsoegGaar(art, athleteId, aktiv) {
  if (athleteId == null) return
  if (aktiv) gaar.add(noegle(art, athleteId)); else gaar.delete(noegle(art, athleteId))
}
export const nytForsoegGaar = (art, athleteId) => athleteId != null && gaar.has(noegle(art, athleteId))
