// Ordre 3993 (Marc 12. dec., rapport I ny 4): forsiden, badgen og tråden tæller ulæste og ubesvarede ud fra samme sæt.
// Sættet er atletens beskeder, der står efter coachens seneste svar (samme regel som forsiden i ulaesteTal.mjs: ens tidspunkt tæller som besvaret).
// Ulæst = i sættet og coachen har ikke åbnet den. Ubesvaret = i sættet. Ulæst er derfor altid en delmængde af ubesvaret.
const stamp = value => { const t = Date.parse(value); return Number.isFinite(t) ? t : null }

// Rå beskedrækker for én atlet (sender_role, created_at, read_by_coach).
export function ubesvaredeBeskeder(rows) {
  const beskeder = (Array.isArray(rows) ? rows : []).filter(m => m && typeof m === 'object')
  const sidsteSvar = beskeder.reduce((max, m) => m.sender_role === 'coach' ? Math.max(max, stamp(m.created_at) ?? -Infinity) : max, -Infinity)
  return beskeder.filter(m => m.sender_role === 'athlete' && ((stamp(m.created_at) ?? Infinity) > sidsteSvar))
}

export function taelCoachBeskeder(rows) {
  const ubesvarede = ubesvaredeBeskeder(rows)
  return { ubesvaret: ubesvarede.length, ulaeste: ubesvarede.filter(m => !m.read_by_coach).length }
}
