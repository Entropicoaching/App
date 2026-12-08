// Test-only. Ordre 3135: Udvikling (Entropi2Analysis) faar uger og staevner fra state i stedet for at laese dem igen.
// Proever, der laaser AthleteView mod en fast hash, ruller praecis denne tilfoejede prop tilbage.
const NOW = ' weightLogs={weightLogs} allWeeks={allWeeks} meetResults={meetResults}\n'
const BEFORE = ' weightLogs={weightLogs}\n'

export function withoutO3135(source) {
  const crlf = source.includes('\r\n')
  const from = crlf ? NOW.replace(/\n/g, '\r\n') : NOW
  if (source.split(from).length !== 2) throw Error('Exact 3135 AthleteView hunk not found once')
  return source.replace(from, () => crlf ? BEFORE.replace(/\n/g, '\r\n') : BEFORE)
}
